import { describe, it, expect, vi, beforeEach } from 'vitest';
import bcrypt from 'bcrypt';
import sequelize from '../../db/models/index.ts';
import User from '../../db/models/User.model.ts';
import FamilyGroup from '../../db/models/FamilyGroup.model.ts';
import Recipe from '../../db/models/Recipe.model.ts';
import RefreshToken from '../../db/models/RefreshToken.model.ts';
import Subscription from '../../db/models/Subscription.model.ts';
import AiUsage from '../../db/models/AiUsage.model.ts';
import { createUser, deleteUserAccount, isValidEmail, updateUser } from '../user.service.ts';
import { EntitlementRequiredError } from '../entitlements.service.ts';
import * as FamilyGroupService from '../familyGroup.service.ts';
import { TrialRedemption } from '../../db/models/associations.ts';
import FamilyMember from '../../db/models/FamilyMember.model.ts';

vi.mock('../familyGroup.service.ts', () => ({
  deleteFamilyGroupData: vi.fn(),
}));

const validInput = {
  username: 'newuser',
  email: 'New@Example.com',
  password: 'Password1!',
  terms_accepted: true,
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(AiUsage, 'findAll').mockResolvedValue([] as never);
  vi.spyOn(AiUsage, 'update').mockResolvedValue([0] as never);
  // No existing user with the same username/email
  vi.spyOn(User, 'findOne').mockResolvedValue(null);
  vi.spyOn(sequelize, 'transaction').mockResolvedValue({
    commit: vi.fn().mockResolvedValue(undefined),
    rollback: vi.fn().mockResolvedValue(undefined),
  } as never);
});

describe('isValidEmail', () => {
  it('accepts typical email addresses', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('New@Example.com')).toBe(true);
    expect(isValidEmail('a@b.co')).toBe(true);
  });

  it('rejects malformed or hostile inputs in linear time', () => {
    expect(isValidEmail('child')).toBe(false);
    expect(isValidEmail('@example.com')).toBe(false);
    expect(isValidEmail('user@')).toBe(false);
    expect(isValidEmail('user@example')).toBe(false);
    expect(isValidEmail('user @example.com')).toBe(false);
    expect(isValidEmail('!@!.' + '!.'.repeat(10_000))).toBe(false);
    expect(isValidEmail('a@b.co' + 'x'.repeat(250))).toBe(false);
  });
});

describe('createUser', () => {
  it('throws when username, email, or password is missing', async () => {
    await expect(
      createUser({ ...validInput, username: '' })
    ).rejects.toThrow('Username, email, and password are required');
  });

  it('throws when the email format is invalid', async () => {
    await expect(
      createUser({ ...validInput, email: 'child' })
    ).rejects.toThrow('A valid email address is required');
  });

  it('throws when the password does not meet requirements', async () => {
    await expect(
      createUser({ ...validInput, password: 'password123' })
    ).rejects.toThrow('Password does not meet requirements');
  });

  it('throws when joining a family group that is at the member limit', async () => {
    vi.spyOn(FamilyGroup, 'findOne').mockResolvedValue({
      get: () => 1,
      dataValues: { id: 1, created_by: 1 },
    } as never);

    vi.spyOn(Subscription, 'findOrCreate').mockResolvedValue([
      {
        dataValues: {
          family_group_id: 1,
          plan: 'free',
          status: 'active',
          is_complimentary: false,
          trial_ends_at: null,
          trial_expired_prompt_seen_at: null,
          payment_failed_at: null,
        },
      },
      false,
    ] as never);

    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue({
      dataValues: { id: 1, created_by: 1 },
    } as never);

    vi.spyOn(User, 'findByPk').mockResolvedValue({
      dataValues: {
        id: 1,
        first_name: 'Jake',
        username: 'jake',
        email: 'jake@example.com',
        normalized_email: 'jake@example.com',
        google_id: null,
      },
    } as never);

    vi.spyOn(TrialRedemption, 'findOne').mockResolvedValue(null);
    vi.spyOn(User, 'count').mockResolvedValue(4 as never);
    vi.spyOn(Recipe, 'count').mockResolvedValue(0 as never);

    await expect(
      createUser({ ...validInput, family_group_code: 'invite-code' })
    ).rejects.toThrow(EntitlementRequiredError);

    expect(FamilyGroup.findByPk).toHaveBeenCalledWith(1, expect.objectContaining({
      lock: 'UPDATE',
    }));
  });

  it('throws when the terms have not been accepted', async () => {
    await expect(
      createUser({ ...validInput, terms_accepted: false })
    ).rejects.toThrow(
      'Acceptance of the terms of service and privacy policy is required'
    );

    await expect(
      createUser({ ...validInput, terms_accepted: undefined })
    ).rejects.toThrow(
      'Acceptance of the terms of service and privacy policy is required'
    );
  });

  it('stores terms_accepted_at when the terms are accepted', async () => {
    const create = vi.spyOn(User, 'create').mockResolvedValue({
      id: 1,
      toJSON() {
        return { id: 1, username: 'newuser', email: 'new@example.com' };
      },
    } as never);

    const result = await createUser(validInput);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'newuser',
        email: 'new@example.com',
        terms_accepted_at: expect.any(Date),
      }),
      expect.objectContaining({ transaction: expect.anything() })
    );
    expect(result.user).not.toHaveProperty('password_hash');
  });

  it('creates the account profile inside the transaction when joining with an invite code', async () => {
    const transaction = {
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(sequelize, 'transaction').mockResolvedValue(transaction as never);
    vi.spyOn(FamilyGroup, 'findOne').mockResolvedValue({
      get: () => 7,
      dataValues: { id: 7 },
    } as never);
    vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue({
      dataValues: { id: 7, created_by: 3 },
    } as never);
    // Free plan with room for another member
    vi.spyOn(Subscription, 'findOrCreate').mockResolvedValue([
      {
        dataValues: {
          family_group_id: 7,
          plan: 'free',
          status: 'active',
          is_complimentary: false,
          trial_ends_at: null,
          trial_expired_prompt_seen_at: null,
          payment_failed_at: null,
        },
      },
      false,
    ] as never);
    vi.spyOn(User, 'findByPk').mockResolvedValue({
      dataValues: { id: 3, username: 'owner', email: 'o@example.com', normalized_email: 'o@example.com', google_id: null },
    } as never);
    vi.spyOn(TrialRedemption, 'findOne').mockResolvedValue(null);
    vi.spyOn(User, 'count').mockResolvedValue(1 as never);
    vi.spyOn(Recipe, 'count').mockResolvedValue(0 as never);
    vi.spyOn(User, 'create').mockResolvedValue({
      dataValues: { id: 12, username: 'newuser', first_name: 'Sam' },
      toJSON() {
        return { id: 12, username: 'newuser', email: 'new@example.com' };
      },
    } as never);
    const findOrCreate = vi
      .spyOn(FamilyMember, 'findOrCreate')
      .mockResolvedValue([{ dataValues: { id: 1, user_id: 12 } }, true] as never);

    const result = await createUser({ ...validInput, family_group_code: 'invite-code' });

    expect(result.familyGroupId).toBe(7);
    expect(findOrCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { family_group_id: 7, user_id: 12 },
        defaults: expect.objectContaining({ display_name: 'Sam', age_band: 'adult', portion: 1 }),
        transaction,
      })
    );
    expect(transaction.commit).toHaveBeenCalled();
  });

  it('throws when a user with the same username or email exists', async () => {
    vi.spyOn(User, 'findOne').mockResolvedValue({ id: 99 } as never);

    await expect(createUser(validInput)).rejects.toThrow(
      'User with this username or email already exists'
    );
  });
});

describe('updateUser', () => {
  it('does not write an email supplied in the payload', async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const row = {
      id: 1,
      username: 'ada',
      email: 'ada@example.com',
      update,
      toJSON() {
        return { id: 1, username: 'ada', email: 'ada@example.com' };
      },
    };
    vi.spyOn(User, 'findByPk').mockResolvedValue(row as never);

    await updateUser(1, { username: 'ada', email: 'attacker@example.com' });

    expect(update).toHaveBeenCalled();
    expect(update.mock.calls[0][0]).not.toHaveProperty('email');
    expect(update.mock.calls[0][0]).not.toHaveProperty('normalized_email');
  });
});

describe('deleteUserAccount', () => {
  const passwordHash = bcrypt.hashSync('correct-password', 4);

  const fakeUserRow = (overrides: Record<string, unknown> = {}) => ({
    dataValues: { id: 1, password_hash: passwordHash, ...overrides },
    destroy: vi.fn().mockResolvedValue(undefined),
  });

  const mockTransaction = () =>
    vi
      .spyOn(sequelize, 'transaction')
      .mockImplementation((async (callback: (t: unknown) => Promise<unknown>) =>
        callback({})) as never);

  beforeEach(() => {
    // No family groups created by the user unless a test says otherwise
    vi.spyOn(FamilyGroup, 'findAll').mockResolvedValue([]);
    vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([] as never);
    vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(0);
    vi.spyOn(FamilyMember, 'update').mockResolvedValue([0] as never);
  });

  it('throws when the user does not exist', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValue(null);

    await expect(deleteUserAccount(1, { password: 'x' })).rejects.toThrow('User not found');
  });

  it('requires a password for password accounts', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValue(fakeUserRow() as never);

    await expect(deleteUserAccount(1, {})).rejects.toThrow('Password confirmation is required');
  });

  it('rejects an incorrect password and deletes nothing', async () => {
    const user = fakeUserRow();
    vi.spyOn(User, 'findByPk').mockResolvedValue(user as never);

    await expect(deleteUserAccount(1, { password: 'wrong' })).rejects.toThrow('Password is incorrect');
    expect(user.destroy).not.toHaveBeenCalled();
  });

  it('requires typed DELETE confirmation for Google-only accounts', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValue(
      fakeUserRow({ password_hash: null }) as never
    );

    await expect(deleteUserAccount(1, { confirmation: 'delete please' })).rejects.toThrow(
      'Type DELETE to confirm account deletion'
    );
  });

  it('deletes a Google-only account with DELETE confirmation', async () => {
    const user = fakeUserRow({ password_hash: null });
    vi.spyOn(User, 'findByPk').mockResolvedValue(user as never);
    mockTransaction();
    const recipeUpdate = vi.spyOn(Recipe, 'update').mockResolvedValue([0] as never);
    const tokenDestroy = vi.spyOn(RefreshToken, 'destroy').mockResolvedValue(0);

    await deleteUserAccount(1, { confirmation: 'DELETE' });

    expect(recipeUpdate).toHaveBeenCalledWith(
      { created_by: null },
      expect.objectContaining({ where: { created_by: 1 } })
    );
    expect(tokenDestroy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { user_id: 1 } })
    );
    expect(user.destroy).toHaveBeenCalled();
  });

  it("deletes (not unlinks) the user's profiles inside the transaction before user.destroy (UK GDPR)", async () => {
    const transaction = { id: 'tx' };
    const user = fakeUserRow();
    vi.spyOn(User, 'findByPk').mockResolvedValue(user as never);
    vi.spyOn(sequelize, 'transaction').mockImplementation((async (
      callback: (t: unknown) => Promise<unknown>
    ) => callback(transaction)) as never);
    vi.spyOn(Recipe, 'update').mockResolvedValue([0] as never);
    vi.spyOn(RefreshToken, 'destroy').mockResolvedValue(0);
    const profileDestroy = vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(1);
    const profileUpdate = vi.spyOn(FamilyMember, 'update').mockResolvedValue([0] as never);

    await deleteUserAccount(1, { password: 'correct-password' });

    expect(profileDestroy).toHaveBeenCalledWith({ where: { user_id: 1 }, transaction });
    expect(profileDestroy.mock.invocationCallOrder[0]).toBeLessThan(
      user.destroy.mock.invocationCallOrder[0]
    );
    // Only consent attribution on others' profiles is nulled; the user's own profile is never unlinked
    expect(profileUpdate).toHaveBeenCalledTimes(1);
    expect(profileUpdate).toHaveBeenCalledWith(
      { dietary_consent_by: null },
      { where: { dietary_consent_by: 1 }, transaction }
    );
  });

  it('blocks deletion when a created family group still has other members', async () => {
    const user = fakeUserRow();
    vi.spyOn(User, 'findByPk').mockResolvedValue(user as never);
    vi.spyOn(FamilyGroup, 'findAll').mockResolvedValue([
      { dataValues: { id: 5 } },
    ] as never);
    vi.spyOn(User, 'count').mockResolvedValue(2);

    await expect(deleteUserAccount(1, { password: 'correct-password' })).rejects.toThrow(
      'still has other members'
    );
    expect(user.destroy).not.toHaveBeenCalled();
  });

  it('cascade-deletes a family group the user created alone, then the user', async () => {
    const user = fakeUserRow();
    vi.spyOn(User, 'findByPk').mockResolvedValue(user as never);
    vi.spyOn(FamilyGroup, 'findAll').mockResolvedValue([
      { dataValues: { id: 5 } },
    ] as never);
    vi.spyOn(User, 'count').mockResolvedValue(0);
    mockTransaction();
    vi.spyOn(Recipe, 'update').mockResolvedValue([0] as never);
    vi.spyOn(RefreshToken, 'destroy').mockResolvedValue(0);

    await deleteUserAccount(1, { password: 'correct-password' });

    expect(FamilyGroupService.deleteFamilyGroupData).toHaveBeenCalledWith(5, expect.anything());
    expect(user.destroy).toHaveBeenCalled();
  });
});
