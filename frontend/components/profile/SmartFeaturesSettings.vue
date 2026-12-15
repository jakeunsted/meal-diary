<template>
  <div v-if="aiEnabled" class="card bg-base-200" data-testid="smart-features-settings">
    <div class="card-body">
      <h2 class="card-title">{{ $t('smartFeatures.title') }}</h2>
      <p class="text-sm opacity-70">{{ $t('smartFeatures.settingsDescription') }}</p>
      <label class="label cursor-pointer justify-start gap-3 mt-2">
        <input
          type="checkbox"
          class="toggle toggle-primary"
          :checked="consented"
          :disabled="saving"
          data-testid="smart-features-switch"
          @change="toggle"
        />
        <span class="label-text">{{ $t('smartFeatures.switchLabel') }}</span>
      </label>
    </div>
  </div>
</template>

<script setup lang="ts">
const { t } = useI18n();
const { showError } = useToast();
const { aiEnabled, consented, ensureConsent, disable } = useSmartFeatures();
const saving = ref(false);

const toggle = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  saving.value = true;
  try {
    // Turning on goes through the same permission sheet as first use.
    if (input.checked) await ensureConsent('settings');
    else await disable();
  } catch {
    showError(t('smartFeatures.updateFailed'));
  } finally {
    input.checked = consented.value;
    saving.value = false;
  }
};
</script>
