import { DIET_LABEL_KEYS, UK_ALLERGEN_LABEL_KEYS } from './constants.ts';
import type { EaterClash } from './types.ts';

export interface ClashRow {
  eaterId: number | string;
  name: string;
  lines: string[];
}

/** Loose enough for vue-i18n's and i18next's `t` (at most an `as` cast). */
export type ClashTranslate = (key: string, params: Record<string, string | number>) => string;

/** Lines use recipeDietary.clashAllergens/clashDiets/clashDislikes and dietary.allergens.* / dietary.diets.* labels. */
export function describeClashes(
  clashes: EaterClash[],
  profiles: readonly { id: number | string; display_name: string }[],
  t: ClashTranslate,
): ClashRow[] {
  const names = new Map(profiles.map((profile) => [String(profile.id), profile.display_name]));
  return clashes.map((clash) => {
    const name = names.get(String(clash.eaterId)) ?? '';
    const lines: string[] = [];
    if (clash.allergens.length) {
      const list = clash.allergens
        .map((key) => t(`dietary.allergens.${UK_ALLERGEN_LABEL_KEYS[key]}`, {}))
        .join(', ');
      lines.push(t('recipeDietary.clashAllergens', { name, list }));
    }
    if (clash.diets.length) {
      const list = clash.diets.map((key) => t(`dietary.diets.${DIET_LABEL_KEYS[key]}`, {})).join(', ');
      lines.push(t('recipeDietary.clashDiets', { name, list }));
    }
    if (clash.dislikes.length) {
      lines.push(t('recipeDietary.clashDislikes', { name, list: clash.dislikes.join(', ') }));
    }
    return { eaterId: clash.eaterId, name, lines };
  });
}

/** { allergen_count, diet_count, dislike_count, eater_count } summed over clashes. */
export function clashCounts(
  clashes: EaterClash[],
): Record<'allergen_count' | 'diet_count' | 'dislike_count' | 'eater_count', number> {
  const counts = { allergen_count: 0, diet_count: 0, dislike_count: 0, eater_count: clashes.length };
  for (const clash of clashes) {
    counts.allergen_count += clash.allergens.length;
    counts.diet_count += clash.diets.length;
    counts.dislike_count += clash.dislikes.length;
  }
  return counts;
}

/** Stable dedupe string, sorted by eaterId. */
export function clashSignature(clashes: EaterClash[]): string {
  return clashes
    .map((clash) =>
      [clash.eaterId, clash.allergens.join(','), clash.diets.join(','), clash.dislikes.join(',')].join(':'),
    )
    .sort()
    .join('|');
}
