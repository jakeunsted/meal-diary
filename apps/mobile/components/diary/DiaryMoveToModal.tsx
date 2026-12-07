import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView } from 'react-native';

import { DialogModal, DialogPanel } from '@/components/ui/DialogModal';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { Text } from '@/components/ui/text';
import type { DiarySlotRef } from '@/lib/diary/useMealDiaryEditor';

export interface DiaryMoveToDay {
  dayOfWeek: number;
  label: string;
  slots: Array<{ mealSlotId: number; name: string; dish: string | null; recipeId: number | null }>;
}

interface DiaryMoveToModalProps {
  source: (DiarySlotRef & { dish: string }) | null;
  days: DiaryMoveToDay[];
  onSelect: (to: DiarySlotRef) => void;
  onClose: () => void;
}

export function DiaryMoveToModal({ source, days, onSelect, onClose }: DiaryMoveToModalProps) {
  const { t } = useTranslation();

  return (
    <DialogModal
      visible={source != null}
      onClose={onClose}
      testID="diary-move-modal"
      backdropAccessibilityLabel={t('diaryMove.cancel')}
    >
      <DialogPanel className="max-h-[85%] w-full">
        <Heading size="lg" className="text-ice mb-4">
          {t('diaryMove.title', { dish: source?.dish ?? '' })}
        </Heading>

        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
          {days.map((day) => {
            const slots = day.slots.filter(
              (slot) =>
                !(
                  source &&
                  slot.mealSlotId === source.mealSlotId &&
                  day.dayOfWeek === source.dayOfWeek
                )
            );
            if (!slots.length) {
              return null;
            }
            return (
              <Box key={day.dayOfWeek} className="mb-3">
                <Text className="text-ice/70 mb-1 text-sm font-semibold" accessibilityRole="header">
                  {day.label}
                </Text>
                {slots.map((slot) => {
                  // A recipe-only slot (no dish text) still swaps.
                  const state = slot.dish
                    ? t('diaryMove.swapWith', { dish: slot.dish })
                    : slot.recipeId != null
                      ? t('diaryMove.swapEntry')
                      : t('diaryMove.empty');
                  return (
                    <Pressable
                      key={slot.mealSlotId}
                      className="min-h-11 flex-row items-center justify-between gap-3 rounded-lg px-3 py-2 active:bg-base"
                      onPress={() =>
                        onSelect({ dayOfWeek: day.dayOfWeek, mealSlotId: slot.mealSlotId })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`${day.label}, ${slot.name}, ${state}`}
                      testID={`move-target-${day.dayOfWeek}-${slot.mealSlotId}`}
                    >
                      <Text className="text-ice">{slot.name}</Text>
                      <Text className="text-ice/70 shrink text-sm" numberOfLines={1}>
                        {state}
                      </Text>
                    </Pressable>
                  );
                })}
              </Box>
            );
          })}
        </ScrollView>

        <Button
          size="sm"
          variant="ghost"
          className="mt-4"
          onPress={onClose}
          testID="diary-move-cancel"
        >
          <ButtonText>{t('diaryMove.cancel')}</ButtonText>
        </Button>
      </DialogPanel>
    </DialogModal>
  );
}
