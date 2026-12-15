import FontAwesome from '@expo/vector-icons/FontAwesome';
import type { FillWeekDraft, FillWeekEntry, SubscriptionPlan } from '@meal-diary/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';

import { AiReportLink } from '@/components/ai/AiReportLink';
import { AiUsageNote } from '@/components/ai/AiUsageNote';
import { DialogModal, DialogPanel } from '@/components/ui/DialogModal';
import { Box } from '@/components/ui/box';
import { Button, ButtonSpinner, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { handleAiError, refreshAiUsage, useSmartFeaturesStore } from '@/lib/ai/smartFeatures';
import { captureEvent } from '@/lib/analytics/posthog';
import { apiFetch, ApiError } from '@/lib/api/client';
import { getDayName } from '@/lib/diary/dateUtils';
import { applyFillWeekEntries } from '@/lib/diary/useMealDiaryEditor';
import type { DailyMeal } from '@/types/mealDiary';

type Step = 'options' | 'loading' | 'review' | 'nothing' | 'notEnough' | 'resting' | 'error';

interface Props {
  visible: boolean;
  familyGroupId: number;
  weekKey: string;
  weeklyMeals: DailyMeal[];
  plan: SubscriptionPlan;
  onClose: () => void;
}

const key = (entry: { day_of_week: number; meal_slot_id: number }) =>
  `${entry.day_of_week}:${entry.meal_slot_id}`;

function CheckRow({
  checked,
  label,
  onPress,
  children,
  testID,
}: {
  checked: boolean;
  label: string;
  onPress: () => void;
  children: React.ReactNode;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      className="flex-row items-start gap-3 py-2"
      onPress={onPress}
      testID={testID}
    >
      <View
        className={`mt-0.5 h-5 w-5 items-center justify-center rounded border ${
          checked ? 'border-primary bg-primary' : 'border-white/20'
        }`}
      >
        {checked ? <FontAwesome name="check" size={10} color="#F1F5F9" /> : null}
      </View>
      <View className="flex-1">{children}</View>
    </Pressable>
  );
}

export function FillWeekModal({ visible, familyGroupId, weekKey, weeklyMeals, plan, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const resting = useSmartFeaturesStore((state) => state.resting);
  const slots = weeklyMeals[0]?.slots ?? [];

  const [step, setStep] = useState<Step>('options');
  const [chosenSlots, setChosenSlots] = useState<number[]>([]);
  const [quickDays, setQuickDays] = useState<number[]>([]);
  const [entries, setEntries] = useState<FillWeekEntry[]>([]);
  const [kept, setKept] = useState<string[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);
  const [usedAi, setUsedAi] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStep('options');
    setChosenSlots((weeklyMeals[0]?.slots ?? []).map((slot) => slot.meal_slot_id));
    setQuickDays([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggle = (list: number[], value: number) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  const dayName = (day: number) => getDayName(day, weekKey, i18n.language);
  const slotName = (id: number) => slots.find((slot) => slot.meal_slot_id === id)?.name ?? '';

  const run = async (useAi: boolean) => {
    setStep('loading');
    setUsedAi(useAi);
    captureEvent(useAi ? 'fill_week_started' : 'fill_week_shuffle_used');
    try {
      const draft = await apiFetch<FillWeekDraft>(
        `/meal-diaries/${familyGroupId}/fill-week/${useAi ? 'draft' : 'shuffle'}`,
        {
          method: 'POST',
          body: {
            week_start_date: weekKey,
            meal_slot_ids: chosenSlots,
            ...(useAi ? { quick_days: quickDays } : {}),
          },
        }
      );
      setEntries(draft.entries);
      setKept(draft.entries.map(key));
      setSkippedCount(draft.skipped.filter((skip) => skip.code !== 'slot_not_empty').length);
      captureEvent('fill_week_drafted', { entries: draft.entries.length, skipped: draft.skipped.length, ai: useAi });
      if (useAi) refreshAiUsage();
      setStep(draft.entries.length ? 'review' : 'nothing');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'not_enough_recipes') {
        captureEvent('fill_week_failed', { reason: 'not_enough_recipes', ai: useAi });
        setStep('notEnough');
        return;
      }
      if (!useAi) {
        captureEvent('fill_week_failed', { reason: 'error', ai: false });
        setStep('error');
        return;
      }
      const code = await handleAiError('fill_my_week', error, plan);
      captureEvent('fill_week_failed', { reason: code === 'ai_unavailable' ? 'unavailable' : code, ai: true });
      if (code === 'quota') onClose();
      else setStep(code === 'ai_unavailable' ? 'resting' : 'error');
    }
  };

  const apply = async () => {
    const keep = entries.filter((entry) => kept.includes(key(entry)));
    setApplying(true);
    try {
      await applyFillWeekEntries(
        queryClient,
        familyGroupId,
        weekKey,
        weeklyMeals,
        keep.map((entry) => ({
          day_of_week: entry.day_of_week,
          meal_slot_id: entry.meal_slot_id,
          recipe_id: entry.recipe_id,
          dish: entry.recipe_name,
        }))
      );
      captureEvent('fill_week_applied', { kept: keep.length, removed: entries.length - keep.length, ai: usedAi });
      onClose();
    } finally {
      setApplying(false);
    }
  };

  const discard = () => {
    if (step === 'review') captureEvent('fill_week_discarded', { entries: entries.length, ai: usedAi });
    onClose();
  };

  if (!visible) return null;

  const message =
    step === 'nothing'
      ? t('fillWeek.nothingToFill')
      : step === 'notEnough'
        ? t('fillWeek.notEnoughRecipes')
        : step === 'resting'
          ? t('smartFeatures.resting')
          : t('fillWeek.failed');

  return (
    <DialogModal visible onClose={discard} testID="fill-week-modal">
      <DialogPanel>
        <Heading size="lg" className="text-ice mb-3">
          {t('fillWeek.title')}
        </Heading>

        {step === 'options' ? (
          <>
            <Text className="text-ice/80 mb-3 text-sm">{t('fillWeek.intro')}</Text>
            <Text className="text-ice mb-1 font-semibold">{t('fillWeek.slotsLabel')}</Text>
            {slots.map((slot) => (
              <CheckRow
                key={slot.meal_slot_id}
                checked={chosenSlots.includes(slot.meal_slot_id)}
                label={slot.name}
                onPress={() => setChosenSlots((list) => toggle(list, slot.meal_slot_id))}
              >
                <Text className="text-ice">{slot.name}</Text>
              </CheckRow>
            ))}
            <Text className="text-ice mb-2 mt-3 font-semibold">{t('fillWeek.quickLabel')}</Text>
            <Box className="mb-3 flex-row flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                const on = quickDays.includes(day);
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={dayName(day)}
                    className={`rounded-full border px-3 py-1 ${on ? 'border-primary bg-primary' : 'border-white/20'}`}
                    onPress={() => setQuickDays((list) => toggle(list, day))}
                    testID={`fill-week-quick-${day}`}
                  >
                    <Text className="text-ice text-sm">{dayName(day).slice(0, 3)}</Text>
                  </Pressable>
                );
              })}
            </Box>
            <AiUsageNote feature="fill_my_week" />
            <Box className="mt-4 flex-col gap-2">
              <Button
                onPress={() => void run(!resting)}
                disabled={chosenSlots.length === 0}
                testID={resting ? 'fill-week-shuffle' : 'fill-week-draft'}
              >
                <ButtonText>{resting ? t('fillWeek.shuffle') : t('fillWeek.draft')}</ButtonText>
              </Button>
              <Button variant="ghost" onPress={onClose}>
                <ButtonText>{t('fillWeek.cancel')}</ButtonText>
              </Button>
            </Box>
          </>
        ) : step === 'loading' ? (
          <Box className="items-center gap-3 py-8" accessibilityRole="progressbar">
            <Spinner color="#F1F5F9" />
            <Text className="text-ice/80 text-sm">{t('fillWeek.drafting')}</Text>
          </Box>
        ) : step === 'review' ? (
          <>
            <Text className="text-ice/80 mb-2 text-sm">{t('fillWeek.reviewIntro')}</Text>
            <ScrollView className="max-h-80" testID="fill-week-entries">
              {entries.map((entry) => (
                <CheckRow
                  key={key(entry)}
                  checked={kept.includes(key(entry))}
                  label={t('fillWeek.keepLabel', {
                    recipe: entry.recipe_name,
                    day: dayName(entry.day_of_week),
                    meal: slotName(entry.meal_slot_id),
                  })}
                  onPress={() =>
                    setKept((list) =>
                      list.includes(key(entry)) ? list.filter((k) => k !== key(entry)) : [...list, key(entry)]
                    )
                  }
                  testID={`fill-week-entry-${key(entry)}`}
                >
                  <Text className="text-ice/60 text-xs">
                    {dayName(entry.day_of_week)} · {slotName(entry.meal_slot_id)}
                  </Text>
                  <Text className="text-ice font-semibold">{entry.recipe_name}</Text>
                  {entry.reason ? <Text className="text-ice/80 text-sm">{entry.reason}</Text> : null}
                </CheckRow>
              ))}
            </ScrollView>
            {skippedCount ? (
              <Text className="text-ice/60 mt-2 text-xs">{t('fillWeek.skipped', { count: skippedCount })}</Text>
            ) : null}
            {usedAi ? (
              <Box className="mt-3 flex-row items-center justify-between">
                <AiUsageNote feature="fill_my_week" />
                <AiReportLink feature="fill_my_week" />
              </Box>
            ) : null}
            <Box className="mt-4 flex-col gap-2">
              <Button onPress={() => void apply()} disabled={kept.length === 0 || applying} testID="fill-week-apply">
                {applying ? (
                  <ButtonSpinner color="#F1F5F9" />
                ) : (
                  <ButtonText>{t('fillWeek.apply', { count: kept.length })}</ButtonText>
                )}
              </Button>
              <Button variant="ghost" onPress={discard} testID="fill-week-discard">
                <ButtonText>{t('fillWeek.discard')}</ButtonText>
              </Button>
            </Box>
          </>
        ) : (
          <>
            <Text className="text-ice mb-4" accessibilityRole="alert" testID="fill-week-message">
              {message}
            </Text>
            <Box className="flex-col gap-2">
              {step === 'notEnough' ? (
                <Button
                  variant="outline"
                  onPress={() => {
                    onClose();
                    router.push('/(tabs)/recipes' as Href);
                  }}
                >
                  <ButtonText>{t('fillWeek.goToRecipes')}</ButtonText>
                </Button>
              ) : null}
              {step === 'resting' ? (
                <Button variant="outline" onPress={() => void run(false)} testID="fill-week-shuffle">
                  <ButtonText>{t('fillWeek.shuffle')}</ButtonText>
                </Button>
              ) : null}
              {step === 'error' ? (
                <Button variant="outline" onPress={() => setStep('options')}>
                  <ButtonText>{t('fillWeek.tryAgain')}</ButtonText>
                </Button>
              ) : null}
              <Button onPress={onClose}>
                <ButtonText>{t('fillWeek.close')}</ButtonText>
              </Button>
            </Box>
          </>
        )}
      </DialogPanel>
    </DialogModal>
  );
}
