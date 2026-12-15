/** The one model the AI features use. */
export const AI_MODEL = 'claude-haiku-5-5';

/**
 * USD per million tokens, which is the same number as micro-USD per token.
 * Source: Anthropic pricing, checked 12 December 2026.
 */
export const AI_MODEL_PRICES: Record<string, { input: number; output: number }> = {
  // ponytail: prompts stay far under 100K tokens, so the long-context rate ($0.50 / $2.50) is ignored.
  // Cache reads are billed at the input rate (an over-estimate); we don't use prompt caching yet.
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

export const costUsdMicros = (
  model: string,
  usage: { input_tokens: number; output_tokens: number; cache_read_tokens?: number }
): number => {
  const price = AI_MODEL_PRICES[model];
  if (!price) {
    throw new Error(`No price for model ${model}`);
  }
  const inputTokens = usage.input_tokens + (usage.cache_read_tokens ?? 0);
  return Math.ceil(inputTokens * price.input + usage.output_tokens * price.output);
};
