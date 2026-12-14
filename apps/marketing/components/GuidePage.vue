<script setup lang="ts">
interface Props {
  /** Key under `guides` in en.json. */
  guideKey: string;
  path: string;
  /** The "check labels" note; off for guides that aren't about allergies or diets. */
  showLabelNote?: boolean;
  /** Secondary link next to the web app button. */
  related?: { to: string; labelKey: string };
  /** Optional phone screenshot under the points; `altKey` is an i18n key. */
  image?: { src: string; altKey: string };
}

const props = withDefaults(defineProps<Props>(), {
  showLabelNote: true,
  related: () => ({ to: '/features/family-profiles', labelKey: 'home.family.link' }),
});
const { t, tm, te } = useI18n();
const config = useRuntimeConfig();
const siteUrl = config.public.siteUrl as string;
const { webAppUrl } = useAppLinks();
const { trackWebAppCta } = useMarketingAnalytics();

const key = (suffix: string) => `guides.${props.guideKey}.${suffix}`;
const placement = `guide_${props.guideKey}`;

useSeoMeta({
  title: () => t(key('seo.title')),
  description: () => t(key('seo.description')),
  ogTitle: () => t(key('seo.title')),
  ogDescription: () => t(key('seo.description')),
});

useHead({
  link: [{ rel: 'canonical', href: `${siteUrl}${props.path}` }],
});

const points = computed(() => Object.keys(tm(key('points'))).map((id) => t(key(`points.${id}`))));

// Optional comparison table: `compare.rows`, `compare.sources`, `compare.them`, `compare.checked`.
const hasCompare = computed(() => te(key('compare.them')));
const compareRows = computed(() =>
  hasCompare.value ? Object.keys(tm(key('compare.rows'))).map((id) => key(`compare.rows.${id}`)) : []
);
const sources = computed(() =>
  hasCompare.value ? Object.keys(tm(key('compare.sources'))).map((id) => key(`compare.sources.${id}`)) : []
);

const faqItems = computed(() =>
  Object.keys(tm(key('faq'))).map((id) => ({
    id: `${props.guideKey}_${id}`,
    question: t(key(`faq.${id}.q`)),
    answer: t(key(`faq.${id}.a`)),
  }))
);

const faqPageLd = computed(() => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqItems.value.map((item) => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: { '@type': 'Answer', text: item.answer },
  })),
}));

const handleOpenApp = () => {
  trackWebAppCta(placement);
};
</script>

<template>
  <div class="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
    <JsonLd :data="faqPageLd" />

    <p class="text-sm font-semibold uppercase tracking-wider text-brand-400">
      {{ t(hasCompare ? 'guides.vsLabel' : 'guides.label') }}
    </p>
    <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl">
      {{ t(key('title')) }}
    </h1>
    <p class="mt-6 text-lg leading-relaxed text-ink-300">
      {{ t(key('intro')) }}
    </p>

    <h2 class="mt-10 font-display text-2xl font-semibold text-white">
      {{ t('guides.howTitle') }}
    </h2>
    <ul class="mt-4 space-y-2 text-ink-200">
      <li v-for="(point, index) in points" :key="index" class="flex gap-2">
        <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />
        <span>{{ point }}</span>
      </li>
    </ul>
    <figure v-if="image" class="mx-auto mt-10 max-w-xs overflow-hidden rounded-[1.75rem] border border-white/10 bg-ink-950 shadow-2xl shadow-black/40">
      <img :src="image.src" :alt="t(image.altKey)" width="470" height="1022" class="h-auto w-full" loading="lazy" decoding="async">
    </figure>
    <template v-if="hasCompare">
      <h2 class="mt-10 font-display text-2xl font-semibold text-white">
        {{ t('guides.compareTitle') }}
      </h2>
      <div class="mt-4 overflow-x-auto rounded-xl border border-white/10">
        <table class="w-full min-w-[36rem] text-left text-sm">
          <thead class="bg-ink-900/80 text-white">
            <tr>
              <th scope="col" class="p-3 font-semibold"><span class="sr-only">{{ t('guides.compareTitle') }}</span></th>
              <th scope="col" class="p-3 font-semibold">Meal Diary</th>
              <th scope="col" class="p-3 font-semibold">{{ t(key('compare.them')) }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/10 text-ink-200">
            <tr v-for="row in compareRows" :key="row">
              <th scope="row" class="p-3 align-top font-medium text-white">{{ t(`${row}.feature`) }}</th>
              <td class="p-3 align-top">{{ t(`${row}.us`) }}</td>
              <td class="p-3 align-top">{{ t(`${row}.them`) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-3 text-xs leading-relaxed text-ink-400">
        {{ t(key('compare.checked')) }} {{ t('guides.trademark', { name: t(key('compare.them')) }) }}
      </p>
    </template>
    <p v-if="showLabelNote" class="mt-6 rounded-xl border border-white/10 bg-ink-900/80 p-4 text-sm leading-relaxed text-ink-200">
      {{ t('guides.note') }}
    </p>

    <div class="mt-8 flex flex-wrap gap-3">
      <UButton :to="webAppUrl(placement)" color="primary" size="lg" @click="handleOpenApp">
        {{ t('cta.openWebApp') }}
      </UButton>
      <UButton :to="related.to" color="neutral" variant="outline" size="lg">
        {{ t(related.labelKey) }}
      </UButton>
    </div>

    <h2 class="mt-14 font-display text-2xl font-semibold text-white">
      {{ t('guides.faqTitle') }}
    </h2>
    <div class="mt-4">
      <FaqList :items="faqItems" />
    </div>

    <template v-if="sources.length">
      <h2 class="mt-14 font-display text-xl font-semibold text-white">
        {{ t('guides.sourcesTitle') }}
      </h2>
      <ul class="mt-3 space-y-1 text-sm text-ink-300">
        <li v-for="source in sources" :key="source">
          <a :href="t(`${source}.url`)" class="underline hover:text-white" rel="nofollow noopener" target="_blank">
            {{ t(`${source}.label`) }}
          </a>
        </li>
      </ul>
    </template>
  </div>
</template>
