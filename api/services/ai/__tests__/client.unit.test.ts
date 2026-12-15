import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type Anthropic from '@anthropic-ai/sdk';

const trackEvent = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../../utils/posthog.ts', () => ({ trackEvent }));

import { AiUsage } from '../../../db/models/associations.ts';
import { AI_ANALYTICS_DISTINCT_ID, generateStructured, setAnthropicClient } from '../client.ts';
import { AiError } from '../errors.ts';

const schema = z.object({ title: z.string() });

const message = (text: string, stopReason: Anthropic.StopReason = 'end_turn') =>
  ({
    content: [{ type: 'text', text }],
    stop_reason: stopReason,
    usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0 },
  }) as unknown as Anthropic.Message;

const fakeClient = (...responses: Array<Anthropic.Message | Error>) => {
  const create = vi.fn();
  for (const response of responses) {
    if (response instanceof Error) {
      create.mockRejectedValueOnce(response);
    } else {
      create.mockResolvedValueOnce(response);
    }
  }
  setAnthropicClient({ messages: { create } } as unknown as Anthropic);
  return create;
};

const input = {
  feature: 'social_recipe_import' as const,
  plan: 'free' as const,
  system: 'Extract the recipe.',
  content: 'Secret family caption',
  schema,
  familyGroupId: 7,
  userId: 3,
};

const rejectionCode = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof AiError ? error.code : String(error);
  }
  return 'resolved';
};

describe('generateStructured', () => {
  let create: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    trackEvent.mockClear();
    create = vi.spyOn(AiUsage, "create").mockResolvedValue({} as never) as unknown as ReturnType<typeof vi.fn>;
  });

  it('returns the parsed output, records one ok row and sends no user id to the provider', async () => {
    const providerCreate = fakeClient(message('{"title":"Pie"}'));

    await expect(generateStructured(input)).resolves.toEqual({ title: 'Pie' });

    const request = providerCreate.mock.calls[0][0];
    expect(request.model).toBe('claude-haiku-5-5');
    expect(request.output_config).toMatchObject({ effort: 'low', format: { type: 'json_schema' } });
    expect(request).not.toHaveProperty('metadata');
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({
      family_group_id: 7,
      user_id: 3,
      feature: 'social_recipe_import',
      input_tokens: 1000,
      output_tokens: 200,
      cost_usd_micros: 200, // 1000 × 0.1 + 200 × 0.5
      outcome: 'ok',
    });
  });

  it('sends an anonymous $ai_generation event with counts and cost, never content', async () => {
    fakeClient(message('{"title":"Pie"}'));
    await generateStructured(input);

    expect(trackEvent).toHaveBeenCalledTimes(1);
    const [distinctId, event, props] = trackEvent.mock.calls[0];
    expect(distinctId).toBe(AI_ANALYTICS_DISTINCT_ID);
    expect(event).toBe('$ai_generation');
    expect(props).toMatchObject({
      $process_person_profile: false,
      $ai_model: 'claude-haiku-5-5',
      $ai_input_tokens: 1000,
      $ai_output_tokens: 200,
      $ai_total_cost_usd: 0.0002,
      $ai_is_error: false,
      feature: 'social_recipe_import',
      outcome: 'ok',
      environment: 'test',
    });
    expect(props).not.toHaveProperty('$ai_input');
    expect(props).not.toHaveProperty('$ai_output_choices');
    expect(JSON.stringify(props)).not.toContain('Secret family caption');
    expect(JSON.stringify(props)).not.toContain('Pie');
  });

  it('retries once on invalid output, recording both calls', async () => {
    fakeClient(message('not json'), message('{"title":"Pie"}'));

    await expect(generateStructured(input)).resolves.toEqual({ title: 'Pie' });
    expect(create.mock.calls.map((call: any[]) => call[0].outcome)).toEqual(['invalid_output', 'ok']);
  });

  it('throws ai_invalid_output after a second invalid output', async () => {
    fakeClient(message('{"wrong":1}'), message('{"wrong":2}'));

    expect(await rejectionCode(generateStructured(input))).toBe('ai_invalid_output');
    expect(create.mock.calls.map((call: any[]) => call[0].outcome)).toEqual(['invalid_output', 'invalid_output']);
  });

  it('throws ai_refused on a refusal without retrying', async () => {
    const providerCreate = fakeClient(message('', 'refusal'));

    expect(await rejectionCode(generateStructured(input))).toBe('ai_refused');
    expect(providerCreate).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].outcome).toBe('refused');
  });

  it('throws ai_unavailable when the provider call fails, without logging the request', async () => {
    fakeClient(new Error('boom: Secret family caption'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await rejectionCode(generateStructured(input))).toBe('ai_unavailable');
    expect(create).not.toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain('Secret family caption');
  });
});
