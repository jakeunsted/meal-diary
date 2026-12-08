import FontAwesome from '@expo/vector-icons/FontAwesome';
import type { ClashRow } from '@meal-diary/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';

import { DialogModal, DialogPanel } from '@/components/ui/DialogModal';
import { Button, ButtonText } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

interface DiaryClashBadgeProps {
  rows: ClashRow[];
  slotName: string;
  testIdPrefix: string;
}

export function DiaryClashBadge({ rows, slotName, testIdPrefix }: DiaryClashBadgeProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const first = rows[0]?.name ?? '';
  const label =
    rows.length > 1 ? t('clashWarning.badgeMore', { name: first, count: rows.length - 1 }) : first;
  const names = rows.map((row) => row.name).join(', ');

  return (
    <>
      <Pressable
        className="min-h-[44px] min-w-[44px] shrink-0 items-center justify-center"
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('clashWarning.toggleLabel', { slot: slotName, names })}
        testID={`${testIdPrefix}-clash-badge`}
      >
        <View className="flex-row items-center gap-1 rounded-full border border-warning/40 bg-warning/20 px-2 py-1">
          <FontAwesome name="exclamation-triangle" size={11} color="rgb(251, 191, 36)" />
          {label ? (
            <Text className="text-ice text-xs" numberOfLines={1}>
              {label}
            </Text>
          ) : null}
        </View>
      </Pressable>

      <DialogModal
        visible={open}
        onClose={() => setOpen(false)}
        placement="bottom"
        testID="diary-clash-sheet"
        backdropAccessibilityLabel={t('common.close')}
      >
        <DialogPanel className="w-full max-h-[70%] rounded-t-2xl bg-surface p-4">
          <Text className="text-ice text-base font-semibold" accessibilityRole="header">
            {t('recipeDietary.clashTitle')}
          </Text>
          <Text className="text-ice/70 mb-3 text-sm">{slotName}</Text>
          <ScrollView>
            {rows.map((row) => (
              <View key={row.eaterId} className="mb-2" testID={`clash-row-${row.eaterId}`}>
                {row.lines.map((line) => (
                  <Text key={line} className="text-ice text-sm">
                    {line}
                  </Text>
                ))}
              </View>
            ))}
            <Text className="text-ice/70 mt-1 text-xs">{t('recipeDietary.checkLabels')}</Text>
          </ScrollView>
          <Button
            variant="outline"
            onPress={() => setOpen(false)}
            className="mt-3 min-h-[44px]"
            testID="diary-clash-sheet-close"
          >
            <ButtonText>{t('common.close')}</ButtonText>
          </Button>
        </DialogPanel>
      </DialogModal>
    </>
  );
}
