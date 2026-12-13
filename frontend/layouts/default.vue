<template>
  <div class="overflow-x-hidden">
    <div class="pb-20 min-w-0">
      <ClientOnly>
        <UpgradeBanner v-if="showSubscriptionChrome" />
        <TrialExpiredModal v-if="showSubscriptionChrome" />
        <CustomMealNamesLapseModal v-if="showSubscriptionChrome" />
        <PaywallModal />
        <SmartFeaturesSheet />
      </ClientOnly>
      <slot />
    </div>
    <BottomNavigator />
  </div>
</template>

<script setup>
import BottomNavigator from '~/components/nav/BottomNavigator.vue';
import CustomMealNamesLapseModal from '~/components/subscription/CustomMealNamesLapseModal.vue';
import PaywallModal from '~/components/subscription/PaywallModal.vue';
import SmartFeaturesSheet from '~/components/ai/SmartFeaturesSheet.vue';
import TrialExpiredModal from '~/components/subscription/TrialExpiredModal.vue';
import UpgradeBanner from '~/components/subscription/UpgradeBanner.vue';

const route = useRoute();

const showSubscriptionChrome = computed(() => {
  const path = route.path;
  return !path.startsWith('/login') && !path.startsWith('/registration');
});

const shouldHideScrollbarMobile = computed(() => {
  const p = route.path;
  return p.endsWith('/diary') || p.endsWith('/shopping-list');
});

const syncScrollbarClass = () => {
  if (!import.meta.client) {
    return;
  }
  const el = document.documentElement;
  if (shouldHideScrollbarMobile.value) {
    el.classList.add('hide-scrollbar-mobile');
  } else {
    el.classList.remove('hide-scrollbar-mobile');
  }
};

watch(shouldHideScrollbarMobile, syncScrollbarClass, { flush: 'post' });

onMounted(() => {
  syncScrollbarClass();
});

onUnmounted(() => {
  if (import.meta.client) {
    document.documentElement.classList.remove('hide-scrollbar-mobile');
  }
});
</script>
