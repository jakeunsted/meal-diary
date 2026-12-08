<script setup lang="ts">
const { t } = useI18n();
const config = useRuntimeConfig();
const siteUrl = config.public.siteUrl as string;
const { webAppUrl } = useAppLinks();
const { trackWebAppCta } = useMarketingAnalytics();

useSeoMeta({
  title: () => t('features.family.seo.title'),
  description: () => t('features.family.seo.description'),
  ogTitle: () => t('features.family.seo.title'),
  ogDescription: () => t('features.family.seo.description'),
});

useHead({
  link: [{ rel: 'canonical', href: `${siteUrl}/features/family-profiles` }],
});

const points = computed(() =>
  ['one', 'two', 'three', 'four', 'five', 'six'].map((key) => t(`features.family.points.${key}`))
);

const handleOpenApp = () => {
  trackWebAppCta('features_family');
};
</script>

<template>
  <div>
    <div class="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <p class="text-sm font-semibold uppercase tracking-wider text-brand-400">
        {{ t('nav.features') }}
      </p>
      <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl">
        {{ t('features.family.title') }}
      </h1>
      <p class="mt-4 text-lg text-ink-300">
        {{ t('features.family.subtitle') }}
      </p>
      <p class="mt-6 text-base leading-relaxed text-ink-200">
        {{ t('features.family.body') }}
      </p>
      <ul class="mt-6 space-y-2 text-ink-200">
        <li v-for="(point, index) in points" :key="index" class="flex gap-2">
          <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />
          <span>{{ point }}</span>
        </li>
      </ul>
      <p class="mt-6 text-sm leading-relaxed text-ink-300">
        {{ t('features.family.consent') }}
      </p>
      <p class="mt-3 rounded-xl border border-white/10 bg-ink-900/80 p-4 text-sm leading-relaxed text-ink-200">
        {{ t('features.family.note') }}
      </p>
      <div class="mt-8 flex flex-wrap gap-3">
        <UButton
          :to="webAppUrl('features_family')"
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
      :title="t('features.family.profilesTitle')"
      :body="t('features.family.profilesBody')"
      src="/screenshots/profiles.png"
      :alt="t('features.family.profilesAlt')"
    />

    <ScreenshotSection
      :title="t('features.family.clashTitle')"
      :body="t('features.family.clashBody')"
      src="/screenshots/recipe-clash.png"
      :alt="t('features.family.clashAlt')"
      reverse
    />
  </div>
</template>
