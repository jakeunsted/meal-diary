<template>
  <div class="animate-fade-in">
    <div class="card bg-base-200 shadow-sm m-4" data-testid="day-food-plan-card">
      <div class="card-title justify-between my-2 flex items-center px-6" data-testid="day-card-toggle" @click="toggleCard">
        <div class="font-semibold">{{ day }} - {{ date }}</div>
        <fa :icon="isOpen ? 'chevron-up' : 'chevron-down'" />
      </div>
      <div class="card-body bg-base-300 rounded-b-lg" v-if="isOpen">
        <div class="card-content">
          <template v-for="slot in displaySlots" :key="slot.key">
          <div
            class="mb-3 flex items-center gap-3"
            :class="{
              'opacity-50': slot.mealSlotId != null && slot.mealSlotId === dragSource,
              'ring-2 ring-primary rounded-lg': slot.mealSlotId != null && slot.mealSlotId === dropTarget,
            }"
            :data-testid="`${slot.testIdPrefix}-row`"
            :data-diary-slot="slot.mealSlotId != null ? '' : undefined"
            :data-day-of-week="slot.mealSlotId != null ? dayOfWeek : undefined"
            :data-meal-slot-id="slot.mealSlotId ?? undefined"
          >
            <h3 class="shrink-0">{{ slot.label }}</h3>
            <div
              v-if="slot.meal?.name"
              class="flex min-w-0 flex-1 items-center justify-end gap-1.5"
            >
              <span
                v-if="slot.meal.recipeId"
                class="badge badge-primary min-w-0 max-w-full cursor-pointer truncate"
                :data-testid="`${slot.testIdPrefix}-recipe-badge`"
                :title="slot.meal.name"
                @click.stop="handleNavigateToRecipe(slot.meal.recipeId, slot.serves)"
              >
                {{ slot.meal.name }}
              </span>
              <span
                v-else
                class="badge badge-primary min-w-0 max-w-full truncate"
                :class="{ 'cursor-pointer': !readOnly }"
                :data-testid="`${slot.testIdPrefix}-custom-badge`"
                :title="slot.meal.name"
                @click="!readOnly && $emit('setMeal', slot.emitPayload)"
              >
                {{ slot.meal.name }}
              </span>
              <fa
                v-if="slot.meal.recipeId"
                :icon="['fas', 'book-open']"
                class="shrink-0 text-xs opacity-70"
              />
              <DiaryClashBadge
                v-if="slot.clashRows.length"
                :rows="slot.clashRows"
                :slot-name="slot.label"
                :test-id-prefix="slot.testIdPrefix"
                :panel-target="`#${slot.panelHostId}`"
              />
              <button
                v-if="!readOnly"
                class="btn btn-ghost btn-xs btn-circle shrink-0"
                :data-testid="`edit-${slot.testIdPrefix}-button`"
                @click.stop="$emit('setMeal', slot.emitPayload)"
              >
                <fa :icon="['fas', 'pencil']" class="text-xs" />
              </button>
              <button
                v-if="movable && slot.mealSlotId != null"
                type="button"
                class="btn btn-ghost btn-xs btn-circle shrink-0 touch-none"
                data-diary-drag-handle
                :data-dish="slot.meal.name"
                :data-testid="`move-${slot.testIdPrefix}-button`"
                :aria-label="t('diaryMove.moveEntry', { dish: slot.meal.name })"
                @click.stop="(event) => $emit('move', { mealSlotId: slot.mealSlotId }, event)"
              >
                <fa :icon="['fas', 'grip-vertical']" class="text-xs" />
              </button>
            </div>
            <button
              v-else-if="!readOnly"
              class="btn btn-xs ml-auto"
              :data-testid="`set-meal-${slot.testIdPrefix}-button`"
              @click="$emit('setMeal', slot.emitPayload)"
            >
              {{ $t('Set Meal +') }}
            </button>
          </div>
          <div :id="slot.panelHostId" />
          <div
            v-if="slot.meal?.name && slot.mealSlotId != null && profiles.length >= 1"
            class="flex flex-col items-end gap-1 mb-3"
          >
            <DiaryEaterPicker
              v-if="profiles.length >= 2"
              :profiles="profiles"
              :eater-ids="slot.eaterIds"
              :slot-name="slot.label"
              :disabled="readOnly"
              :data-testid="`${slot.testIdPrefix}-eaters`"
              @change="(ids) => $emit('setEaters', { mealSlotId: slot.mealSlotId, eaterIds: ids })"
            />
            <p class="text-xs opacity-70" :data-testid="`${slot.testIdPrefix}-serves`">
              {{ slot.portions
                ? t('whosIn.servesWithRecipe', { serves: slot.serves, portions: slot.portions })
                : t('whosIn.serves', { serves: slot.serves }) }}
            </p>
          </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { resolveEaters, servingsNeeded } from '@meal-diary/shared';
import DiaryEaterPicker from '~/components/diary/DiaryEaterPicker.vue';
import DiaryClashBadge from '~/components/diary/DiaryClashBadge.vue';

const router = useRouter();
const { t } = useI18n();

const props = defineProps({
  day: {
    required: true,
    type: String,
  },
  date: {
    required: true,
    type: String,
  },
  breakfast: {
    required: false,
    type: Object,
  },
  lunch: {
    required: false,
    type: Object,
  },
  dinner: {
    required: false,
    type: Object,
  },
  slots: {
    required: false,
    type: Array,
    default: () => [],
  },
  isPastDay: {
    required: false,
    type: Boolean,
    default: false
  },
  readOnly: {
    required: false,
    type: Boolean,
    default: false,
  },
  profiles: {
    required: false,
    type: Array,
    default: () => [],
  },
  recipePortions: {
    required: false,
    type: Object,
    default: () => ({}),
  },
  dayOfWeek: {
    required: false,
    type: Number,
    default: null,
  },
  // Shows the drag / "Move to…" handle on filled slots
  movable: {
    required: false,
    type: Boolean,
    default: false,
  },
  // meal_slot_id of this day's drag source / drop target, for highlights
  dragSource: {
    required: false,
    type: Number,
    default: null,
  },
  dropTarget: {
    required: false,
    type: Number,
    default: null,
  },
  // Clash rows keyed by meal_slot_id, or breakfast/lunch/dinner on legacy rows
  clashes: {
    required: false,
    type: Object,
    default: () => ({}),
  },
});

defineEmits(['setMeal', 'setEaters', 'move']);

const isOpen = ref(!props.isPastDay);

watch(() => props.isPastDay, (newValue) => {
  isOpen.value = !newValue;
});

const cardId = useId();

const withClashes = (slot) => ({
  ...slot,
  clashRows: props.clashes[slot.key] ?? [],
  panelHostId: `${cardId}-${slot.key}-clash`,
});

const displaySlots = computed(() => {
  if (props.slots?.length) {
    return [...props.slots]
      .sort((a, b) => a.position - b.position)
      .map((slot) => {
        const legacy = slot.legacy_key;
        const testIdPrefix = legacy || `slot-${slot.meal_slot_id}`;
        const eaterIds = slot.eater_ids ?? null;
        return withClashes({
          key: slot.meal_slot_id,
          label: slot.name,
          testIdPrefix,
          mealSlotId: slot.meal_slot_id,
          eaterIds,
          serves: servingsNeeded(resolveEaters(eaterIds, props.profiles)),
          portions: slot.recipe_id ? props.recipePortions[slot.recipe_id] ?? null : null,
          meal: {
            name: slot.dish,
            recipeId: slot.recipe_id,
          },
          emitPayload: {
            type: legacy || `slot-${slot.meal_slot_id}`,
            mealSlotId: slot.meal_slot_id,
          },
        });
      });
  }

  return [
    {
      key: 'breakfast',
      label: t('Breakfast'),
      testIdPrefix: 'breakfast',
      meal: props.breakfast,
      emitPayload: { type: 'breakfast', mealSlotId: null },
    },
    {
      key: 'lunch',
      label: t('Lunch'),
      testIdPrefix: 'lunch',
      meal: props.lunch,
      emitPayload: { type: 'lunch', mealSlotId: null },
    },
    {
      key: 'dinner',
      label: t('Dinner'),
      testIdPrefix: 'dinner',
      meal: props.dinner,
      emitPayload: { type: 'dinner', mealSlotId: null },
    },
  ].map(withClashes);
});

const toggleCard = () => {
  isOpen.value = !isOpen.value;
};

const handleNavigateToRecipe = (recipeId, serves) => {
  if (recipeId) {
    const servesQuery = props.profiles.length && serves > 0 ? `&serves=${serves}` : '';
    router.push(`/recipes/${recipeId}?from=diary${servesQuery}`);
  }
};
</script>

<style>
@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.animate-fade-in {
  animation: fadeIn 0.3s ease-out;
}
</style>
