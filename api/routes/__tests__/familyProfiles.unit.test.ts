import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import sequelize from '../../db/models/index.ts';

process.env.JWT_ACCESS_SECRET = 'unit-test-secret';
delete process.env.POSTHOG_KEY;

import { User, FamilyGroup, FamilyMember } from '../../db/models/associations.ts';
import familyGroupRoutes from '../familyGroups.routes.ts';

const app = express();
app.use(express.json());
app.use('/family-groups', familyGroupRoutes);

// Caller: user 1, member of family group 7
const auth = { Authorization: `Bearer ${jwt.sign({ userId: 1 }, process.env.JWT_ACCESS_SECRET!)}` };
const base = '/family-groups/7/members-profiles';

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
    dietary_consent_by: null,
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
  vi.spyOn(User, 'findByPk').mockResolvedValue({
    dataValues: { id: 1, family_group_id: 7 },
    toJSON: () => ({ id: 1, family_group_id: 7 }),
  } as never);
  vi.spyOn(sequelize, 'transaction').mockImplementation((async (
    callback: (t: unknown) => Promise<unknown>
  ) => callback({})) as never);
  vi.spyOn(FamilyGroup, 'findByPk').mockResolvedValue({ dataValues: { id: 7 } } as never);
  vi.spyOn(FamilyMember, 'count').mockResolvedValue(1 as never);
  vi.spyOn(FamilyMember, 'create').mockImplementation(
    (async (values: Record<string, unknown>) => profileRow({ id: 8, ...values })) as never
  );
});

describe('family profile routes', () => {
  it('GET returns { profiles } ordered by id, scoped to the group', async () => {
    const findAll = vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([profileRow()] as never);

    const res = await request(app).get(base).set(auth);

    expect(res.status).toBe(200);
    expect(findAll).toHaveBeenCalledWith({ where: { family_group_id: 7 }, order: [['id', 'ASC']] });
    expect(res.body).toEqual({
      profiles: [
        {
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
          created_at: '2026-12-04T10:00:00.000Z',
          updated_at: '2026-12-04T10:00:00.000Z',
        },
      ],
    });
  });

  it('POST returns 201 { profile } with defaults, ignoring user_id in the body', async () => {
    const res = await request(app)
      .post(base)
      .set(auth)
      .send({ display_name: 'Ava', age_band: 'child', user_id: 1, family_group_id: 99 });

    expect(res.status).toBe(201);
    expect(res.body.profile).toMatchObject({
      id: 8,
      family_group_id: 7,
      user_id: null,
      portion: 0.5,
      allergens: [],
      dietary_consent_at: null,
    });
    expect(res.body.profile).not.toHaveProperty('dietary_consent_by');
  });

  it.each([
    [{ display_name: '', age_band: 'child' }, [{ field: 'display_name', code: 'empty' }]],
    [{ display_name: 'a'.repeat(33), age_band: 'child' }, [{ field: 'display_name', code: 'too_long' }]],
    [{ display_name: 'Ava', age_band: 'baby' }, [{ field: 'age_band', code: 'invalid' }]],
    [{ display_name: 'Ava', age_band: 'child', portion: 2.5 }, [{ field: 'portion', code: 'out_of_range' }]],
    [{ display_name: 'Ava', age_band: 'child', allergens: ['nuts'] }, [{ field: 'allergens', code: 'unknown_key' }]],
    [{ display_name: 'Ava', age_band: 'child', dislikes: ['a'.repeat(33)] }, [{ field: 'dislikes', code: 'too_long' }]],
    [{ display_name: 'Ava', age_band: 'child', allergens: ['milk'] }, [{ field: 'dietary_consent', code: 'required' }]],
  ])('POST %j returns 400 family_profile_invalid', async (body, errors) => {
    const res = await request(app).post(base).set(auth).send(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: 'family_profile_invalid', message: 'Invalid family profile', errors });
  });

  it('POST a 13th profile returns 400 family_profile_limit', async () => {
    vi.spyOn(FamilyMember, 'count').mockResolvedValue(12 as never);

    const res = await request(app).post(base).set(auth).send({ display_name: 'Ava', age_band: 'child' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: 'family_profile_limit', message: 'A family can have up to 12 profiles' });
  });

  it('PATCH returns 200 { profile } and records consent', async () => {
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(profileRow() as never);

    const res = await request(app)
      .patch(`${base}/3`)
      .set(auth)
      .send({ allergens: ['milk'], dietary_consent: true });

    expect(res.status).toBe(200);
    expect(res.body.profile.allergens).toEqual(['milk']);
    expect(res.body.profile.dietary_consent_at).toEqual(expect.any(String));
  });

  it("PATCH another member's allergens returns 403 family_profile_dietary_self_only", async () => {
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(profileRow({ user_id: 2 }) as never);

    const res = await request(app).patch(`${base}/3`).set(auth).send({ allergens: ['milk'], dietary_consent: true });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      code: 'family_profile_dietary_self_only',
      message: 'Only this member can change their allergies and diets',
    });
  });

  it("returns 404 for another group's profile id", async () => {
    const findOne = vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(null);

    const patch = await request(app).patch(`${base}/99`).set(auth).send({ portion: 1 });
    const del = await request(app).delete(`${base}/99`).set(auth);

    expect(patch.status).toBe(404);
    expect(del.status).toBe(404);
    expect(del.body).toEqual({ message: 'Profile not found' });
    expect(findOne).toHaveBeenCalledWith({ where: { id: 99, family_group_id: 7 } });
  });

  it('returns 400 for a non-integer profile id', async () => {
    const res = await request(app).delete(`${base}/abc`).set(auth);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Invalid profile id' });
  });

  it('DELETE a linked profile returns 409 family_profile_linked', async () => {
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(profileRow({ user_id: 2 }) as never);
    const destroy = vi.spyOn(FamilyMember, 'destroy');

    const res = await request(app).delete(`${base}/3`).set(auth);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      code: 'family_profile_linked',
      message: "This profile belongs to a member of the family and can't be removed",
    });
    expect(destroy).not.toHaveBeenCalled();
  });

  it('DELETE a hand-made profile returns 204', async () => {
    vi.spyOn(FamilyMember, 'findOne').mockResolvedValue(profileRow() as never);
    vi.spyOn(FamilyMember, 'destroy').mockResolvedValue(1);
    const strip = vi.spyOn(sequelize, 'query').mockResolvedValue([[], 0] as never);

    const res = await request(app).delete(`${base}/3`).set(auth);

    expect(res.status).toBe(204);
    expect(strip).toHaveBeenCalledWith(expect.stringContaining('array_remove'), expect.objectContaining({ bind: [3, 7] }));
  });
});
