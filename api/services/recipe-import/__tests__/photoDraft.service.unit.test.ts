import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PHOTO_RECIPE_MAX_BYTES } from '@meal-diary/shared';

const { generateStructured } = vi.hoisted(() => ({ generateStructured: vi.fn() }));
vi.mock('../../ai/client.ts', () => ({ generateStructured }));

import { draftPhotoRecipe } from '../photoDraft.service.ts';
import { PhotoRecipeDraftError } from '../errors.ts';

const base = { plan: 'free' as const, familyGroupId: 7, userId: 3 };
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]).toString('base64');
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');

const expectCode = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(PhotoRecipeDraftError);
  await expect(promise).rejects.toMatchObject({ code });
};

describe('photoDraft.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generateStructured.mockResolvedValue({
      name: 'Scones',
      description: null,
      instructions: '1. Rub in the butter',
      portions: 0,
      ingredients: [{ name: 'self-raising flour', quantity: 350, unit: 'g' }, { name: ' ', quantity: 1, unit: null }],
      warnings: ['multiple_recipes'],
    });
  });

  it('sends the photo as an image block and bounds the draft', async () => {
    const draft = await draftPhotoRecipe({ ...base, image: jpeg, mediaType: 'image/jpeg' });

    const call = generateStructured.mock.calls[0][0];
    expect(call.feature).toBe('photo_recipe_import');
    expect(call.content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg } });
    expect(draft).toMatchObject({
      name: 'Scones',
      portions: null,
      ingredients: [{ name: 'self-raising flour', quantity: 350, unit: 'g' }],
      source_url: null,
      missing: ['portions'],
      warnings: ['multiple_recipes'],
    });
  });

  it('rejects a file whose bytes do not match its type, or that is not base64', async () => {
    await expectCode(draftPhotoRecipe({ ...base, image: png, mediaType: 'image/jpeg' }), 'photo_invalid');
    await expectCode(draftPhotoRecipe({ ...base, image: 'not base64!', mediaType: 'image/png' }), 'photo_invalid');
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it('rejects a photo over 8 MB before decoding it', async () => {
    const image = 'A'.repeat(Math.ceil(PHOTO_RECIPE_MAX_BYTES / 3) * 4 + 4);
    await expectCode(draftPhotoRecipe({ ...base, image, mediaType: 'image/png' }), 'photo_too_large');
    expect(generateStructured).not.toHaveBeenCalled();
  });
});
