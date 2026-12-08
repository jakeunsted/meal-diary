/**
 * PostHog feature flag keys shared by API, Nuxt, and Expo.
 * Add new keys here first, then create the matching flag in the PostHog UI.
 */
export const FEATURE_FLAGS = {
  /** Plumbing check — not used to gate product UI */
  featureFlagsEnabled: 'feature_flags_enabled',
  familyProfiles: 'family_profiles',
  allergenTags: 'allergen_tags',
  whosIn: 'whos_in',
  diaryDrag: 'diary_drag',
  mergeOnAdd: 'merge_on_add',
} as const;

export type FeatureFlagKey = (typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS];
