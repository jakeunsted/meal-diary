import { resolveEaters, toggleMealDiaryEater, type FamilyProfile } from '@meal-diary/shared';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';

import { Box } from '@/components/ui/box';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/text';

interface DiaryEaterPickerProps {
  profiles: FamilyProfile[];
  eaterIds: number[] | null;
  slotName: string;
  editable: boolean;
  onChange: (eaterIds: number[] | null) => void;
  testID?: string;
}

// 32 pt circle + 6 pt hitSlop each side = 44 pt touch target.
const HIT_SLOP = 6;

export function DiaryEaterPicker({
  profiles,
  eaterIds,
  slotName,
  editable,
  onChange,
  testID,
}: DiaryEaterPickerProps) {
  const { t } = useTranslation();
  const selectedIds = new Set(resolveEaters(eaterIds, profiles).map((profile) => profile.id));
  const profileIds = profiles.map((profile) => profile.id);

  const handleToggle = (profileId: number) => {
    const next = toggleMealDiaryEater(eaterIds, profileIds, profileId);
    if (next !== eaterIds) {
      onChange(next);
    }
  };

  return (
    <Box
      className="flex-row flex-wrap items-center justify-end gap-2"
      accessibilityLabel={t('whosIn.groupLabel', { slot: slotName })}
      testID={testID}
    >
      <Chip
        label={t('whosIn.everyone')}
        role="checkbox"
        selected={eaterIds === null}
        disabled={!editable}
        onPress={() => {
          if (eaterIds !== null) {
            onChange(null);
          }
        }}
        testID="eater-everyone"
      />
      {profiles.map((profile) => {
        const selected = selectedIds.has(profile.id);
        const isLast = selected && selectedIds.size === 1;
        return (
          <Pressable
            key={profile.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected, disabled: !editable || isLast }}
            accessibilityLabel={t('whosIn.eaterLabel', {
              name: profile.display_name,
              slot: slotName,
            })}
            accessibilityHint={isLast ? t('whosIn.lastEater') : undefined}
            disabled={!editable}
            hitSlop={HIT_SLOP}
            onPress={() => handleToggle(profile.id)}
            testID={`eater-toggle-${profile.id}`}
            className={`h-8 w-8 items-center justify-center rounded-full ${
              selected ? 'bg-primary' : 'border border-white/20 bg-base'
            } ${editable ? '' : 'opacity-60'}`}
          >
            <Text className="text-ice text-sm font-semibold">
              {profile.display_name.charAt(0).toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
    </Box>
  );
}
