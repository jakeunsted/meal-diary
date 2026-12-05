import { normalizeShoppingItemName } from '../shoppingList/categorize.ts';
import { foldText } from '../text.ts';
import { UK_ALLERGENS, type UkAllergen } from './constants.ts';

/** Allergens → phrases. An empty allergen list marks blocker phrases that suggest nothing. */
const KEYWORD_GROUPS: Array<[readonly UkAllergen[], string[]]> = [
  [['peanuts'], ['peanut', 'peanut butter', 'peanut oil', 'groundnut', 'monkey nut', 'satay']],
  [
    ['tree_nuts'],
    [
      'almond', 'almond butter', 'almond milk', 'hazelnut', 'walnut', 'cashew', 'cashew butter',
      'pecan', 'brazil nut', 'pistachio', 'macadamia', 'marzipan', 'praline', 'frangipane',
    ],
  ],
  [
    ['milk'],
    [
      'milk', 'butter', 'buttermilk', 'cream', 'cheese', 'cheddar', 'mozzarella', 'parmesan',
      'feta', 'halloumi', 'ricotta', 'mascarpone', 'paneer', 'brie', 'yoghurt', 'yogurt', 'ghee',
      'creme fraiche', 'custard', 'whey', 'milk chocolate', 'pesto',
    ],
  ],
  [['eggs'], ['egg', 'mayonnaise', 'mayo', 'meringue', 'aioli']],
  [['eggs', 'cereals_containing_gluten'], ['egg noodle']],
  [
    ['cereals_containing_gluten'],
    [
      'wheat', 'flour', 'bread', 'breadcrumb', 'pasta', 'spaghetti', 'penne', 'fusilli',
      'macaroni', 'lasagne', 'noodle', 'couscous', 'bulgur', 'barley', 'rye', 'oat', 'spelt',
      'semolina', 'pitta', 'naan', 'tortilla', 'seitan', 'beer', 'oat milk',
    ],
  ],
  [['soya', 'cereals_containing_gluten'], ['soy sauce']],
  [['soya'], ['soy', 'soya', 'soya milk', 'soy milk', 'tofu', 'edamame', 'tempeh', 'miso', 'tamari']],
  [
    ['fish'],
    [
      'fish', 'salmon', 'tuna', 'cod', 'haddock', 'mackerel', 'sardine', 'anchovy', 'anchovies',
      'trout', 'pollock', 'plaice', 'sea bass', 'fish sauce', 'worcestershire sauce',
    ],
  ],
  [['crustaceans'], ['prawn', 'shrimp', 'crab', 'lobster', 'crayfish', 'langoustine', 'scampi']],
  [['molluscs'], ['mussel', 'clam', 'oyster', 'oyster sauce', 'squid', 'calamari', 'octopus', 'scallop']],
  [['celery'], ['celery', 'celeriac', 'celery salt']],
  [['mustard'], ['mustard', 'dijon']],
  [['sesame'], ['sesame', 'tahini', 'hummus', 'houmous']],
  [['lupin'], ['lupin']],
  [['sulphites'], ['wine', 'sulphite', 'sulfite', 'dried apricot']],
  [
    [],
    [
      'coconut milk', 'coconut cream', 'cocoa butter', 'butter bean', 'cream of tartar',
      'rice noodle', 'rice flour', 'cornflour', 'corn flour', 'rice milk', 'pine nut', 'eggplant',
    ],
  ],
];

interface AllergenPattern {
  pattern: RegExp;
  allergens: readonly UkAllergen[];
}

// Longest first so a matched phrase uses up its text before shorter keywords run.
const PATTERNS: AllergenPattern[] = KEYWORD_GROUPS.flatMap(([allergens, keywords]) =>
  keywords.map((keyword) => [keyword, allergens] as const),
)
  .sort(([a], [b]) => b.length - a.length)
  .map(([keyword, allergens]) => {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return {
      // Boundary is any non-letter, non-digit, so "butter, softened" still matches.
      pattern: new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:e?s)?(?=[^\\p{L}\\p{N}]|$)`, 'gu'),
      allergens,
    };
  });

/** Hint which UK allergens an ingredient list may contain. Over-suggests on purpose. */
export function suggestAllergens(ingredientNames: readonly string[]): UkAllergen[] {
  const found = new Set<UkAllergen>();

  for (const name of ingredientNames) {
    let text = foldText(normalizeShoppingItemName(name));
    for (const { pattern, allergens } of PATTERNS) {
      text = text.replace(pattern, () => {
        allergens.forEach((allergen) => found.add(allergen));
        return ' ';
      });
    }
  }

  return UK_ALLERGENS.filter((allergen) => found.has(allergen));
}

/** Manual ticks plus any suggestion the person hasn't unticked, in UK_ALLERGENS order. */
export function mergeSuggestedAllergens(
  current: readonly UkAllergen[],
  suggested: readonly UkAllergen[],
  dismissed: readonly UkAllergen[],
): UkAllergen[] {
  const keep = new Set<UkAllergen>(current);
  const skip = new Set<UkAllergen>(dismissed);
  suggested.forEach((allergen) => {
    if (!skip.has(allergen)) keep.add(allergen);
  });
  return UK_ALLERGENS.filter((allergen) => keep.has(allergen));
}

/** Properties for the `recipe_tags_saved` event (web and mobile). Accepted suggestions count only in suggest mode. */
export function recipeTagsSavedProperties(
  formData: { allergens?: readonly string[]; diets?: readonly string[]; ingredients?: readonly { name: string }[] },
  suggestMode: boolean,
  source: 'create' | 'edit'
) {
  const allergens = formData.allergens ?? [];
  const suggested = new Set<string>(
    suggestMode ? suggestAllergens((formData.ingredients ?? []).map((ingredient) => ingredient.name)) : []
  );
  return {
    allergen_count: allergens.length,
    diet_count: formData.diets?.length ?? 0,
    accepted_suggestions: allergens.filter((allergen) => suggested.has(allergen)).length,
    source,
  };
}
