import {
  DIET_LABEL_KEYS,
  MAX_FAMILY_PROFILES,
  UK_ALLERGEN_LABEL_KEYS,
  type FamilyProfile,
} from '@meal-diary/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator } from 'react-native';

import { FamilyProfileEditorModal } from '@/components/profile/FamilyProfileEditorModal';
import { ProfileCard } from '@/components/profile/ProfileCard';
import { DialogModal, DialogPanel } from '@/components/ui/DialogModal';
import { Box } from '@/components/ui/box';
import { Button, ButtonSpinner, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { Text } from '@/components/ui/text';
import { useDeleteFamilyProfile, useFamilyProfiles } from '@/lib/queries/familyProfiles';

interface FamilyProfilesCardProps {
  familyGroupId: number;
  currentUserId: number | undefined;
}

function Tag({ label, tone }: { label: string; tone: 'neutral' | 'warning' | 'outline' }) {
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

export function FamilyProfilesCard({ familyGroupId, currentUserId }: FamilyProfilesCardProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const profilesQuery = useFamilyProfiles(familyGroupId);
  const deleteMutation = useDeleteFamilyProfile(familyGroupId);

  // undefined = closed, null = adding, profile = editing.
  const [editing, setEditing] = useState<FamilyProfile | null | undefined>(undefined);
  const [editorKey, setEditorKey] = useState(0);
  const [hiddenForPrivacy, setHiddenForPrivacy] = useState(false);
  const [removing, setRemoving] = useState<FamilyProfile | null>(null);
  const [removeError, setRemoveError] = useState('');

  // Coming back from the privacy screen reopens the editor with its state intact.
  useFocusEffect(useCallback(() => setHiddenForPrivacy(false), []));

  const profiles = profilesQuery.data ?? [];
  const atLimit = profiles.length >= MAX_FAMILY_PROFILES;

  const openEditor = (profile: FamilyProfile | null) => {
    setEditorKey((key) => key + 1);
    setEditing(profile);
  };

  const handleOpenPrivacy = () => {
    setHiddenForPrivacy(true);
    router.push('/privacy');
  };

  const handleRemove = async () => {
    if (!removing) return;
    setRemoveError('');
    try {
      await deleteMutation.mutateAsync(removing.id);
      setRemoving(null);
    } catch {
      setRemoveError(t('familyProfiles.saveFailed'));
    }
  };

  return (
    <ProfileCard title={t('familyProfiles.title')} className="mb-6">
      <Text className="text-ice/70 mb-4 text-sm">{t('familyProfiles.subtitle')}</Text>

      {profilesQuery.isLoading ? (
        <ActivityIndicator color="#6366F1" testID="family-profiles-loading" />
      ) : profilesQuery.error ? (
        <Box className="flex-row items-center justify-between rounded-lg bg-red-500/15 px-4 py-3">
          <Text className="flex-1 text-red-400">{t('familyProfiles.loadFailed')}</Text>
          <Button size="sm" variant="outline" onPress={() => void profilesQuery.refetch()}>
            <ButtonText>{t('familyProfiles.retry')}</ButtonText>
          </Button>
        </Box>
      ) : profiles.length === 0 ? (
        <Text className="text-ice/80 py-2 text-center">{t('familyProfiles.empty')}</Text>
      ) : (
        <Box className="gap-3">
          {profiles.map((profile) => (
            <Box
              key={profile.id}
              className="rounded-xl bg-base p-4"
              testID="family-profile-row"
            >
              <Text className="text-ice font-semibold">{profile.display_name}</Text>
              <Box className="mt-2 flex-row flex-wrap gap-1.5">
                <Tag tone="neutral" label={t(`familyProfiles.ageBands.${profile.age_band}`)} />
                <Tag
                  tone="neutral"
                  label={t('familyProfiles.portionSummary', { portion: profile.portion })}
                />
                {profile.allergens.map((key) => (
                  <Tag
                    key={key}
                    tone="warning"
                    label={t(`dietary.allergens.${UK_ALLERGEN_LABEL_KEYS[key]}`)}
                  />
                ))}
                {profile.diets.map((key) => (
                  <Tag key={key} tone="outline" label={t(`dietary.diets.${DIET_LABEL_KEYS[key]}`)} />
                ))}
              </Box>
              {profile.user_id != null ? (
                <Text className="text-ice/60 mt-2 text-xs">{t('familyProfiles.linkedHint')}</Text>
              ) : null}
              <Box className="mt-3 flex-row justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => openEditor(profile)}
                  accessibilityLabel={`${t('familyProfiles.edit')} ${profile.display_name}`}
                >
                  <ButtonText>{t('familyProfiles.edit')}</ButtonText>
                </Button>
                {profile.user_id == null ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={() => {
                      setRemoveError('');
                      setRemoving(profile);
                    }}
                    accessibilityLabel={`${t('familyProfiles.remove')} ${profile.display_name}`}
                  >
                    <ButtonText>{t('familyProfiles.remove')}</ButtonText>
                  </Button>
                ) : null}
              </Box>
            </Box>
          ))}
        </Box>
      )}

      {atLimit ? (
        <Text className="text-ice/70 mt-4 text-center text-sm">
          {t('familyProfiles.limitReached', { max: MAX_FAMILY_PROFILES })}
        </Text>
      ) : null}

      <Button
        size="lg"
        className="mt-5 self-center"
        disabled={atLimit || profilesQuery.isLoading}
        onPress={() => openEditor(null)}
        testID="family-profiles-add"
      >
        <ButtonText>{t('familyProfiles.add')}</ButtonText>
      </Button>

      {editing !== undefined ? (
        <FamilyProfileEditorModal
          key={editorKey}
          visible={!hiddenForPrivacy}
          familyGroupId={familyGroupId}
          profile={editing}
          currentUserId={currentUserId}
          onClose={() => setEditing(undefined)}
          onOpenPrivacy={handleOpenPrivacy}
        />
      ) : null}

      <DialogModal visible={removing != null} onClose={() => setRemoving(null)}>
        <DialogPanel>
          <Heading size="lg" className="text-ice mb-3">
            {t('familyProfiles.removeTitle', { name: removing?.display_name ?? '' })}
          </Heading>
          <Text className="text-ice/80">{t('familyProfiles.removeBody')}</Text>
          {removeError ? <Text className="mt-3 text-red-400">{removeError}</Text> : null}
          <Box className="mt-6 flex-row justify-end gap-3">
            <Button
              variant="outline"
              disabled={deleteMutation.isPending}
              onPress={() => setRemoving(null)}
            >
              <ButtonText>{t('familyProfiles.form.cancel')}</ButtonText>
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onPress={handleRemove}
              testID="family-profile-remove-confirm"
            >
              {deleteMutation.isPending && <ButtonSpinner color="#F1F5F9" />}
              <ButtonText>{t('familyProfiles.remove')}</ButtonText>
            </Button>
          </Box>
        </DialogPanel>
      </DialogModal>
    </ProfileCard>
  );
}
