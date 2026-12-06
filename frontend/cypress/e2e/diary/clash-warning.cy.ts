const reviewedAt = '2026-12-01T10:00:00.000Z';

const familyProfiles = [
  { id: 1, user_id: 1, display_name: 'Alex' },
  { id: 2, user_id: null, display_name: 'Ava', age_band: 'child', portion: 0.5, allergens: ['milk'], dislikes: ['mushroom'], dietary_consent_at: reviewedAt },
  { id: 3, user_id: null, display_name: 'Sam', diets: ['vegetarian'], dietary_consent_at: reviewedAt },
];

const ingredient = (recipeId: number, id: number, name: string) => ({ id, recipe_id: recipeId, name, quantity: 1, unit: null });

const recipes = [
  {
    id: 51,
    name: 'Creamy Pasta',
    allergens: ['milk'],
    diets: [],
    dietary_reviewed_at: reviewedAt,
    ingredients: [ingredient(51, 1, 'Chestnut mushrooms'), ingredient(51, 2, 'Pasta')],
  },
  {
    id: 52,
    name: 'Cheese Toastie',
    allergens: ['milk'],
    diets: [],
    dietary_reviewed_at: null,
    ingredients: [ingredient(52, 3, 'Bread'), ingredient(52, 4, 'Cheddar')],
  },
  {
    id: 53,
    name: 'Veg Curry',
    allergens: [],
    diets: ['vegan'],
    dietary_reviewed_at: reviewedAt,
    ingredients: [ingredient(53, 5, 'Chickpeas')],
  },
];

// ponytail: today's card is always open (past days start collapsed), so the entries go on today.
const today = ((new Date().getDay() + 6) % 7) + 1;

const todayEntries = [
  { day_of_week: today, meal_slot_id: 3, dish: 'Creamy Pasta', recipe_id: 51 },
  { day_of_week: today, meal_slot_id: 2, dish: 'Toast', recipe_id: null },
];

const previousMondayKey = () => {
  const date = new Date();
  date.setDate(date.getDate() - (today - 1) - 7);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const openDiary = (
  options: { flags?: Record<string, boolean>; entitlementsProfile?: 'premium' | 'free'; diaryEntries?: Array<Record<string, any>>; beforeLogin?: () => void } = {}
) => {
  cy.mockApi({
    familyProfiles,
    recipes,
    diaryEntries: options.diaryEntries ?? todayEntries,
    entitlementsProfile: options.entitlementsProfile,
  });
  cy.stubFeatureFlags(options.flags ?? { whos_in: true, allergen_tags: true });
  options.beforeLogin?.();
  cy.visitApp('/login');
  // Capture is off on localhost, so spy on the consent-gated track wrapper itself
  cy.get('#__nuxt').then(($root) => {
    const app = ($root[0] as HTMLElement & { __vue_app__: any }).__vue_app__;
    cy.stub(app.config.globalProperties.$posthog, 'track').as('track');
  });
  cy.get('[data-testid="login-email-input"]').clear().type('user@example.com');
  cy.get('[data-testid="login-password-input"]').clear().type('password123');
  cy.get('[data-testid="login-submit-button"]').click();
  cy.wait('@apiLogin');
  cy.location('pathname').should('eq', '/diary');
  cy.wait('@apiGetMealDiary');
};

const badge = '[data-testid="dinner-clash-badge"]';
const panel = '[data-testid="dinner-clash-panel"]';

describe('Clash warnings', () => {
  it('names who the dinner does not suit and explains why', () => {
    openDiary();
    cy.wait('@apiGetFamilyProfiles');

    cy.get(badge)
      .should('have.text', 'Ava +1')
      .and('have.attr', 'aria-expanded', 'false')
      .and('have.attr', 'aria-label', "Dinner doesn't suit Ava, Sam. Show why");
    cy.get('@track').should('have.been.calledWith', 'diary_clash_shown', {
      allergen_count: 1,
      diet_count: 1,
      dislike_count: 1,
      eater_count: 2,
      surface: 'entry',
      recipe_reviewed: true,
    });

    cy.get(badge).click().should('have.attr', 'aria-expanded', 'true');
    cy.get(badge).invoke('attr', 'aria-controls').then((panelId) => {
      cy.get(panel).should('have.attr', 'id', panelId);
    });
    cy.get(panel).within(() => {
      cy.contains("Doesn't suit everyone").should('be.visible');
      cy.get('[data-testid="clash-row-2"]')
        .should('contain', 'Ava: allergy to Milk')
        .and('contain', "Ava: doesn't like mushroom");
      cy.get('[data-testid="clash-row-3"]').should('contain', 'Sam: not tagged Vegetarian');
      cy.contains('Check labels, suggestions can miss things.').should('be.visible');
    });

    cy.get(badge).type('{esc}');
    cy.get(panel).should('not.exist');
    cy.get(badge).should('have.attr', 'aria-expanded', 'false').and('have.focus');
  });

  it("follows Who's in? eaters", () => {
    openDiary();
    cy.wait('@apiGetFamilyProfiles');

    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-2"]').click();
    cy.get(badge).should('have.text', 'Sam');
    cy.get('[data-testid="dinner-eaters"] [data-testid="eater-toggle-3"]').click();
    cy.get(badge).should('not.exist');
  });

  it('shows no badge on a custom dish', () => {
    openDiary();
    cy.wait('@apiGetFamilyProfiles');
    cy.get(badge).should('be.visible');
    cy.get('[data-testid="lunch-custom-badge"]').should('be.visible');
    cy.get('[data-testid="lunch-clash-badge"]').should('not.exist');
  });

  it('warns in the picker without blocking Save', () => {
    openDiary();
    cy.wait('@apiGetFamilyProfiles');

    cy.get('[data-testid="edit-dinner-button"]').click();
    cy.get('[data-testid="set-meal-clash-warning"]').should('contain', 'Ava: allergy to Milk');

    cy.get('[data-testid="set-meal-recipe-select"]').select('53');
    cy.get('[data-testid="set-meal-clash-warning"]').should('not.exist');

    cy.get('[data-testid="set-meal-recipe-select"]').select('52');
    cy.get('[data-testid="set-meal-clash-warning"]')
      .should('have.attr', 'role', 'status')
      .and('contain', 'Ava: allergy to Milk')
      .and('contain', 'Check labels, suggestions can miss things.')
      .and('not.contain', 'Sam')
      .and('not.contain', 'Vegetarian');
    cy.get('@track').should('have.been.calledWith', 'diary_clash_shown', {
      allergen_count: 1,
      diet_count: 0,
      dislike_count: 0,
      eater_count: 1,
      surface: 'picker',
      recipe_reviewed: false,
    });

    cy.get('[data-testid="set-meal-save-button"]').should('not.be.disabled').click();
    cy.wait('@apiPatchMealDiary').its('request.body.dinner_recipe_id').should('eq', 52);
    cy.get('@track').should('have.been.calledWith', 'diary_clash_overridden', {
      allergen_count: 1,
      diet_count: 0,
      dislike_count: 0,
      eater_count: 1,
    });
  });

  it("checks the whole family when Who's in? is off", () => {
    openDiary({ flags: { allergen_tags: true } });
    cy.wait('@apiGetFamilyProfiles');
    cy.wait('@apiGetRecipes');
    cy.get('[data-testid="dinner-eaters"]').should('not.exist');
    cy.get(badge).should('have.text', 'Ava +1');
  });

  it('shows nothing with the flag off', () => {
    openDiary({ flags: {} });
    cy.wait('@posthogFlags');
    cy.get('[data-testid="dinner-recipe-badge"]').should('be.visible');
    cy.get(badge).should('not.exist');
    cy.get('@apiGetFamilyProfiles.all').should('have.length', 0);
  });

  it("shows no badge with only Who's in? on", () => {
    openDiary({ flags: { whos_in: true } });
    cy.wait('@apiGetFamilyProfiles');
    cy.get('[data-testid="dinner-eaters"]').should('be.visible');
    cy.get(badge).should('not.exist');
  });

  it('shows no badge and no error when profiles fail to load', () => {
    openDiary({
      beforeLogin: () => {
        cy.intercept('GET', /\/api\/family-groups\/\d+\/members-profiles$/, {
          statusCode: 500,
          body: { message: 'Server error' },
        }).as('apiGetFamilyProfilesFailed');
      },
    });
    cy.wait('@apiGetFamilyProfilesFailed');
    cy.get('[data-testid="dinner-recipe-badge"]').should('be.visible');
    cy.get(badge).should('not.exist');
    cy.get('[data-testid="diary-load-error"]').should('not.exist');
  });

  it('still shows and opens on a read-only week', () => {
    openDiary({
      entitlementsProfile: 'free',
      diaryEntries: [{ day_of_week: 1, meal_slot_id: 3, dish: 'Creamy Pasta', recipe_id: 51 }],
    });
    cy.visitApp(`/diary?week=${previousMondayKey()}`);
    cy.get('[data-testid="diary-week-read-only-alert"]').should('be.visible');
    cy.get('[data-testid="day-card-toggle"]').first().click();
    cy.get('[data-testid="edit-dinner-button"]').should('not.exist');
    cy.get(badge).should('have.text', 'Ava +1').click();
    cy.get(panel).find('[data-testid="clash-row-2"]').should('contain', 'Ava: allergy to Milk');
  });
});
