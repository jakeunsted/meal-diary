import { Pressable } from 'react-native';

import { Text } from '@/components/ui/text';

interface ChipProps {
  label: string;
  selected: boolean;
  disabled?: boolean;
  role: 'radio' | 'checkbox';
  onPress: () => void;
  testID?: string;
  /** Defaults to `label`. */
  accessibilityLabel?: string;
}

/** Adds or removes `value`, for multi-select chip groups. */
export function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

// The chip renders ~34 pt tall; 5 pt of hitSlop on each side brings the touch target to 44 pt.
const HIT_SLOP = 5;

export function Chip({
  label,
  selected,
  disabled,
  role,
  onPress,
  testID,
  accessibilityLabel,
}: ChipProps) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      hitSlop={HIT_SLOP}
      onPress={onPress}
      testID={testID}
      className={`rounded-full border px-3 py-1.5 ${
        selected ? 'border-primary bg-primary' : 'border-white/20 bg-base'
      } ${disabled ? 'opacity-60' : ''}`}
    >
      <Text className="text-ice text-sm">{label}</Text>
    </Pressable>
  );
}
