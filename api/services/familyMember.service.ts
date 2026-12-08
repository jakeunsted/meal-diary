import {
  MAX_FAMILY_PROFILES,
  getMealSlotNameError,
  normalizeMealSlotName,
  validateFamilyProfileInput,
  type FamilyProfile,
  type FamilyProfileFieldError,
} from '@meal-diary/shared';
import { Op, Transaction } from 'sequelize';
import sequelize from '../db/models/index.ts';
import { FamilyGroup, FamilyMember, User } from '../db/models/associations.ts';
import type { FamilyMemberAttributes } from '../db/models/FamilyMember.model.ts';

export class FamilyProfileValidationError extends Error {
  readonly code = 'family_profile_invalid';
  readonly errors: FamilyProfileFieldError[];

  constructor(errors: FamilyProfileFieldError[]) {
    super('Invalid family profile');
    this.name = 'FamilyProfileValidationError';
    this.errors = errors;
  }
}

export class FamilyProfileLimitError extends Error {
  readonly code = 'family_profile_limit';

  constructor() {
    super(`A family can have up to ${MAX_FAMILY_PROFILES} profiles`);
    this.name = 'FamilyProfileLimitError';
  }
}

export class FamilyProfileNotFoundError extends Error {
  constructor() {
    super('Profile not found');
    this.name = 'FamilyProfileNotFoundError';
  }
}

export class FamilyProfileLinkedError extends Error {
  readonly code = 'family_profile_linked';

  constructor() {
    super("This profile belongs to a member of the family and can't be removed");
    this.name = 'FamilyProfileLinkedError';
  }
}

export class FamilyProfileDietarySelfOnlyError extends Error {
  readonly code = 'family_profile_dietary_self_only';

  constructor() {
    super('Only this member can change their allergies and diets');
    this.name = 'FamilyProfileDietarySelfOnlyError';
  }
}

export interface AccountProfileUser {
  id: number;
  first_name?: string | null;
  username: string;
}

const toFamilyProfile = (profile: FamilyMember): FamilyProfile => {
  const values = profile.dataValues;
  return {
    id: values.id,
    family_group_id: values.family_group_id,
    user_id: values.user_id ?? null,
    display_name: values.display_name,
    age_band: values.age_band,
    portion: Number(values.portion),
    allergens: values.allergens ?? [],
    diets: values.diets ?? [],
    dislikes: values.dislikes ?? [],
    // dietary_consent_by is kept for the export only and never returned.
    dietary_consent_at: (values.dietary_consent_at ?? null) as unknown as string | null,
    created_at: values.created_at as unknown as string,
    updated_at: values.updated_at as unknown as string,
  };
};

/** Trimmed first_name if it passes the name rules, else username cut to 32, else "Member". */
export const defaultProfileName = (user: Pick<AccountProfileUser, 'first_name' | 'username'>): string => {
  const firstName = typeof user.first_name === 'string' ? user.first_name : '';
  if (!getMealSlotNameError(firstName)) {
    return normalizeMealSlotName(firstName);
  }
  const username = (user.username ?? '').trim().slice(0, 32).trim();
  return username || 'Member';
};

const toBody = (input: unknown): Record<string, unknown> =>
  input && typeof input === 'object' ? (input as Record<string, unknown>) : {};

const sameKeys = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((key) => right.includes(key));

const findGroupProfile = (familyGroupId: number, profileId: number, transaction?: Transaction) =>
  FamilyMember.findOne({ where: { id: profileId, family_group_id: familyGroupId }, transaction });

/** Strip a profile from every diary entry's eater_ids in its group. An emptied list becomes null (everyone). */
const removeEaterFromEntries = async (
  familyGroupId: number,
  profileId: number,
  transaction: Transaction
): Promise<void> => {
  // ponytail: no GIN index on eater_ids, so ANY() scans the group's entries. Fine at current scale; add a GIN index if this gets slow.
  await sequelize.query(
    `UPDATE daily_meal_entries AS e
     SET eater_ids = NULLIF(array_remove(e.eater_ids, $1::int), '{}')
     FROM daily_meals d JOIN meal_diaries m ON m.id = d.meal_diary_id
     WHERE e.daily_meal_id = d.id AND m.family_group_id = $2 AND $1::int = ANY(e.eater_ids)`,
    { bind: [profileId, familyGroupId], transaction }
  );
};

export const listFamilyProfiles = async (familyGroupId: number): Promise<FamilyProfile[]> => {
  const profiles = await FamilyMember.findAll({
    where: { family_group_id: familyGroupId },
    order: [['id', 'ASC']],
  });
  return profiles.map(toFamilyProfile);
};

export const createFamilyProfile = async (
  familyGroupId: number,
  requestingUserId: number,
  input: unknown
): Promise<FamilyProfile> => {
  const result = validateFamilyProfileInput(toBody(input), 'create', { hasExistingConsent: false });
  if (!result.ok) {
    throw new FamilyProfileValidationError(result.errors);
  }
  const value = result.value;
  // The validator has already required dietary_consent: true when either list is non-empty.
  const hasHealthData = (value.allergens?.length ?? 0) > 0 || (value.diets?.length ?? 0) > 0;

  return sequelize.transaction(async (transaction) => {
    // Lock the group row (same as joinFamilyGroup) so concurrent creates can't pass the cap.
    const familyGroup = await FamilyGroup.findByPk(familyGroupId, {
      transaction,
      lock: Transaction.LOCK.UPDATE,
    });
    if (!familyGroup) {
      throw new Error('Family group not found');
    }
    const count = await FamilyMember.count({
      where: { family_group_id: familyGroupId },
      transaction,
    });
    if (count >= MAX_FAMILY_PROFILES) {
      throw new FamilyProfileLimitError();
    }
    const created = await FamilyMember.create(
      {
        family_group_id: familyGroupId,
        user_id: null,
        display_name: value.display_name!,
        age_band: value.age_band!,
        portion: value.portion!,
        allergens: value.allergens ?? [],
        diets: value.diets ?? [],
        dislikes: value.dislikes ?? [],
        dietary_consent_at: hasHealthData ? new Date() : null,
        dietary_consent_by: hasHealthData ? requestingUserId : null,
      },
      { transaction }
    );
    return toFamilyProfile(created);
  });
};

export const updateFamilyProfile = async (
  familyGroupId: number,
  requestingUserId: number,
  profileId: number,
  input: unknown
): Promise<FamilyProfile> => {
  const profile = await findGroupProfile(familyGroupId, profileId);
  if (!profile) {
    throw new FamilyProfileNotFoundError();
  }
  const stored = profile.dataValues;
  const hasExistingConsent = stored.dietary_consent_at != null;
  const body = toBody(input);
  const result = validateFamilyProfileInput(body, 'update', { hasExistingConsent });
  const value = result.value;

  // Consent for a linked profile's health data must come from that person.
  // Re-sending the stored values unchanged (a full-form save) is allowed.
  const isOtherMembersProfile = stored.user_id != null && stored.user_id !== requestingUserId;
  if (
    isOtherMembersProfile &&
    ((value.allergens && !sameKeys(value.allergens, stored.allergens ?? [])) ||
      (value.diets && !sameKeys(value.diets, stored.diets ?? [])))
  ) {
    throw new FamilyProfileDietarySelfOnlyError();
  }
  if (!result.ok) {
    throw new FamilyProfileValidationError(result.errors);
  }

  const updates: Partial<FamilyMemberAttributes> = { ...value };
  const nextAllergens = value.allergens ?? stored.allergens ?? [];
  const nextDiets = value.diets ?? stored.diets ?? [];
  if (nextAllergens.length === 0 && nextDiets.length === 0) {
    // Clearing both lists withdraws consent.
    if (hasExistingConsent) {
      updates.dietary_consent_at = null;
      updates.dietary_consent_by = null;
    }
  } else if (!hasExistingConsent && body.dietary_consent === true) {
    updates.dietary_consent_at = new Date();
    updates.dietary_consent_by = requestingUserId;
  }

  if (Object.keys(updates).length > 0) {
    await profile.update(updates);
  }
  return toFamilyProfile(profile);
};

export const deleteFamilyProfile = async (
  familyGroupId: number,
  profileId: number
): Promise<void> =>
  sequelize.transaction(async (transaction) => {
    const profile = await findGroupProfile(familyGroupId, profileId, transaction);
    if (!profile) {
      throw new FamilyProfileNotFoundError();
    }
    if (profile.dataValues.user_id != null) {
      throw new FamilyProfileLinkedError();
    }
    await removeEaterFromEntries(familyGroupId, profileId, transaction);
    await FamilyMember.destroy({
      where: { id: profileId, family_group_id: familyGroupId, user_id: null },
      transaction,
    });
  });

/**
 * Make sure a member has their own adult profile in the group. Ignores the
 * MAX_FAMILY_PROFILES cap so every account always has a profile.
 */
export const ensureAccountProfile = async (
  familyGroupId: number,
  user: AccountProfileUser,
  transaction?: Transaction
): Promise<{ profile: FamilyProfile; created: boolean }> => {
  const [profile, created] = await FamilyMember.findOrCreate({
    where: { family_group_id: familyGroupId, user_id: user.id },
    defaults: {
      family_group_id: familyGroupId,
      user_id: user.id,
      display_name: defaultProfileName(user),
      age_band: 'adult',
      portion: 1,
    },
    transaction,
  });
  return { profile: toFamilyProfile(profile), created };
};

/**
 * UK GDPR erasure: delete every profile linked to this user. Called when the
 * user leaves or switches group and when their account is deleted. There is
 * deliberately no "unlink" — user_id is only null for profiles added by hand.
 * Each profile is first stripped from diary eaters in its own group.
 */
export const deleteUserProfiles = async (
  userId: number,
  transaction: Transaction
): Promise<number> => {
  const profiles = await FamilyMember.findAll({
    where: { user_id: userId },
    attributes: ['id', 'family_group_id'],
    transaction,
  });
  for (const profile of profiles) {
    await removeEaterFromEntries(profile.dataValues.family_group_id, profile.dataValues.id, transaction);
  }
  return FamilyMember.destroy({ where: { user_id: userId }, transaction });
};

/**
 * Create the missing account profile for every user already in a group.
 * Idempotent: the unique (family_group_id, user_id) index plus ignoreDuplicates
 * makes reruns and concurrent instances safe.
 */
export const backfillFamilyProfiles = async (): Promise<{ profilesCreated: number }> => {
  const users = await User.findAll({
    where: { family_group_id: { [Op.ne]: null } },
    attributes: ['id', 'family_group_id', 'first_name', 'username'],
  });
  if (users.length === 0) {
    return { profilesCreated: 0 };
  }
  const linked = await FamilyMember.findAll({
    where: { user_id: { [Op.ne]: null } },
    attributes: ['family_group_id', 'user_id'],
  });
  const existing = new Set(
    linked.map((profile) => `${profile.dataValues.family_group_id}:${profile.dataValues.user_id}`)
  );
  const missing = users.filter(
    (user) => !existing.has(`${user.dataValues.family_group_id}:${user.dataValues.id}`)
  );
  if (missing.length === 0) {
    return { profilesCreated: 0 };
  }

  await FamilyMember.bulkCreate(
    missing.map((user) => ({
      family_group_id: Number(user.dataValues.family_group_id),
      user_id: user.dataValues.id,
      display_name: defaultProfileName(user.dataValues),
      age_band: 'adult' as const,
      portion: 1,
    })),
    { ignoreDuplicates: true }
  );
  return { profilesCreated: missing.length };
};
