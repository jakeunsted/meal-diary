import FontAwesome from '@expo/vector-icons/FontAwesome';
import { resolveEaters, servingsNeeded, type ClashRow, type FamilyProfile } from '@meal-diary/shared';
import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';

import { DiaryClashBadge } from '@/components/diary/DiaryClashBadge';
import { DiaryEaterPicker } from '@/components/diary/DiaryEaterPicker';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { colors } from '@/constants/theme';
import type { DayMealSlot, MealType } from '@/types/mealDiary';

interface MealSlotView {
  name: string;
  recipeId: number | null;
}

export interface SetMealPayload {
  type: MealType | null;
  mealSlotId: number | null;
}

interface DayFoodPlanCardProps {
  day: string;
  date: string;
  breakfast?: MealSlotView;
  lunch?: MealSlotView;
  dinner?: MealSlotView;
  slots?: DayMealSlot[];
  isPastDay?: boolean;
  readOnly?: boolean;
  onSetMeal?: (payload: SetMealPayload) => void;
  onRecipePress?: (recipeId: number, serves: number | null) => void;
  /** Who's in? Empty (flag off or not loaded) hides the picker and Serves line. */
  profiles?: FamilyProfile[];
  recipePortions?: Record<number, number | null>;
  eatersEditable?: boolean;
  onSetEaters?: (mealSlotId: number, eaterIds: number[] | null) => void;
  /** Clash rows keyed by slot key (meal_slot_id, or breakfast/lunch/dinner on legacy rows). */
  clashes?: Record<string, ClashRow[]>;
  /** Drag to reschedule: shows a move handle on filled slots with a meal_slot_id. */
  movable?: boolean;
  dayOfWeek?: number;
  dragSourceSlotId?: number | null;
  dropTargetSlotId?: number | null;
  registerSlot?: (dayOfWeek: number, mealSlotId: number, view: View | null) => void;
  createMoveGesture?: (dayOfWeek: number, mealSlotId: number, dish: string) => MoveGesture;
  onMoveTo?: (mealSlotId: number, dish: string) => void;
}

type MoveGesture = ComponentProps<typeof GestureDetector>['gesture'];

const noop = () => undefined;

function MoveHandle({
  dayOfWeek,
  mealSlotId,
  dish,
  testIdPrefix,
  createGesture,
  onPress,
}: {
  dayOfWeek: number;
  mealSlotId: number;
  dish: string;
  testIdPrefix: string;
  createGesture: (dayOfWeek: number, mealSlotId: number, dish: string) => MoveGesture;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  // Stable across re-renders so a live drag is not torn down by highlight updates.
  const gesture = useMemo(
    () => createGesture(dayOfWeek, mealSlotId, dish),
    [createGesture, dayOfWeek, dish, mealSlotId]
  );
  return (
    <GestureDetector gesture={gesture as never}>
      {/* onLongPress keeps a hold (the drag) from also firing onPress on release. */}
      <Pressable
        className="h-11 w-11 items-center justify-center"
        collapsable={false}
        onPress={onPress}
        onLongPress={noop}
        delayLongPress={160}
        accessibilityRole="button"
        accessibilityLabel={t('diaryMove.moveEntry', { dish })}
        testID={`move-${testIdPrefix}-button`}
      >
        <FontAwesome name="bars" size={14} color="rgba(241, 245, 249, 0.6)" />
      </Pressable>
    </GestureDetector>
  );
}

interface MealRowProps {
  label: string;
  meal?: MealSlotView;
  readOnly: boolean;
  testIdPrefix: string;
  clashRows?: ClashRow[];
  onSetMeal?: () => void;
  onRecipePress?: (recipeId: number) => void;
  moveHandle?: ReactNode;
}

function MealRow({
  label,
  meal,
  readOnly,
  testIdPrefix,
  clashRows = [],
  onSetMeal,
  onRecipePress,
  moveHandle,
}: MealRowProps) {
  const { t } = useTranslation();

  return (
    <Box className="mb-3 flex-row items-center gap-3" testID={`${testIdPrefix}-row`}>
      <Text className="shrink-0 text-ice font-medium">{label}</Text>
      {meal?.name ? (
        <Box className="min-w-0 flex-1 flex-row items-center justify-end gap-1.5">
          <Pressable
            className="min-w-0 shrink"
            onPress={
              meal.recipeId
                ? onRecipePress
                  ? () => onRecipePress(meal.recipeId!)
                  : undefined
                : readOnly
                  ? undefined
                  : onSetMeal
            }
            disabled={meal.recipeId ? !onRecipePress : readOnly}
            testID={
              meal.recipeId ? `${testIdPrefix}-recipe-badge` : `${testIdPrefix}-custom-badge`
            }
            accessibilityRole="button"
            accessibilityLabel={meal.name}
          >
            <Box className="max-w-full rounded-full bg-primary px-3 py-1">
              <Text className="text-ice text-sm" numberOfLines={1}>
                {meal.name}
              </Text>
            </Box>
          </Pressable>
          {clashRows.length > 0 ? (
            <DiaryClashBadge rows={clashRows} slotName={label} testIdPrefix={testIdPrefix} />
          ) : null}
          {!readOnly ? (
            <Pressable
              onPress={onSetMeal}
              testID={`edit-${testIdPrefix}-button`}
              accessibilityRole="button"
            >
              <FontAwesome name="pencil" size={12} color="rgba(241, 245, 249, 0.7)" />
            </Pressable>
          ) : null}
          {moveHandle}
        </Box>
      ) : !readOnly ? (
        <Box className="flex-1 flex-row justify-end">
          <Button size="sm" variant="outline" onPress={onSetMeal} testID={`set-meal-${testIdPrefix}-button`}>
            <ButtonText>{t('diary.setMeal')}</ButtonText>
          </Button>
        </Box>
      ) : null}
    </Box>
  );
}

export function DayFoodPlanCard({
  day,
  date,
  breakfast,
  lunch,
  dinner,
  slots = [],
  isPastDay = false,
  readOnly = false,
  onSetMeal,
  onRecipePress,
  profiles = [],
  recipePortions = {},
  eatersEditable = false,
  onSetEaters,
  clashes = {},
  movable = false,
  dayOfWeek = 0,
  dragSourceSlotId = null,
  dropTargetSlotId = null,
  registerSlot,
  createMoveGesture,
  onMoveTo,
}: DayFoodPlanCardProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(!isPastDay);

  useEffect(() => {
    setIsOpen(!isPastDay);
  }, [isPastDay]);

  const handleToggle = () => {
    setIsOpen((value) => !value);
  };

  const displaySlots = useMemo(() => {
    if (slots.length > 0) {
      return [...slots]
        .sort((a, b) => a.position - b.position)
        .map((slot) => ({
          key: String(slot.meal_slot_id),
          label: slot.name,
          testIdPrefix: slot.legacy_key || `slot-${slot.meal_slot_id}`,
          mealSlotId: slot.meal_slot_id as number | null,
          eaterIds: slot.eater_ids ?? null,
          meal: {
            name: slot.dish || '',
            recipeId: slot.recipe_id,
          },
          payload: {
            type: slot.legacy_key,
            mealSlotId: slot.meal_slot_id,
          } satisfies SetMealPayload,
        }));
    }

    return [
      {
        key: 'breakfast',
        label: t('diary.breakfast'),
        testIdPrefix: 'breakfast',
        mealSlotId: null,
        eaterIds: null,
        meal: breakfast,
        payload: { type: 'breakfast' as const, mealSlotId: null },
      },
      {
        key: 'lunch',
        label: t('diary.lunch'),
        testIdPrefix: 'lunch',
        mealSlotId: null,
        eaterIds: null,
        meal: lunch,
        payload: { type: 'lunch' as const, mealSlotId: null },
      },
      {
        key: 'dinner',
        label: t('diary.dinner'),
        testIdPrefix: 'dinner',
        mealSlotId: null,
        eaterIds: null,
        meal: dinner,
        payload: { type: 'dinner' as const, mealSlotId: null },
      },
    ];
  }, [breakfast, dinner, lunch, slots, t]);

  return (
    <Box className="mx-4 mb-4 overflow-hidden rounded-2xl bg-surface" testID="day-food-plan-card">
      <Pressable
        className="flex-row items-center justify-between px-6 py-4"
        onPress={handleToggle}
        testID="day-card-toggle"
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <Text className="text-ice font-semibold">
          {day} - {date}
        </Text>
        <FontAwesome
          name={isOpen ? 'chevron-up' : 'chevron-down'}
          size={14}
          color="rgba(241, 245, 249, 0.7)"
        />
      </Pressable>

      {isOpen ? (
        <Box className="bg-base px-6 pb-5 pt-2">
          {displaySlots.map((slot) => {
            const showEaters =
              Boolean(slot.meal?.name) && slot.mealSlotId != null && profiles.length >= 1;
            const serves = profiles.length
              ? servingsNeeded(resolveEaters(slot.eaterIds, profiles))
              : null;
            const recipeId = slot.meal?.recipeId ?? null;
            const portions = recipeId ? (recipePortions[recipeId] ?? null) : null;
            const mealSlotId = slot.mealSlotId;
            const dish = slot.meal?.name ?? '';
            const canMove = movable && mealSlotId != null;
            return (
              <View
                key={slot.key}
                collapsable={false}
                ref={canMove && registerSlot ? (view) => registerSlot(dayOfWeek, mealSlotId, view) : undefined}
                style={[
                  canMove && dragSourceSlotId === mealSlotId ? { opacity: 0.5 } : null,
                  canMove && dropTargetSlotId === mealSlotId
                    ? { borderRadius: 8, outlineWidth: 2, outlineOffset: 2, outlineColor: colors.primary }
                    : null,
                ]}
                testID={canMove ? `diary-slot-${mealSlotId}` : undefined}
              >
                <MealRow
                  label={slot.label}
                  meal={slot.meal}
                  readOnly={readOnly}
                  testIdPrefix={slot.testIdPrefix}
                  clashRows={clashes[slot.key]}
                  onSetMeal={onSetMeal ? () => onSetMeal(slot.payload) : undefined}
                  onRecipePress={
                    onRecipePress
                      ? (id) => onRecipePress(id, serves && serves > 0 ? serves : null)
                      : undefined
                  }
                  moveHandle={
                    canMove && dish && createMoveGesture && onMoveTo ? (
                      <MoveHandle
                        dayOfWeek={dayOfWeek}
                        mealSlotId={mealSlotId}
                        dish={dish}
                        testIdPrefix={slot.testIdPrefix}
                        createGesture={createMoveGesture}
                        onPress={() => onMoveTo(mealSlotId, dish)}
                      />
                    ) : undefined
                  }
                />
                {showEaters ? (
                  <Box className="mb-3 items-end gap-1">
                    {profiles.length >= 2 ? (
                      <DiaryEaterPicker
                        profiles={profiles}
                        eaterIds={slot.eaterIds}
                        slotName={slot.label}
                        editable={eatersEditable && Boolean(onSetEaters)}
                        onChange={(ids) => onSetEaters?.(slot.mealSlotId!, ids)}
                        testID={`${slot.testIdPrefix}-eaters`}
                      />
                    ) : null}
                    <Text className="text-ice/70 text-xs" testID={`${slot.testIdPrefix}-serves`}>
                      {portions
                        ? t('whosIn.servesWithRecipe', { serves, portions })
                        : t('whosIn.serves', { serves })}
                    </Text>
                  </Box>
                ) : null}
              </View>
            );
          })}
        </Box>
      ) : null}
    </Box>
  );
}
