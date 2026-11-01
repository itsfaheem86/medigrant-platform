import type Anthropic from '@anthropic-ai/sdk';
import { runToolLoop } from './tool-loop';

const text = (value: string) => ({ type: 'text', text: value, citations: null });
const toolUse = (input: object) => ({ type: 'tool_use', id: 'tu_1', name: 'find_doctors', input });
const reply = (content: object[], stopReason: string) =>
  ({ content, stop_reason: stopReason }) as unknown as Anthropic.Message;

describe('runToolLoop', () => {
  it('runs the tool the model asked for, then returns the final answer', async () => {
    const create = jest
      .fn()
      .mockResolvedValueOnce(reply([toolUse({ specialty: 'Cardiology' })], 'tool_use'))
      .mockResolvedValueOnce(reply([text('Dr. Omar Khan has openings.')], 'end_turn'));
    const runTool = jest.fn().mockResolvedValue({ doctors: 1 });

    const answer = await runToolLoop({ create, runTool, messages: [{ role: 'user', content: 'chest pain check' }] });

    expect(answer).toBe('Dr. Omar Khan has openings.');
    expect(runTool).toHaveBeenCalledWith('find_doctors', { specialty: 'Cardiology' });

    // The second call must carry the tool result back, linked by id.
    const secondCallMessages = create.mock.calls[1][0] as Anthropic.MessageParam[];
    const toolResult = secondCallMessages.at(-1)!.content as Anthropic.ToolResultBlockParam[];
    expect(toolResult[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'tu_1' });
  });

  it('returns the text directly when no tool is needed', async () => {
    const create = jest.fn().mockResolvedValueOnce(reply([text('Which specialty do you need?')], 'end_turn'));
    const runTool = jest.fn();

    const answer = await runToolLoop({ create, runTool, messages: [{ role: 'user', content: 'hi' }] });

    expect(answer).toBe('Which specialty do you need?');
    expect(runTool).not.toHaveBeenCalled();
  });

  it('stops and returns null when the model keeps asking for tools', async () => {
    const create = jest.fn().mockResolvedValue(reply([toolUse({})], 'tool_use'));
    const runTool = jest.fn().mockResolvedValue({});

    const answer = await runToolLoop({
      create,
      runTool,
      messages: [{ role: 'user', content: 'loop' }],
      maxTurns: 2,
    });

    expect(answer).toBeNull();
    expect(create).toHaveBeenCalledTimes(2);
  });
});
