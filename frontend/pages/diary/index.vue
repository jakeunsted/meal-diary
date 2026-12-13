<template>
  <div class="max-w-4xl mx-auto">
    <PullToRefreshChrome :enabled="pullToRefreshEnabled" :on-refresh="refreshWeek" />
    <div class="relative mx-4 my-4 flex items-center justify-center">
      <span
        v-if="showWeekLoading"
        class="loading loading-spinner loading-sm text-primary absolute left-0 pointer-events-none"
        role="status"
        :aria-label="$t('diaryPage.refreshing')"
        data-testid="diary-week-loading"
      />
      <h1 class="text-2xl font-bold text-center" data-testid="diary-title">{{ $t('Meal diary') }}</h1>
      <button
        type="button"
        class="btn btn-ghost btn-sm btn-circle absolute right-0"
        data-testid="diary-settings-button"
        :aria-label="$t('diarySettings.open')"
        @click="handleOpenSettings"
      >
        <fa :icon="['fas', 'cog']" />
      </button>
    </div>

    <div
      v-if="lastFetchError && !loading"
      class="alert alert-error mx-4 mb-4"
      role="alert"
      data-testid="diary-load-error"
    >
      <span>{{ $t('Failed to load meal diary') }}</span>
      <button
        type="button"
        class="btn btn-sm btn-ghost"
        data-testid="diary-retry-button"
        @click="handleRetry"
      >
        {{ $t('Retry') }}
      </button>
    </div>

    <div
      v-if="showSyncPending"
      class="alert alert-info mx-4 mb-4"
      role="status"
      data-testid="diary-sync-pending"
    >
      <span>{{ $t('diarySync.pending') }}</span>
    </div>

    <div
      v-if="mealDiaryStore.syncFailed"
      class="alert alert-error mx-4 mb-4"
      role="alert"
      data-testid="diary-sync-failed"
    >
      <span>{{ $t('diarySync.syncFailed') }}</span>
      <button
        type="button"
        class="btn btn-sm btn-ghost"
        data-testid="diary-sync-retry"
        @click="handleRetrySync"
      >
        {{ $t('diarySync.retry') }}
      </button>
    </div>

    <div
      v-if="showWeekReadOnlyAlert"
      class="alert alert-info mx-4 mb-4"
      role="status"
      data-testid="diary-week-read-only-alert"
    >
      <div class="flex flex-col gap-2 w-full sm:flex-row sm:items-center sm:justify-between">
        <div class="flex flex-col gap-1">
          <span>{{ $t('diaryPage.weekReadOnly') }}</span>
          <span v-if="!billing.isOwner" class="text-sm">{{ weekReadOnlyHelperText }}</span>
        </div>
        <NuxtLink
          v-if="billing.isOwner"
          class="btn btn-primary btn-sm w-fit shrink-0"
          to="/plans"
          data-testid="diary-week-read-only-upgrade"
        >
          {{ $t('diaryPage.upgradeLink') }}
        </NuxtLink>
      </div>
    </div>

    <div
      v-if="showWeekAheadAlert"
      class="alert alert-info mx-4 mb-4"
      role="status"
      data-testid="diary-week-ahead-alert"
    >
      <span>{{ $t('diaryPage.weekAheadLimit') }}</span>
    </div>

    <MealDiarySkeleton v-if="showSkeleton" />
    <div v-else class="relative">
      <WeekCalendarPicker
        :key="resolvedWeekKey"
        :initialWeekStartDate="displayWeekStartDate"
        :is-current-week="isCurrentWeek"
        :can-select-week="canSelectWeek"
        @weekChange="handleWeekChange"
        @go-to-this-week="handleGoToThisWeek"
        @weekBlocked="handleWeekBlocked"
      />
      <div v-if="showFillWeek" class="mx-4 mb-3 flex justify-end">
        <button
          ref="fillWeekButton"
          type="button"
          class="btn btn-primary btn-sm"
          data-testid="fill-week-button"
          @click="handleOpenFillWeek"
        >
          <fa :icon="['fas', 'wand-magic-sparkles']" aria-hidden="true" />
          {{ $t('fillWeek.button') }}
        </button>
      </div>
      <div class="relative">
        <DayFoodPlanCard
          v-for="dayMeal in mealDiaryStore.weeklyMeals"
          :key="`${resolvedWeekKey}-${dayMeal.day_of_week}`"
          :day="getDayName(dayMeal.day_of_week, dayMeal.week_start_date)"
          :date="getDateForDay(dayMeal.week_start_date, dayMeal.day_of_week)"
          :breakfast="{ name: dayMeal.breakfast, recipeId: dayMeal.breakfast_recipe_id }"
          :lunch="{ name: dayMeal.lunch, recipeId: dayMeal.lunch_recipe_id }"
          :dinner="{ name: dayMeal.dinner, recipeId: dayMeal.dinner_recipe_id }"
          :slots="dayMeal.slots || []"
          :isPastDay="isDayInPast(dayMeal.week_start_date, dayMeal.day_of_week)"
          :readOnly="isWeekReadOnly"
          :profiles="eaterProfiles"
          :recipe-portions="recipePortions"
          :clashes="clashesByDay[dayMeal.day_of_week] ?? {}"
          :day-of-week="dayMeal.day_of_week"
          :movable="canMove"
          :drag-source="slotIdOnDay(slotDrag.dragSource.value, dayMeal.day_of_week)"
          :drop-target="slotIdOnDay(slotDrag.dropTarget.value, dayMeal.day_of_week)"
          @setMeal="(payload) => handleSetMeal(payload, dayMeal.day_of_week)"
          @setEaters="(payload) => handleSetEaters(payload, dayMeal.day_of_week)"
          @move="(payload, event) => handleOpenMoveTo(payload, dayMeal.day_of_week, event)"
        />
      </div>
      <span
        v-if="slotDrag.chip.value"
        class="badge badge-primary pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full shadow"
        :style="{ left: `${slotDrag.chip.value.x}px`, top: `${slotDrag.chip.value.y - 8}px` }"
        data-testid="diary-drag-chip"
      >
        {{ slotDrag.chip.value.dish }}
      </span>
    </div>

    <dialog id="set_meal_modal" class="modal" data-testid="set-meal-modal">
      <SetUpdateMealModal
        v-if="mealDiaryStore.selectedMeal.type !== null || mealDiaryStore.selectedMeal.mealSlotId !== null"
        :meal="mealDiaryStore.selectedMeal.name"
        :recipeId="mealDiaryStore.selectedMeal.recipeId"
        :clash-rows="selectedMealClash.rows"
        @update:meal="mealDiaryStore.updateSelectedMealName"
        @update:recipeId="mealDiaryStore.updateSelectedMealRecipeId"
        @saveMeal="handleSaveMeal"
      />
    </dialog>

    <FillWeekDialog
      v-if="fillWeekOpen"
      :open="fillWeekOpen"
      :family-group-id="userStore.user?.family_group_id"
      :week-start-date="resolvedWeekKey"
      :weekly-meals="mealDiaryStore.weeklyMeals"
      @close="handleCloseFillWeek"
    />

    <dialog id="diary_move_modal" class="modal" data-testid="diary-move-modal">
      <DiaryMoveToModal
        v-if="moveSource"
        :source="moveSource"
        :weekly-meals="mealDiaryStore.weeklyMeals"
        @move="handleMoveToSelect"
      />
    </dialog>

    <dialog id="meal_slots_settings_modal" class="modal" data-testid="meal-slots-settings-dialog">
      <MealSlotsSettingsModal
        :initial-slots="mealSlots"
        @saved="handleMealSlotsSaved"
      />
    </dialog>

    <dialog
      ref="reviewDialog"
      id="diary_sync_review"
      class="modal"
      data-testid="diary-sync-review"
      @close="handleReviewDialogClose"
    >
      <DiarySyncReviewModal
        v-if="reviewRows.length"
        :conflicts="reviewRows"
        :busy="mealDiaryStore.syncing"
        @keep-mine="handleKeepMine"
        @keep-theirs="handleKeepTheirs"
        @keep-all-mine="handleKeepAllMine"
        @keep-all-theirs="handleKeepAllTheirs"
      />
      <form method="dialog" class="modal-backdrop">
        <button type="submit">{{ $t('diarySync.close') }}</button>
      </form>
    </dialog>
  </div>
</template>

<script setup>
definePageMeta({
  middleware: 'auth'
});

import { useMealDiaryStore } from '~/stores/mealDiary';
import DayFoodPlanCard from '~/components/diary/DayFoodPlanCard.vue';
import SetUpdateMealModal from '~/components/diary/SetUpdateMealModal.vue';
import MealSlotsSettingsModal from '~/components/diary/MealSlotsSettingsModal.vue';
import WeekCalendarPicker from '~/components/WeekCalendarPicker.vue';
import MealDiarySkeleton from '~/components/diary/MealDiarySkeleton.vue';
import DiarySyncReviewModal from '~/components/diary/DiarySyncReviewModal.vue';
import DiaryMoveToModal from '~/components/diary/DiaryMoveToModal.vue';
import FillWeekDialog from '~/components/diary/FillWeekDialog.vue';
import { useDiarySlotDrag } from '~/composables/useDiarySlotDrag';
import PullToRefreshChrome from '~/components/PullToRefreshChrome.vue';
import { useDateUtils } from '~/composables/useDateUtils.ts';
import { weekKeysEqual } from '~/composables/mealDiaryWeekKey';
import { usePullToRefreshEnabled } from '~/composables/usePullToRefreshEnabled';
import { useMealDiaryWeek } from '~/composables/useMealDiaryWeek';
import { useToast } from '~/composables/useToast';
import { useApi } from '~/composables/useApi';
import { useUserStore } from '~/stores/user';
import { useFamilyStore } from '~/stores/family';
import { useRecipeStore } from '~/stores/recipe';
import { FEATURE_FLAGS, resolveEaters, findClashes, describeClashes, clashCounts, clashSignature } from '@meal-diary/shared';

const { pullToRefreshEnabled } = usePullToRefreshEnabled();
const mealDiaryStore = useMealDiaryStore();
const userStore = useUserStore();
const familyStore = useFamilyStore();
const recipeStore = useRecipeStore();
const { enabled: whosInEnabled } = useFeatureFlag(FEATURE_FLAGS.whosIn);
const { enabled: allergenTagsEnabled } = useFeatureFlag(FEATURE_FLAGS.allergenTags);
const { enabled: diaryDragEnabled } = useFeatureFlag(FEATURE_FLAGS.diaryDrag);
const { api } = useApi();
const { showSuccess, showError } = useToast();
const { track } = useAnalytics();
const { refreshEntitlements, canNavigateToWeek, isWeekReadOnly: checkWeekReadOnly, billing } = useEntitlements();
const { openPaywall } = usePaywall();
const { aiEnabled, ensureConsent } = useSmartFeatures();

const fillWeekOpen = ref(false);
const fillWeekButton = ref(null);
const showFillWeek = computed(
  () =>
    aiEnabled.value &&
    hasMealData.value &&
    !isWeekReadOnly.value &&
    !!resolvedWeekKey.value &&
    !isDayInPast(resolvedWeekKey.value, 7)
);

const handleOpenFillWeek = async () => {
  if (await ensureConsent('fill_my_week')) fillWeekOpen.value = true;
};

const handleCloseFillWeek = () => {
  fillWeekOpen.value = false;
  nextTick(() => fillWeekButton.value?.focus());
};

const mealSlots = ref([]);

const reviewDialog = ref(null);
let ignoreReviewClose = false;
let leavingDiary = false;

const handleOnline = () => {
  void mealDiaryStore.flushPending();
};

const handleVisibilityChange = () => {
  if (document.visibilityState === 'visible') {
    void mealDiaryStore.flushPending();
  }
};

onMounted(() => {
  track('diary_viewed');
  void refreshEntitlements(true);
  // Meal-slot drag can leave body touch-action:none if the dialog closed mid-drag.
  document.body.style.removeProperty('touch-action');
  document.body.style.removeProperty('user-select');
});
const { t } = useI18n();
const { getDayName, getDateForDay, isDayInPast } = useDateUtils();

const {
  resolvedWeekKey,
  displayWeekStartDate,
  loading,
  lastFetchError,
  setWeek,
  refreshWeek,
  isCurrentWeek,
  goToCurrentWeek,
} = useMealDiaryWeek();

const hasMealData = computed(() => mealDiaryStore.weeklyMeals?.length > 0);
const showSkeleton = computed(() => loading.value && !hasMealData.value);
const showWeekLoading = computed(() => loading.value && hasMealData.value);

const isWeekReadOnly = computed(() => {
  if (!displayWeekStartDate.value) {
    return false;
  }

  return checkWeekReadOnly(displayWeekStartDate.value);
});

const weekReadOnlyHelperText = computed(() => {
  if (billing.value.ownerDisplayName) {
    return t('diaryPage.askOwnerToUpgrade', { name: billing.value.ownerDisplayName });
  }

  return t('diaryPage.askOwnerToUpgradeGeneric');
});

const openWeekEntitlement = computed(() => {
  const week = resolvedWeekKey.value;
  if (!week) {
    return null;
  }
  const match = Object.keys(mealDiaryStore.syncEntitlementByWeek).find((key) =>
    weekKeysEqual(key, week)
  );
  return match ? mealDiaryStore.syncEntitlementByWeek[match] : null;
});

const showWeekReadOnlyAlert = computed(
  () => isWeekReadOnly.value || openWeekEntitlement.value === 'edit_past_weeks'
);

const showWeekAheadAlert = computed(() => openWeekEntitlement.value === 'weeks_ahead');

const showSyncPending = computed(() => {
  if (mealDiaryStore.reviewWeekStart) {
    return false;
  }
  const familyId = userStore.user?.family_group_id;
  const week = resolvedWeekKey.value;
  if (!familyId || !week) {
    return false;
  }
  return mealDiaryStore.pendingSlots.some(
    (slot) => slot.family_group_id === familyId && weekKeysEqual(slot.week_start_date, week)
  );
});

const reviewRows = computed(() => {
  const week = mealDiaryStore.reviewWeekStart;
  if (!week) {
    return [];
  }
  return mealDiaryStore.conflicts.filter((row) => weekKeysEqual(row.week_start_date, week));
});

const canSelectWeek = (weekStart) => canNavigateToWeek(weekStart);

// Profiles and recipes feed Who's in? and clash warnings
const profilesNeeded = computed(() => whosInEnabled.value || allergenTagsEnabled.value);

watch(
  [profilesNeeded, () => userStore.user?.family_group_id],
  ([enabled, familyGroupId]) => {
    if (!enabled || !familyGroupId) return;
    void familyStore.fetchProfiles();
    if (!recipeStore.recipes.length) {
      recipeStore.fetchRecipes().catch((error) => console.error('Failed to load recipes:', error));
    }
  },
  { immediate: true }
);

const eaterProfiles = computed(() =>
  whosInEnabled.value && familyStore.profilesLoaded ? familyStore.profiles : []
);

const clashProfiles = computed(() =>
  allergenTagsEnabled.value && familyStore.profilesLoaded ? familyStore.profiles : []
);

const recipesById = computed(() => new Map(recipeStore.recipes.map((recipe) => [recipe.id, recipe])));

const noClash = { clashes: [], rows: [] };

// Who the entry's recipe doesn't suit; eaters only count when Who's in? is on (null = everyone)
const entryClash = (recipeId, eaterIds) => {
  const recipe = recipeId ? recipesById.value.get(recipeId) : null;
  if (!clashProfiles.value.length || !recipe) return noClash;
  const eaters = resolveEaters(whosInEnabled.value ? eaterIds ?? null : null, clashProfiles.value);
  const clashes = findClashes(recipe, eaters);
  return { clashes, rows: describeClashes(clashes, clashProfiles.value, t) };
};

const LEGACY_SLOT_KEYS = ['breakfast', 'lunch', 'dinner'];

const clashingEntries = computed(() =>
  mealDiaryStore.weeklyMeals.flatMap((dayMeal) => {
    const entries = dayMeal.slots?.length
      ? dayMeal.slots.map((slot) => ({ slotKey: slot.meal_slot_id, recipeId: slot.recipe_id, eaterIds: slot.eater_ids }))
      : LEGACY_SLOT_KEYS.map((key) => ({ slotKey: key, recipeId: dayMeal[`${key}_recipe_id`], eaterIds: null }));
    return entries
      .map((entry) => ({ ...entry, ...entryClash(entry.recipeId, entry.eaterIds), dayMeal }))
      .filter((entry) => entry.clashes.length);
  })
);

const clashesByDay = computed(() => {
  const byDay = {};
  for (const { dayMeal, slotKey, rows } of clashingEntries.value) {
    (byDay[dayMeal.day_of_week] ??= {})[slotKey] = rows;
  }
  return byDay;
});

const selectedMealClash = computed(() => {
  const { recipeId, dayOfWeek, mealSlotId } = mealDiaryStore.selectedMeal;
  const slot = mealSlotId == null
    ? null
    : mealDiaryStore.weeklyMeals
      .find((dayMeal) => dayMeal.day_of_week === dayOfWeek)
      ?.slots?.find((entry) => entry.meal_slot_id === mealSlotId);
  return entryClash(recipeId, slot?.eater_ids ?? null);
});

// Recipe on the entry when the picker opened, for diary_clash_overridden
let openedRecipeId = null;
const shownClashKeys = new Set();

const trackClashShown = (key, clashes, recipeId, surface) => {
  if (shownClashKeys.has(key)) return;
  shownClashKeys.add(key);
  track('diary_clash_shown', {
    ...clashCounts(clashes),
    surface,
    recipe_reviewed: !!recipesById.value.get(recipeId)?.dietary_reviewed_at,
  });
};

watch(
  clashingEntries,
  (entries) => {
    for (const { dayMeal, slotKey, recipeId, clashes } of entries) {
      const key = `${dayMeal.week_start_date}|${dayMeal.day_of_week}|${slotKey}|${recipeId}|${clashSignature(clashes)}`;
      trackClashShown(key, clashes, recipeId, 'entry');
    }
  },
  { immediate: true }
);

watch(selectedMealClash, ({ clashes }) => {
  if (!clashes.length) return;
  const { recipeId, dayOfWeek, mealSlotId, type } = mealDiaryStore.selectedMeal;
  const key = `picker|${resolvedWeekKey.value}|${dayOfWeek}|${mealSlotId ?? type}|${recipeId}|${clashSignature(clashes)}`;
  trackClashShown(key, clashes, recipeId, 'picker');
});

const recipePortions = computed(() =>
  Object.fromEntries(recipeStore.recipes.map((recipe) => [recipe.id, recipe.portions ?? null]))
);

const handleSetEaters = ({ mealSlotId, eaterIds }, dayOfWeek) => {
  if (isWeekReadOnly.value) {
    openPaywall('edit_past_weeks');
    return;
  }
  void mealDiaryStore.setSlotEaters(dayOfWeek, mealSlotId, eaterIds);
  track('diary_eaters_set', {
    eater_count: resolveEaters(eaterIds, eaterProfiles.value).length,
    is_everyone: eaterIds === null,
  });
};

const canMove = computed(
  () => diaryDragEnabled.value && !isWeekReadOnly.value && !mealDiaryStore.reviewWeekStart
);

const slotIdOnDay = (slot, dayOfWeek) => (slot?.dayOfWeek === dayOfWeek ? slot.mealSlotId : null);

const findSlot = ({ dayOfWeek, mealSlotId }) =>
  mealDiaryStore.weeklyMeals
    .find((dayMeal) => dayMeal.day_of_week === dayOfWeek)
    ?.slots?.find((slot) => slot.meal_slot_id === mealSlotId);

const handleMoveSlot = async (from, to, method) => {
  if (isWeekReadOnly.value) {
    openPaywall('edit_past_weeks');
    return;
  }
  const target = findSlot(to);
  const targetDish = target?.dish;
  const targetDay = mealDiaryStore.weeklyMeals.find((dayMeal) => dayMeal.day_of_week === to.dayOfWeek);
  let swap;
  try {
    swap = await mealDiaryStore.moveSlot(from, to);
  } catch (error) {
    console.error('Failed to move diary entry', error);
    showError(t('diaryMove.failed'));
    return;
  }
  // null: nothing was queued (no signed-in family)
  if (swap == null) return;
  track('diary_entry_moved', { method, swap });
  showSuccess(
    swap
      ? targetDish
        ? t('diaryMove.swapped', { dish: targetDish })
        : t('diaryMove.swappedEntry')
      : t('diaryMove.moved', { day: getDayName(to.dayOfWeek, targetDay?.week_start_date), slot: target?.name ?? '' })
  );
};

const slotDrag = useDiarySlotDrag({
  onDrop: (from, to) => {
    void handleMoveSlot(from, to, 'drag');
  },
});

const moveSource = ref(null);

const handleOpenMoveTo = async ({ mealSlotId }, dayOfWeek, event) => {
  // A pointer click right after a drag is the drag's own release; keyboard clicks have detail 0
  if (event?.detail > 0 && slotDrag.dragged.value) return;
  moveSource.value = { dayOfWeek, mealSlotId };
  await nextTick();
  diary_move_modal.showModal();
};

const handleMoveToSelect = (to) => {
  const from = moveSource.value;
  diary_move_modal.close();
  if (from) void handleMoveSlot(from, to, 'menu');
};

const handleSetMeal = (payload, dayOfWeek) => {
  if (isWeekReadOnly.value) {
    openPaywall('edit_past_weeks');
    return;
  }

  const type = typeof payload === 'string' ? payload : payload?.type;
  const mealSlotId = typeof payload === 'object' ? payload?.mealSlotId ?? null : null;
  mealDiaryStore.setSelectedMeal(type, dayOfWeek, mealSlotId);
  openedRecipeId = mealDiaryStore.selectedMeal.recipeId;
  set_meal_modal.showModal();
};

const fetchMealSlots = async () => {
  const familyGroupId = userStore.user?.family_group_id;
  if (!familyGroupId) return;
  try {
    const response = await api(`/api/family-groups/${familyGroupId}/meal-slots`);
    mealSlots.value = response?.slots || [];
  } catch (error) {
    console.error('Failed to load meal slots:', error);
  }
};

const handleOpenSettings = async () => {
  track('diary_settings_opened');
  await fetchMealSlots();
  meal_slots_settings_modal.showModal();
};

const handleMealSlotsSaved = async () => {
  await fetchMealSlots();
  await refreshWeek();
};

const handleSaveMeal = async () => {
  // Recorded on Save even if the save then fails
  const { clashes } = selectedMealClash.value;
  if (clashes.length && mealDiaryStore.selectedMeal.recipeId !== openedRecipeId) {
    track('diary_clash_overridden', clashCounts(clashes));
  }
  try {
    await mealDiaryStore.saveMeal();
    track('diary_meal_saved');
    set_meal_modal.close();
    showSuccess(t('Meal saved'));
  } catch (error) {
    console.error('Error saving meal:', error);
  }
};

const handleWeekChange = (weekStartDate) => {
  track('diary_week_changed');
  void setWeek(weekStartDate);
};

const handleGoToThisWeek = () => {
  void goToCurrentWeek();
};

const handleWeekBlocked = () => {
  openPaywall('weeks_ahead');
};

const handleRetry = () => {
  void refreshWeek();
};

const handleRetrySync = () => {
  void mealDiaryStore.flushPending();
};

const handleKeepMine = (conflict) => {
  void mealDiaryStore.keepMine(conflict);
};

const handleKeepTheirs = (conflict) => {
  void mealDiaryStore.keepTheirs(conflict);
};

const handleKeepAllMine = () => {
  void mealDiaryStore.keepAllMine();
};

const handleKeepAllTheirs = () => {
  void mealDiaryStore.keepAllTheirs();
};

const handleReviewDismiss = () => {
  void mealDiaryStore.dismissOpenReview();
};

const handleReviewDialogClose = () => {
  if (ignoreReviewClose || leavingDiary) {
    ignoreReviewClose = false;
    return;
  }
  handleReviewDismiss();
};

const dropReviewOnLeave = () => {
  if (!mealDiaryStore.reviewWeekStart) {
    return;
  }
  leavingDiary = true;
  ignoreReviewClose = true;
  void mealDiaryStore.dismissAllReviews();
};

watch(
  () => mealDiaryStore.reviewWeekStart,
  async (weekStart) => {
    await nextTick();
    const dialog = reviewDialog.value;
    if (!dialog) {
      return;
    }
    if (weekStart) {
      if (!dialog.open) {
        dialog.showModal();
      }
      return;
    }
    if (dialog.open) {
      ignoreReviewClose = true;
      dialog.close();
    }
  }
);

onMounted(() => {
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  void mealDiaryStore.flushPending();
});

onBeforeUnmount(() => {
  window.removeEventListener('online', handleOnline);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  dropReviewOnLeave();
});

onBeforeRouteLeave(() => {
  dropReviewOnLeave();
});
</script>
