<template>
  <button
    ref="toggleButton"
    type="button"
    class="btn btn-warning btn-xs gap-1 shrink-0 relative after:absolute after:-inset-2.5 after:content-['']"
    :aria-expanded="isOpen"
    :aria-controls="panelId"
    :aria-label="toggleLabel"
    :data-testid="`${testIdPrefix}-clash-badge`"
    @click.stop="handleToggle"
    @keydown.esc="handleClose"
  >
    <fa icon="triangle-exclamation" aria-hidden="true" />
    <span>{{ badgeText }}</span>
  </button>
  <!-- ponytail: teleported under the row's flex line so the panel spans the row without breaking truncation -->
  <Teleport v-if="isOpen" :to="panelTarget">
    <div
      :id="panelId"
      class="alert alert-warning items-start text-sm mb-3"
      :data-testid="`${testIdPrefix}-clash-panel`"
      @keydown.esc="handleClose"
    >
      <div>
        <p class="font-semibold">{{ t('recipeDietary.clashTitle') }}</p>
        <ul class="mt-1 space-y-1">
          <li v-for="row in rows" :key="row.eaterId" :data-testid="`clash-row-${row.eaterId}`">
            <p v-for="line in row.lines" :key="line" class="break-words">{{ line }}</p>
          </li>
        </ul>
        <p class="mt-2 opacity-80">{{ t('recipeDietary.checkLabels') }}</p>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { ClashRow } from '@meal-diary/shared';

interface Props {
  rows: ClashRow[];
  slotName: string;
  testIdPrefix: string;
  /** Selector of the full-width element under the row that holds the open panel. */
  panelTarget: string;
}

const props = defineProps<Props>();

const { t } = useI18n();
const isOpen = ref(false);
const toggleButton = ref<HTMLButtonElement | null>(null);
const panelId = `${useId()}-clash-panel`;

const names = computed(() => props.rows.map((row) => row.name).filter(Boolean));

const badgeText = computed(() => {
  const [first = ''] = names.value;
  return names.value.length > 1
    ? t('clashWarning.badgeMore', { name: first, count: names.value.length - 1 })
    : first;
});

const toggleLabel = computed(() =>
  t('clashWarning.toggleLabel', { slot: props.slotName, names: names.value.join(', ') })
);

const handleToggle = () => {
  isOpen.value = !isOpen.value;
};

const handleClose = () => {
  if (!isOpen.value) return;
  isOpen.value = false;
  toggleButton.value?.focus();
};
</script>
