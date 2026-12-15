/** The three AI features. Also the entitlement feature names and the `ai_usage.feature` values. */
export const AI_FEATURES = ['fill_my_week', 'social_recipe_import', 'photo_recipe_import'] as const;

export type AiFeature = (typeof AI_FEATURES)[number];

/** Error codes the API returns from AI routes. Clients switch on these. */
export type AiErrorCode =
  | 'ai_unavailable'
  | 'ai_invalid_output'
  | 'ai_refused'
  | 'ai_consent_required';

export const isAiFeature = (value: unknown): value is AiFeature =>
  typeof value === 'string' && (AI_FEATURES as readonly string[]).includes(value);
