import { createEntitlementsFixture } from '../../support/mockApi';

const stubFreeEntitlements = (usage: { familyMemberCount?: number; recipeCount?: number }) => {
  cy.intercept('GET', /\/api\/family-groups\/\d+\/entitlements$/, {
    statusCode: 200,
    body: createEntitlementsFixture({ plan: 'free', usage }),
  }).as('apiGetEntitlements');
};

describe('Free tier', () => {
  describe('recipes', () => {
    beforeEach(() => {
      cy.mockApi({ entitlementsProfile: 'free' });
      stubFreeEntitlements({ recipeCount: 10 });
      cy.loginViaUi();
      cy.wait('@apiGetEntitlements');
      cy.get('[data-testid="nav-recipes"]').click();
      cy.location('pathname').should('eq', '/recipes');
      cy.wait('@apiGetRecipes');
    });

    it('creates an 11th recipe with no limit alert', () => {
      cy.get('[data-testid="recipes-usage-label"]').should('have.text', '10 recipes');
      cy.get('[data-testid="recipes-limit-alert"]').should('not.exist');
      cy.get('[data-testid="recipes-new-button"]').should('not.be.disabled').click();
      cy.location('pathname').should('eq', '/recipes/create');
      cy.get('[data-testid="recipe-create-method-manual"]').click();
      cy.get('[data-testid="recipe-form-name-input"]').type('Eleventh Recipe');
      cy.get('[data-testid="recipe-form-submit-button"]').click();

      cy.wait('@apiCreateRecipe');
      cy.location('pathname').should('match', /\/recipes\/\d+$/);
      cy.contains('Eleventh Recipe').should('be.visible');
    });

    it('adds recipe ingredients to the shopping list', () => {
      cy.get('[data-testid^="recipe-card-"]').first().click();
      cy.location('pathname').should('match', /\/recipes\/\d+$/);
      cy.get('[data-testid="recipe-shopping-list-premium-hint"]').should('not.exist');
      cy.get('[data-testid="recipe-add-to-shopping-list-button"]').should('not.be.disabled').click();
      cy.get('[data-testid="recipe-add-to-shopping-list-modal"]').should('be.visible');
      cy.get('[data-testid="recipe-shopping-list-select-all"]').click();
      cy.get('[data-testid="recipe-add-to-list-confirm-button"]').should('not.be.disabled').click();

      cy.wait('@apiAddShoppingItemBulk');
      cy.get('[data-testid="paywall-modal"]').should('not.have.class', 'modal-open');
    });
  });

  describe('family members', () => {
    const visitProfile = (familyMemberCount: number) => {
      cy.mockApi({ entitlementsProfile: 'free' });
      stubFreeEntitlements({ familyMemberCount });
      cy.loginViaUi();
      cy.wait('@apiGetEntitlements');
      cy.get('[data-testid="nav-profile"]').click();
      cy.location('pathname').should('eq', '/profile');
      cy.wait('@apiGetFamilyMembers');
    };

    [2, 3].forEach((familyMemberCount) => {
      it(`opens the invite modal with ${familyMemberCount} members`, () => {
        visitProfile(familyMemberCount);
        cy.get('[data-testid="profile-family-member-limit-message"]').should('not.exist');
        cy.get('[data-testid="profile-add-family-member-button"]').should('not.be.disabled').click();
        cy.get('[data-testid="profile-invite-link-input"]').should('be.visible');
      });
    });

    it('disables adding a 5th member at 4 members', () => {
      visitProfile(4);
      cy.get('[data-testid="profile-add-family-member-button"]').should('be.disabled');
      cy.get('[data-testid="profile-family-member-limit-message"]')
        .should('be.visible')
        .and('contain.text', 'Your plan allows up to 4 family members.');
    });

    it('shows the family-full error when a 5th person joins', () => {
      cy.mockApi({ userWithoutFamilyGroup: true });
      // Same shape as server/api/family-groups/join.post.ts: createError nests the API payload under data
      cy.intercept('POST', '/api/family-groups/join', {
        statusCode: 403,
        body: {
          statusCode: 403,
          statusMessage: 'ENTITLEMENT_REQUIRED',
          message: 'ENTITLEMENT_REQUIRED',
          data: {
            code: 'ENTITLEMENT_REQUIRED',
            feature: 'family_members',
            plan: 'free',
            upgradeUrl: '/plans',
          },
        },
      }).as('apiJoinFamilyGroup');
      cy.loginViaUi();
      cy.location('pathname').should('eq', '/registration/step-2');

      cy.get('[data-testid="family-tab-join"]').click();
      cy.get('[data-testid="family-join-key-input"]').type('FAMILY-TEST-123');
      cy.get('[data-testid="family-submit-button"]').click();

      cy.wait('@apiJoinFamilyGroup');
      cy.location('pathname').should('eq', '/registration/step-2');
      cy.get('[data-testid="family-error-message"]').should(
        'contain.text',
        'This family group is full. The owner needs to upgrade to Family Plus before new members can join.',
      );
    });
  });

  it('shows the free plan values on /plans', () => {
    cy.mockApi({ entitlementsProfile: 'free' });
    cy.loginViaUi();
    cy.visitApp('/plans');
    cy.contains('tr', 'Family members').find('td').eq(1).should('have.text', '4');
    cy.contains('tr', 'Recipes').find('td').eq(1).should('have.text', '∞');
    cy.contains('tr', 'Add recipe ingredients to shopping list').find('td').eq(1).should('have.text', '✓');
    cy.contains('Shared meal diary, unlimited recipes and shopping list for up to 4 people.').should('be.visible');
  });
});
