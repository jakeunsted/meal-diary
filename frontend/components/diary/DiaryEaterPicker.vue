<template>
  <div
    role="group"
    :aria-label="t('whosIn.groupLabel', { slot: slotName })"
    class="flex flex-wrap items-center justify-end gap-2"
  >
    <button
      type="button"
      class="btn btn-xs rounded-full"
      :class="eaterIds === null ? 'btn-primary' : 'btn-ghost'"
      :aria-pressed="eaterIds === null"
      :disabled="disabled"
      data-testid="eater-everyone"
      @click="handleSelectEveryone"
    >
      {{ t('whosIn.everyone') }}
    </button>
    <button
      v-for="profile in profiles"
      :key="profile.id"
      type="button"
      class="btn btn-circle btn-sm relative after:absolute after:-inset-1.5 after:content-[''] aria-disabled:pointer-events-auto aria-disabled:cursor-not-allowed aria-disabled:bg-primary aria-disabled:text-primary-content"
      :class="isSelected(profile.id) ? 'btn-primary' : 'btn-outline opacity-60'"
      :aria-label="profile.display_name"
      :title="isLast(profile.id) ? t('whosIn.lastEater') : profile.display_name"
      :aria-pressed="isSelected(profile.id)"
      :aria-disabled="isLast(profile.id)"
      :disabled="disabled"
      :data-testid="`eater-toggle-${profile.id}`"
      @click="handleToggleEater(profile.id)"
    >
      {{ profile.display_name.charAt(0).toUpperCase() }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { resolveEaters, toggleMealDiaryEater, type FamilyProfile } from '@meal-diary/shared';

const props = defineProps<{
  profiles: FamilyProfile[];
  eaterIds: number[] | null;
  slotName: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  change: [eaterIds: number[] | null];
}>();

const { t } = useI18n();

const selectedIds = computed(
  () => new Set(resolveEaters(props.eaterIds, props.profiles).map((profile) => profile.id))
);

const isSelected = (id: number) => selectedIds.value.has(id);

const isLast = (id: number) => isSelected(id) && selectedIds.value.size === 1;

const handleSelectEveryone = () => {
  if (props.eaterIds !== null) {
    emit('change', null);
  }
};

const handleToggleEater = (id: number) => {
  const next = toggleMealDiaryEater(
    props.eaterIds,
    props.profiles.map((profile) => profile.id),
    id
  );
  // Same value back means the last person can't be removed.
  if (next !== props.eaterIds) {
    emit('change', next);
  }
};
</script>
