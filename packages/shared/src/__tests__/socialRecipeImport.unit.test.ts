import { describe, expect, it } from 'vitest';
import { classifySharedText, isSocialHost, isSocialStoryUrl, socialRecipeGaps, trimEndChars } from '../socialRecipeImport.ts';

describe('social recipe import helpers', () => {
  it('recognises Instagram and TikTok hosts only', () => {
    expect(isSocialHost('https://www.instagram.com/p/abc/')).toBe(true);
    expect(isSocialHost('https://vm.tiktok.com/ZMabc/')).toBe(true);
    expect(isSocialHost('https://notinstagram.com/p/abc/')).toBe(false);
    expect(isSocialHost('https://www.bbcgoodfood.com/recipes/x')).toBe(false);
    expect(isSocialHost('ftp://instagram.com/p/abc')).toBe(false);
  });

  it('detects story links', () => {
    expect(isSocialStoryUrl('https://www.instagram.com/stories/someone/123/')).toBe(true);
    expect(isSocialStoryUrl('https://www.instagram.com/p/abc/')).toBe(false);
  });

  it('sends a lone post link as url and anything else as caption', () => {
    expect(classifySharedText(' https://www.instagram.com/reel/abc/ ')).toEqual({ url: 'https://www.instagram.com/reel/abc/' });
    expect(classifySharedText('Look https://www.instagram.com/p/abc/')).toEqual({ caption: 'Look https://www.instagram.com/p/abc/' });
    expect(classifySharedText('https://example.com/recipe')).toEqual({ caption: 'https://example.com/recipe' });
    expect(classifySharedText('   ')).toBeNull();
  });

  it('lists gaps for an empty draft and none for a complete one', () => {
    expect(socialRecipeGaps({ name: null, instructions: null, portions: null, ingredients: [] })).toEqual([
      'name', 'ingredients', 'instructions', 'portions',
    ]);
    expect(socialRecipeGaps({ name: 'Pasta', instructions: 'Boil', portions: 2, ingredients: [{}] })).toEqual([]);
  });

  it('trims trailing characters in linear time', () => {
    expect(trimEndChars('https://bbc.co.uk/recipe!?.', '.,;:!?')).toBe('https://bbc.co.uk/recipe');
    expect(trimEndChars('...', '.')).toBe('');
    const start = Date.now();
    trimEndChars(`a${'!'.repeat(100_000)}b`, '!');
    expect(Date.now() - start).toBeLessThan(100);
  });
});
