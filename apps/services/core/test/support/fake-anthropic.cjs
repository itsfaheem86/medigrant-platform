// Test stand-in for the Anthropic Messages API. It is NOT Claude. It follows a fixed script so the chat
// flow (tool calls, slot checks, proposal) can run end to end without an API key.
//
//   patient mentions stomach/gastro  -> find_doctors(Gastroenterology)
//   patient mentions heart/cardio    -> find_doctors(Cardiology)
//   after the doctor list            -> get_open_slots for the first doctor, on the date in the patient's message
//   after the slot list              -> propose_booking for the first open slot
//   after the proposal               -> a short final reply
//
// Run:  node apps/services/core/test/support/fake-anthropic.cjs      (listens on 4555)
// Then: ANTHROPIC_BASE_URL=http://localhost:4555 ANTHROPIC_API_KEY=anything  (for the API process)
const http = require('http');

const DEFAULT_DATE = '2027-03-02';

function lastToolResult(messages) {
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user' || !Array.isArray(last.content)) return null;
  const block = last.content.find((b) => b.type === 'tool_result');
  return block ? block.content : null;
}

// The patient's text is the first user message. Tool turns do not change it.
function patientText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user' && typeof m.content === 'string') return m.content;
  }
  return '';
}

function reply(content, stopReason) {
  return {
    id: 'msg_test_' + Math.random().toString(36).slice(2),
    type: 'message',
    role: 'assistant',
    model: 'fake-test-model',
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  };
}

function toolUse(name, input) {
  return { type: 'tool_use', id: 'tu_' + Math.random().toString(36).slice(2), name, input };
}

// The doctor id is not in the slot result, so take it from the earlier find_doctors result.
function doctorIdFromHistory(messages) {
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const b of m.content) {
      if (b.type !== 'tool_result' || typeof b.content !== 'string') continue;
      try {
        const list = JSON.parse(b.content);
        if (Array.isArray(list) && list[0] && list[0].doctorId) return list[0].doctorId;
      } catch {
        // not a JSON list; skip
      }
    }
  }
  return null;
}

function decide(body) {
  const messages = body.messages || [];
  const result = lastToolResult(messages);
  const text = patientText(messages).toLowerCase();

  if (!result) {
    if (text.includes('stomach') || text.includes('gastro')) {
      return reply([toolUse('find_doctors', { specialty: 'Gastroenterology' })], 'tool_use');
    }
    if (text.includes('heart') || text.includes('cardio')) {
      return reply([toolUse('find_doctors', { specialty: 'Cardiology' })], 'tool_use');
    }
    return reply([{ type: 'text', text: 'Could you tell me a bit more about what you need?' }], 'end_turn');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(result);
  } catch {
    parsed = null;
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return reply([{ type: 'text', text: 'I could not find a doctor for that. Could you describe it differently?' }], 'end_turn');
    }
    const dateMatch = patientText(messages).match(/\d{4}-\d{2}-\d{2}/);
    const date = dateMatch ? dateMatch[0] : DEFAULT_DATE;
    return reply([toolUse('get_open_slots', { doctorId: parsed[0].doctorId, date })], 'tool_use');
  }

  if (parsed && Array.isArray(parsed.slots)) {
    if (parsed.slots.length === 0) {
      return reply([{ type: 'text', text: 'No times on that day. Would you like another date?' }], 'end_turn');
    }
    return reply(
      [toolUse('propose_booking', {
        doctorId: doctorIdFromHistory(messages),
        startUtc: parsed.slots[0].startUtc,
        reason: 'stomach pain',
      })],
      'tool_use',
    );
  }

  if (parsed && parsed.ok) {
    return reply([{ type: 'text', text: 'I have a time for you below. Press Confirm booking to finish.' }], 'end_turn');
  }
  return reply([{ type: 'text', text: 'Sorry, that did not work. Could you try again?' }], 'end_turn');
}

// The chat endpoint streams, so the SDK expects Anthropic's server-sent events for a stream request.
// Each content block is sent whole: text as one text_delta, a tool call as one input_json_delta.
function toSse(msg) {
  const events = [
    ['message_start', { type: 'message_start', message: { ...msg, content: [], stop_reason: null, usage: { input_tokens: msg.usage.input_tokens, output_tokens: 0 } } }],
  ];
  msg.content.forEach((block, index) => {
    if (block.type === 'tool_use') {
      events.push(['content_block_start', { type: 'content_block_start', index, content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} } }]);
      events.push(['content_block_delta', { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } }]);
    } else {
      events.push(['content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } }]);
      events.push(['content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } }]);
    }
    events.push(['content_block_stop', { type: 'content_block_stop', index }]);
  });
  events.push(['message_delta', { type: 'message_delta', delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: { output_tokens: msg.usage.output_tokens } }]);
  events.push(['message_stop', { type: 'message_stop' }]);
  return events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('');
}

if (require.main === module) {
  http
    .createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        let body = {};
        try {
          body = JSON.parse(raw || '{}');
        } catch {
          // empty body
        }
        if (!req.url.startsWith('/v1/messages')) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'unknown route' }));
          return;
        }
        const out = decide(body);
        if (body.stream) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.end(toSse(out));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out));
      });
    })
    .listen(4555, () => console.log('fake anthropic on 4555'));
}

module.exports = { decide };
