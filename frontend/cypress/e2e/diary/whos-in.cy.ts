const SYNC_URL = /\/api\/meal-diaries\/\d+\/daily-meals\/sync$/;

const familyProfiles = [
  { id: 1, user_id: 1, display_name: 'Alex', age_band: 'adult', portion: 1 },
  { id: 2, user_id: null, display_name: 'Sam', age_band: 'adult', portion: 1 },
  { id: 3, user_id: null, display_name: 'Ava', age_band: 'child', portion: 0.5 },
  { id: 4, user_id: null, display_name: 'Jo', age_band: 'adult', portion: 1 },
];

const recipes = [
  {
    id: 41,
    name: 'Pasta Night',
    portions: 4,
    ingredients: [{ id: 1, recipe_id: 41, name: 'Pasta', quantity: 400, unit: 'g' }],
  },
  {
    id: 42,
    name: 'Toast Topping',
    portions: null,
    ingredients: [{ id: 2, recipe_id: 42, name: 'Bread', quantity: 2, unit: 'slices' }],
  },
];

// ponytail: today's card is always open (past days start collapsed), so the entries go on today.
const today = ((new Date().getDay() + 6) % 7) + 1;

const todayEntries = [
  { day_of_week: today, meal_slot_id: 3, dish: 'Pasta Night', recipe_id: 41 },
  { day_of_week: today, meal_slot_id: 2, dish: 'Toast', recipe_id: null },
];

const previousMondayKey = () => {
  const date = new Date();
  date.setDate(date.getDate() - (today - 1) - 7);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const openDiary = (
  options: { flags?: Record<string, boolean>; entitlementsProfile?: 'premium' | 'free'; diaryEntries?: Array<Record<string, any>> } = {}
) => {
  cy.mockApi({
    familyProfiles,
    recipes,
    diaryEntries: options.diaryEntries ?? todayEntries,
    entitlementsProfile: options.entitlementsProfile,
  });
  cy.stubFeatureFlags(options.flags ?? { whos_in: true });
  cy.loginViaUi();
  cy.location('pathname').should('eq', '/diary');
  cy.wait('@apiGetMealDiary');
};

const expectSyncedEaters = (eaterIds: number[] | null) => {
  cy.wait('@apiSyncMealDiaryDefault').its('request.body.slots.0').should((slot) => {
    expect(slot.meal_slot_id).to.eq(3);
    expect(slot.dish).to.eq('Pasta Night');
    expect(slot.recipe_id).to.eq(41);
    expect(slot.eater_ids).to.deep.eq(eaterIds);
  });
};

describe("Who's in?", () => {
  it('toggles eaters, keeps one person, and resets to everyone', () => {
    openDiary();
    cy.wait('@apiGetFamilyProfiles');

    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-everyone"]').should('have.attr', 'aria-pressed', 'true');
    familyProfiles.forEach((profile) => {
      cy.get(`[data-testid="dinner-eaters"] [data-testid="eater-toggle-${profile.id}"]`).should('have.attr', 'aria-pressed', 'true');
    });
    cy.get('[data-testid="dinner-serves"]').should('have.text', 'Serves 3.5 · recipe makes 4');

    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-4"]').click();
    cy.wait('@apiSyncMealDiaryDefault').its('request.body.slots.0').should((slot) => {
      expect(slot.eater_ids).to.deep.eq([1, 2, 3]);
      expect(slot.baseline.eater_ids).to.eq(null);
    });
    cy.get('[data-testid="dinner-serves"]').should('have.text', 'Serves 2.5 · recipe makes 4');
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-4"]').should('have.attr', 'aria-pressed', 'false');
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-everyone"]').should('have.attr', 'aria-pressed', 'false');

    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-2"]').click();
    expectSyncedEaters([1, 3]);
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-3"]').click();
    expectSyncedEaters([1]);
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-1"]')
      .should('have.attr', 'aria-disabled', 'true')
      .and('have.attr', 'title', 'At least one person needs to be eating')
      .click();
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-1"]').should('have.attr', 'aria-pressed', 'true');
    cy.get('@apiSyncMealDiaryDefault.all').should('have.length', 3);

    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-everyone"]').click();
    expectSyncedEaters(null);
    cy.get('[data-testid="dinner-serves"]').should('have.text', 'Serves 3.5 · recipe makes 4');
  });

  it('carries servings to the recipe and scales the shopping list', () => {
    openDiary();
    cy.wait('@apiGetFamilyProfiles');
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-4"]').click();
    expectSyncedEaters([1, 2, 3]);
    cy.get('[data-testid="dinner-serves"]').should('have.text', 'Serves 2.5 · recipe makes 4');

    cy.get('[data-testid="dinner-recipe-badge"]').click();
    cy.location('pathname').should('eq', '/recipes/41');
    cy.location('search').should('include', 'from=diary').and('include', 'serves=2.5');
    cy.get('[data-testid="recipe-serves"]').should('have.text', 'Serves 2.5 · recipe makes 4');
    cy.get('[data-testid="recipe-serves-hint"]').should('contain.text', 'scaled for 2.5 servings');

    cy.get('[data-testid="recipe-add-to-shopping-list-button"]').click();
    cy.get('[data-testid="recipe-shopping-list-ingredient-1"]').click();
    cy.get('[data-testid="recipe-add-to-list-confirm-button"]').click();
    cy.wait('@apiAddShoppingItemBulk').its('request.body.items.0.name').should('eq', 'Pasta (250 g)');
  });

  it('does not scale a recipe without portions', () => {
    openDiary();
    cy.visitApp('/recipes/42?from=diary&serves=2.5');
    cy.get('[data-testid="recipe-serves"]').should('have.text', 'Serves 2.5');
    cy.get('[data-testid="recipe-serves-hint"]').should(
      'have.text',
      'Add portions to this recipe to scale the shopping list.'
    );
    cy.get('[data-testid="recipe-add-to-shopping-list-button"]').click();
    cy.get('[data-testid="recipe-shopping-list-ingredient-2"]').click();
    cy.get('[data-testid="recipe-add-to-list-confirm-button"]').click();
    cy.wait('@apiAddShoppingItemBulk').its('request.body.items.0.name').should('eq', 'Bread (2 slices)');
  });

  it('shows servings without "recipe makes" on a custom dish', () => {
    openDiary();
    cy.wait('@apiGetFamilyProfiles');
    cy.get('[data-testid="lunch-serves"]').should('have.text', 'Serves 3.5');
  });

  it('disables the picker on a read-only week', () => {
    openDiary({
      entitlementsProfile: 'free',
      diaryEntries: [{ day_of_week: 1, meal_slot_id: 3, dish: 'Pasta Night', recipe_id: 41 }],
    });
    cy.visitApp(`/diary?week=${previousMondayKey()}`);
    cy.get('[data-testid="diary-week-read-only-alert"]').should('be.visible');
    cy.get('[data-testid="day-card-toggle"]').first().click();
    cy.get('[data-testid="dinner-serves"]').should('have.text', 'Serves 3.5 · recipe makes 4');
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-everyone"]').should('be.disabled');
    familyProfiles.forEach((profile) => {
      cy.get(`[data-testid="dinner-eaters"] [data-testid="eater-toggle-${profile.id}"]`).should('be.disabled');
    });
  });

  it('shows nothing new with the flag off', () => {
    openDiary({ flags: { whos_in: false } });
    cy.get('[data-testid="dinner-recipe-badge"]').should('be.visible');
    cy.get('[data-testid="dinner-eaters"]').should('not.exist');
    cy.get('[data-testid="dinner-serves"]').should('not.exist');
    cy.get('[data-testid="dinner-recipe-badge"]').click();
    cy.location('pathname').should('eq', '/recipes/41');
    cy.location('search').should('not.include', 'serves');
  });

  it('shows eater names in an eaters-only conflict', () => {
    openDiary();
    cy.wait('@apiGetFamilyProfiles');
    cy.intercept('POST', SYNC_URL, (req) => {
      const slot = req.body.slots[0];
      req.reply({
        statusCode: 200,
        body: {
          dailyMeals: [],
          results: [
            {
              day_of_week: slot.day_of_week,
              meal_slot_id: slot.meal_slot_id,
              status: 'conflict',
              yours: { dish: slot.dish, recipe_id: slot.recipe_id, eater_ids: slot.eater_ids },
              theirs: { dish: slot.dish, recipe_id: slot.recipe_id, eater_ids: [1, 2] },
              baseline: slot.baseline,
            },
          ],
        },
      });
    }).as('apiSyncConflict');
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-4"]').click();
    cy.wait('@apiSyncConflict');
    cy.get('[data-testid="diary-sync-review"]').should('be.visible');
    cy.get('[data-testid="diary-sync-yours"]').should('contain.text', 'Pasta Night · Alex, Sam, Ava');
    cy.get('[data-testid="diary-sync-theirs"]').should('contain.text', 'Pasta Night · Alex, Sam');
  });
});
