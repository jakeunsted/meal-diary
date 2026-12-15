import { FEATURE_FLAGS } from '@meal-diary/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Switch } from 'react-native';

import { ProfileCard } from '@/components/profile/ProfileCard';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { disableSmartFeatures, ensureConsent, hasAiConsent } from '@/lib/ai/smartFeatures';
import { useAuthStore } from '@/lib/auth/authStore';
import { useFeatureFlag } from '@/lib/feature-flags/useFeatureFlag';

/** Per-person "Smart features" switch. Turning it on shows the permission sheet. */
export function SmartFeaturesCard() {
  const { t } = useTranslation();
  const aiEnabled = useFeatureFlag(FEATURE_FLAGS.aiEnabled);
  const consented = useAuthStore((state) => hasAiConsent(state.user));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  if (!aiEnabled) return null;

  const handleChange = async (on: boolean) => {
    if (saving) return;
    setSaving(true);
    setError(false);
    try {
      if (on) await ensureConsent('settings');
      else await disableSmartFeatures();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ProfileCard title={t('smartFeatures.title')} className="mb-6">
      <Box className="flex-row items-start justify-between gap-3">
        <Box className="flex-1">
          <Text className="text-ice text-sm">{t('smartFeatures.switchLabel')}</Text>
          <Text className="text-ice/70 mt-1 text-sm">{t('smartFeatures.settingsDescription')}</Text>
        </Box>
        <Switch
          value={consented}
          onValueChange={(on) => void handleChange(on)}
          disabled={saving}
          trackColor={{ false: 'rgba(241, 245, 249, 0.2)', true: '#6366F1' }}
          thumbColor="#F1F5F9"
          accessibilityLabel={t('smartFeatures.switchLabel')}
          testID="smart-features-switch"
        />
      </Box>
      {error ? <Text className="mt-3 text-sm text-red-400">{t('smartFeatures.updateFailed')}</Text> : null}
    </ProfileCard>
  );
}
