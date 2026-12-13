import FontAwesome from '@expo/vector-icons/FontAwesome';
import {
  FEATURE_FLAGS,
  clashCounts,
  clashSignature,
  describeClashes,
  findClashes,
  normalizeMealDiaryDish,
  normalizeMealDiaryEaterIds,
  resolveEaters,
  type ClashRow,
  type ClashTranslate,
  type EaterClash,
  type MealDiarySlotValue,
} from '@meal-diary/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useRouter, type Href } from 'expo-router';

import { DayFoodPlanCard, type SetMealPayload } from '@/components/diary/DayFoodPlanCard';
import { DiaryMoveToModal, type DiaryMoveToDay } from '@/components/diary/DiaryMoveToModal';
import { DiarySkeleton } from '@/components/diary/DiarySkeleton';
import { DiarySyncReviewModal } from '@/components/diary/DiarySyncReviewModal';
import { MealSlotsSettingsModal } from '@/components/diary/MealSlotsSettingsModal';
import { SetMealModal } from '@/components/diary/SetMealModal';
import { FillWeekModal } from '@/components/diary/FillWeekModal';
import { ensureConsent } from '@/lib/ai/smartFeatures';
import { WeekCalendarPicker } from '@/components/diary/WeekCalendarPicker';
import { FamilyProfilesPrompt } from '@/components/profile/FamilyProfilesPrompt';
import { TourTarget } from '@/components/onboarding/TourTarget';
import { WarningAlert } from '@/components/profile/WarningAlert';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { ScreenTitle } from '@/components/ui/ScreenTitle';
import { Text } from '@/components/ui/text';
import { captureEvent } from '@/lib/analytics/posthog';
import { usePaywallStore } from '@/lib/entitlements/paywallStore';
import { useDiaryEntitlements } from '@/lib/entitlements/useDiaryEntitlements';
import { getDateForDay, getDayName, isDayInPast } from '@/lib/diary/dateUtils';
import {
  keepMealDiaryMine,
  keepMealDiaryTheirs,
  retryMealDiarySync,
  skipMealDiaryReview,
} from '@/lib/diary/mealDiarySync';
import { useDiarySlotDrag } from '@/lib/diary/useDiarySlotDrag';
import { useMealDiaryEditor, type DiarySlotRef } from '@/lib/diary/useMealDiaryEditor';
import { useMealDiaryReview, useMealDiarySyncStatus } from '@/lib/diary/useMealDiarySync';
import { useMealDiaryWeek } from '@/lib/diary/useMealDiaryWeek';
import { buildWeekDayMeals, toMealSlot } from '@/lib/diary/weeklyMeals';
import { useFeatureFlag } from '@/lib/feature-flags/useFeatureFlag';
import { useFamilyProfiles } from '@/lib/queries/familyProfiles';
import { useMealSlots } from '@/lib/queries/mealSlots';
import { useFamilyRecipes } from '@/lib/queries/recipes';
import { useCurrentUser, useEntitlements } from '@/lib/queries/profile';
import { mealDiaryKeys } from '@/lib/queries/mealDiary';
import { useQueryClient } from '@tanstack/react-query';

export default function DiaryScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const userQuery = useCurrentUser();
  const entitlementsQuery = useEntitlements(userQuery.data?.family_group_id);
  const diary = useMealDiaryWeek(userQuery.data?.family_group_id);
  const mealEditor = useMealDiaryEditor();
  const openPaywall = usePaywallStore((state) => state.openPaywall);
  const familyGroupId = userQuery.data?.family_group_id;
  const diarySyncStatus = useMealDiarySyncStatus(familyGroupId);
  const diaryReview = useMealDiaryReview();
  const isDiaryFocused = useIsFocused();
  const diaryEntitlements = useDiaryEntitlements(entitlementsQuery.data);
  const mealSlotsQuery = useMealSlots(familyGroupId);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [fillWeekVisible, setFillWeekVisible] = useState(false);
  const aiEnabled = useFeatureFlag(FEATURE_FLAGS.aiEnabled);
  const whosInEnabled = useFeatureFlag(FEATURE_FLAGS.whosIn);
  const allergenTagsEnabled = useFeatureFlag(FEATURE_FLAGS.allergenTags);
  const profilesNeeded = whosInEnabled || allergenTagsEnabled;
  const profilesQuery = useFamilyProfiles(profilesNeeded ? familyGroupId : undefined);
  const recipesQuery = useFamilyRecipes(familyGroupId, { enabled: profilesNeeded });
  const eaterProfiles = useMemo(
    () => (whosInEnabled && profilesQuery.data ? profilesQuery.data : []),
    [profilesQuery.data, whosInEnabled]
  );
  const recipePortions = useMemo(
    () =>
      Object.fromEntries(
        (recipesQuery.data ?? []).map((recipe) => [recipe.id, recipe.portions ?? null])
      ) as Record<number, number | null>,
    [recipesQuery.data]
  );
  const clashProfiles = useMemo(
    () =>
      allergenTagsEnabled && profilesQuery.data && !profilesQuery.isError ? profilesQuery.data : [],
    [allergenTagsEnabled, profilesQuery.data, profilesQuery.isError]
  );
  const recipesById = useMemo(
    () => new Map((recipesQuery.data ?? []).map((recipe) => [recipe.id, recipe])),
    [recipesQuery.data]
  );
  // Unloaded or failed profiles, a custom dish or an unknown recipe → no warning.
  const entryClash = useCallback(
    (recipeId: number | null | undefined, slotEaterIds: number[] | null | undefined) => {
      const recipe = recipeId ? recipesById.get(recipeId) : undefined;
      if (!clashProfiles.length || !recipe) {
        return null;
      }
      const eaterIds = whosInEnabled ? slotEaterIds ?? null : null;
      const clashes = findClashes(recipe, resolveEaters(eaterIds, clashProfiles));
      if (!clashes.length) {
        return null;
      }
      return {
        recipeId: recipe.id,
        reviewed: Boolean(recipe.dietary_reviewed_at),
        clashes,
        rows: describeClashes(clashes, clashProfiles, t as ClashTranslate),
      };
    },
    [clashProfiles, recipesById, t, whosInEnabled]
  );
  const clashEntries = useMemo(() => {
    const entries: {
      day: number;
      slotKey: string;
      recipeId: number;
      reviewed: boolean;
      clashes: EaterClash[];
      rows: ClashRow[];
    }[] = [];
    for (const dayMeal of diary.weeklyMeals) {
      const slots = dayMeal.slots?.length
        ? dayMeal.slots.map((slot) => ({
            key: String(slot.meal_slot_id),
            recipeId: slot.recipe_id,
            eaterIds: slot.eater_ids,
          }))
        : // Legacy rows have no eaters → whole family.
          (['breakfast', 'lunch', 'dinner'] as const).map((key) => ({
            key,
            recipeId: dayMeal[`${key}_recipe_id`],
            eaterIds: null,
          }));
      for (const slot of slots) {
        const clash = entryClash(slot.recipeId, slot.eaterIds);
        if (clash) {
          entries.push({ day: dayMeal.day_of_week, slotKey: slot.key, ...clash });
        }
      }
    }
    return entries;
  }, [diary.weeklyMeals, entryClash]);
  const clashesByDay = useMemo(() => {
    const byDay: Record<number, Record<string, ClashRow[]>> = {};
    for (const entry of clashEntries) {
      (byDay[entry.day] ??= {})[entry.slotKey] = entry.rows;
    }
    return byDay;
  }, [clashEntries]);
  const { selectedMeal } = mealEditor;
  const selectedMealClash = useMemo(() => {
    if (!mealEditor.isModalVisible) {
      return null;
    }
    const slot =
      selectedMeal.mealSlotId != null
        ? diary.weeklyMeals
            .find((meal) => meal.day_of_week === selectedMeal.dayOfWeek)
            ?.slots?.find((entry) => entry.meal_slot_id === selectedMeal.mealSlotId)
        : undefined;
    return entryClash(selectedMeal.recipeId, slot?.eater_ids ?? null);
  }, [diary.weeklyMeals, entryClash, mealEditor.isModalVisible, selectedMeal]);
  const openedRecipeIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (mealEditor.isModalVisible) {
      openedRecipeIdRef.current = selectedMeal.recipeId;
    }
    // Only when the picker opens, not on every recipe change.
  }, [mealEditor.isModalVisible]);
  const shownClashKeys = useRef(new Set<string>());
  useEffect(() => {
    const week = diary.resolvedWeekKey;
    const report = (
      key: string,
      surface: 'entry' | 'picker',
      clash: { clashes: EaterClash[]; reviewed: boolean }
    ) => {
      const fullKey = `${key}|${clashSignature(clash.clashes)}`;
      if (shownClashKeys.current.has(fullKey)) {
        return;
      }
      shownClashKeys.current.add(fullKey);
      captureEvent('diary_clash_shown', {
        ...clashCounts(clash.clashes),
        surface,
        recipe_reviewed: clash.reviewed,
      });
    };
    for (const entry of clashEntries) {
      report(`${week}|${entry.day}|${entry.slotKey}|${entry.recipeId}`, 'entry', entry);
    }
    if (selectedMealClash) {
      const slotKey = selectedMeal.mealSlotId ?? selectedMeal.type;
      report(
        `picker|${week}|${selectedMeal.dayOfWeek}|${slotKey}|${selectedMealClash.recipeId}`,
        'picker',
        selectedMealClash
      );
    }
  }, [clashEntries, diary.resolvedWeekKey, selectedMeal, selectedMealClash]);

  const hasMealData = diary.weeklyMeals.length > 0;
  const showSkeleton = diary.loading && !hasMealData;
  const showWeekLoading = diary.isFetching && hasMealData;
  const weekMeals = buildWeekDayMeals(diary.weeklyMeals, diary.resolvedWeekKey);
  const isWeekReadOnly = diaryEntitlements.isWeekReadOnly(diary.displayWeekStartDate);
  // ponytail: Expo web has no diary sync review, so eater edits (sync-queue only) stay native.
  const eatersEditable = !isWeekReadOnly && Platform.OS !== 'web';
  const diaryDragEnabled = useFeatureFlag(FEATURE_FLAGS.diaryDrag);
  const movable =
    diaryDragEnabled && !isWeekReadOnly && Platform.OS !== 'web' && diaryReview == null;
  const scrollRef = useRef<ScrollView>(null);
  const rootRef = useRef<View>(null);
  const [moveToSource, setMoveToSource] = useState<(DiarySlotRef & { dish: string }) | null>(
    null
  );

  const handleMoveSlot = async (from: DiarySlotRef, to: DiarySlotRef, method: 'drag' | 'menu') => {
    if (isWeekReadOnly) {
      openPaywall('edit_past_weeks');
      return;
    }
    if (!familyGroupId) {
      return;
    }
    const sourceSlot = diary.weeklyMeals
      .find((meal) => meal.day_of_week === from.dayOfWeek)
      ?.slots?.find((slot) => slot.meal_slot_id === from.mealSlotId);
    const targetSlot = diary.weeklyMeals
      .find((meal) => meal.day_of_week === to.dayOfWeek)
      ?.slots?.find((slot) => slot.meal_slot_id === to.mealSlotId);
    let swap: boolean;
    try {
      swap = await mealEditor.moveSlot(
        familyGroupId,
        diary.resolvedWeekKey,
        diary.weeklyMeals,
        from,
        to,
        method
      );
    } catch (error) {
      console.warn('[diary] Failed to move entry', error);
      Alert.alert(t('diaryMove.failed'));
      return;
    }
    const targetDish = normalizeMealDiaryDish(targetSlot?.dish);
    AccessibilityInfo.announceForAccessibility(
      swap
        ? targetDish
          ? t('diaryMove.swapped', { dish: targetDish })
          : t('diaryMove.swappedEntry')
        : t('diaryMove.moved', {
            day: getDayName(to.dayOfWeek, diary.resolvedWeekKey, i18n.language),
            slot: targetSlot?.name ?? sourceSlot?.name ?? '',
          })
    );
  };

  const slotDrag = useDiarySlotDrag({
    scrollRef,
    rootRef,
    onDrop: (from, to) => void handleMoveSlot(from, to, 'drag'),
  });

  const moveToDays: DiaryMoveToDay[] = moveToSource
    ? weekMeals.map((dayMeal) => ({
        dayOfWeek: dayMeal.day_of_week,
        label: getDayName(dayMeal.day_of_week, diary.resolvedWeekKey, i18n.language),
        slots: [...(dayMeal.slots ?? [])]
          .filter((slot) => slot.meal_slot_id != null)
          .sort((a, b) => a.position - b.position)
          .map((slot) => ({
            mealSlotId: slot.meal_slot_id,
            name: slot.name,
            dish: normalizeMealDiaryDish(slot.dish),
            recipeId: slot.recipe_id ?? null,
          })),
      }))
    : [];

  const handleMoveToSelect = (to: DiarySlotRef) => {
    const source = moveToSource;
    setMoveToSource(null);
    if (source) {
      void handleMoveSlot(source, to, 'menu');
    }
  };

  const canCustomizeMealSlots =
    entitlementsQuery.data?.features.custom_meal_slots ?? false;

  const weekReadOnlyMessage = useMemo(() => {
    if (!isWeekReadOnly) {
      return '';
    }

    const billing = entitlementsQuery.data?.billing;
    if (billing?.isOwner) {
      return t('diaryPage.weekReadOnly');
    }

    if (billing?.ownerDisplayName) {
      return `${t('diaryPage.weekReadOnly')} ${t('diaryPage.askOwnerToUpgrade', {
        name: billing.ownerDisplayName,
      })}`;
    }

    return `${t('diaryPage.weekReadOnly')} ${t('diaryPage.askOwnerToUpgradeGeneric')}`;
  }, [entitlementsQuery.data?.billing, isWeekReadOnly, t]);

  useFocusEffect(
    useCallback(() => {
      captureEvent('diary_viewed');
    }, [])
  );

  useEffect(() => {
    if (familyGroupId) {
      void entitlementsQuery.refetch();
    }
  }, [familyGroupId]);

  useEffect(() => {
    if (!entitlementsQuery.data?.limits) {
      return;
    }

    if (!diaryEntitlements.canNavigateToWeek(diary.displayWeekStartDate)) {
      diary.goToCurrentWeek();
    }
  }, [
    diary.displayWeekStartDate,
    diary.goToCurrentWeek,
    diaryEntitlements.canNavigateToWeek,
    entitlementsQuery.data?.limits,
  ]);

  const handleRefresh = () => {
    void userQuery.refetch();
    void entitlementsQuery.refetch();
    void mealSlotsQuery.refetch();
    if (profilesNeeded) {
      void profilesQuery.refetch();
      void recipesQuery.refetch();
    }
    void diary.refreshWeek();
  };

  const handleRetry = () => {
    void diary.refreshWeek();
  };

  const handleSetMeal = (payload: SetMealPayload, dayOfWeek: number) => {
    if (isWeekReadOnly) {
      openPaywall('edit_past_weeks');
      return;
    }

    mealEditor.openMealEditor(
      payload.type,
      dayOfWeek,
      diary.weeklyMeals,
      payload.mealSlotId
    );
  };

  const handleSaveMeal = () => {
    if (selectedMealClash && selectedMealClash.recipeId !== openedRecipeIdRef.current) {
      captureEvent('diary_clash_overridden', clashCounts(selectedMealClash.clashes));
    }
    void mealEditor.handleSave(familyGroupId, diary.resolvedWeekKey, diary.weeklyMeals);
  };

  const handleClearMeal = () => {
    void mealEditor.handleClear(familyGroupId, diary.resolvedWeekKey, diary.weeklyMeals);
  };

  const handleWeekBlocked = () => {
    openPaywall('weeks_ahead');
  };

  const handleRecipePress = (recipeId: number, serves: number | null) => {
    router.push(`/(tabs)/diary/recipe/${recipeId}${serves ? `?serves=${serves}` : ''}` as Href);
  };

  const handleSetEaters = (
    dayOfWeek: number,
    mealSlotId: number,
    eaterIds: number[] | null
  ) => {
    if (isWeekReadOnly) {
      openPaywall('edit_past_weeks');
      return;
    }
    if (!familyGroupId) {
      return;
    }
    void mealEditor.setSlotEaters(
      familyGroupId,
      diary.resolvedWeekKey,
      diary.weeklyMeals,
      dayOfWeek,
      mealSlotId,
      eaterIds,
      resolveEaters(eaterIds, eaterProfiles).length
    );
  };

  const handleOpenSettings = () => {
    captureEvent('diary_settings_opened');
    void mealSlotsQuery.refetch();
    setSettingsVisible(true);
  };

  const handleMealSlotsSaved = () => {
    void mealSlotsQuery.refetch();
    void diary.refreshWeek();
    if (familyGroupId) {
      void queryClient.invalidateQueries({ queryKey: mealDiaryKeys.all });
    }
  };

  const handleRetrySync = () => {
    if (!familyGroupId) {
      return;
    }
    void retryMealDiarySync(queryClient, familyGroupId);
  };

  const handleKeepMine = (dayOfWeek: number, mealSlotId: number) => {
    void keepMealDiaryMine(queryClient, [{ dayOfWeek, mealSlotId }]);
  };

  const handleKeepTheirs = (dayOfWeek: number, mealSlotId: number) => {
    void keepMealDiaryTheirs(queryClient, dayOfWeek, mealSlotId);
  };

  const handleKeepAllMine = () => {
    void keepMealDiaryMine(queryClient);
  };

  const handleReviewDismiss = () => {
    void skipMealDiaryReview(queryClient);
  };

  const wasDiaryFocused = useRef(isDiaryFocused);
  useEffect(() => {
    if (wasDiaryFocused.current && !isDiaryFocused) {
      void skipMealDiaryReview(queryClient);
    }
    wasDiaryFocused.current = isDiaryFocused;
  }, [isDiaryFocused, queryClient]);

  const reviewRows = useMemo(() => {
    if (!diaryReview) {
      return [];
    }

    const meals = diaryReview.serverMeals.length > 0 ? diaryReview.serverMeals : diary.weeklyMeals;
    const label = (value: MealDiarySlotValue, other: MealDiarySlotValue) => {
      const dish = normalizeMealDiaryDish(value.dish) ?? t('diarySync.emptyDish');
      if (
        !eaterProfiles.length ||
        value.eater_ids === undefined ||
        other.eater_ids === undefined
      ) {
        return dish;
      }
      const ids = normalizeMealDiaryEaterIds(value.eater_ids);
      if (String(ids) === String(normalizeMealDiaryEaterIds(other.eater_ids))) {
        return dish;
      }
      const eaters =
        ids === null
          ? t('whosIn.everyone')
          : resolveEaters(ids, eaterProfiles)
              .map((profile) => profile.display_name)
              .join(', ');
      return t('whosIn.conflictValue', { dish, eaters });
    };
    return diaryReview.rows.map((row) => {
      const dayMeal = meals.find((meal) => meal.day_of_week === row.dayOfWeek);
      const slot = dayMeal?.slots?.find((entry) => entry.meal_slot_id === row.mealSlotId);
      return {
        dayOfWeek: row.dayOfWeek,
        mealSlotId: row.mealSlotId,
        dayLabel: getDayName(row.dayOfWeek, diaryReview.weekStartDate, i18n.language),
        slotName: slot?.name ?? '',
        yoursLabel: label(row.yours, row.theirs),
        theirsLabel: label(row.theirs, row.yours),
      };
    });
  }, [diary.weeklyMeals, diaryReview, eaterProfiles, i18n.language, t]);

  return (
    <View ref={rootRef} className="flex-1 bg-base" collapsable={false}>
      <ScrollView
        ref={scrollRef}
        {...slotDrag.scrollProps}
        contentContainerClassName="pb-8"
        contentContainerStyle={{ paddingTop: insets.top + 24 }}
        refreshControl={
          <RefreshControl
            refreshing={diary.isFetching && !diary.loading}
            onRefresh={handleRefresh}
            tintColor="#6366F1"
          />
        }
      >
        <Box className="relative mx-4 items-center justify-center">
          {showWeekLoading ? (
            <ActivityIndicator
              size="small"
              color="#6366F1"
              accessibilityLabel={t('diary.refreshing')}
              style={{ position: 'absolute', left: 0 }}
              testID="diary-week-loading"
            />
          ) : null}
          <ScreenTitle testID="diary-title">{t('diary.title')}</ScreenTitle>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('diarySettings.open')}
            className="absolute right-0 top-1 h-9 w-9 items-center justify-center rounded-full"
            onPress={handleOpenSettings}
            testID="diary-settings-button"
          >
            <FontAwesome name="cog" size={16} color="rgba(241, 245, 249, 0.85)" />
          </Pressable>
        </Box>

        <FamilyProfilesPrompt userId={userQuery.data?.id} />

        {diary.lastFetchError && !diary.loading ? (
          <Box
            className="mx-4 mb-4 flex-row items-center justify-between rounded-xl bg-red-500/15 px-4 py-3"
            testID="diary-load-error"
          >
            <Text className="text-red-400 flex-1 text-sm">{t('diary.loadFailed')}</Text>
            <Button
              size="sm"
              variant="outline"
              onPress={handleRetry}
              testID="diary-retry-button"
            >
              <ButtonText>{t('diary.retry')}</ButtonText>
            </Button>
          </Box>
        ) : null}

        {diarySyncStatus.syncError ? (
          <Box
            className="mx-4 mb-4 flex-row items-center justify-between rounded-xl bg-red-500/15 px-4 py-3"
            testID="diary-sync-error"
          >
            <Text className="text-red-400 flex-1 text-sm">{t('diarySync.syncFailed')}</Text>
            <Button
              size="sm"
              variant="outline"
              onPress={handleRetrySync}
              testID="diary-sync-retry"
            >
              <ButtonText>{t('diarySync.retry')}</ButtonText>
            </Button>
          </Box>
        ) : diarySyncStatus.pendingCount > 0 ? (
          <Box className="mx-4 mb-4 rounded-xl bg-ice/10 px-4 py-3" testID="diary-sync-pending">
            <Text className="text-ice/80 text-sm">{t('diarySync.pending')}</Text>
          </Box>
        ) : null}

        {isWeekReadOnly ? (
          <WarningAlert
            className="mx-4 mb-4"
            message={weekReadOnlyMessage}
            showUpgradeLink={entitlementsQuery.data?.billing.isOwner ?? false}
            testID="diary-week-read-only-alert"
          />
        ) : null}

        {showSkeleton ? (
          <DiarySkeleton />
        ) : (
          <Box className="relative">
            <Box>
              <TourTarget id="diary-plan">
                <WeekCalendarPicker
                  key={diary.resolvedWeekKey}
                  initialWeekStartDate={diary.displayWeekStartDate}
                  isCurrentWeek={diary.isCurrentWeek}
                  canSelectWeek={diaryEntitlements.canNavigateToWeek}
                  onWeekChange={diary.setWeek}
                  onGoToThisWeek={diary.goToCurrentWeek}
                  onWeekBlocked={handleWeekBlocked}
                />
                {aiEnabled &&
                hasMealData &&
                !isWeekReadOnly &&
                familyGroupId &&
                !isDayInPast(diary.resolvedWeekKey, 7) ? (
                  <Box className="mx-4 mb-3 flex-row justify-end">
                    <Button
                      size="sm"
                      onPress={() => {
                        void ensureConsent('fill_my_week').then((ok) => ok && setFillWeekVisible(true));
                      }}
                      testID="fill-week-button"
                    >
                      <ButtonText>{t('fillWeek.button')}</ButtonText>
                    </Button>
                  </Box>
                ) : null}
                {weekMeals.map((dayMeal) => (
                  <DayFoodPlanCard
                    key={`${diary.resolvedWeekKey}-${dayMeal.day_of_week}`}
                    day={getDayName(dayMeal.day_of_week, diary.resolvedWeekKey, i18n.language)}
                    date={getDateForDay(diary.resolvedWeekKey, dayMeal.day_of_week, i18n.language)}
                    breakfast={toMealSlot(dayMeal.breakfast, dayMeal.breakfast_recipe_id)}
                    lunch={toMealSlot(dayMeal.lunch, dayMeal.lunch_recipe_id)}
                    dinner={toMealSlot(dayMeal.dinner, dayMeal.dinner_recipe_id)}
                    slots={dayMeal.slots || []}
                    isPastDay={isDayInPast(diary.resolvedWeekKey, dayMeal.day_of_week)}
                    readOnly={isWeekReadOnly}
                    onSetMeal={(payload) => handleSetMeal(payload, dayMeal.day_of_week)}
                    onRecipePress={handleRecipePress}
                    profiles={eaterProfiles}
                    recipePortions={recipePortions}
                    eatersEditable={eatersEditable}
                    onSetEaters={(mealSlotId, eaterIds) =>
                      handleSetEaters(dayMeal.day_of_week, mealSlotId, eaterIds)
                    }
                    clashes={clashesByDay[dayMeal.day_of_week]}
                    movable={movable}
                    dayOfWeek={dayMeal.day_of_week}
                    dragSourceSlotId={
                      slotDrag.dragging?.source.dayOfWeek === dayMeal.day_of_week
                        ? slotDrag.dragging.source.mealSlotId
                        : null
                    }
                    dropTargetSlotId={
                      slotDrag.target?.dayOfWeek === dayMeal.day_of_week
                        ? slotDrag.target.mealSlotId
                        : null
                    }
                    registerSlot={slotDrag.registerSlot}
                    createMoveGesture={slotDrag.createGesture}
                    onMoveTo={(mealSlotId, dish) =>
                      setMoveToSource({ dayOfWeek: dayMeal.day_of_week, mealSlotId, dish })
                    }
                  />
                ))}
              </TourTarget>
            </Box>
          </Box>
        )}
      </ScrollView>

      {slotDrag.dragging ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', left: 0, top: 0, maxWidth: 240 }, slotDrag.chipStyle]}
          testID="diary-drag-chip"
        >
          <Box className="rounded-full bg-primary px-3 py-1 shadow-lg">
            <Text className="text-ice text-sm" numberOfLines={1}>
              {slotDrag.dragging.dish}
            </Text>
          </Box>
        </Animated.View>
      ) : null}

      <DiaryMoveToModal
        source={movable ? moveToSource : null}
        days={moveToDays}
        onSelect={handleMoveToSelect}
        onClose={() => setMoveToSource(null)}
      />

      <SetMealModal
        visible={mealEditor.isModalVisible}
        familyGroupId={familyGroupId}
        mealName={mealEditor.selectedMeal.name}
        recipeId={mealEditor.selectedMeal.recipeId}
        openedWithMeal={mealEditor.openedWithMeal}
        isLoading={mealEditor.isSaving}
        error={mealEditor.saveError}
        clashRows={selectedMealClash?.rows}
        onMealNameChange={mealEditor.updateMealName}
        onRecipeSelect={mealEditor.updateRecipeSelection}
        onSave={handleSaveMeal}
        onClear={handleClearMeal}
        onClose={mealEditor.closeMealEditor}
      />

      <DiarySyncReviewModal
        visible={isDiaryFocused && diaryReview != null}
        rows={reviewRows}
        isResolving={diaryReview?.isResolving ?? false}
        onKeepMine={handleKeepMine}
        onKeepTheirs={handleKeepTheirs}
        onKeepAllMine={handleKeepAllMine}
        onKeepAllTheirs={handleReviewDismiss}
        onDismiss={handleReviewDismiss}
      />

      {familyGroupId ? (
        <FillWeekModal
          visible={fillWeekVisible}
          familyGroupId={familyGroupId}
          weekKey={diary.resolvedWeekKey}
          weeklyMeals={diary.weeklyMeals}
          plan={entitlementsQuery.data?.plan ?? 'free'}
          onClose={() => setFillWeekVisible(false)}
        />
      ) : null}

      <MealSlotsSettingsModal
        visible={settingsVisible}
        familyGroupId={familyGroupId}
        canCustomize={canCustomizeMealSlots}
        initialSlots={mealSlotsQuery.data ?? []}
        onClose={() => setSettingsVisible(false)}
        onSaved={handleMealSlotsSaved}
      />
    </View>
  );
}
