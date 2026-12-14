/** Social caption import: one Instagram or TikTok post or a pasted caption becomes a draft recipe. */

export const SOCIAL_CAPTION_MAX_LENGTH = 8000;

export const SOCIAL_RECIPE_GAPS = ['name', 'ingredients', 'instructions', 'portions'] as const;
export type SocialRecipeGap = (typeof SOCIAL_RECIPE_GAPS)[number];

export const SOCIAL_RECIPE_WARNINGS = [
  'multiple_recipes',
  'not_a_recipe',
  'followed_recipe_url',
  'recipe_site_parse_failed',
] as const;
export type SocialRecipeWarning = (typeof SOCIAL_RECIPE_WARNINGS)[number];

/** 422 codes from the draft route (AI errors use AiErrorCode). */
export type SocialRecipeErrorCode =
  | 'not_a_social_post'
  | 'social_post_unavailable'
  | 'social_caption_missing'
  | 'social_caption_too_long';

export interface SocialRecipeDraftRequest {
  family_group_id: number;
  url?: string;
  caption?: string;
}

export interface SocialRecipeDraftIngredient {
  name: string;
  quantity: number | null;
  unit: string | null;
}

export interface SocialRecipeDraft {
  name: string | null;
  description: string | null;
  instructions: string | null;
  portions: number | null;
  ingredients: SocialRecipeDraftIngredient[];
  source_url: string | null;
  missing: SocialRecipeGap[];
  warnings: SocialRecipeWarning[];
}

const SOCIAL_HOSTS = ['instagram.com', 'tiktok.com'];

const parseUrl = (value: string): URL | null => {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
};

/** Drops any of `chars` from the end. A loop, not a regex, so long runs stay linear. */
export const trimEndChars = (value: string, chars: string): string => {
  let end = value.length;
  while (end > 0 && chars.includes(value[end - 1])) end -= 1;
  return value.slice(0, end);
};

const hostOf = (url: URL) => trimEndChars(url.hostname.toLowerCase(), '.');

/** instagram.com, tiktok.com and their subdomains (www, m, vm, vt). */
export const isSocialHost = (value: string | URL): boolean => {
  const url = typeof value === 'string' ? parseUrl(value) : value;
  if (!url) return false;
  const host = hostOf(url);
  return SOCIAL_HOSTS.some((social) => host === social || host.endsWith(`.${social}`));
};

/** Stories expire and need a login, so they can't be read. */
export const isSocialStoryUrl = (value: string | URL): boolean => {
  const url = typeof value === 'string' ? parseUrl(value) : value;
  return !!url && isSocialHost(url) && /^\/stories(\/|$)/i.test(url.pathname);
};

/** Shared or pasted text: a lone social post link is sent as `url`, anything else as `caption`. */
export const classifySharedText = (text: string): { url: string } | { caption: string } | null => {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!/\s/.test(trimmed) && isSocialHost(trimmed)) return { url: trimmed };
  return { caption: trimmed };
};

/** The fields a draft still lacks. */
export const socialRecipeGaps = (draft: {
  name: string | null;
  instructions: string | null;
  portions: number | null;
  ingredients: unknown[];
}): SocialRecipeGap[] =>
  SOCIAL_RECIPE_GAPS.filter((gap) =>
    gap === 'ingredients' ? draft.ingredients.length === 0 : !draft[gap]
  );

/** Photo import: one photo of a recipe page becomes a draft in the same shape as a social draft. */
export const PHOTO_RECIPE_MAX_BYTES = 8 * 1024 * 1024;
/** Clients downsize to this long edge before upload (the model sees no more detail above it). */
export const PHOTO_RECIPE_LONG_EDGE = 1568;
/** HEIC is converted to JPEG on the device while downsizing. */
export const PHOTO_RECIPE_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type PhotoRecipeMediaType = (typeof PHOTO_RECIPE_MEDIA_TYPES)[number];

export type PhotoRecipeErrorCode = 'photo_invalid' | 'photo_too_large';

export interface PhotoRecipeDraftRequest {
  family_group_id: number;
  /** Base64 image bytes, no data: prefix. */
  image: string;
  media_type: PhotoRecipeMediaType;
}
