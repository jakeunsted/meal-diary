import type { AiFeature } from '@meal-diary/shared';

export const TRIAL_DAYS = 7;

export const PAYMENT_FAILED_BANNER_DAYS = 3;

export interface PlanLimits {
  maxFamilyMembers: number;
  maxRecipes: number;
  maxWeeksAhead: number;
  canEditPastWeeks: boolean;
  canAddRecipeToShoppingList: boolean;
  canCustomizeMealSlots: boolean;
  canUseCustomRecipeCategories: boolean;
  /** Successful AI requests per family per calendar month (UTC). */
  aiMonthlyQuota: Record<AiFeature, number>;
}

export const PLANS = {
  free: {
    maxFamilyMembers: 4,
    maxRecipes: Number.POSITIVE_INFINITY,
    maxWeeksAhead: 1,
    canEditPastWeeks: false,
    canAddRecipeToShoppingList: true,
    canCustomizeMealSlots: false,
    canUseCustomRecipeCategories: false,
    aiMonthlyQuota: { fill_my_week: 1, social_recipe_import: 3, photo_recipe_import: 3 },
  },
  premium: {
    maxFamilyMembers: 8,
    maxRecipes: Number.POSITIVE_INFINITY,
    maxWeeksAhead: Number.POSITIVE_INFINITY,
    canEditPastWeeks: true,
    canAddRecipeToShoppingList: true,
    canCustomizeMealSlots: true,
    canUseCustomRecipeCategories: true,
    aiMonthlyQuota: { fill_my_week: 12, social_recipe_import: 40, photo_recipe_import: 20 },
  },
} as const satisfies Record<'free' | 'premium', PlanLimits>;
