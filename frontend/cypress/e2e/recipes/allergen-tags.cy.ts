const reviewedAt = '2026-12-01T10:00:00.000Z';

const familyProfiles = [
  { id: 11, user_id: 1, display_name: 'Ava', allergens: ['milk'], dietary_consent_at: reviewedAt },
  { id: 12, user_id: null, display_name: 'Sam', diets: ['vegetarian'], dietary_consent_at: reviewedAt },
  { id: 13, user_id: null, display_name: 'Jo', dislikes: ['mushroom'] },
];

const dinner = { id: 3, name: 'Dinner', is_default: true, default_key: 'dinner', assignable: true };
const lunch = { id: 2, name: 'Lunch', is_default: true, default_key: 'lunch', assignable: true };

const ingredient = (recipeId: number, id: number, name: string) => ({ id, recipe_id: recipeId, name, quantity: 1, unit: null });

const recipes = [
  {
    id: 701,
    name: 'Mushroom Risotto',
    allergens: ['milk'],
    diets: [],
    dietary_reviewed_at: reviewedAt,
    ingredients: [ingredient(701, 1, 'chestnut mushrooms'), ingredient(701, 2, 'rice')],
  },
  {
    id: 702,
    name: 'Unchecked Stew',
    ingredients: [ingredient(702, 3, 'beef')],
    categories: [lunch],
  },
  {
    id: 703,
    name: 'Reviewed Satay',
    allergens: [],
    diets: [],
    dietary_reviewed_at: reviewedAt,
    ingredients: [ingredient(703, 4, 'peanut butter')],
  },
  {
    id: 704,
    name: 'Unreviewed Satay',
    ingredients: [ingredient(704, 5, 'peanut butter')],
  },
  {
    id: 705,
    name: 'Safe Soup',
    allergens: [],
    diets: ['vegetarian'],
    dietary_reviewed_at: reviewedAt,
    ingredients: [ingredient(705, 6, 'carrot')],
    categories: [dinner],
  },
  {
    id: 706,
    name: 'Milky Pudding',
    allergens: ['milk'],
    diets: ['vegetarian'],
    dietary_reviewed_at: reviewedAt,
    ingredients: [ingredient(706, 7, 'rice')],
    categories: [lunch],
  },
];

const login = (flags: Record<string, boolean> = { allergen_tags: true }) => {
  cy.mockApi({ recipes, familyProfiles });
  cy.stubFeatureFlags(flags);
  cy.loginViaUi();
};

const openRecipeBook = () => {
  cy.get('[data-testid="nav-recipes"]').click();
  cy.location('pathname').should('eq', '/recipes');
  cy.wait('@apiGetRecipes');
};

const startManualRecipe = () => {
  openRecipeBook();
  cy.get('[data-testid="recipes-new-button"]').click();
  cy.get('[data-testid="recipe-create-method-manual"]').click();
  cy.get('[data-testid="recipe-form-name-input"]').type('Satay Toast');
  cy.get('[data-testid="recipe-form-add-ingredient-button"]').click();
  cy.get('[data-testid="recipe-form-ingredient-name-0"]').type('peanut butter');
  cy.get('[data-testid="recipe-form-add-ingredient-button"]').click();
  cy.get('[data-testid="recipe-form-ingredient-name-1"]').type('butter');
};

describe('Allergen and diet tags', () => {
  describe('with the flag on', () => {
    it('pre-ticks suggested allergens on create and saves only what is left ticked', () => {
      login();
      startManualRecipe();

      cy.get('[data-testid="recipe-allergen-peanuts"]').should('be.checked');
      cy.get('[data-testid="recipe-allergen-milk"]').should('be.checked');
      cy.get('[data-testid="recipe-allergen-suggested-peanuts"]').should('contain', 'Suggested');
      cy.get('[data-testid="recipe-allergen-suggested-milk"]').should('contain', 'Suggested');
      cy.get('[data-testid="recipe-allergen-eggs"]').should('not.be.checked');
      cy.get('[data-testid="recipe-dietary-check-labels"]').should('be.visible');

      cy.get('[data-testid="recipe-allergen-milk"]').uncheck();
      // Editing ingredients again must not re-add a dismissed suggestion
      cy.get('[data-testid="recipe-form-ingredient-name-1"]').type(' and cream');
      cy.get('[data-testid="recipe-allergen-milk"]').should('not.be.checked');

      cy.get('[data-testid="recipe-form-submit-button"]').click();
      cy.wait('@apiCreateRecipe').its('request.body').then((body) => {
        expect(body.allergens).to.deep.equal(['peanuts']);
        expect(body.diets).to.deep.equal([]);
      });
    });

    it('names each person a recipe clashes with', () => {
      login();
      cy.visitApp('/recipes/701');
      cy.wait('@apiGetFamilyProfiles');

      cy.get('[data-testid="recipe-dietary-summary"]').within(() => {
        cy.contains('.badge-warning', 'Milk').should('be.visible');
        cy.get('[data-testid="recipe-dietary-clashes"]').should('have.attr', 'role', 'status');
        cy.get('[data-testid="recipe-clash-11"]').should('contain', 'Ava: allergy to Milk');
        cy.get('[data-testid="recipe-clash-12"]').should('contain', 'Sam: not tagged Vegetarian');
        cy.get('[data-testid="recipe-clash-13"]').should('contain', "Jo: doesn't like mushroom");
        cy.get('[data-testid="recipe-dietary-check-labels"]').should('be.visible');
      });
    });

    it('shows no diet clash on an unchecked recipe', () => {
      login();
      cy.visitApp('/recipes/702');
      cy.wait('@apiGetFamilyProfiles');

      cy.get('[data-testid="recipe-dietary-not-reviewed"]').should('be.visible');
      cy.get('[data-testid="recipe-clash-12"]').should('not.exist');
      cy.get('[data-testid="recipe-dietary-summary"]').should('not.contain', 'Sam: not tagged Vegetarian');
    });

    it('marks an unreviewed recipe and links to edit', () => {
      login();
      cy.visitApp('/recipes/702');

      cy.get('[data-testid="recipe-dietary-not-reviewed"]').should('be.visible');
      cy.get('[data-testid="recipe-dietary-review-link"]').should('contain', 'Check tags').click();
      cy.location('pathname').should('eq', '/recipes/702/edit');
    });

    it('suggests only while a recipe is unreviewed, and saves the tags on edit', () => {
      login();
      cy.visitApp('/recipes/703/edit');
      cy.get('[data-testid="recipe-allergen-peanuts"]').should('exist').and('not.be.checked');
      cy.get('[data-testid="recipe-allergen-suggested-peanuts"]').should('not.exist');

      cy.visitApp('/recipes/704/edit');
      cy.get('[data-testid="recipe-allergen-peanuts"]').should('be.checked');
      cy.get('[data-testid="recipe-diet-vegan"]').check();
      cy.get('[data-testid="recipe-form-submit-button"]').click();
      cy.wait('@apiUpdateRecipe').its('request.body').then((body) => {
        expect(body.allergens).to.deep.equal(['peanuts']);
        expect(body.diets).to.deep.equal(['vegan']);
      });
    });

    it('lands on edit with suggestions after a URL import and sends no tags until Save', () => {
      login();
      cy.intercept('POST', '/api/recipes/import-from-url', {
        statusCode: 200,
        body: { ...recipes[3], family_group_id: 1, created_by: 1, allergens: [], diets: [], dietary_reviewed_at: null, categories: [] },
      }).as('apiImportRecipe');

      openRecipeBook();
      cy.get('[data-testid="recipes-new-button"]').click();
      cy.get('[data-testid="recipe-create-method-import"]').click();
      cy.get('[data-testid="recipe-import-url-input"]').type('https://example.com/satay');
      cy.get('[data-testid="recipe-import-submit-button"]').click();
      cy.wait('@apiImportRecipe');

      cy.location('pathname').should('eq', '/recipes/704/edit');
      cy.get('[data-testid="recipe-allergen-peanuts"]').should('be.checked');
      cy.get('[data-testid="recipe-allergen-suggested-peanuts"]').should('be.visible');
      cy.get('@apiUpdateRecipe.all').should('have.length', 0);

      cy.get('[data-testid="recipe-form-submit-button"]').click();
      cy.wait('@apiUpdateRecipe').its('request.body.allergens').should('deep.equal', ['peanuts']);
    });

    it('filters the list to recipes that are checked and safe for everyone', () => {
      login();
      openRecipeBook();
      cy.wait('@apiGetFamilyProfiles');

      cy.get('[data-testid^="recipe-card-"]').should('have.length', recipes.length);
      cy.get('[data-testid="recipes-safe-filter"]').should('not.be.disabled').check();
      cy.get('[data-testid^="recipe-card-"]').should('have.length', 1);
      cy.get('[data-testid="recipe-card-705"]').should('be.visible');

      cy.get('[data-testid="recipe-category-tab-3"]').click();
      cy.get('[data-testid="recipe-card-705"]').should('be.visible');

      cy.get('[data-testid="recipe-category-tab-2"]').click();
      cy.get('[data-testid^="recipe-card-"]').should('not.exist');
      cy.get('[data-testid="recipes-safe-empty"]').should('contain', 'No checked recipes suit everyone yet');
    });

    it('disables the safe filter when profiles fail to load', () => {
      login();
      cy.intercept('GET', /\/api\/family-groups\/\d+\/members-profiles$/, {
        statusCode: 500,
        body: { message: 'Server error' },
      }).as('apiGetFamilyProfilesFailed');
      openRecipeBook();
      cy.wait('@apiGetFamilyProfilesFailed');

      cy.get('[data-testid="recipes-safe-filter"]').should('be.disabled');
      cy.get('[data-testid="recipes-safe-filter-failed"]').should('be.visible');
    });
  });

  describe('with the flag off', () => {
    it('shows no tags, summary or filter, and sends no tag keys', () => {
      login({});
      cy.wait('@posthogFlags');
      openRecipeBook();
      cy.get('[data-testid="recipe-card-701"]').should('be.visible');
      cy.get('[data-testid="recipes-safe-filter"]').should('not.exist');

      cy.get('[data-testid="recipe-card-701"]').click();
      cy.location('pathname').should('eq', '/recipes/701');
      cy.contains('h1', 'Mushroom Risotto').should('be.visible');
      cy.get('[data-testid="recipe-dietary-summary"]').should('not.exist');

      cy.visitApp('/recipes');
      cy.wait('@apiGetRecipes');
      cy.get('[data-testid="recipes-new-button"]').click();
      cy.get('[data-testid="recipe-create-method-manual"]').click();
      cy.get('[data-testid="recipe-form-name-input"]').type('Satay Toast');
      cy.get('[data-testid="recipe-form-add-ingredient-button"]').click();
      cy.get('[data-testid="recipe-form-ingredient-name-0"]').type('peanut butter');
      cy.get('[data-testid="recipe-allergen-peanuts"]').should('not.exist');
      cy.get('[data-testid="recipe-form-submit-button"]').click();
      cy.wait('@apiCreateRecipe').its('request.body').then((body) => {
        expect(body).not.to.have.property('allergens');
        expect(body).not.to.have.property('diets');
      });
    });
  });
});
