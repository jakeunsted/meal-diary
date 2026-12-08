import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';

/** Read-only pill for allergens, diets and similar labels. */
export function Tag({ label, tone }: { label: string; tone: 'neutral' | 'warning' | 'outline' }) {
  const toneClass =
    tone === 'warning'
      ? 'bg-amber-500/20'
      : tone === 'outline'
        ? 'border border-white/30'
        : 'bg-white/10';
  return (
    <Box className={`rounded-full px-2 py-0.5 ${toneClass}`}>
      <Text className="text-ice text-xs">{label}</Text>
    </Box>
  );
}
