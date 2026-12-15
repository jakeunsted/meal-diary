import type { AiFeature } from '@meal-diary/shared';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import { useSmartFeaturesStore } from '@/lib/ai/smartFeatures';
import { useCurrentUser, useEntitlements } from '@/lib/queries/profile';

/** "N left this month", or "Smart features are resting" after a 503. */
export function AiUsageNote({ feature }: { feature: AiFeature }) {
  const { t } = useTranslation();
  const resting = useSmartFeaturesStore((state) => state.resting);
  const userQuery = useCurrentUser();
  const left = useEntitlements(userQuery.data?.family_group_id).data?.usage.aiRemaining?.[feature];

  if (resting) {
    return (
      <Text className="text-sm text-amber-400" testID="ai-usage-note">
        {t('smartFeatures.resting')}
      </Text>
    );
  }
  if (left === undefined) return null;
  return (
    <Text className="text-ice/70 text-sm" testID="ai-usage-note">
      {left > 0 ? t('smartFeatures.left', { count: left }) : t('smartFeatures.noneLeft')}
    </Text>
  );
}
