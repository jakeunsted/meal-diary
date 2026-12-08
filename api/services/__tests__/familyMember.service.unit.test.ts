import { describe, it, expect, vi, beforeEach } from 'vitest';
import sequelize from '../../db/models/index.ts';
import { FamilyGroup, FamilyMember, User } from '../../db/models/associations.ts';
import * as EntitlementsService from '../entitlements.service.ts';
import {
  FamilyProfileDietarySelfOnlyError,
  FamilyProfileLimitError,
  FamilyProfileLinkedError,
  FamilyProfileValidationError,
  backfillFamilyProfiles,
  createFamilyProfile,
  defaultProfileName,
  deleteFamilyProfile,
  deleteUserProfiles,
  ensureAccountProfile,
  updateFamilyProfile,
} from '../familyMember.service.ts';

const transaction = { id: 'tx' };

const profileRow = (overrides: Record<string, unknown> = {}) => {
  const dataValues: Record<string, unknown> = {
    id: 3,
    family_group_id: 7,
    user_id: null,
    display_name: 'Ava',
    age_band: 'child',
    portion: 0.5,
    allergens: [],
    diets: [],
    dislikes: [],
    dietary_consent_at: null,
    dietary_consent_by: 9,
    created_at: new Date('2026-12-04T10:00:00.000Z'),
    updated_at: new Date('2026-12-04T10:00:00.000Z'),
    ...overrides,
  };
  return {
    dataValues,
    update: vi.fn(async (values: Record<string, unknown>) => Object.assign(dataValues, values)),
  };
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(sequelize, 'transaction').mockImplementation((async (
    callback: (t: unknown) => Promise<unknown>
  ) => callback(transaction)) as never);
  vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue({ dataValues: { id: 7 } } as never);
});

describe('defaultProfileName', () => {
  it('falls back from first_name to username to Member', () => {
    expect(defaultProfileName({ first_name: '  Jake ', username: 'jake' })).toBe('Jake');
    expect(defaultProfileName({ first_name: '🍕', username: 'jake' })).toBe('jake');
    expect(defaultProfileName({ first_name: undefined, username: 'u'.repeat(40) })).toBe('u'.repeat(32));
    expect(defaultProfileName({ first_name: '', username: '' })).toBe('Member');
  });
});

describe('ensureAccountProfile', () => {
  it('creates once, then returns created: false', async () => {
    const findOrCreate = vi
      .spyOn(FamilyMember, 'findOrCreate')
      .mockResolvedValueOnce([profileRow({ user_id: 5 }), true] as never)
      .mockResolvedValueOnce([profileRow({ user_id: 5 }), false] as never);
    const user = { id: 5, first_name: 'Jake', username: 'jake' };

    expect((await ensureAccountProfile(7, user, transaction as never)).created).toBe(true);
    expect((await ensureAccountProfile(7, user)).created).toBe(false);
    expect(findOrCreate).toHaveBeenCalledWith({
      where: { family_group_id: 7, user_id: 5 },
      defaults: {
        family_group_id: 7,
        user_id: 5,
        display_name: 'Jake',
        age_band: 'adult',
        portion: 1,
      },
      transaction,
    });
  });
});

describe('backfillFamilyProfiles', () => {
  it('creates only for users without a profile, and a second run creates 0', async () => {
    vi.spyOn(User, 'findAll').mockResolvedValue([
      { dataValues: { id: 1, family_group_id: 7, first_name: 'Jake', username: 'jake' } },
      { dataValues: { id: 2, family_group_id: 7, first_name: null, username: 'sam' } },
    ] as never);
    const linked = vi
      .spyOn(FamilyMember, 'findAll')
      .mockResolvedValueOnce([{ dataValues: { family_group_id: 7, user_id: 1 } }] as never);
    const bulkCreate = vi.spyOn(FamilyMember, 'bulkCreate').mockResolvedValue([] as never);

    expect(await backfillFamilyProfiles()).toEqual({ profilesCreated: 1 });
    expect(bulkCreate).toHaveBeenCalledWith(
      [{ family_group_id: 7, user_id: 2, display_name: 'sam', age_band: 'adult', portion: 1 }],
      { ignoreDuplicates: true }
    );

    linked.mockResolvedValueOnce([
      { dataValues: { family_group_id: 7, user_id: 1 } },
      { dataValues: { family_group_id: 7, user_id: 2 } },
    ] as never);
    bulkCreate.mockClear();
    expect(await backfillFamilyProfiles()).toEqual({ profilesCreated: 0 });
    expect(bulkCreate).not.toHaveBeenCalled();
  });
});

describe('deleteUserProfiles', () => {
  it("destroys every profile with that user_id, which leaves hand-made (null) profiles alone", async () => {
    vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([] as never);
    const destroy = vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(2);

    expect(await deleteUserProfiles(5, transaction as never)).toBe(2);
    expect(destroy).toHaveBeenCalledWith({ where: { user_id: 5 }, transaction });
  });

  it('strips each linked profile from eaters in its own group with the passed transaction, then destroys', async () => {
    const findAll = vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([
      { dataValues: { id: 3, family_group_id: 7 } },
      { dataValues: { id: 8, family_group_id: 11 } },
    ] as never);
    const query = vi.spyOn(sequelize, 'query').mockResolvedValue([[], 0] as never);
    const destroy = vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(2);

    expect(await deleteUserProfiles(5, transaction as never)).toBe(2);
    expect(findAll).toHaveBeenCalledWith({
      where: { user_id: 5 },
      attributes: ['id', 'family_group_id'],
      transaction,
    });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining('array_remove(e.eater_ids, $1::int)'), {
      bind: [3, 7],
      transaction,
    });
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('m.family_group_id = $2'), {
      bind: [8, 11],
      transaction,
    });
    expect(query.mock.invocationCallOrder[1]).toBeLessThan(destroy.mock.invocationCallOrder[0]);
  });
});

describe('deleteFamilyProfile', () => {
  it('refuses a linked profile and destroys a hand-made one', async () => {
    const destroy = vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(1);
    const query = vi.spyOn(sequelize, 'query').mockResolvedValue([[], 0] as never);
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValueOnce(profileRow({ user_id: 5 }) as never);

    await expect(deleteFamilyProfile(7, 3)).rejects.toThrow(FamilyProfileLinkedError);
    expect(destroy).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();

    vi.spyOn(FamilyMember, 'findOne').mockResolvedValueOnce(profileRow() as never);
    await deleteFamilyProfile(7, 3);
    expect(destroy).toHaveBeenCalledWith({ where: { id: 3, family_group_id: 7, user_id: null }, transaction });
  });

  it('strips the profile from eaters and destroys it in one transaction', async () => {
    const findOne = vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(profileRow() as never);
    const query = vi.spyOn(sequelize, 'query').mockResolvedValue([[], 0] as never);
    const destroy = vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(1);

    await deleteFamilyProfile(7, 3);

    expect(sequelize.transaction).toHaveBeenCalledTimes(1);
    expect(findOne).toHaveBeenCalledWith({ where: { id: 3, family_group_id: 7 }, transaction });
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/UPDATE daily_meal_entries[\s\S]*NULLIF\(array_remove\(e\.eater_ids, \$1::int\), '\{\}'\)[\s\S]*\$1::int = ANY\(e\.eater_ids\)/),
      { bind: [3, 7], transaction }
    );
    expect(query.mock.invocationCallOrder[0]).toBeLessThan(destroy.mock.invocationCallOrder[0]);
  });
});

describe('createFamilyProfile', () => {
  it('throws FamilyProfileValidationError with field errors', async () => {
    const error = await createFamilyProfile(7, 9, {
      display_name: 'a'.repeat(33),
      age_band: 'child',
      portion: 3,
      allergens: ['nuts'],
    }).catch((caught) => caught);

    expect(error).toBeInstanceOf(FamilyProfileValidationError);
    expect(error.errors).toEqual([
      { field: 'display_name', code: 'too_long' },
      { field: 'portion', code: 'out_of_range' },
      { field: 'allergens', code: 'unknown_key' },
    ]);

    const empty = await createFamilyProfile(7, 9, { display_name: '', age_band: 'child' }).catch((caught) => caught);
    expect(empty.errors).toEqual([{ field: 'display_name', code: 'empty' }]);
  });

  it('throws FamilyProfileLimitError at 12 profiles', async () => {
    vi.spyOn(FamilyMember, 'count').mockResolvedValue(12 as never);
    const create = vi.spyOn(FamilyMember, 'create');

    await expect(createFamilyProfile(7, 9, { display_name: 'Ava', age_band: 'child' })).rejects.toThrow(
      FamilyProfileLimitError
    );
    expect(FamilyGroup.findByPk).toHaveBeenCalledWith(7, expect.objectContaining({ lock: 'UPDATE', transaction }));
    expect(create).not.toHaveBeenCalled();
  });

  it('never calls assertCanAddFamilyMember and records consent with allergens', async () => {
    const memberCap = vi.spyOn(EntitlementsService, 'assertCanAddFamilyMember');
    vi.spyOn(FamilyMember, 'count').mockResolvedValue(2 as never);
    const create = vi
      .spyOn(FamilyMember, 'create')
      .mockImplementation((async (values: Record<string, unknown>) => profileRow(values)) as never);

    const profile = await createFamilyProfile(7, 9, {
      display_name: 'Ava',
      age_band: 'child',
      allergens: ['milk'],
      dietary_consent: true,
      user_id: 1,
    });

    expect(memberCap).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: null,
        portion: 0.5,
        allergens: ['milk'],
        dietary_consent_at: expect.any(Date),
        dietary_consent_by: 9,
      }),
      { transaction }
    );
    expect(profile.dietary_consent_at).toEqual(expect.any(Date));
    expect(profile).not.toHaveProperty('dietary_consent_by');
  });

  it('requires dietary_consent for allergens or diets', async () => {
    const error = await createFamilyProfile(7, 9, {
      display_name: 'Ava',
      age_band: 'child',
      diets: ['vegan'],
    }).catch((caught) => caught);

    expect(error).toBeInstanceOf(FamilyProfileValidationError);
    expect(error.errors).toEqual([{ field: 'dietary_consent', code: 'required' }]);
  });

  it('records no consent without health data', async () => {
    vi.spyOn(FamilyMember, 'count').mockResolvedValue(0 as never);
    const create = vi
      .spyOn(FamilyMember, 'create')
      .mockImplementation((async (values: Record<string, unknown>) => profileRow(values)) as never);

    await createFamilyProfile(7, 9, { display_name: 'Ava', age_band: 'adult', dislikes: ['olives'] });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ dietary_consent_at: null, dietary_consent_by: null }),
      { transaction }
    );
  });
});

describe('updateFamilyProfile', () => {
  it('sets the consent columns when consent is given', async () => {
    const row = profileRow({ dietary_consent_by: null });
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(row as never);

    await updateFamilyProfile(7, 9, 3, { allergens: ['eggs'], dietary_consent: true });

    expect(row.update).toHaveBeenCalledWith({
      allergens: ['eggs'],
      dietary_consent_at: expect.any(Date),
      dietary_consent_by: 9,
    });
  });

  it('needs no new consent when consent is already recorded', async () => {
    const consentAt = new Date('2026-12-01T00:00:00.000Z');
    const row = profileRow({ allergens: ['milk'], dietary_consent_at: consentAt });
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(row as never);

    await updateFamilyProfile(7, 9, 3, { allergens: ['milk', 'eggs'] });

    expect(row.update).toHaveBeenCalledWith({ allergens: ['milk', 'eggs'] });
  });

  it('withdraws consent when both allergens and diets are cleared', async () => {
    const row = profileRow({
      allergens: ['milk'],
      diets: ['halal'],
      dietary_consent_at: new Date(),
      dietary_consent_by: 9,
    });
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(row as never);

    const profile = await updateFamilyProfile(7, 9, 3, { allergens: [], diets: [] });

    expect(row.update).toHaveBeenCalledWith({
      allergens: [],
      diets: [],
      dietary_consent_at: null,
      dietary_consent_by: null,
    });
    expect(profile.dietary_consent_at).toBeNull();
  });

  it("forbids changing another member's allergens or diets, but allows other fields", async () => {
    const row = profileRow({ user_id: 5, allergens: ['milk'], dietary_consent_at: new Date() });
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(row as never);

    await expect(
      updateFamilyProfile(7, 9, 3, { allergens: ['eggs'], dietary_consent: true })
    ).rejects.toThrow(FamilyProfileDietarySelfOnlyError);
    await expect(updateFamilyProfile(7, 9, 3, { diets: ['vegan'] })).rejects.toThrow(
      FamilyProfileDietarySelfOnlyError
    );
    expect(row.update).not.toHaveBeenCalled();

    // Re-sending the stored values (a full-form save) is allowed
    await updateFamilyProfile(7, 9, 3, { display_name: 'Jakey', allergens: ['milk'], diets: [] });
    expect(row.update).toHaveBeenCalledWith({ display_name: 'Jakey', allergens: ['milk'], diets: [] });
  });

  it('lets the linked user change their own allergens', async () => {
    const row = profileRow({ user_id: 5 });
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(row as never);

    await updateFamilyProfile(7, 5, 3, { allergens: ['soya'], dietary_consent: true });

    expect(row.update).toHaveBeenCalledWith(
      expect.objectContaining({ allergens: ['soya'], dietary_consent_by: 5 })
    );
  });
});
