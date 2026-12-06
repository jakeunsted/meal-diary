import { foldText } from '../text.ts';
import { DIETS, DIET_SATISFIED_BY, UK_ALLERGENS } from './constants.ts';
import type { DietaryEater, DietaryRecipe, EaterClash } from './types.ts';

/**
 * Per-eater allergen hits, diet conflicts and dislike hits. Eaters with no hits are omitted.
 * Diet conflicts need checked tags (`dietary_reviewed_at` set); unchecked recipes give `diets: []`.
 */
export function findClashes(
  recipe: DietaryRecipe,
  eaters: readonly DietaryEater[],
): EaterClash[] {
  const recipeAllergens = new Set(recipe.allergens ?? []);
  const recipeDiets = new Set(recipe.diets ?? []);
  const dietsChecked = !!recipe.dietary_reviewed_at;
  const ingredientNames = (recipe.ingredients ?? []).map((ingredient) =>
    foldText(ingredient.name),
  );

  const clashes: EaterClash[] = [];
  for (const eater of eaters) {
    const eaterAllergens = new Set(eater.allergens ?? []);
    const eaterDiets = new Set(eater.diets ?? []);

    const allergens = UK_ALLERGENS.filter(
      (allergen) => eaterAllergens.has(allergen) && recipeAllergens.has(allergen),
    );
    const diets = dietsChecked
      ? DIETS.filter(
          (diet) =>
            eaterDiets.has(diet) && !DIET_SATISFIED_BY[diet].some((tag) => recipeDiets.has(tag)),
        )
      : [];

    const dislikes: string[] = [];
    const seen = new Set<string>();
    for (const dislike of eater.dislikes ?? []) {
      const folded = foldText(dislike);
      if (!folded || seen.has(folded)) continue;
      seen.add(folded);
      if (ingredientNames.some((name) => name.includes(folded))) {
        dislikes.push(dislike);
      }
    }

    if (allergens.length || diets.length || dislikes.length) {
      clashes.push({ eaterId: eater.id, allergens, diets, dislikes });
    }
  }

  return clashes;
}

/** Reviewed and no clash for anyone. Unreviewed recipes never count as safe. */
export function isRecipeSafeForEveryone(
  recipe: DietaryRecipe,
  eaters: readonly DietaryEater[],
): boolean {
  return !!recipe.dietary_reviewed_at && findClashes(recipe, eaters).length === 0;
}
