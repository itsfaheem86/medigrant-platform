import type Anthropic from '@anthropic-ai/sdk';

// Runs the model until it stops asking for tools. Kept free of Nest imports so it can be tested with a fake model.
// Returns the final text, or null if the turn limit runs out.
export async function runToolLoop(options: {
  create: (messages: Anthropic.MessageParam[]) => Promise<Anthropic.Message>;
  runTool: (name: string, input: unknown) => Promise<unknown>;
  messages: Anthropic.MessageParam[];
  maxTurns?: number;
}): Promise<string | null> {
  const messages = [...options.messages];

  for (let turn = 0; turn < (options.maxTurns ?? 6); turn++) {
    const response = await options.create(messages);

    if (response.stop_reason !== 'tool_use') {
      return response.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('\n')
        .trim();
    }

    messages.push({ role: 'assistant', content: response.content });

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type === 'tool_use') {
        const result = await options.runTool(block.name, block.input);
        results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) });
      }
    }
    messages.push({ role: 'user', content: results });
  }

  return null;
}
