export type {
  EntitlementFeature,
  SubscriptionPlan,
  SubscriptionStatus,
} from './entitlements.ts';

export { AI_FEATURES, isAiFeature } from './ai.ts';
export type { AiErrorCode, AiFeature } from './ai.ts';
export { FILL_WEEK_MIN_CANDIDATES, FILL_WEEK_SKIP_CODES } from './fillWeek.ts';
export type { FillWeekDraft, FillWeekEntry, FillWeekRequest, FillWeekSkip, FillWeekSkipCode } from './fillWeek.ts';
export {
  PHOTO_RECIPE_LONG_EDGE,
  PHOTO_RECIPE_MAX_BYTES,
  PHOTO_RECIPE_MEDIA_TYPES,
  SOCIAL_CAPTION_MAX_LENGTH,
  SOCIAL_RECIPE_GAPS,
  SOCIAL_RECIPE_WARNINGS,
  classifySharedText,
  isSocialHost,
  isSocialStoryUrl,
  socialRecipeGaps,
  trimEndChars,
} from './socialRecipeImport.ts';
export type {
  PhotoRecipeDraftRequest,
  PhotoRecipeErrorCode,
  PhotoRecipeMediaType,
  SocialRecipeDraft,
  SocialRecipeDraftIngredient,
  SocialRecipeDraftRequest,
  SocialRecipeErrorCode,
  SocialRecipeGap,
  SocialRecipeWarning,
} from './socialRecipeImport.ts';

export { FEATURE_FLAGS } from './featureFlags.ts';
export type { FeatureFlagKey } from './featureFlags.ts';

export { toLogAttributes } from './logAttributes.ts';

export {
  PASSWORD_REQUIREMENTS,
  evaluatePassword,
  isPasswordValid,
  isValidEmail,
} from './authValidation.ts';
export type {
  PasswordRequirement,
  PasswordRequirementId,
  PasswordRequirementResult,
} from './authValidation.ts';

export type {
  LegalPage,
  LegalSection,
  PrivacyPage,
  SupportFaq,
  SupportPage,
} from './legalContent.ts';

export {
  OPERATOR_NAME,
  SUPPORT_EMAIL,
  TRADING_NAME,
  privacyPage,
  supportPage,
  termsPage,
} from './legalContent.ts';

export {
  DEFAULT_SHOPPING_CATEGORY,
  SHOPPING_CATEGORIES,
  SHOPPING_CATEGORY_LABEL_KEYS,
  SHOPPING_LIST_TABS,
  applyCategoryFlatOrder,
  buildShoppingListReorderPayload,
  categorizeShoppingItemName,
  groupShoppingListItemsByCategory,
  isShoppingCategory,
  isShoppingListTab,
  mergeItemNames,
  mergeKey,
  moveShoppingListItemToCategory,
  moveShoppingListItemWithinCategory,
  normalizeShoppingItemName,
  parseQuantity,
  planShoppingListMerge,
  sortShoppingListItemsForDisplay,
} from './shoppingList/index.ts';

export type {
  MergeableShoppingItem,
  ParsedShoppingItemName,
  QuantityTerm,
  ShoppingCategory,
  ShoppingListItemLike,
  ShoppingListMergePlan,
  ShoppingListReorderChange,
  ShoppingListTab,
} from './shoppingList/index.ts';

export {
  AGE_BANDS,
  DEFAULT_PORTION_BY_AGE_BAND,
  DIETS,
  DIET_LABEL_KEYS,
  DIET_SATISFIED_BY,
  MAX_DISLIKES,
  MAX_DISLIKE_LENGTH,
  MAX_FAMILY_PROFILES,
  MAX_PORTION,
  MIN_PORTION,
  UK_ALLERGENS,
  UK_ALLERGEN_LABEL_KEYS,
  clashCounts,
  clashSignature,
  describeClashes,
  findClashes,
  isAgeBand,
  isDiet,
  isRecipeSafeForEveryone,
  isUkAllergen,
  mergeSuggestedAllergens,
  recipeTagsSavedProperties,
  resolveEaters,
  scaleQuantity,
  servingsNeeded,
  suggestAllergens,
  validateFamilyProfileInput,
  validateRecipeDietaryInput,
} from './dietary/index.ts';

export type {
  AgeBand,
  ClashRow,
  ClashTranslate,
  Diet,
  DietaryEater,
  DietaryRecipe,
  EaterClash,
  FamilyProfile,
  FamilyProfileErrorCode,
  FamilyProfileField,
  FamilyProfileFieldError,
  FamilyProfileValidationOptions,
  FamilyProfileValidationResult,
  FamilyProfileValues,
  RecipeDietaryFieldError,
  UkAllergen,
} from './dietary/index.ts';

export {
  DEFAULT_LEGACY_MEAL_KEYS,
  DEFAULT_MEAL_SLOT_NAMES,
  MAX_MEAL_SLOT_NAME_LENGTH,
  MAX_MEAL_SLOTS,
  MEAL_SLOT_QUICK_ADD_PRESETS,
  MIN_MEAL_SLOTS,
  diffMealSlots,
  getMealSlotNameError,
  isLegacyMealKey,
  isValidMealSlotCount,
  normalizeMealSlotName,
  validateMealSlotNames,
} from './mealSlots/index.ts';

export type {
  DiffMealSlotsOptions,
  LegacyMealKey,
  MealSlotInput,
  MealSlotLike,
  MealSlotNameError,
  MealSlotQuickAddPreset,
  MealSlotsDiff,
  MealSlotsValidationResult,
  RemovedSlotImpact,
} from './mealSlots/index.ts';

export {
  DEFAULT_RECIPE_CATEGORIES,
  MAX_RECIPE_CATEGORY_NAME_LENGTH,
  RECIPE_CATEGORY_STARTER_KEYS,
  countRecipesForCategoryTabs,
  getRecipeCategoryNameError,
  normalizeRecipeCategoryName,
  recipeCategoryNameError,
  recipeMatchesCategoryFilter,
} from './recipeCategories/index.ts';

export type {
  RecipeCategoryFilter,
  RecipeCategoryNameErrorCode,
  RecipeCategoryRef,
  RecipeCategoryStarterKey,
  RecipeCategoryTabCounts,
  RecipeForCategoryFilter,
} from './recipeCategories/index.ts';

export { OFFLINE_REQUEST_TIMEOUT_MS } from './network.ts';
export { resolveStaleFetch } from './staleFetch.ts';

export {
  mealDiarySlotValuesEqual,
  mealDiarySlotValuesMatch,
  normalizeMealDiaryDish,
  normalizeMealDiaryEaterIds,
  planMealDiaryMove,
  toggleMealDiaryEater,
} from './mealDiary/sync.ts';

export {
  mergeRecipePendingEdit,
  normalizeRecipeSyncValue,
  overlayRecipe,
  parseRecipeSyncValue,
  recipeSyncChangeLabel,
  recipeSyncValuesMatch,
  replaceById,
  toRecipeSyncValue,
} from './recipes/sync.ts';

export type {
  RecipeSyncIngredient,
  RecipeSyncStatus,
  RecipeSyncValue,
} from './recipes/sync.ts';

export type {
  MealDiaryResolveRequest,
  MealDiaryResolveSlot,
  MealDiarySlotValue,
  MealDiarySyncRequest,
  MealDiarySyncResult,
  MealDiarySyncSlot,
  MealDiarySlotRef,
  MealDiarySyncStatus,
} from './mealDiary/sync.ts';
