import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { AiFeature, SubscriptionPlan } from '@meal-diary/shared';
import type { z } from 'zod/v4';
import { AI_MODEL, costUsdMicros } from '../../constants/aiPricing.ts';
import type { AiUsageOutcome } from '../../db/models/AiUsage.model.ts';
import { trackEvent } from '../../utils/posthog.ts';
import { AiError } from './errors.ts';
import { recordUsage } from './usage.service.ts';

/** PostHog distinct id for AI usage events. Never a user or family id, so no analytics consent is needed. */
export const AI_ANALYTICS_DISTINCT_ID = 'meal-diary-api';

let client: Anthropic | null = null;

/** Test hook. */
export const setAnthropicClient = (next: Anthropic | null): void => {
  client = next;
};

const getClient = (): Anthropic => {
  if (client) {
    return client;
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new AiError('ai_unavailable');
  }
  client = new Anthropic({ timeout: 30_000, maxRetries: 2 });
  return client;
};

export interface GenerateStructuredInput<T extends z.ZodType> {
  feature: AiFeature;
  plan: SubscriptionPlan;
  system: string;
  content: Anthropic.MessageParam['content'];
  schema: T;
  familyGroupId: number;
  userId: number;
  maxTokens?: number;
}

const textOf = (message: Anthropic.Message): string =>
  message.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');

const parseOutput = <T extends z.ZodType>(schema: T, text: string): z.infer<T> | null => {
  try {
    const result = schema.safeParse(JSON.parse(text));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
};

/** Usage event for PostHog's LLM analytics. Counts and cost only: no `$ai_input` or `$ai_output_choices`. */
const trackGeneration = (props: {
  feature: AiFeature;
  plan: SubscriptionPlan;
  outcome: AiUsageOutcome;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  latencyMs: number;
}): void => {
  trackEvent(AI_ANALYTICS_DISTINCT_ID, '$ai_generation', {
    $process_person_profile: false,
    $ai_provider: 'anthropic',
    $ai_model: AI_MODEL,
    $ai_input_tokens: props.inputTokens,
    $ai_output_tokens: props.outputTokens,
    $ai_total_cost_usd: props.costMicros / 1_000_000,
    $ai_latency: props.latencyMs / 1000,
    $ai_is_error: props.outcome !== 'ok',
    feature: props.feature,
    plan: props.plan,
    outcome: props.outcome,
    environment: process.env.NODE_ENV,
  }).catch(() => {
    /* best-effort */
  });
};

/**
 * The only way the API calls the AI provider. Sends one request (one retry on invalid output),
 * writes a usage row per call, and sends a PostHog usage event. Never logs prompt or output content,
 * and sends no user id to the provider.
 *
 * Throws AiError: ai_refused (422), ai_invalid_output (502) or ai_unavailable (503).
 */
export const generateStructured = async <T extends z.ZodType>(
  input: GenerateStructuredInput<T>
): Promise<z.infer<T>> => {
  const anthropic = getClient();
  // Only the JSON schema goes to the API; we parse the output ourselves so a bad output still records its usage.
  const { type, schema: jsonSchema } = zodOutputFormat(input.schema);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const startedAt = Date.now();
    let message: Anthropic.Message;
    try {
      message = await anthropic.messages.create({
        model: AI_MODEL,
        max_tokens: input.maxTokens ?? 4096,
        system: input.system,
        messages: [{ role: 'user', content: input.content }],
        output_config: { effort: 'low', format: { type, schema: jsonSchema } },
      });
    } catch (error) {
      const status = error instanceof Anthropic.APIError ? error.status : undefined;
      // Status and class only: provider error bodies can echo the request.
      console.error(`AI request failed (${input.feature}): ${error instanceof Error ? error.name : 'unknown'} ${status ?? ''}`);
      trackGeneration({
        feature: input.feature,
        plan: input.plan,
        outcome: 'error',
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
      });
      throw new AiError('ai_unavailable');
    }

    const usage = {
      input_tokens: message.usage.input_tokens,
      output_tokens: message.usage.output_tokens,
      cache_read_tokens: message.usage.cache_read_input_tokens ?? 0,
    };
    const cost = costUsdMicros(AI_MODEL, usage);
    const parsed = message.stop_reason === 'refusal' ? null : parseOutput(input.schema, textOf(message));
    const outcome: AiUsageOutcome =
      message.stop_reason === 'refusal' ? 'refused' : parsed === null ? 'invalid_output' : 'ok';

    await recordUsage({
      family_group_id: input.familyGroupId,
      user_id: input.userId,
      feature: input.feature,
      model: AI_MODEL,
      ...usage,
      cost_usd_micros: cost,
      outcome,
    });
    trackGeneration({
      feature: input.feature,
      plan: input.plan,
      outcome,
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      costMicros: cost,
      latencyMs: Date.now() - startedAt,
    });

    if (outcome === 'refused') {
      throw new AiError('ai_refused');
    }
    if (outcome === 'ok') {
      return parsed as z.infer<T>;
    }
  }

  throw new AiError('ai_invalid_output');
};
