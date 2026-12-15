// https://nuxt.com/docs/api/configuration/nuxt-config
import tailwindcss from "@tailwindcss/vite";

function getViteAllowedHosts(): string[] {
  const hosts = new Set<string>(['localhost', '127.0.0.1', '.mealdiary.co.uk']);

  if (process.env.ORIGIN) {
    try {
      hosts.add(new URL(process.env.ORIGIN).hostname);
    } catch {
      // ignore invalid ORIGIN
    }
  }

  return [...hosts];
}

export default defineNuxtConfig({
  compatibilityDate: '2024-11-01',
  // Keep the existing root layout so `~` still points at this package.
  srcDir: '.',
  dir: {
    app: 'app',
  },
  transpile: ['@meal-diary/shared'],
  devtools: { enabled: false },
  devServer: {
    host: '0.0.0.0', // Listen on all interfaces so other devices and Docker can connect
    port: 3000,
  },
  runtimeConfig: {
    apiInternalUrl: process.env.API_INTERNAL_URL || '',
    webhookSharedSecret: process.env.WEBHOOK_SHARED_SECRET || '',
    posthogKey: process.env.POSTHOG_KEY || '',
    posthogHost: process.env.POSTHOG_HOST || 'https://prxhg.mealdiary.co.uk',
    public: {
      baseUrl: process.env.BASE_URL || 'https://api.mealdiary.co.uk',
      origin: process.env.ORIGIN,
      appleServicesId: process.env.APPLE_SERVICES_ID || '',
      posthogPublicKey:
        process.env.POSTHOG_PUBLIC_KEY ||
        'phc_pPO4l7ghvIVDevpRKbW1WOOWQuhvTt4vpn8uV1DFuSN',
      posthogHost: process.env.POSTHOG_HOST || 'https://prxhg.mealdiary.co.uk',
      posthogDefaults: '2025-11-30',
      // GA4 is dormant unless this is set; analytics still gated on consent
      gaMeasurementId: process.env.GA_MEASUREMENT_ID || ''
    }
  },
  app: {
    // head: {
    //   viewport: 'width=device-width, initial-scale=1, user-scalable=no, viewport-fit=cover, height=device-height',
    //   meta: [
    //     { name: 'viewport', content: 'width=device-width, initial-scale=1, user-scalable=no, viewport-fit=cover, height=device-height' }
    //   ]
    // }
  },
  css: [
    '~/assets/css/main.css',
    '~/assets/css/main.scss',
    '@fortawesome/fontawesome-svg-core/styles.css',
  ],
  vite: {
    plugins: [tailwindcss() as any],
    server: {
      // Required when accessing the dev server via a custom domain (e.g. dev.mealdiary.co.uk)
      allowedHosts: getViteAllowedHosts(),
    },
  },
  modules: [
    '@vesp/nuxt-fontawesome',
    '@pinia/nuxt',
    '@formkit/auto-animate/nuxt',
    '@nuxtjs/i18n',
  ],
  fontawesome: {
    component: 'fa',
    icons: {
      solid: [
        'house',
        'wand-magic-sparkles',
        'list', 
        'plus',
        'circle-user',
        'chevron-left',
        'chevron-right',
        'chevron-up',
        'chevron-down',
        'xmark',
        'pencil',
        'grip',
        'grip-vertical',
        'folder',
        'ellipsis-vertical',
        'copy',
        'pen',
        'apple-whole',
        'fish',
        'cheese',
        'bread-slice',
        'snowflake',
        'shopping-bag',
        'mug-hot',
        'cookie',
        'utensils',
        'archive',
        'fire',
        'wine-glass',
        'cake',
        'spray-can',
        'broom',
        'baby',
        'paw',
        'box',
        'book-open',
        'trash',
        'magnifying-glass',
        'circle-plus',
        'circle-minus',
        'calendar-day',
        'arrows-rotate',
        'cog',
        'bars',
        'circle-info',
        'triangle-exclamation',
      ],
      brands: [],
      regular: [],
    },
  },
  i18n: {
    locales: [
      { code: 'en', language: 'en-US', name: 'English', file: 'en.json' },
    ],
    defaultLocale: "en",
    strategy: "prefix_except_default",
    langDir: 'locales/',
    lazy: true,
    bundle: {
      optimizeTranslationDirective: false,
    },
  },
})