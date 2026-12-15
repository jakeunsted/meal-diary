import {
  User,
  FamilyGroup,
  MealDiary,
  DailyMeal,
  DailyMealEntry,
  ShoppingList,
  ShoppingListItem,
  Recipe,
  RecipeIngredient,
  RecipeCategory,
  FamilyMember,
  AiUsage,
} from '../db/models/associations.ts';
import { sortRecipeCategories } from './recipeCategories.service.ts';

export interface UserDataExport {
  exportedAt: string;
  user: Record<string, any>;
  familyGroup: Record<string, any> | null;
  /** All columns, including dietary_consent_at/_by as the record of consent. */
  familyProfiles: Record<string, any>[];
  recipeCategories: Record<string, any>[];
  recipes: Record<string, any>[];
  mealDiaries: Record<string, any>[];
  shoppingLists: Record<string, any>[];
  /** Smart feature usage records for the family group: counts and cost only, no content. */
  aiUsage: Record<string, any>[];
}

/**
 * Build a machine-readable export of everything linked to a user (GDPR
 * Art. 15 access / Art. 20 portability): their profile plus the data in the
 * family group they belong to. Credentials are never included — password_hash
 * is stripped and refresh tokens are not queried.
 */
export const exportUserData = async (userId: number): Promise<UserDataExport> => {
  const user = await User.findByPk(userId);
  if (!user) {
    throw new Error('User not found');
  }

  const userJson = user.toJSON() as Record<string, any>;
  delete userJson.password_hash;

  const familyGroupId = user.dataValues.family_group_id;

  let familyGroup: Record<string, any> | null = null;
  let familyProfiles: Record<string, any>[] = [];
  let recipeCategories: Record<string, any>[] = [];
  let recipes: Record<string, any>[] = [];
  let mealDiaries: Record<string, any>[] = [];
  let shoppingLists: Record<string, any>[] = [];
  let aiUsage: Record<string, any>[] = [];

  if (familyGroupId) {
    const group = await FamilyGroup.findByPk(familyGroupId);
    familyGroup = group ? (group.toJSON() as Record<string, any>) : null;

    const profileRows = await FamilyMember.findAll({
      where: { family_group_id: familyGroupId },
      order: [['id', 'ASC']],
    });
    familyProfiles = profileRows.map((profile) => profile.toJSON() as Record<string, any>);

    const categoryRows = await RecipeCategory.findAll({
      where: { family_group_id: familyGroupId },
    });
    recipeCategories = sortRecipeCategories(
      categoryRows.map((category) => category.toJSON() as Record<string, any>)
    );

    const recipeRows = await Recipe.findAll({
      where: { family_group_id: familyGroupId },
      include: [
        { model: RecipeIngredient, as: 'ingredients' },
        {
          model: RecipeCategory,
          as: 'categories',
          through: { attributes: [] },
        },
      ],
      order: [['name', 'ASC']],
    });
    recipes = recipeRows.map((recipe) => {
      const json = recipe.toJSON() as Record<string, any>;
      const categories = Array.isArray(json.categories) ? json.categories : [];
      json.categories = sortRecipeCategories(
        categories.map((category: Record<string, any>) => {
          const rest = { ...category };
          delete rest.RecipeCategoryAssignment;
          delete rest.recipe_category_assignments;
          return rest;
        })
      );
      return json;
    });

    const mealDiaryRows = await MealDiary.findAll({
      where: { family_group_id: familyGroupId },
      include: [{ model: DailyMeal, include: [{ model: DailyMealEntry, as: 'entries' }] }],
      order: [['week_start_date', 'ASC']],
    });
    mealDiaries = mealDiaryRows.map((d) => d.toJSON() as Record<string, any>);

    const shoppingListRows = await ShoppingList.findAll({
      where: { family_group_id: familyGroupId },
      include: [{ model: ShoppingListItem, as: 'items' }],
    });
    shoppingLists = shoppingListRows.map((s) => s.toJSON() as Record<string, any>);

    const aiUsageRows = await AiUsage.findAll({
      where: { family_group_id: familyGroupId },
      order: [['created_at', 'ASC']],
    });
    aiUsage = aiUsageRows.map((row) => row.toJSON() as Record<string, any>);
  }

  return {
    exportedAt: new Date().toISOString(),
    user: userJson,
    familyGroup,
    familyProfiles,
    recipeCategories,
    recipes,
    mealDiaries,
    shoppingLists,
    aiUsage,
  };
};
