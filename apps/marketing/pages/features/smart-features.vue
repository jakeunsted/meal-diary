<script setup lang="ts">
const { t } = useI18n();
const config = useRuntimeConfig();
const siteUrl = config.public.siteUrl as string;
const { webAppUrl } = useAppLinks();
const { trackWebAppCta } = useMarketingAnalytics();

useSeoMeta({
  title: () => t('features.smart.seo.title'),
  description: () => t('features.smart.seo.description'),
  ogTitle: () => t('features.smart.seo.title'),
  ogDescription: () => t('features.smart.seo.description'),
});

useHead({
  link: [{ rel: 'canonical', href: `${siteUrl}/features/smart-features` }],
});

const points = computed(() => [
  t('features.smart.points.one'),
  t('features.smart.points.two'),
  t('features.smart.points.three'),
  t('features.smart.points.four'),
]);

const sections = [
  { key: 'fillWeek', src: '/screenshots/fill-week.png', to: '/ai-weekly-meal-plan-for-families' },
  { key: 'social', src: '/screenshots/social-import.png', to: '/import-recipes-from-instagram-tiktok' },
  { key: 'photo', src: '/screenshots/photo-import.png', to: '/import-recipe-from-photo' },
];

const handleOpenApp = () => {
  trackWebAppCta('features_smart');
};
</script>

<template>
  <div>
    <div class="mx-auto max-w-3xl px-4 pt-14 sm:px-6 lg:px-8 lg:pt-20">
      <p class="text-sm font-semibold uppercase tracking-wider text-brand-400">
        {{ t('nav.features') }}
      </p>
      <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl">
        {{ t('features.smart.title') }}
      </h1>
      <p class="mt-4 text-lg text-ink-300">
        {{ t('features.smart.subtitle') }}
      </p>
      <p class="mt-6 text-base leading-relaxed text-ink-200">
        {{ t('features.smart.body') }}
      </p>
      <ul class="mt-6 space-y-2 text-ink-200">
        <li v-for="(point, index) in points" :key="index" class="flex gap-2">
          <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />
          <span>{{ point }}</span>
        </li>
      </ul>
      <p class="mt-6 rounded-xl border border-white/10 bg-ink-900/80 p-4 text-sm leading-relaxed text-ink-200">
        {{ t('features.smart.limits') }}
      </p>
      <div class="mt-8 flex flex-wrap gap-3">
        <UButton
          :to="webAppUrl('features_smart')"
          color="primary"
          size="lg"
          @click="handleOpenApp"
        >
          {{ t('cta.openWebApp') }}
        </UButton>
        <UButton to="/pricing" color="neutral" variant="outline" size="lg">
          {{ t('cta.seePricing') }}
        </UButton>
      </div>
    </div>

    <ScreenshotSection
      v-for="(section, index) in sections"
      :key="section.key"
      :title="t(`features.smart.${section.key}.title`)"
      :body="t(`features.smart.${section.key}.body`)"
      :src="section.src"
      :alt="t(`features.smart.${section.key}.alt`)"
      :reverse="index % 2 === 1"
    >
      <NuxtLink :to="section.to" class="mt-4 inline-block font-medium text-brand-300 underline-offset-4 hover:underline">
        {{ t(`features.smart.${section.key}.link`) }}
      </NuxtLink>
    </ScreenshotSection>
  </div>
</template>
