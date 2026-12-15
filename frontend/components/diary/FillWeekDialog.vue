<template>
  <dialog class="modal" :class="{ 'modal-open': open }" data-testid="fill-week-dialog" @cancel.prevent="discard">
    <div class="modal-box" role="document" :aria-labelledby="titleId">
      <h3 :id="titleId" class="font-bold text-lg">{{ $t('fillWeek.title') }}</h3>

      <!-- Options -->
      <template v-if="step === 'options'">
        <p class="text-sm opacity-80 py-2">{{ $t('fillWeek.intro') }}</p>
        <fieldset class="mt-2">
          <legend class="font-medium text-sm mb-1">{{ $t('fillWeek.slotsLabel') }}</legend>
          <label v-for="slot in mealSlots" :key="slot.meal_slot_id" class="flex items-center gap-3 py-1 cursor-pointer">
            <input v-model="chosenSlots" type="checkbox" class="checkbox checkbox-sm" :value="slot.meal_slot_id" />
            <span class="label-text">{{ slot.name }}</span>
          </label>
        </fieldset>
        <fieldset class="mt-3">
          <legend class="font-medium text-sm mb-1">{{ $t('fillWeek.quickLabel') }}</legend>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="day in 7"
              :key="day"
              type="button"
              class="btn btn-xs"
              :class="quickDays.includes(day) ? 'btn-primary' : 'btn-outline'"
              :aria-pressed="quickDays.includes(day)"
              :data-testid="`fill-week-quick-${day}`"
              @click="toggleQuick(day)"
            >
              {{ shortDay(day) }}
            </button>
          </div>
        </fieldset>
        <AiUsageNote feature="fill_my_week" class="mt-3" />
        <div class="modal-action">
          <button type="button" class="btn btn-ghost" @click="close">{{ $t('fillWeek.cancel') }}</button>
          <button v-if="resting" type="button" class="btn btn-primary" data-testid="fill-week-shuffle" @click="run(false)">
            {{ $t('fillWeek.shuffle') }}
          </button>
          <button
            v-else
            type="button"
            class="btn btn-primary"
            :disabled="chosenSlots.length === 0"
            data-testid="fill-week-draft"
            @click="run(true)"
          >
            {{ $t('fillWeek.draft') }}
          </button>
        </div>
      </template>

      <!-- Loading -->
      <div v-else-if="step === 'loading'" class="flex flex-col items-center gap-3 py-8" role="status">
        <span class="loading loading-spinner loading-md text-primary"></span>
        <span class="text-sm opacity-80">{{ $t('fillWeek.drafting') }}</span>
      </div>

      <!-- Review -->
      <template v-else-if="step === 'review'">
        <p class="text-sm opacity-80 py-2">{{ $t('fillWeek.reviewIntro') }}</p>
        <ul class="divide-y divide-base-300" data-testid="fill-week-entries">
          <li v-for="entry in entries" :key="key(entry)" class="py-2">
            <label class="flex items-start gap-3 cursor-pointer">
              <input
                v-model="kept"
                type="checkbox"
                class="checkbox checkbox-sm mt-1"
                :value="key(entry)"
                :aria-label="$t('fillWeek.keepLabel', { recipe: entry.recipe_name, day: dayName(entry.day_of_week), meal: slotName(entry.meal_slot_id) })"
              />
              <span class="flex flex-col">
                <span class="text-xs opacity-70">{{ dayName(entry.day_of_week) }} · {{ slotName(entry.meal_slot_id) }}</span>
                <span class="font-medium">{{ entry.recipe_name }}</span>
                <span v-if="entry.reason" class="text-sm opacity-80">{{ entry.reason }}</span>
              </span>
            </label>
          </li>
        </ul>
        <p v-if="skippedCount" class="text-xs opacity-70 mt-2">{{ $t('fillWeek.skipped', { count: skippedCount }, skippedCount) }}</p>
        <div v-if="usedAi" class="flex items-center justify-between mt-3">
          <AiUsageNote feature="fill_my_week" />
          <AiReportLink feature="fill_my_week" />
        </div>
        <div class="modal-action flex-wrap">
          <button type="button" class="btn btn-ghost" data-testid="fill-week-discard" @click="discard">
            {{ $t('fillWeek.discard') }}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="kept.length === 0 || applying"
            data-testid="fill-week-apply"
            @click="apply"
          >
            <span v-if="applying" class="loading loading-spinner loading-sm"></span>
            <span v-else>{{ $t('fillWeek.apply', { count: kept.length }) }}</span>
          </button>
        </div>
      </template>

      <!-- Messages: nothing to fill, too few recipes, errors -->
      <template v-else>
        <p class="py-3" role="alert" data-testid="fill-week-message">{{ message }}</p>
        <div class="modal-action">
          <NuxtLink v-if="step === 'notEnough'" to="/recipes" class="btn btn-ghost" @click="close">
            {{ $t('fillWeek.goToRecipes') }}
          </NuxtLink>
          <button v-if="step === 'resting'" type="button" class="btn btn-ghost" data-testid="fill-week-shuffle" @click="run(false)">
            {{ $t('fillWeek.shuffle') }}
          </button>
          <button v-if="step === 'error'" type="button" class="btn btn-ghost" @click="step = 'options'">
            {{ $t('fillWeek.tryAgain') }}
          </button>
          <button type="button" class="btn btn-primary" @click="close">{{ $t('fillWeek.close') }}</button>
        </div>
      </template>
    </div>
    <form method="dialog" class="modal-backdrop" @submit.prevent="discard">
      <button type="submit">{{ $t('fillWeek.close') }}</button>
    </form>
  </dialog>
</template>

<script setup lang="ts">
import type { FillWeekDraft, FillWeekEntry } from '@meal-diary/shared';
import { useMealDiaryStore } from '~/stores/mealDiary';
import { getHttpStatusCode } from '~/utils/httpError';

const props = defineProps<{
  open: boolean;
  familyGroupId: number;
  weekStartDate: string;
  weeklyMeals: { day_of_week: number; slots?: { meal_slot_id: number; name: string }[] }[];
}>();
const emit = defineEmits<{ close: [] }>();

type Step = 'options' | 'loading' | 'review' | 'nothing' | 'notEnough' | 'resting' | 'error';

const { t } = useI18n();
const { api } = useApi();
const { track } = useAnalytics();
const { showSuccess, showError } = useToast();
const { getDayName } = useDateUtils();
const { resting, handleAiError, refreshUsage } = useSmartFeatures();
const mealDiaryStore = useMealDiaryStore();

const titleId = useId();
const step = ref<Step>('options');
const chosenSlots = ref<number[]>([]);
const quickDays = ref<number[]>([]);
const entries = ref<FillWeekEntry[]>([]);
const kept = ref<string[]>([]);
const skippedCount = ref(0);
const usedAi = ref(false);
const applying = ref(false);

const mealSlots = computed(() => props.weeklyMeals[0]?.slots ?? []);
const key = (entry: { day_of_week: number; meal_slot_id: number }) => `${entry.day_of_week}:${entry.meal_slot_id}`;
const dayName = (day: number) => getDayName(day, props.weekStartDate);
const shortDay = (day: number) => dayName(day).slice(0, 3);
const slotName = (id: number) => mealSlots.value.find((slot) => slot.meal_slot_id === id)?.name ?? '';

const message = computed(() => {
  if (step.value === 'nothing') return t('fillWeek.nothingToFill');
  if (step.value === 'notEnough') return t('fillWeek.notEnoughRecipes');
  if (step.value === 'resting') return t('smartFeatures.resting');
  return t('fillWeek.failed');
});

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    step.value = 'options';
    chosenSlots.value = mealSlots.value.map((slot) => slot.meal_slot_id);
    quickDays.value = [];
  },
  { immediate: true }
);

const toggleQuick = (day: number) => {
  quickDays.value = quickDays.value.includes(day)
    ? quickDays.value.filter((d) => d !== day)
    : [...quickDays.value, day];
};

const run = async (useAi: boolean) => {
  step.value = 'loading';
  usedAi.value = useAi;
  track(useAi ? 'fill_week_started' : 'fill_week_shuffle_used');
  try {
    const draft = await api<FillWeekDraft>(
      `/api/meal-diaries/${props.familyGroupId}/fill-week/${useAi ? 'draft' : 'shuffle'}`,
      {
        method: 'POST',
        body: {
          week_start_date: props.weekStartDate,
          meal_slot_ids: chosenSlots.value,
          ...(useAi ? { quick_days: quickDays.value } : {}),
        },
        silent: true,
        suppressPaywall: true,
      }
    );
    entries.value = draft.entries;
    kept.value = draft.entries.map(key);
    skippedCount.value = draft.skipped.filter((skip) => skip.code !== 'slot_not_empty').length;
    track('fill_week_drafted', { entries: draft.entries.length, skipped: draft.skipped.length, ai: useAi });
    if (useAi) void refreshUsage();
    step.value = draft.entries.length ? 'review' : 'nothing';
  } catch (error) {
    const e = error as { data?: { code?: string; data?: { code?: string } } };
    if (getHttpStatusCode(error) === 422 && (e.data?.data?.code ?? e.data?.code) === 'not_enough_recipes') {
      track('fill_week_failed', { reason: 'not_enough_recipes', ai: useAi });
      step.value = 'notEnough';
      return;
    }
    if (!useAi) {
      track('fill_week_failed', { reason: 'error', ai: false });
      step.value = 'error';
      return;
    }
    const code = await handleAiError('fill_my_week', error);
    track('fill_week_failed', { reason: code === 'ai_unavailable' ? 'unavailable' : code, ai: true });
    if (code === 'quota') {
      close();
    } else {
      step.value = code === 'ai_unavailable' ? 'resting' : 'error';
    }
  }
};

const apply = async () => {
  const keep = entries.value.filter((entry) => kept.value.includes(key(entry)));
  applying.value = true;
  try {
    await mealDiaryStore.applyFillWeekEntries(
      keep.map((entry) => ({
        day_of_week: entry.day_of_week,
        meal_slot_id: entry.meal_slot_id,
        recipe_id: entry.recipe_id,
        dish: entry.recipe_name,
      }))
    );
    track('fill_week_applied', { kept: keep.length, removed: entries.value.length - keep.length, ai: usedAi.value });
    showSuccess(t('fillWeek.applied', { count: keep.length }, keep.length));
    close();
  } catch {
    showError(t('fillWeek.applyFailed'));
  } finally {
    applying.value = false;
  }
};

const discard = () => {
  if (step.value === 'review') track('fill_week_discarded', { entries: entries.value.length, ai: usedAi.value });
  close();
};

const close = () => emit('close');
</script>
