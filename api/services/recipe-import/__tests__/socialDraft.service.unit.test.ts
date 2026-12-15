import { beforeEach, describe, expect, it, vi } from 'vitest';

const { generateStructured, fetchPublicHtml } = vi.hoisted(() => ({
  generateStructured: vi.fn(),
  fetchPublicHtml: vi.fn(),
}));
vi.mock('../../ai/client.ts', () => ({ generateStructured }));
vi.mock('../publicUrl.ts', () => ({
  assertPublicHttpUrl: vi.fn().mockResolvedValue(undefined),
  fetchPublicHtml,
}));

import { captionFromPostHtml, draftSocialRecipe } from '../socialDraft.service.ts';
import { SocialRecipeDraftError } from '../errors.ts';

const base = { plan: 'free' as const, familyGroupId: 7, userId: 3 };
const aiOutput = (overrides = {}) => ({
  name: 'Tomato pasta',
  description: null,
  instructions: '1. Boil the pasta',
  portions: null,
  ingredients: [
    { name: 'pasta', quantity: 200, unit: 'g' },
    { name: 'a splash of olive oil', quantity: null, unit: null },
  ],
  warnings: [],
  ...overrides,
});
const html = (description: string) =>
  `<html><head><meta property="og:description" content="${description}" /></head></html>`;

describe('socialDraft.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generateStructured.mockResolvedValue(aiOutput());
  });

  it('drafts a pasted caption, keeps unstated amounts null and lists the gaps', async () => {
    const draft = await draftSocialRecipe({ ...base, caption: 'Tomato pasta\n200g pasta\nBoil it' });

    expect(generateStructured).toHaveBeenCalledWith(expect.objectContaining({
      feature: 'social_recipe_import',
      familyGroupId: 7,
      userId: 3,
      content: expect.stringContaining('Tomato pasta'),
    }));
    expect(draft).toEqual({
      name: 'Tomato pasta',
      description: null,
      instructions: '1. Boil the pasta',
      portions: null,
      ingredients: [
        { name: 'pasta', quantity: 200, unit: 'g' },
        { name: 'a splash of olive oil', quantity: null, unit: null },
      ],
      source_url: null,
      missing: ['portions'],
      warnings: [],
    });
  });

  it('bounds model output to what the recipe columns accept', async () => {
    generateStructured.mockResolvedValue(aiOutput({
      name: '  ',
      portions: 0,
      ingredients: [{ name: '', quantity: 1, unit: 'g' }, { name: 'salt', quantity: -1, unit: 'x'.repeat(80) }],
      warnings: ['multiple_recipes'],
    }));

    const draft = await draftSocialRecipe({ ...base, caption: 'two recipes' });

    expect(draft.name).toBeNull();
    expect(draft.portions).toBeNull();
    expect(draft.ingredients).toEqual([{ name: 'salt', quantity: null, unit: 'x'.repeat(50) }]);
    expect(draft.missing).toEqual(['name', 'portions']);
    expect(draft.warnings).toEqual(['multiple_recipes']);
  });

  it('follows one recipe-site link in the caption without calling the AI', async () => {
    const parseRecipeSite = vi.fn().mockResolvedValue({
      name: 'Site curry',
      portions: 4,
      instructions: 'Cook.',
      ingredients: [{ name: 'Onion', quantity: 1 }],
    });

    const draft = await draftSocialRecipe({
      ...base,
      caption: 'So good! Full recipe: https://example.com/curry. Also https://example.com/other',
      parseRecipeSite,
    });

    expect(parseRecipeSite).toHaveBeenCalledTimes(1);
    expect(parseRecipeSite).toHaveBeenCalledWith('https://example.com/curry');
    expect(generateStructured).not.toHaveBeenCalled();
    expect(draft).toMatchObject({ name: 'Site curry', source_url: 'https://example.com/curry', warnings: ['followed_recipe_url'] });
  });

  it('falls back to the caption when the linked site fails', async () => {
    const parseRecipeSite = vi.fn().mockRejectedValue(new Error('nope'));

    const draft = await draftSocialRecipe({ ...base, caption: 'Recipe https://example.com/x', parseRecipeSite });

    expect(generateStructured).toHaveBeenCalledTimes(1);
    expect(draft.warnings).toEqual(['recipe_site_parse_failed']);
  });

  it('reads the caption from a public Instagram post and keeps the post url', async () => {
    fetchPublicHtml.mockResolvedValue(new Response(
      html('12 likes, 3 comments - cook on March 1, 2026: &quot;Tomato pasta&#10;200g pasta&quot;.')
    ));

    const draft = await draftSocialRecipe({ ...base, url: 'https://www.instagram.com/p/abc/' });

    expect(generateStructured.mock.calls[0][0].content).toBe('<caption>\nTomato pasta\n200g pasta\n</caption>');
    expect(draft.source_url).toBe('https://www.instagram.com/p/abc/');
  });

  it.each([
    ['https://example.com/recipe', 'not_a_social_post'],
    ['https://www.instagram.com/stories/cook/1/', 'social_post_unavailable'],
  ])('rejects %s with %s before fetching', async (url, code) => {
    await expect(draftSocialRecipe({ ...base, url })).rejects.toMatchObject({ code });
    expect(fetchPublicHtml).not.toHaveBeenCalled();
  });

  it('reports a failed or non-200 fetch as unavailable and a missing caption as missing', async () => {
    fetchPublicHtml.mockRejectedValueOnce(new Error('timeout'));
    await expect(draftSocialRecipe({ ...base, url: 'https://www.tiktok.com/@a/video/1' }))
      .rejects.toMatchObject({ code: 'social_post_unavailable' });

    fetchPublicHtml.mockResolvedValueOnce(new Response('', { status: 404 }));
    await expect(draftSocialRecipe({ ...base, url: 'https://www.tiktok.com/@a/video/1' }))
      .rejects.toMatchObject({ code: 'social_post_unavailable' });

    fetchPublicHtml.mockResolvedValueOnce(new Response('<html></html>'));
    await expect(draftSocialRecipe({ ...base, url: 'https://www.tiktok.com/@a/video/1' }))
      .rejects.toBeInstanceOf(SocialRecipeDraftError);
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it('treats a login wall as no caption', () => {
    expect(captionFromPostHtml(html('Create an account or log in to Instagram - A simple, fun way'))).toBeNull();
    expect(captionFromPostHtml(html('Easy dal &amp; rice'))).toBe('Easy dal & rice');
  });

  it("reads TikTok's caption from its embedded JSON", () => {
    const data = { __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: { desc: 'Honey garlic chicken </b> #recipe ' } } } } };
    const page = `<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script></html>`;
    expect(captionFromPostHtml(page)).toBe('Honey garlic chicken </b> #recipe');
    expect(captionFromPostHtml('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">not json</script>')).toBeNull();
  });
});
