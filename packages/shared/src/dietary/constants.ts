export const UK_ALLERGENS = [
  'celery',
  'cereals_containing_gluten',
  'crustaceans',
  'eggs',
  'fish',
  'lupin',
  'milk',
  'molluscs',
  'mustard',
  'tree_nuts',
  'peanuts',
  'sesame',
  'soya',
  'sulphites',
] as const;
export type UkAllergen = (typeof UK_ALLERGENS)[number];

export const DIETS = [
  'vegetarian',
  'vegan',
  'pescatarian',
  'gluten_free',
  'dairy_free',
  'halal',
  'kosher',
] as const;
export type Diet = (typeof DIETS)[number];

export const AGE_BANDS = ['adult', 'teen', 'child', 'toddler'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

export const DEFAULT_PORTION_BY_AGE_BAND: Record<AgeBand, number> = {
  adult: 1,
  teen: 1,
  child: 0.5,
  toddler: 0.25,
};
export const MIN_PORTION = 0.25;
export const MAX_PORTION = 2;
export const MAX_DISLIKES = 20;
export const MAX_DISLIKE_LENGTH = 32;
export const MAX_FAMILY_PROFILES = 12;

/** i18n key suffixes (apps supply translations), same pattern as SHOPPING_CATEGORY_LABEL_KEYS. */
export const UK_ALLERGEN_LABEL_KEYS: Record<UkAllergen, string> = {
  celery: 'celery',
  cereals_containing_gluten: 'cerealsContainingGluten',
  crustaceans: 'crustaceans',
  eggs: 'eggs',
  fish: 'fish',
  lupin: 'lupin',
  milk: 'milk',
  molluscs: 'molluscs',
  mustard: 'mustard',
  tree_nuts: 'treeNuts',
  peanuts: 'peanuts',
  sesame: 'sesame',
  soya: 'soya',
  sulphites: 'sulphites',
};

export const DIET_LABEL_KEYS: Record<Diet, string> = {
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  pescatarian: 'pescatarian',
  gluten_free: 'glutenFree',
  dairy_free: 'dairyFree',
  halal: 'halal',
  kosher: 'kosher',
};

/** Recipe diet tags that satisfy an eater's diet. Explicit tags only — no inference from allergens. */
export const DIET_SATISFIED_BY: Record<Diet, readonly Diet[]> = {
  vegetarian: ['vegetarian', 'vegan'],
  vegan: ['vegan'],
  pescatarian: ['pescatarian', 'vegetarian', 'vegan'],
  gluten_free: ['gluten_free'],
  dairy_free: ['dairy_free', 'vegan'],
  halal: ['halal'],
  kosher: ['kosher'],
};

export function isUkAllergen(value: unknown): value is UkAllergen {
  return (UK_ALLERGENS as readonly unknown[]).includes(value);
}

export function isDiet(value: unknown): value is Diet {
  return (DIETS as readonly unknown[]).includes(value);
}

export function isAgeBand(value: unknown): value is AgeBand {
  return (AGE_BANDS as readonly unknown[]).includes(value);
}
