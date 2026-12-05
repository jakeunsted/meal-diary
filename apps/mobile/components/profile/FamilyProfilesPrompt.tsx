import { FEATURE_FLAGS } from '@meal-diary/shared';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useFeatureFlag } from '@/lib/feature-flags/useFeatureFlag';
import {
  loadFamilyProfilesPromptSeen,
  saveFamilyProfilesPromptSeen,
} from '@/lib/onboarding/familyProfilesPrompt';
import { loadProductTourSeen, useProductTourVisible } from '@/lib/onboarding/productTour';

interface FamilyProfilesPromptProps {
  userId: number | undefined;
}

/** One-time Diary card, shown after the product tour has been seen. */
export function FamilyProfilesPrompt({ userId }: FamilyProfilesPromptProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const enabled = useFeatureFlag(FEATURE_FLAGS.familyProfiles);
  const tourVisible = useProductTourVisible();
  const [eligible, setEligible] = useState(false);

  useEffect(() => {
    if (!enabled || !userId || tourVisible) {
      setEligible(false);
      return;
    }
    let cancelled = false;
    // Re-checked when the tour closes, since that is when the tour's seen flag is written.
    void Promise.all([loadProductTourSeen(userId), loadFamilyProfilesPromptSeen(userId)]).then(
      ([tourSeen, promptSeen]) => {
        if (!cancelled) setEligible(tourSeen && !promptSeen);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, userId, tourVisible]);

  if (!eligible || !userId) return null;

  const dismiss = () => {
    setEligible(false);
    void saveFamilyProfilesPromptSeen(userId);
  };

  return (
    <Box className="mx-4 mb-4 rounded-xl bg-surface p-4" testID="family-profiles-prompt">
      <Text className="text-ice font-semibold">{t('familyProfiles.prompt.title')}</Text>
      <Text className="text-ice/80 mt-1 text-sm">{t('familyProfiles.prompt.body')}</Text>
      <Box className="mt-3 flex-row justify-end gap-2">
        <Button size="sm" variant="outline" onPress={dismiss}>
          <ButtonText>{t('familyProfiles.prompt.notNow')}</ButtonText>
        </Button>
        <Button
          size="sm"
          onPress={() => {
            dismiss();
            router.push('/(tabs)/profile');
          }}
          testID="family-profiles-prompt-add"
        >
          <ButtonText>{t('familyProfiles.prompt.addPeople')}</ButtonText>
        </Button>
      </Box>
    </Box>
  );
}
