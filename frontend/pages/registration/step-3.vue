<template>
  <div class="flex justify-center items-center min-h-screen p-4">
    <div class="card w-full max-w-2xl bg-base-200">
      <div class="card-body space-y-4">
        <div class="card-title">
          <h1>{{ $t('familyProfiles.onboarding.title') }}</h1>
        </div>
        <p>{{ $t('familyProfiles.onboarding.body') }}</p>

        <FamilyProfiles v-if="familyProfilesEnabled" />

        <button
          type="button"
          class="btn btn-primary w-full"
          data-testid="family-profiles-onboarding-continue"
          @click="handleContinue"
        >
          {{ profiles.length > 1 ? $t('familyProfiles.onboarding.continue') : $t('familyProfiles.onboarding.skip') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { FEATURE_FLAGS } from '@meal-diary/shared';
import FamilyProfiles from '~/components/profile/FamilyProfiles.vue';
import { useFamilyStore } from '~/stores/family';
import { useUserStore } from '~/stores/user';

definePageMeta({
  layout: false,
  middleware: ['auth'],
});

const userStore = useUserStore();
const { profiles } = storeToRefs(useFamilyStore());
const { enabled: familyProfilesEnabled, ready: familyProfilesReady } = useFeatureFlag(FEATURE_FLAGS.familyProfiles);

const handleContinue = () => {
  navigateTo('/diary');
};

onMounted(async () => {
  // On a hard reload the user store is empty until fetched
  const user = userStore.user ?? await userStore.fetchUser().catch(() => null);
  if (!user?.family_group_id) {
    navigateTo('/registration/step-2');
  }
});

watch([familyProfilesReady, familyProfilesEnabled], ([ready, enabled]) => {
  if (ready && !enabled) navigateTo('/diary');
});
</script>
