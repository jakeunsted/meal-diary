<template>
  <p v-if="text" class="text-xs opacity-70" :class="{ 'text-warning opacity-100': resting }" data-testid="ai-usage-note">
    {{ text }}
  </p>
</template>

<script setup lang="ts">
import type { AiFeature } from '@meal-diary/shared';

const props = defineProps<{ feature: AiFeature }>();
const { t } = useI18n();
const { resting, remaining } = useSmartFeatures();
const left = remaining(props.feature);

const text = computed(() => {
  if (resting.value) return t('smartFeatures.resting');
  if (left.value === null) return '';
  return left.value > 0 ? t('smartFeatures.left', { count: left.value }) : t('smartFeatures.noneLeft');
});
</script>
