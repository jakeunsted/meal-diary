<script setup lang="ts">
const { t } = useI18n();
const { webAppUrl, privacyUrl, termsUrl } = useAppLinks();
const { trackNavClick, trackWebAppCta } = useMarketingAnalytics();
const { $openCookiePreferences } = useNuxtApp();

const year = new Date().getFullYear();

const guides = computed(() => [
  { to: '/nut-free-family-meal-plan', label: t('guides.nutFree.nav'), event: 'footer_guide_nut_free' },
  { to: '/meal-planner-for-picky-eaters', label: t('guides.pickyEaters.nav'), event: 'footer_guide_picky_eaters' },
  { to: '/family-meal-planner-allergies', label: t('guides.allergies.nav'), event: 'footer_guide_allergies' },
  { to: '/dairy-free-family-meal-plan', label: t('guides.dairyFree.nav'), event: 'footer_guide_dairy_free' },
  { to: '/gluten-free-family-meal-plan', label: t('guides.glutenFree.nav'), event: 'footer_guide_gluten_free' },
  { to: '/vegetarian-and-meat-eaters-meal-planner', label: t('guides.mixedDiets.nav'), event: 'footer_guide_mixed_diets' },
  { to: '/free-family-meal-planner-uk', label: t('guides.freePlanner.nav'), event: 'footer_guide_free_planner' },
  { to: '/ai-weekly-meal-plan-for-families', label: t('guides.fillMyWeek.nav'), event: 'footer_guide_fill_my_week' },
  { to: '/import-recipes-from-instagram-tiktok', label: t('guides.socialImport.nav'), event: 'footer_guide_social_import' },
  { to: '/import-recipe-from-photo', label: t('guides.photoImport.nav'), event: 'footer_guide_photo_import' },
  { to: '/shared-family-shopping-list-app', label: t('guides.sharedShopping.nav'), event: 'footer_guide_shared_shopping' },
  { to: '/meal-diary-vs-plan-to-eat', label: t('guides.vsPlanToEat.nav'), event: 'footer_guide_vs_plan_to_eat' },
  { to: '/meal-diary-vs-samsung-food', label: t('guides.vsSamsungFood.nav'), event: 'footer_guide_vs_samsung_food' },
]);

const handleNavClick = (key: string) => {
  trackNavClick(key);
};

const handleOpenApp = () => {
  trackWebAppCta('footer');
};

const handleCookiePreferences = () => {
  try {
    ($openCookiePreferences as (() => void) | undefined)?.();
  } catch {
    /* ignore */
  }
};
</script>

<template>
  <footer class="mt-auto border-t border-white/10 bg-ink-900 text-ink-200">
    <div class="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-3 lg:grid-cols-[1.6fr_repeat(4,minmax(0,1fr))] lg:px-8">
      <div class="md:col-span-1">
        <p class="flex items-center gap-2.5 font-display text-2xl font-semibold text-white">
          <img
            src="/logo-72.png"
            alt=""
            width="36"
            height="36"
            class="size-9 rounded-xl"
            decoding="async"
            loading="lazy"
            aria-hidden="true"
          >
          <span>{{ t('brand.name') }}</span>
        </p>
        <p class="mt-3 max-w-xs text-sm leading-relaxed text-ink-300">
          {{ t('footer.tagline') }}
        </p>
        <UButton
          :to="webAppUrl('footer')"
          color="primary"
          class="mt-5"
          @click="handleOpenApp"
        >
          {{ t('cta.openWebApp') }}
        </UButton>
      </div>

      <div>
        <p class="text-xs font-semibold uppercase tracking-wider text-ink-300">
          {{ t('footer.product') }}
        </p>
        <ul class="mt-3 space-y-2 text-sm">
          <li>
            <NuxtLink to="/features" class="hover:text-white" @click="handleNavClick('footer_features')">
              {{ t('nav.features') }}
            </NuxtLink>
          </li>
          <li>
            <NuxtLink to="/pricing" class="hover:text-white" @click="handleNavClick('footer_pricing')">
              {{ t('nav.pricing') }}
            </NuxtLink>
          </li>
          <li>
            <NuxtLink to="/about" class="hover:text-white" @click="handleNavClick('footer_about')">
              {{ t('nav.about') }}
            </NuxtLink>
          </li>
        </ul>
      </div>

      <div>
        <p class="text-xs font-semibold uppercase tracking-wider text-ink-300">
          {{ t('footer.guides') }}
        </p>
        <ul class="mt-3 space-y-2 text-sm">
          <li v-for="guide in guides" :key="guide.to">
            <NuxtLink :to="guide.to" class="hover:text-white" @click="handleNavClick(guide.event)">
              {{ guide.label }}
            </NuxtLink>
          </li>
        </ul>
      </div>

      <div>
        <p class="text-xs font-semibold uppercase tracking-wider text-ink-300">
          {{ t('footer.company') }}
        </p>
        <ul class="mt-3 space-y-2 text-sm">
          <li>
            <NuxtLink to="/about" class="hover:text-white" @click="handleNavClick('footer_about_company')">
              {{ t('nav.about') }}
            </NuxtLink>
          </li>
        </ul>
      </div>

      <div>
        <p class="text-xs font-semibold uppercase tracking-wider text-ink-300">
          {{ t('footer.legal') }}
        </p>
        <ul class="mt-3 space-y-2 text-sm">
          <li>
            <a :href="privacyUrl" class="hover:text-white" target="_blank" rel="noopener" @click="handleNavClick('footer_privacy')">
              {{ t('footer.privacy') }}
            </a>
          </li>
          <li>
            <a :href="termsUrl" class="hover:text-white" target="_blank" rel="noopener" @click="handleNavClick('footer_terms')">
              {{ t('footer.terms') }}
            </a>
          </li>
          <li>
            <button
              type="button"
              class="hover:text-white"
              @click="handleCookiePreferences"
            >
              {{ t('footer.cookiePreferences') }}
            </button>
          </li>
        </ul>
      </div>
    </div>

    <div class="border-t border-white/10 px-4 py-4 text-center text-xs text-ink-300 sm:px-6">
      {{ t('footer.copyright', { year }) }}
    </div>
  </footer>
</template>
