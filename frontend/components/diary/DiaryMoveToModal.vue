<template>
  <div class="modal-box max-w-lg" data-testid="diary-move-panel">
    <h3 class="font-bold text-lg">{{ t('diaryMove.title', { dish: sourceDish }) }}</h3>
    <section v-for="day in days" :key="day.dayOfWeek" class="mt-4">
      <h4 class="text-sm font-semibold opacity-70">{{ day.label }}</h4>
      <button
        v-for="slot in day.slots"
        :key="slot.meal_slot_id"
        type="button"
        class="btn btn-ghost w-full justify-between"
        :data-testid="`move-target-${day.dayOfWeek}-${slot.meal_slot_id}`"
        @click="handleMoveToSelect(day.dayOfWeek, slot.meal_slot_id)"
      >
        <span>{{ slot.name }}</span>
        <span class="truncate text-sm font-normal opacity-70">
          {{
            slot.dish
              ? t('diaryMove.swapWith', { dish: slot.dish })
              : slot.recipe_id
                ? t('diaryMove.swapEntry')
                : t('diaryMove.empty')
          }}
        </span>
      </button>
    </section>
    <div class="modal-action">
      <form method="dialog">
        <button type="submit" class="btn" data-testid="diary-move-cancel">{{ t('diaryMove.cancel') }}</button>
      </form>
    </div>
  </div>
  <form method="dialog" class="modal-backdrop">
    <button type="submit">{{ t('diaryMove.cancel') }}</button>
  </form>
</template>

<script setup lang="ts">
import { useDateUtils } from '~/composables/useDateUtils.ts';
import type { DailyMeal } from '~/types/MealDiary';
import type { DiarySlotRef } from '~/composables/useDiarySlotDrag';

const props = defineProps<{
  source: DiarySlotRef;
  weeklyMeals: DailyMeal[];
}>();

const emit = defineEmits<{ move: [to: DiarySlotRef] }>();

const { t } = useI18n();
const { getDayName } = useDateUtils();

const sourceDish = computed(
  () =>
    props.weeklyMeals
      .find((day) => day.day_of_week === props.source.dayOfWeek)
      ?.slots?.find((slot) => slot.meal_slot_id === props.source.mealSlotId)?.dish ?? ''
);

// Every other slot in the week on screen, grouped by day (collapsed and past days included)
const days = computed(() =>
  props.weeklyMeals
    .map((day) => ({
      dayOfWeek: day.day_of_week,
      label: getDayName(day.day_of_week, day.week_start_date),
      slots: [...(day.slots ?? [])]
        .filter(
          (slot) =>
            slot.meal_slot_id != null &&
            !(day.day_of_week === props.source.dayOfWeek && slot.meal_slot_id === props.source.mealSlotId)
        )
        .sort((a, b) => a.position - b.position),
    }))
    .filter((day) => day.slots.length)
);

const handleMoveToSelect = (dayOfWeek: number, mealSlotId: number) => {
  emit('move', { dayOfWeek, mealSlotId });
};
</script>
