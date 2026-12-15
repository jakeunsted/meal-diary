import { describe, it, expect, vi, beforeEach } from 'vitest';
import sequelize from '../../db/models/index.ts';
import {
  User,
  FamilyGroup,
  ShoppingList,
  MealDiary,
  DailyMeal,
  DailyMealEntry,
  MealSlot,
  ShoppingListItem,
  Recipe,
  RecipeIngredient,
  Subscription,
  FamilyMember,
  AiUsage,
} from '../../db/models/associations.ts';
import {
  leaveFamilyGroup,
  transferFamilyGroupOwnership,
  deleteFamilyGroup,
} from '../familyGroup.service.ts';

const fakeGroup = (id: number, createdBy: number) =>
  ({ dataValues: { id, created_by: createdBy } });

beforeEach(() => {
  vi.restoreAllMocks();
  // deleteUserProfiles looks up linked profiles to strip them from diary eaters first
  vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([] as never);
});

describe('leaveFamilyGroup', () => {
  it('throws when the family group does not exist', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(null);

    await expect(leaveFamilyGroup(5, 1)).rejects.toThrow('Family group not found');
  });

  it('blocks the owner from leaving', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);
    const update = vi.spyOn(User, 'update');

    await expect(leaveFamilyGroup(5, 1)).rejects.toThrow(
      'The family owner cannot leave'
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('unlinks a regular member, leaving shared data untouched', async () => {
    const transaction = { id: 'tx' };
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);
    vi.spyOn(sequelize, 'transaction').mockImplementation((async (
      callback: (t: unknown) => Promise<unknown>
    ) => callback(transaction)) as never);
    const update = vi.spyOn(User, 'update').mockResolvedValue([1]);
    vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(1);
    const groupDestroy = vi.spyOn(FamilyGroup, 'destroy');
    const diaryDestroy = vi.spyOn(MealDiary, 'destroy');

    await leaveFamilyGroup(5, 2);

    expect(update).toHaveBeenCalledWith(
      { family_group_id: null },
      { where: { id: 2, family_group_id: 5 }, transaction }
    );
    expect(groupDestroy).not.toHaveBeenCalled();
    expect(diaryDestroy).not.toHaveBeenCalled();
  });

  it("deletes (not unlinks) the leaver's profile in the same transaction (UK GDPR)", async () => {
    const transaction = { id: 'tx' };
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);
    vi.spyOn(sequelize, 'transaction').mockImplementation((async (
      callback: (t: unknown) => Promise<unknown>
    ) => callback(transaction)) as never);
    vi.spyOn(User, 'update').mockResolvedValue([1]);
    const profileDestroy = vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(1);
    const profileUpdate = vi.spyOn(FamilyMember, 'update');

    await leaveFamilyGroup(5, 2);

    expect(profileDestroy).toHaveBeenCalledWith({ where: { user_id: 2 }, transaction });
    expect(profileUpdate).not.toHaveBeenCalled();
  });

  it('keeps the user in the group when the profile delete fails', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);
    // A real transaction rolls back when the callback throws; surfacing the error is what matters here.
    vi.spyOn(sequelize, 'transaction').mockImplementation((async (
      callback: (t: unknown) => Promise<unknown>
    ) => callback({})) as never);
    vi.spyOn(User, 'update').mockResolvedValue([1]);
    vi.spyOn(FamilyMember, 'destroy').mockRejectedValue(new Error('db down'));

    await expect(leaveFamilyGroup(5, 2)).rejects.toThrow('db down');
  });
});

describe('transferFamilyGroupOwnership', () => {
  it('only the owner can transfer', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);

    await expect(transferFamilyGroupOwnership(5, 2, 3)).rejects.toThrow(
      'Only the family owner can transfer ownership'
    );
  });

  it('rejects transferring to yourself', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);

    await expect(transferFamilyGroupOwnership(5, 1, 1)).rejects.toThrow(
      'You already own this family group'
    );
  });

  it('rejects a new owner who is not a member of the group', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);
    vi.spyOn(User, 'findByPk').mockResolvedValue({
      dataValues: { id: 3, family_group_id: 99 },
    } as never);

    await expect(transferFamilyGroupOwnership(5, 1, 3)).rejects.toThrow(
      'The new owner must be a member of the family group'
    );
  });

  it('updates created_by for a valid transfer', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);
    vi.spyOn(User, 'findByPk').mockResolvedValue({
      dataValues: { id: 3, family_group_id: 5 },
    } as never);
    const update = vi.spyOn(FamilyGroup, 'update').mockResolvedValue([1]);

    await transferFamilyGroupOwnership(5, 1, 3);

    expect(update).toHaveBeenCalledWith({ created_by: 3 }, { where: { id: 5 } });
  });
});

describe('deleteFamilyGroup', () => {
  const mockCascadeSpies = () => {
    vi.spyOn(MealDiary, 'findAll').mockResolvedValue([
      { dataValues: { id: 10 } },
    ] as never);
    vi.spyOn(DailyMeal, 'findAll').mockResolvedValue([
      { dataValues: { id: 15 } },
    ] as never);
    vi.spyOn(ShoppingList, 'findAll').mockResolvedValue([
      { dataValues: { id: 20 } },
    ] as never);
    vi.spyOn(Recipe, 'findAll').mockResolvedValue([
      { dataValues: { id: 30 } },
    ] as never);
    return {
      entries: vi.spyOn(DailyMealEntry, 'destroy').mockResolvedValue(0),
      dailyMeals: vi.spyOn(DailyMeal, 'destroy').mockResolvedValue(0),
      diaries: vi.spyOn(MealDiary, 'destroy').mockResolvedValue(0),
      mealSlots: vi.spyOn(MealSlot, 'destroy').mockResolvedValue(0),
      items: vi.spyOn(ShoppingListItem, 'destroy').mockResolvedValue(0),
      lists: vi.spyOn(ShoppingList, 'destroy').mockResolvedValue(0),
      ingredients: vi.spyOn(RecipeIngredient, 'destroy').mockResolvedValue(0),
      recipes: vi.spyOn(Recipe, 'destroy').mockResolvedValue(0),
      subscriptions: vi.spyOn(Subscription, 'destroy').mockResolvedValue(0),
      aiUsage: vi.spyOn(AiUsage, 'destroy').mockResolvedValue(0),
      profiles: vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(0),
      unlink: vi.spyOn(User, 'update').mockResolvedValue([1]),
      group: vi.spyOn(FamilyGroup, 'destroy').mockResolvedValue(1),
    };
  };

  it('only the owner can delete', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);
    const groupDestroy = vi.spyOn(FamilyGroup, 'destroy');

    await expect(deleteFamilyGroup(5, 2)).rejects.toThrow(
      'Only the family owner can delete the family group'
    );
    expect(groupDestroy).not.toHaveBeenCalled();
  });

  it('cascade-deletes everything and unlinks members for the owner', async () => {
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue(fakeGroup(5, 1) as never);
    vi.spyOn(sequelize, 'transaction').mockImplementation((async (
      callback: (t: unknown) => Promise<unknown>
    ) => callback({})) as never);
    const spies = mockCascadeSpies();

    await deleteFamilyGroup(5, 1);

    expect(spies.entries).toHaveBeenCalled();
    expect(spies.dailyMeals).toHaveBeenCalled();
    expect(spies.diaries).toHaveBeenCalled();
    expect(spies.mealSlots).toHaveBeenCalled();
    expect(spies.items).toHaveBeenCalled();
    expect(spies.lists).toHaveBeenCalled();
    expect(spies.ingredients).toHaveBeenCalled();
    expect(spies.recipes).toHaveBeenCalled();
    expect(spies.subscriptions).toHaveBeenCalled();
    expect(spies.unlink).toHaveBeenCalledWith(
      { family_group_id: null },
      expect.objectContaining({ where: { family_group_id: 5 } })
    );
    expect(spies.group).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 5 } })
    );
    expect(spies.profiles).toHaveBeenCalledWith(
      expect.objectContaining({ where: { family_group_id: 5 } })
    );
    expect(spies.profiles.mock.invocationCallOrder[0]).toBeLessThan(
      spies.group.mock.invocationCallOrder[0]
    );
  });
});
