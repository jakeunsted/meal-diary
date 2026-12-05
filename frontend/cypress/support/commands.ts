import { installMockApi } from './mockApi';

interface MockApiOptions {
  userWithoutFamilyGroup?: boolean;
  entitlementsProfile?: 'premium' | 'free' | 'trialExpired' | 'paymentFailed' | 'trialExhausted' | 'customMealNamesLapse' | 'customMealNamesLapseNonOwner' | 'alreadyDefault';
  failResetMealSlots?: boolean;
  recipes?: Array<Record<string, any>>;
  recipeCategories?: Array<Record<string, any>>;
  familyProfiles?: Array<Record<string, any>>;
  diaryEntries?: Array<Record<string, any>>;
}

interface LoginViaUiOptions {
  email?: string;
  password?: string;
}

const stubEventSource = (win: Window) => {
  // ponytail: extends EventTarget so listener-style consumers (Nuxt 4 dev error badge) don't throw
  class FakeEventSource extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSED = 2;

    readyState = FakeEventSource.OPEN;
    onopen: ((event: Event) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    url: string;

    constructor(url: string) {
      super();
      this.url = url;
      setTimeout(() => {
        if (this.onopen) {
          this.onopen(new Event('open'));
        }
      }, 0);
    }

    close() {
      this.readyState = FakeEventSource.CLOSED;
    }
  }

  Object.defineProperty(win, 'EventSource', {
    value: FakeEventSource,
    writable: true,
    configurable: true,
  });
};

const stubClipboard = (win: Window) => {
  const clipboard = {
    writeText: () => Promise.resolve(),
  };
  Object.defineProperty(win.navigator, 'clipboard', {
    value: clipboard,
    writable: true,
    configurable: true,
  });
};

Cypress.Commands.add('mockApi', (options: MockApiOptions = {}) => {
  installMockApi(options);
});

Cypress.Commands.add('visitApp', (url: string, options: Partial<Cypress.VisitOptions> = {}) => {
  const existingOnBeforeLoad = options.onBeforeLoad;
  cy.visit(url, {
    ...options,
    onBeforeLoad(win) {
      stubEventSource(win);
      stubClipboard(win);
      if (existingOnBeforeLoad) {
        existingOnBeforeLoad(win);
      }
    },
  });
  // Typing before hydration gets wiped by Vue, so wait until the app has mounted.
  cy.get('#__nuxt').should(($root) => {
    expect(($root[0] as HTMLElement & { __vue_app__?: unknown }).__vue_app__).to.exist;
  });
});

// Answers PostHog's flags request (any host) with exactly these flags; unlisted flags are off
Cypress.Commands.add('stubFeatureFlags', (flags: Record<string, boolean>) => {
  cy.intercept(/\/flags\/?\?/, {
    statusCode: 200,
    body: {
      featureFlags: flags,
      featureFlagPayloads: {},
      flags: Object.fromEntries(
        Object.entries(flags).map(([key, enabled]) => [key, { key, enabled, variant: undefined, metadata: {}, reason: {} }])
      ),
      errorsWhileComputingFlags: false,
    },
  }).as('posthogFlags');
});

Cypress.Commands.add('loginViaUi', (options: LoginViaUiOptions = {}) => {
  cy.visitApp('/login');
  cy.get('[data-testid="login-email-input"]').clear().type(options.email || 'user@example.com');
  cy.get('[data-testid="login-password-input"]').clear().type(options.password || 'password123');
  cy.get('[data-testid="login-submit-button"]').click();
  cy.wait('@apiLogin');
});

declare global {
  namespace Cypress {
    interface Chainable {
      mockApi(options?: MockApiOptions): Chainable<void>;
      visitApp(url: string, options?: Partial<VisitOptions>): Chainable<void>;
      loginViaUi(options?: LoginViaUiOptions): Chainable<void>;
      stubFeatureFlags(flags: Record<string, boolean>): Chainable<void>;
    }
  }
}

export {};
