import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  User,
  FamilyGroup,
  MealDiary,
  DailyMeal,
  DailyMealEntry,
  ShoppingList,
  Recipe,
  RecipeCategory,
  FamilyMember,
  AiUsage,
} from '../../db/models/associations.ts';
import { exportUserData } from '../dataExport.service.ts';

const userRow = (overrides: Record<string, unknown> = {}) => ({
  dataValues: { id: 1, family_group_id: 7, ...overrides },
  toJSON() {
    return {
      id: 1,
      username: 'jake',
      email: 'jake@example.com',
      password_hash: 'super-secret-hash',
      family_group_id: 7,
      ...overrides,
    };
  },
});

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(AiUsage, 'findAll').mockResolvedValue([] as never);
});

describe('exportUserData', () => {
  it('throws when the user does not exist', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValue(null);
    await expect(exportUserData(1)).rejects.toThrow('User not found');
  });

  it('returns all top-level keys and never includes password_hash', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValue(userRow() as never);
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue({
      toJSON: () => ({ id: 7, name: 'Reeves Mead' }),
    } as never);
    vi.spyOn(RecipeCategory, 'findAll').mockResolvedValue([
      { toJSON: () => ({ id: 9, family_group_id: 7, name: 'Slow cooker', is_default: false, default_key: null }) },
      { toJSON: () => ({ id: 11, family_group_id: 7, name: 'Batch cook', is_default: false, default_key: null }) },
      { toJSON: () => ({ id: 3, family_group_id: 7, name: 'Dinner', is_default: true, default_key: 'dinner' }) },
    ] as never);
    const recipeFindAll = vi.spyOn(Recipe, 'findAll').mockResolvedValue([
      {
        toJSON: () => ({
          id: 1,
          name: 'Soup',
          allergens: ['milk'],
          diets: ['vegetarian'],
          dietary_reviewed_at: '2026-12-05T10:00:00.000Z',
          categories: [
            { id: 9, name: 'Slow cooker', is_default: false, default_key: null },
            { id: 3, name: 'Dinner', is_default: true, default_key: 'dinner' },
          ],
        }),
      },
    ] as never);
    const mealDiaryFind = vi.spyOn(MealDiary, 'findAll').mockResolvedValue([
      {
        toJSON: () => ({
          id: 1,
          week_start_date: '2026-06-08',
          DailyMeals: [
            { id: 2, day_of_week: 3, entries: [{ id: 5, meal_slot_id: 9, dish: 'Lasagne', eater_ids: [4, 6] }] },
          ],
        }),
      },
    ] as never);
    vi.spyOn(ShoppingList, 'findAll').mockResolvedValue([
      { toJSON: () => ({ id: 1, family_group_id: 7 }) },
    ] as never);
    const consentAt = new Date('2026-12-01T09:00:00.000Z');
    const profileFind = vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([
      {
        toJSON: () => ({
          id: 4,
          family_group_id: 7,
          user_id: null,
          display_name: 'Ava',
          allergens: ['milk'],
          dietary_consent_at: consentAt,
          dietary_consent_by: 1,
        }),
      },
    ] as never);

    const result = await exportUserData(1);

    expect(Object.keys(result).sort()).toEqual(
      ['aiUsage', 'exportedAt', 'familyGroup', 'familyProfiles', 'mealDiaries', 'recipeCategories', 'recipes', 'shoppingLists', 'user'].sort()
    );
    expect(result.exportedAt).toEqual(expect.any(String));
    expect(result.user).not.toHaveProperty('password_hash');
    expect(result.user.email).toBe('jake@example.com');
    expect(result.familyGroup).toMatchObject({ name: 'Reeves Mead' });
    expect(result.recipeCategories).toEqual([
      { id: 3, family_group_id: 7, name: 'Dinner', is_default: true, default_key: 'dinner' },
      { id: 11, family_group_id: 7, name: 'Batch cook', is_default: false, default_key: null },
      { id: 9, family_group_id: 7, name: 'Slow cooker', is_default: false, default_key: null },
    ]);
    expect(result.recipes).toHaveLength(1);
    // Whole rows are exported, so the allergen and diet columns come along with no attribute list.
    expect(recipeFindAll.mock.calls[0][0]).not.toHaveProperty('attributes');
    expect(result.recipes[0]).toMatchObject({
      allergens: ['milk'],
      diets: ['vegetarian'],
      dietary_reviewed_at: '2026-12-05T10:00:00.000Z',
    });
    expect(result.recipes[0].categories).toEqual([
      { id: 3, name: 'Dinner', is_default: true, default_key: 'dinner' },
      { id: 9, name: 'Slow cooker', is_default: false, default_key: null },
    ]);
    expect(result.mealDiaries).toHaveLength(1);
    expect(mealDiaryFind).toHaveBeenCalledWith(
      expect.objectContaining({
        include: [{ model: DailyMeal, include: [{ model: DailyMealEntry, as: 'entries' }] }],
      })
    );
    expect(result.mealDiaries[0].DailyMeals[0].entries).toEqual([
      { id: 5, meal_slot_id: 9, dish: 'Lasagne', eater_ids: [4, 6] },
    ]);
    expect(result.shoppingLists).toHaveLength(1);
    expect(profileFind).toHaveBeenCalledWith({
      where: { family_group_id: 7 },
      order: [['id', 'ASC']],
    });
    // Both consent columns are exported as the record that consent was given
    expect(result.familyProfiles).toEqual([
      expect.objectContaining({
        id: 4,
        display_name: 'Ava',
        dietary_consent_at: consentAt,
        dietary_consent_by: 1,
      }),
    ]);
  });

  it('returns empty collections and null family for a user with no family group', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValue(
      userRow({ family_group_id: null }) as never
    );
    const familyFind = vi.spyOn(FamilyGroup, 'findByPk');
    const recipeFind = vi.spyOn(Recipe, 'findAll');

    const result = await exportUserData(1);

    expect(result.familyGroup).toBeNull();
    expect(result.familyProfiles).toEqual([]);
    expect(result.recipeCategories).toEqual([]);
    expect(result.recipes).toEqual([]);
    expect(result.mealDiaries).toEqual([]);
    expect(result.shoppingLists).toEqual([]);
    // No family group → no family-scoped queries at all
    expect(familyFind).not.toHaveBeenCalled();
    expect(recipeFind).not.toHaveBeenCalled();
    expect(result.user).not.toHaveProperty('password_hash');
  });
});
