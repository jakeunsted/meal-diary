<template>
  <dialog class="modal" :class="{ 'modal-open': isOpen }" data-testid="smart-features-sheet">
    <div class="modal-box">
      <h3 class="font-bold text-lg">{{ $t('smartFeatures.sheetTitle') }}</h3>
      <p class="py-2">{{ $t('smartFeatures.sheetIntro') }}</p>
      <ul class="list-disc list-inside text-sm space-y-1 opacity-80">
        <li>{{ $t('smartFeatures.sheetSent') }}</li>
        <li>{{ $t('smartFeatures.sheetNotSent') }}</li>
        <li>{{ $t('smartFeatures.sheetReview') }}</li>
      </ul>
      <NuxtLink to="/privacy" class="link text-sm mt-3 inline-block" target="_blank">
        {{ $t('smartFeatures.privacyLink') }}
      </NuxtLink>
      <div class="modal-action">
        <button type="button" class="btn btn-ghost" :disabled="saving" data-testid="smart-features-not-now" @click="answer(false)">
          {{ $t('smartFeatures.notNow') }}
        </button>
        <button type="button" class="btn btn-primary" :disabled="saving" data-testid="smart-features-allow" @click="answer(true)">
          <span v-if="saving" class="loading loading-spinner loading-sm"></span>
          <span v-else>{{ $t('smartFeatures.allow') }}</span>
        </button>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop" @submit.prevent="answer(false)">
      <button type="submit" :disabled="saving">{{ $t('smartFeatures.notNow') }}</button>
    </form>
  </dialog>
</template>

<script setup lang="ts">
const { t } = useI18n();
const { showError } = useToast();
const { sheetSource, answerConsent } = useSmartFeatures();

const isOpen = computed(() => sheetSource.value !== null);
const saving = ref(false);

const answer = async (allowed: boolean) => {
  saving.value = true;
  try {
    await answerConsent(allowed);
  } catch {
    showError(t('smartFeatures.updateFailed'));
  } finally {
    saving.value = false;
  }
};
</script>
