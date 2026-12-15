<template>
  <div class="dropdown dropdown-top" data-testid="ai-report">
    <button type="button" tabindex="0" class="link link-hover text-xs opacity-70">
      {{ $t('smartFeatures.report') }}
    </button>
    <ul tabindex="0" class="dropdown-content menu bg-base-100 rounded-box z-10 w-60 p-2 shadow">
      <li class="menu-title">{{ $t('smartFeatures.reportTitle') }}</li>
      <li v-for="reason in reasons" :key="reason.value">
        <button type="button" :data-testid="`ai-report-${reason.value}`" @click="report(reason.value)">
          {{ $t(reason.label) }}
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import type { AiFeature } from '@meal-diary/shared';
import type { AiDraftReportReason } from '~/composables/useSmartFeatures';

const props = defineProps<{ feature: AiFeature }>();
const { t } = useI18n();
const { showSuccess } = useToast();
const { reportDraft } = useSmartFeatures();

const reasons: { value: AiDraftReportReason; label: string }[] = [
  { value: 'wrong', label: 'smartFeatures.reportWrong' },
  { value: 'unsafe', label: 'smartFeatures.reportUnsafe' },
  { value: 'other', label: 'smartFeatures.reportOther' },
];

const report = (reason: AiDraftReportReason) => {
  reportDraft(props.feature, reason);
  (document.activeElement as HTMLElement | null)?.blur();
  showSuccess(t('smartFeatures.reportThanks'));
};
</script>
