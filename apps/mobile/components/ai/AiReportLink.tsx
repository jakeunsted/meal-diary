import type { AiFeature } from '@meal-diary/shared';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable } from 'react-native';

import { Text } from '@/components/ui/text';
import { reportDraft, type AiDraftReportReason } from '@/lib/ai/smartFeatures';

/** "Report a problem" on an AI draft. Sends the feature and a reason code, never content. */
export function AiReportLink({ feature }: { feature: AiFeature }) {
  const { t } = useTranslation();

  const report = (reason: AiDraftReportReason) => {
    reportDraft(feature, reason);
    Alert.alert(t('smartFeatures.reportThanks'));
  };

  const open = () => {
    Alert.alert(t('smartFeatures.reportTitle'), undefined, [
      { text: t('smartFeatures.reportWrong'), onPress: () => report('wrong') },
      { text: t('smartFeatures.reportUnsafe'), onPress: () => report('unsafe') },
      { text: t('smartFeatures.reportOther'), onPress: () => report('other') },
      { text: t('smartFeatures.notNow'), style: 'cancel' },
    ]);
  };

  return (
    <Pressable accessibilityRole="button" onPress={open} testID="ai-report">
      <Text className="text-ice/70 text-sm underline">{t('smartFeatures.report')}</Text>
    </Pressable>
  );
}
