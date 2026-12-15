import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';

vi.mock('../../services/recipe-import/import.service.ts', () => ({
  importRecipeFromUrl: vi.fn(),
}));

vi.mock('../../services/recipe-import/socialDraft.service.ts', () => ({
  draftSocialRecipe: vi.fn(),
}));
vi.mock('../../services/recipe-import/photoDraft.service.ts', () => ({
  draftPhotoRecipe: vi.fn(),
}));

vi.mock('../../services/recipe.service.ts', async (importOriginal) => ({
  RecipeDietaryValidationError: (await importOriginal<typeof import('../../services/recipe.service.ts')>())
    .RecipeDietaryValidationError,
  getRecipesByFamilyGroup: vi.fn(),
  getRecipeById: vi.fn(),
  createRecipe: vi.fn(),
  updateRecipe: vi.fn(),
  deleteRecipe: vi.fn(),
}));

vi.mock('../../services/recipeSync.service.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/recipeSync.service.ts')>()),
  applyRecipeSync: vi.fn(),
}));

vi.mock('../../services/entitlements.service.ts', async () => {
  const actual = await vi.importActual<typeof import('../../services/entitlements.service.ts')>(
    '../../services/entitlements.service.ts'
  );

  return {
    ...actual,
    assertCanCreateRecipe: vi.fn(),
  };
});

import * as EntitlementsService from '../../services/entitlements.service.ts';
import * as recipeImportService from '../../services/recipe-import/import.service.ts';
import * as recipeService from '../../services/recipe.service.ts';
import { applyRecipeSync } from '../../services/recipeSync.service.ts';
import {
  createRecipe,
  deleteRecipe,
  draftRecipeFromPhoto,
  draftSocialRecipeFromPost,
  getRecipeById,
  getRecipes,
  importRecipeFromUrl,
  syncRecipe,
  updateRecipe,
} from '../recipe/recipe.controller.ts';
import {
  InvalidRecipeImportUrlError,
  PhotoRecipeDraftError,
  RecipeImportParseError,
  SocialRecipeDraftError,
  UnsupportedRecipeImportSiteError,
} from '../../services/recipe-import/errors.ts';
import { draftSocialRecipe } from '../../services/recipe-import/socialDraft.service.ts';
import { draftPhotoRecipe } from '../../services/recipe-import/photoDraft.service.ts';
import { AiError } from '../../services/ai/errors.ts';

const mockRequest = (body: Record<string, unknown>, familyGroupId = 10, userId = 5) =>
  ({
    body,
    user: {
      dataValues: {
        id: userId,
        family_group_id: familyGroupId,
      },
    },
  }) as unknown as Request;

const mockResponse = () =>
  ({
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  }) as unknown as Response;

describe('recipe.controller importRecipeFromUrl', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 201 with the created recipe', async () => {
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
    vi.mocked(recipeImportService.importRecipeFromUrl).mockResolvedValue({
      id: 99,
      name: 'Imported pasta',
    } as never);

    const req = mockRequest({
      family_group_id: 10,
      url: 'https://example.com/recipe',
    });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(EntitlementsService.assertCanCreateRecipe).toHaveBeenCalledWith(10, 5);
    expect(recipeImportService.importRecipeFromUrl).toHaveBeenCalledWith({
      family_group_id: 10,
      created_by: 5,
      url: 'https://example.com/recipe',
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      id: 99,
      name: 'Imported pasta',
    });
  });

  it('returns the recipe cap when the locked recount rejects the import', async () => {
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
    const error = new EntitlementsService.EntitlementRequiredError('recipes', 'free');
    vi.mocked(recipeImportService.importRecipeFromUrl).mockRejectedValue(error);

    const req = mockRequest({
      family_group_id: 10,
      url: 'https://example.com/recipe',
    });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      feature: 'recipes',
    }));
  });

  it('returns 400 when family group id or url is missing', async () => {
    const req = mockRequest({ family_group_id: 10 });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      message: 'Family group ID and URL are required',
    });
    expect(recipeImportService.importRecipeFromUrl).not.toHaveBeenCalled();
  });

  it('returns 403 when the user is not in the target family group', async () => {
    const req = mockRequest({
      family_group_id: 11,
      url: 'https://example.com/recipe',
    });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ message: 'Forbidden' });
    expect(recipeImportService.importRecipeFromUrl).not.toHaveBeenCalled();
  });

  it('returns entitlement errors as 403 responses', async () => {
    const error = new EntitlementsService.EntitlementRequiredError('recipes', 'premium');
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockRejectedValue(error);

    const req = mockRequest({
      family_group_id: 10,
      url: 'https://example.com/recipe',
    });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      code: error.code,
      feature: 'recipes',
      plan: 'premium',
      upgradeUrl: '/plans',
    });
  });

  it('returns 400 for invalid recipe urls', async () => {
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
    vi.mocked(recipeImportService.importRecipeFromUrl).mockRejectedValue(
      new InvalidRecipeImportUrlError()
    );

    const req = mockRequest({
      family_group_id: 10,
      url: 'not-a-url',
    });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Invalid recipe URL' });
  });

  it('returns 422 when the page cannot be parsed into a recipe', async () => {
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
    vi.mocked(recipeImportService.importRecipeFromUrl).mockRejectedValue(
      new RecipeImportParseError('Recipe schema not found on page')
    );

    const req = mockRequest({
      family_group_id: 10,
      url: 'https://example.com/recipe',
    });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.json).toHaveBeenCalledWith({
      message: 'Recipe schema not found on page',
    });
  });

  it('returns 422 when a site-specific import is unsupported', async () => {
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
    vi.mocked(recipeImportService.importRecipeFromUrl).mockRejectedValue(
      new UnsupportedRecipeImportSiteError()
    );

    const req = mockRequest({
      family_group_id: 10,
      url: 'https://www.gousto.co.uk/cookbook/recipes/broken',
    });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.json).toHaveBeenCalledWith({
      message: "This site isn't supported",
    });
  });

  it('returns 500 on unexpected failures', async () => {
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
    vi.mocked(recipeImportService.importRecipeFromUrl).mockRejectedValue(new Error('boom'));

    const req = mockRequest({
      family_group_id: 10,
      url: 'https://example.com/recipe',
    });
    const res = mockResponse();

    await importRecipeFromUrl(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      message: 'Failed to import recipe from URL',
    });
  });
});

describe('recipe.controller recipes', () => {
  const request = (
    params: Record<string, string> = {},
    body: Record<string, unknown> = {},
    query: Record<string, unknown> = {}
  ) =>
    ({
      params,
      body,
      query,
      user: { dataValues: { id: 5, family_group_id: 10 } },
    }) as unknown as Request;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists and reads recipes for the signed-in family', async () => {
    vi.mocked(recipeService.getRecipesByFamilyGroup).mockResolvedValue([{ id: 1 }] as never);
    const listed = mockResponse();
    await getRecipes(request({ family_group_id: '10' }, {}, { search: 'pasta' }), listed);
    expect(recipeService.getRecipesByFamilyGroup).toHaveBeenCalledWith(10, 'pasta', 5);
    expect(listed.status).toHaveBeenCalledWith(200);

    const missingFamily = mockResponse();
    await getRecipes(request(), missingFamily);
    expect(missingFamily.status).toHaveBeenCalledWith(400);

    vi.mocked(recipeService.getRecipeById).mockResolvedValue({
      dataValues: { family_group_id: 10 },
    } as never);
    const found = mockResponse();
    await getRecipeById(request({ id: '4' }), found);
    expect(found.status).toHaveBeenCalledWith(200);

    vi.mocked(recipeService.getRecipeById).mockResolvedValueOnce(null as never);
    const missing = mockResponse();
    await getRecipeById(request({ id: '4' }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);

    vi.mocked(recipeService.getRecipeById).mockResolvedValueOnce({
      dataValues: { family_group_id: 99 },
    } as never);
    const forbidden = mockResponse();
    await getRecipeById(request({ id: '4' }), forbidden);
    expect(forbidden.status).toHaveBeenCalledWith(403);
  });

  it('keeps an http(s) source_url on create and drops anything else', async () => {
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
    vi.mocked(recipeService.createRecipe).mockResolvedValue({ id: 7 } as never);

    await createRecipe(request({}, { family_group_id: '10', name: 'Pasta', source_url: 'https://www.instagram.com/p/a/' }), mockResponse());
    await createRecipe(request({}, { family_group_id: '10', name: 'Pasta', source_url: 'javascript:alert(1)' }), mockResponse());

    expect(vi.mocked(recipeService.createRecipe).mock.calls[0][0].source_url).toBe('https://www.instagram.com/p/a/');
    expect(vi.mocked(recipeService.createRecipe).mock.calls[1][0].source_url).toBeNull();
  });

  it('creates, updates, and deletes a recipe in the signed-in family', async () => {
    vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
    vi.mocked(recipeService.createRecipe).mockResolvedValue({ id: 7 } as never);
    const created = mockResponse();
    await createRecipe(request({}, { family_group_id: '10', name: 'Pasta' }), created);
    expect(created.status).toHaveBeenCalledWith(201);

    const error = new EntitlementsService.EntitlementRequiredError('recipes', 'free');
    vi.mocked(recipeService.createRecipe).mockRejectedValueOnce(error);
    const capped = mockResponse();
    await createRecipe(request({}, { family_group_id: '10', name: 'Pasta' }), capped);
    expect(capped.status).toHaveBeenCalledWith(403);

    const incomplete = mockResponse();
    await createRecipe(request({}, { family_group_id: '10' }), incomplete);
    expect(incomplete.status).toHaveBeenCalledWith(400);

    const otherFamily = mockResponse();
    await createRecipe(request({}, { family_group_id: '11', name: 'Pasta' }), otherFamily);
    expect(otherFamily.status).toHaveBeenCalledWith(403);

    vi.mocked(recipeService.getRecipeById).mockResolvedValue({
      dataValues: { family_group_id: 10 },
    } as never);
    vi.mocked(recipeService.updateRecipe).mockResolvedValue({ id: 7, name: 'Pesto' } as never);
    const updated = mockResponse();
    await updateRecipe(request({ id: '7' }, { name: 'Pesto' }), updated);
    expect(updated.status).toHaveBeenCalledWith(200);

    vi.mocked(recipeService.deleteRecipe).mockResolvedValue(undefined as never);
    const deleted = mockResponse();
    await deleteRecipe(request({ id: '7' }), deleted);
    expect(deleted.json).toHaveBeenCalledWith({ message: 'Recipe deleted successfully' });
  });

  describe('allergen and diet tags', () => {
    const invalidBody = {
      code: 'recipe_dietary_invalid',
      message: 'Invalid allergen or diet tags',
      errors: [{ field: 'allergens', code: 'unknown_key' }],
    };
    const dietaryError = () => new recipeService.RecipeDietaryValidationError([
      { field: 'allergens', code: 'unknown_key' },
    ]);

    it('forwards allergens and diets on create and update', async () => {
      vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
      vi.mocked(recipeService.createRecipe).mockResolvedValue({ id: 7 } as never);
      await createRecipe(
        request({}, { family_group_id: '10', name: 'Pasta', allergens: ['milk'], diets: ['vegetarian'] }),
        mockResponse()
      );
      expect(recipeService.createRecipe).toHaveBeenCalledWith(expect.objectContaining({
        allergens: ['milk'],
        diets: ['vegetarian'],
      }));

      vi.mocked(recipeService.getRecipeById).mockResolvedValue({
        dataValues: { family_group_id: 10 },
      } as never);
      vi.mocked(recipeService.updateRecipe).mockResolvedValue({ id: 7 } as never);
      await updateRecipe(request({ id: '7' }, { allergens: [], diets: ['vegan'] }), mockResponse());
      expect(recipeService.updateRecipe).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ allergens: [], diets: ['vegan'] }),
        5
      );
    });

    it('returns 400 recipe_dietary_invalid with errors[] on POST', async () => {
      vi.mocked(EntitlementsService.assertCanCreateRecipe).mockResolvedValue({} as never);
      vi.mocked(recipeService.createRecipe).mockRejectedValue(dietaryError());
      const res = mockResponse();
      await createRecipe(request({}, { family_group_id: '10', name: 'Pasta', allergens: ['nuts'] }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(invalidBody);
    });

    it('returns 400 recipe_dietary_invalid with errors[] on PUT', async () => {
      vi.mocked(recipeService.getRecipeById).mockResolvedValue({
        dataValues: { family_group_id: 10 },
      } as never);
      vi.mocked(recipeService.updateRecipe).mockRejectedValue(dietaryError());
      const res = mockResponse();
      await updateRecipe(request({ id: '7' }, { allergens: ['nuts'] }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(invalidBody);
    });

    it('returns 400 recipe_dietary_invalid with errors[] on sync', async () => {
      vi.mocked(applyRecipeSync).mockRejectedValue(dietaryError());
      const res = mockResponse();
      await syncRecipe(request({ id: '7' }, {
        baseline: { name: 'Pasta' },
        recipe: { name: 'Pasta', allergens: ['nuts'] },
      }), res);
      expect(applyRecipeSync).toHaveBeenCalledWith(expect.objectContaining({
        recipe: expect.objectContaining({ allergens: ['nuts'] }),
      }));
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(invalidBody);
    });

    it('keeps the existing sync payload error for non-array tags', async () => {
      const res = mockResponse();
      await syncRecipe(request({ id: '7' }, {
        baseline: { name: 'Pasta' },
        recipe: { name: 'Pasta', diets: 'vegan' },
      }), res);
      expect(applyRecipeSync).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: 'Invalid recipe sync payload' });
    });
  });
});

describe('recipe.controller draftSocialRecipeFromPost', () => {
  const draftRequest = (body: Record<string, unknown>) =>
    Object.assign(mockRequest(body), { entitlements: { plan: 'premium' } }) as Request;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 with the draft and saves nothing', async () => {
    vi.mocked(draftSocialRecipe).mockResolvedValue({ name: 'Pasta' } as never);
    const res = mockResponse();

    await draftSocialRecipeFromPost(draftRequest({ family_group_id: 10, caption: 'Pasta' }), res);

    expect(draftSocialRecipe).toHaveBeenCalledWith({
      url: undefined,
      caption: 'Pasta',
      plan: 'premium',
      familyGroupId: 10,
      userId: 5,
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(recipeService.createRecipe).not.toHaveBeenCalled();
  });

  it.each([
    [{ family_group_id: 10 }],
    [{ family_group_id: 10, url: 'https://www.instagram.com/p/a/', caption: 'Pasta' }],
    [{ caption: 'Pasta' }],
  ])('returns 400 unless exactly one of url or caption is sent (%o)', async (body) => {
    const res = mockResponse();
    await draftSocialRecipeFromPost(draftRequest(body), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(draftSocialRecipe).not.toHaveBeenCalled();
  });

  it('returns 400 social_caption_too_long over 8,000 characters', async () => {
    const res = mockResponse();
    await draftSocialRecipeFromPost(draftRequest({ family_group_id: 10, caption: 'x'.repeat(8001) }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'social_caption_too_long' }));
  });

  it('maps draft errors to 400, 422 and the AI codes', async () => {
    const cases: [Error, number, string | undefined][] = [
      [new InvalidRecipeImportUrlError(), 400, undefined],
      [new SocialRecipeDraftError('not_a_social_post'), 422, 'not_a_social_post'],
      [new SocialRecipeDraftError('social_caption_missing'), 422, 'social_caption_missing'],
      [new AiError('ai_refused'), 422, 'ai_refused'],
    ];
    for (const [error, status, code] of cases) {
      vi.mocked(draftSocialRecipe).mockRejectedValueOnce(error);
      const res = mockResponse();
      await draftSocialRecipeFromPost(draftRequest({ family_group_id: 10, url: 'https://www.instagram.com/p/a/' }), res);
      expect(res.status).toHaveBeenCalledWith(status);
      if (code) expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code }));
    }
  });
});

describe('recipe.controller draftRecipeFromPhoto', () => {
  const draftRequest = (body: Record<string, unknown>) =>
    Object.assign(mockRequest(body), { entitlements: { plan: 'free' } }) as Request;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 with the draft and saves nothing', async () => {
    vi.mocked(draftPhotoRecipe).mockResolvedValue({ name: 'Scones' } as never);
    const res = mockResponse();

    await draftRecipeFromPhoto(draftRequest({ family_group_id: 10, image: 'abc', media_type: 'image/jpeg' }), res);

    expect(draftPhotoRecipe).toHaveBeenCalledWith({
      image: 'abc',
      mediaType: 'image/jpeg',
      plan: 'free',
      familyGroupId: 10,
      userId: 5,
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(recipeService.createRecipe).not.toHaveBeenCalled();
  });

  it.each([
    [{ image: 'abc', media_type: 'image/jpeg' }],
    [{ family_group_id: 10, media_type: 'image/jpeg' }],
    [{ family_group_id: 10, image: 'abc', media_type: 'image/heic' }],
  ])('returns 400 photo_invalid for a bad body (%o)', async (body) => {
    const res = mockResponse();
    await draftRecipeFromPhoto(draftRequest(body), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'photo_invalid' }));
    expect(draftPhotoRecipe).not.toHaveBeenCalled();
  });

  it('maps photo and AI errors', async () => {
    const body = { family_group_id: 10, image: 'abc', media_type: 'image/png' };
    vi.mocked(draftPhotoRecipe).mockRejectedValueOnce(new PhotoRecipeDraftError('photo_too_large'));
    const tooLarge = mockResponse();
    await draftRecipeFromPhoto(draftRequest(body), tooLarge);
    expect(tooLarge.status).toHaveBeenCalledWith(400);
    expect(tooLarge.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'photo_too_large' }));

    vi.mocked(draftPhotoRecipe).mockRejectedValueOnce(new AiError('ai_refused'));
    const refused = mockResponse();
    await draftRecipeFromPhoto(draftRequest(body), refused);
    expect(refused.status).toHaveBeenCalledWith(422);
  });
});
