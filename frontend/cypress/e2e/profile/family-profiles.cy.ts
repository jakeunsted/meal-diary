const openProfilePage = () => {
  cy.loginViaUi();
  cy.get('[data-testid="nav-profile"]').click();
  cy.location('pathname').should('eq', '/profile');
  cy.wait('@apiGetFamilyProfiles');
};

const rowFor = (name: string) => cy.contains('[data-testid="family-profile-row"]', name);

const addChildWithMilk = (name: string) => {
  cy.get('[data-testid="family-profiles-add"]').click();
  cy.get('[data-testid="family-profile-name-input"]').type(name);
  cy.get('[data-testid="family-profile-age-band-select"]').select('child');
  cy.get('[data-testid="family-profile-portion-select"]').should('have.value', '0.5');
  cy.get('[data-testid="family-profile-allergen-milk"]').check();
};

describe('Family profiles', () => {
  describe('with the flag on', () => {
    beforeEach(() => {
      cy.mockApi();
      cy.stubFeatureFlags({ family_profiles: true });
    });

    it('adds, edits and removes a person, and blocks removing a linked profile', () => {
      openProfilePage();

      cy.contains("Who's in the family").should('be.visible');
      rowFor('Meal').within(() => {
        cy.get('[data-testid="family-profile-linked-hint"]').should('be.visible');
        cy.get('[data-testid="family-profile-remove"]').should('be.disabled');
      });

      addChildWithMilk('Ava');
      cy.get('[data-testid="family-profile-dietary-consent"]').check();
      cy.get('[data-testid="family-profile-save"]').click();
      cy.wait('@apiCreateFamilyProfile').its('request.body').should('include', {
        display_name: 'Ava',
        age_band: 'child',
        portion: 0.5,
        dietary_consent: true,
      });
      rowFor('Ava').within(() => {
        cy.contains('.badge-warning', 'Milk').should('be.visible');
        cy.contains('Child (4–12)').should('be.visible');
      });

      rowFor('Ava').find('[data-testid="family-profile-edit"]').click();
      cy.get('[data-testid="family-profile-dietary-consent"]').should('not.exist');
      cy.get('[data-testid="family-profile-dislikes-input"]').type('mushrooms');
      cy.get('[data-testid="family-profile-save"]').click();
      cy.wait('@apiUpdateFamilyProfile').its('request.body.dislikes').should('deep.equal', ['mushrooms']);
      cy.get('[data-testid="family-profile-editor"]').should('not.be.visible');

      rowFor('Ava').find('[data-testid="family-profile-remove"]').click();
      cy.contains('Remove Ava?').should('be.visible');
      cy.get('[data-testid="family-profile-remove-confirm"]').click();
      cy.wait('@apiDeleteFamilyProfile');
      cy.contains('[data-testid="family-profile-row"]', 'Ava').should('not.exist');
    });

    it('requires consent before saving allergies', () => {
      openProfilePage();

      addChildWithMilk('Ava');
      cy.get('[data-testid="family-profile-dietary-consent"]').should('not.be.checked');
      cy.get('[data-testid="family-profile-save"]').click();
      cy.get('[data-testid="family-profile-error-dietary_consent"]')
        .should('contain.text', 'Tick to confirm before saving allergies or diets');
      cy.get('@apiCreateFamilyProfile.all').should('have.length', 0);

      cy.get('[data-testid="family-profile-dietary-consent"]').check();
      cy.get('[data-testid="family-profile-save"]').click();
      cy.wait('@apiCreateFamilyProfile');
      rowFor('Ava').contains('.badge-warning', 'Milk').should('be.visible');
    });

    it('shows name errors without sending a request', () => {
      openProfilePage();

      cy.get('[data-testid="family-profiles-add"]').click();
      cy.get('[data-testid="family-profile-save"]').click();
      cy.get('[data-testid="family-profile-error-display_name"]').should('contain.text', 'Enter a name');

      // maxlength stops typing at 32, so set the value directly
      cy.get('[data-testid="family-profile-name-input"]').invoke('val', 'a'.repeat(33)).trigger('input');
      cy.get('[data-testid="family-profile-save"]').click();
      cy.get('[data-testid="family-profile-error-display_name"]').should('contain.text', 'Use 32 characters or fewer');
      cy.get('@apiCreateFamilyProfile.all').should('have.length', 0);
    });

    it('maps server field errors to the form', () => {
      cy.intercept('POST', /\/api\/family-groups\/\d+\/members-profiles$/, {
        statusCode: 400,
        body: {
          code: 'family_profile_invalid',
          message: 'Invalid family profile',
          errors: [{ field: 'dislikes', code: 'too_many' }],
        },
      }).as('apiCreateFamilyProfileInvalid');
      openProfilePage();

      cy.get('[data-testid="family-profiles-add"]').click();
      cy.get('[data-testid="family-profile-name-input"]').type('Ava');
      cy.get('[data-testid="family-profile-save"]').click();
      cy.wait('@apiCreateFamilyProfileInvalid');
      cy.get('[data-testid="family-profile-error-dislikes"]').should('contain.text', 'Up to 20 dislikes');
      cy.get('[data-testid="family-profile-editor"]').should('be.visible');
    });

    it("makes another member's allergies and diets read-only", () => {
      openProfilePage();

      rowFor('family_member').find('[data-testid="family-profile-edit"]').click();
      cy.get('[data-testid="family-profile-allergen-milk"]').should('be.disabled');
      cy.get('[data-testid="family-profile-diet-vegan"]').should('be.disabled');
      cy.get('[data-testid="family-profile-dietary-self-only"]')
        .should('contain.text', 'Only family_member can change their allergies and diets');
    });
  });

  describe('onboarding with the flag on', () => {
    it('goes from step 2 to step 3 and skips to the diary', () => {
      cy.mockApi({ userWithoutFamilyGroup: true });
      cy.stubFeatureFlags({ family_profiles: true });
      cy.loginViaUi();
      cy.location('pathname').should('eq', '/registration/step-2');
      cy.wait('@posthogFlags');

      cy.get('[data-testid="family-tab-create"]').click();
      cy.get('[data-testid="family-create-name-input"]').type('My Cypress Family');
      cy.get('[data-testid="family-submit-button"]').click();
      cy.wait('@apiCreateFamilyGroup');

      cy.location('pathname').should('eq', '/registration/step-3');
      cy.contains('Add the people you cook for').should('be.visible');
      rowFor('Meal').should('be.visible');
      cy.get('[data-testid="family-profiles-onboarding-continue"]').should('contain.text', 'Skip for now').click();
      cy.location('pathname').should('eq', '/diary');
    });
  });

  describe('with the flag off', () => {
    it('hides the section on the profile page', () => {
      cy.mockApi();
      cy.stubFeatureFlags({ family_profiles: false });
      cy.loginViaUi();
      cy.get('[data-testid="nav-profile"]').click();
      cy.location('pathname').should('eq', '/profile');
      cy.wait('@apiGetFamilyMembers');
      cy.get('[data-testid="family-profiles"]').should('not.exist');
    });

    it('sends step 2 straight to the diary', () => {
      cy.mockApi({ userWithoutFamilyGroup: true });
      cy.stubFeatureFlags({ family_profiles: false });
      cy.loginViaUi();
      cy.location('pathname').should('eq', '/registration/step-2');

      cy.get('[data-testid="family-tab-create"]').click();
      cy.get('[data-testid="family-create-name-input"]').type('My Cypress Family');
      cy.get('[data-testid="family-submit-button"]').click();
      cy.wait('@apiCreateFamilyGroup');
      cy.location('pathname').should('eq', '/diary');
    });
  });
});
