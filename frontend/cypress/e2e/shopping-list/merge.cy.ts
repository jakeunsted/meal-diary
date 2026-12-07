const ingredient = (recipeId: number, id: number, name: string, quantity: number, unit: string | null) => ({
  id,
  recipe_id: recipeId,
  name,
  quantity,
  unit,
});

const recipes = [
  {
    id: 801,
    name: 'Onion Soup',
    ingredients: [ingredient(801, 1, 'Onions', 200, 'g'), ingredient(801, 2, 'Stock', 1, 'l')],
  },
  {
    id: 802,
    name: 'Onion Tart',
    ingredients: [ingredient(802, 3, 'Onions', 2, null), ingredient(802, 4, 'Pastry', 1, null)],
  },
];

const addRecipeToList = (name: string) => {
  cy.get('[data-testid="nav-recipes"]').click();
  cy.wait('@apiGetRecipes');
  cy.contains('[data-testid^="recipe-card-"]', name).click();
  cy.get('[data-testid="recipe-add-to-shopping-list-button"]').click();
  cy.get('[data-testid="recipe-shopping-list-select-all"]').click();
  cy.get('[data-testid="recipe-add-to-list-confirm-button"]').click();
};

describe('Merge on add', () => {
  beforeEach(() => {
    cy.mockApi({ recipes, shoppingItems: [{ name: 'Onions (300 g)', category: 'fruit_veg' }] });
    cy.stubFeatureFlags({ merge_on_add: true });
    cy.loginViaUi();
  });

  it('folds two recipes sharing onions into one item and reports the merge', () => {
    addRecipeToList('Onion Soup');
    cy.wait('@apiAddShoppingItemBulk').its('request.body.merge').should('eq', true);
    cy.contains('Added 1, merged 1 into items already on your list').should('be.visible');
    // Both adds show the same text, so the first toast must be gone before checking the second.
    cy.contains('Added 1, merged 1 into items already on your list', { timeout: 8000 }).should('not.exist');

    addRecipeToList('Onion Tart');
    cy.wait('@apiAddShoppingItemBulk')
      .its('response.body.data')
      .should('deep.include', { added_count: 1, merged_count: 1 });
    cy.contains('Added 1, merged 1 into items already on your list').should('be.visible');

    cy.get('[data-testid="nav-shopping-list"]').click();
    cy.contains('Onions (500 g + 2)').should('be.visible');
    cy.contains('Onions (300 g)').should('not.exist');
    cy.contains('Onions (2)').should('not.exist');
  });

  it('adds without merging when the flag is off', () => {
    cy.stubFeatureFlags({});
    cy.reload();
    addRecipeToList('Onion Soup');
    cy.wait('@apiAddShoppingItemBulk').its('request.body').should('not.have.property', 'merge');
    cy.contains('Added 2 items to your shopping list').should('be.visible');
  });
});
