import { Link } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';

import { DialogModal, DialogPanel } from '@/components/ui/DialogModal';
import { Box } from '@/components/ui/box';
import { Button, ButtonSpinner, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { Text } from '@/components/ui/text';
import { answerConsent, useSmartFeaturesStore } from '@/lib/ai/smartFeatures';

/** First-use permission sheet: what is sent, what isn't, and who receives it. */
export function SmartFeaturesSheet() {
  const { t } = useTranslation();
  const open = useSmartFeaturesStore((state) => state.sheetSource !== null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const answer = async (allowed: boolean) => {
    if (saving) return;
    setSaving(true);
    setError(false);
    try {
      await answerConsent(allowed);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <DialogModal visible onClose={() => void answer(false)} testID="smart-features-sheet">
      <DialogPanel>
        <Heading size="lg" className="text-ice mb-3">
          {t('smartFeatures.sheetTitle')}
        </Heading>
        <Text className="text-ice mb-3">{t('smartFeatures.sheetIntro')}</Text>
        <Text className="text-ice/70 mb-2 text-sm">• {t('smartFeatures.sheetSent')}</Text>
        <Text className="text-ice/70 mb-2 text-sm">• {t('smartFeatures.sheetNotSent')}</Text>
        <Text className="text-ice/70 mb-3 text-sm">• {t('smartFeatures.sheetReview')}</Text>
        <Link href="/privacy" asChild>
          <Pressable accessibilityRole="link" onPress={() => void answer(false)}>
            <Text className="text-primary mb-5 text-sm underline">{t('smartFeatures.privacyLink')}</Text>
          </Pressable>
        </Link>
        {error ? (
          <Text className="mb-3 text-sm text-red-400">{t('smartFeatures.updateFailed')}</Text>
        ) : null}
        <Box className="flex-col gap-2">
          <Button onPress={() => void answer(true)} disabled={saving} testID="smart-features-allow">
            {saving ? <ButtonSpinner color="#F1F5F9" /> : <ButtonText>{t('smartFeatures.allow')}</ButtonText>}
          </Button>
          <Button variant="ghost" onPress={() => void answer(false)} disabled={saving} testID="smart-features-not-now">
            <ButtonText>{t('smartFeatures.notNow')}</ButtonText>
          </Button>
        </Box>
      </DialogPanel>
    </DialogModal>
  );
}
