import {
  AGE_BANDS,
  DEFAULT_PORTION_BY_AGE_BAND,
  DIETS,
  DIET_LABEL_KEYS,
  MAX_DISLIKES,
  MAX_DISLIKE_LENGTH,
  MAX_FAMILY_PROFILES,
  MAX_MEAL_SLOT_NAME_LENGTH,
  UK_ALLERGENS,
  UK_ALLERGEN_LABEL_KEYS,
  validateFamilyProfileInput,
  type AgeBand,
  type Diet,
  type FamilyProfile,
  type FamilyProfileField,
  type FamilyProfileFieldError,
  type UkAllergen,
} from '@meal-diary/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, TextInput } from 'react-native';

import { DialogModal, DialogPanel } from '@/components/ui/DialogModal';
import { Box } from '@/components/ui/box';
import { Button, ButtonSpinner, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { Text } from '@/components/ui/text';
import { captureEvent } from '@/lib/analytics/posthog';
import { ApiError } from '@/lib/api/client';
import {
  useCreateFamilyProfile,
  useUpdateFamilyProfile,
  type FamilyProfileInput,
} from '@/lib/queries/familyProfiles';

const PORTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;

const ERROR_MAX: Partial<Record<string, number>> = {
  'display_name.too_long': MAX_MEAL_SLOT_NAME_LENGTH,
  'dislikes.too_many': MAX_DISLIKES,
  'dislikes.too_long': MAX_DISLIKE_LENGTH,
};

interface ChipProps {
  label: string;
  selected: boolean;
  disabled?: boolean;
  role: 'radio' | 'checkbox';
  onPress: () => void;
  testID?: string;
}

function Chip({ label, selected, disabled, role, onPress, testID }: ChipProps) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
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

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

interface FamilyProfileEditorModalProps {
  visible: boolean;
  familyGroupId: number;
  /** null when adding a new person. */
  profile: FamilyProfile | null;
  currentUserId: number | undefined;
  onClose: () => void;
  onOpenPrivacy: () => void;
}

/** Remount (via `key`) on each open so the form starts from `profile`. */
export function FamilyProfileEditorModal({
  visible,
  familyGroupId,
  profile,
  currentUserId,
  onClose,
  onOpenPrivacy,
}: FamilyProfileEditorModalProps) {
  const { t } = useTranslation();
  const createMutation = useCreateFamilyProfile(familyGroupId);
  const updateMutation = useUpdateFamilyProfile(familyGroupId);

  const [name, setName] = useState(profile?.display_name ?? '');
  const [ageBand, setAgeBand] = useState<AgeBand | null>(profile?.age_band ?? null);
  const [portion, setPortion] = useState<number | null>(profile?.portion ?? null);
  const [allergens, setAllergens] = useState<UkAllergen[]>(profile?.allergens ?? []);
  const [diets, setDiets] = useState<Diet[]>(profile?.diets ?? []);
  const [dislikesText, setDislikesText] = useState((profile?.dislikes ?? []).join(', '));
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FamilyProfileFieldError[]>([]);
  const [formError, setFormError] = useState('');

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const dietaryLocked =
    profile?.user_id != null && currentUserId != null && profile.user_id !== currentUserId;
  const hasExistingConsent = Boolean(profile?.dietary_consent_at);
  const showConsent =
    !dietaryLocked && !hasExistingConsent && (allergens.length > 0 || diets.length > 0);

  const errorText = (field: FamilyProfileField): string | null => {
    const error = fieldErrors.find((entry) => entry.field === field);
    if (!error) return null;
    const key = `${field}.${error.code}`;
    return t(`familyProfiles.errors.${key}`, { max: ERROR_MAX[key] });
  };

  const handleAgeBand = (band: AgeBand) => {
    setAgeBand(band);
    setPortion(DEFAULT_PORTION_BY_AGE_BAND[band]);
  };

  const handleSave = async () => {
    if (isSaving) return;
    setFormError('');

    const sendConsent = showConsent && consent;
    const result = validateFamilyProfileInput(
      {
        display_name: name,
        // null, not undefined, so update mode still rejects a missing age band.
        age_band: ageBand,
        dislikes: dislikesText.split(','),
        ...(portion != null ? { portion } : {}),
        // A linked profile that isn't ours: never send allergens/diets (API 403s).
        ...(dietaryLocked ? {} : { allergens, diets }),
        ...(sendConsent ? { dietary_consent: true } : {}),
      },
      profile ? 'update' : 'create',
      { hasExistingConsent }
    );
    setFieldErrors(result.errors);
    if (!result.ok) return;

    const body: FamilyProfileInput = {
      ...result.value,
      ...(sendConsent ? { dietary_consent: true } : {}),
    };

    try {
      if (profile) {
        await updateMutation.mutateAsync({ profileId: profile.id, input: body });
      } else {
        const created = await createMutation.mutateAsync(body);
        captureEvent('family_profile_created', {
          age_band: created.age_band,
          has_allergens: created.allergens.length > 0,
          family_group_id: familyGroupId,
        });
      }
      onClose();
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setFormError(t('familyProfiles.saveFailed'));
        return;
      }
      const apiErrors = error.data?.errors;
      if (error.code === 'family_profile_invalid' && Array.isArray(apiErrors)) {
        setFieldErrors(apiErrors as FamilyProfileFieldError[]);
      } else if (error.code === 'family_profile_limit') {
        setFormError(t('familyProfiles.limitReached', { max: MAX_FAMILY_PROFILES }));
      } else if (error.code === 'family_profile_dietary_self_only') {
        setFormError(
          t('familyProfiles.dietarySelfOnly', { name: profile?.display_name ?? '' })
        );
      } else if (error.code === 'family_profile_linked') {
        setFormError(t('familyProfiles.errors.linked'));
      } else {
        setFormError(t('familyProfiles.saveFailed'));
      }
    }
  };

  const handleClose = () => {
    if (isSaving) return;
    onClose();
  };

  const renderError = (field: FamilyProfileField) => {
    const text = errorText(field);
    return text ? (
      <Text className="mt-1 text-sm text-red-400" testID={`family-profile-error-${field}`}>
        {text}
      </Text>
    ) : null;
  };

  return (
    <DialogModal visible={visible} onClose={handleClose} testID="family-profile-editor">
      <DialogPanel className="max-h-[90%] w-full">
        <ScrollView keyboardShouldPersistTaps="handled">
          <Heading size="lg" className="text-ice mb-4">
            {profile
              ? t('familyProfiles.form.editTitle', { name: profile.display_name })
              : t('familyProfiles.form.addTitle')}
          </Heading>

          <Text className="text-ice/80 mb-2 text-sm">{t('familyProfiles.form.nameLabel')}</Text>
          <TextInput
            className="rounded-lg bg-base px-4 py-3 text-ice"
            value={name}
            onChangeText={setName}
            editable={!isSaving}
            accessibilityLabel={t('familyProfiles.form.nameLabel')}
            testID="family-profile-name-input"
          />
          {renderError('display_name')}

          <Text className="text-ice/80 mb-2 mt-4 text-sm">
            {t('familyProfiles.form.ageBandLabel')}
          </Text>
          <Box className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {AGE_BANDS.map((band) => (
              <Chip
                key={band}
                role="radio"
                label={t(`familyProfiles.ageBands.${band}`)}
                selected={ageBand === band}
                onPress={() => handleAgeBand(band)}
                testID={`family-profile-age-${band}`}
              />
            ))}
          </Box>
          {renderError('age_band')}

          <Text className="text-ice/80 mt-4 text-sm">{t('familyProfiles.form.portionLabel')}</Text>
          <Text className="text-ice/60 mb-2 text-xs">{t('familyProfiles.form.portionHint')}</Text>
          <Box className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {PORTIONS.map((value) => (
              <Chip
                key={value}
                role="radio"
                label={String(value)}
                selected={portion === value}
                onPress={() => setPortion(value)}
              />
            ))}
          </Box>
          {renderError('portion')}

          {dietaryLocked ? (
            <Text className="text-ice/70 mt-4 text-sm" testID="family-profile-dietary-self-only">
              {t('familyProfiles.dietarySelfOnly', { name: profile?.display_name ?? '' })}
            </Text>
          ) : null}

          <Text className="text-ice/80 mb-2 mt-4 text-sm">
            {t('familyProfiles.form.allergensLabel')}
          </Text>
          <Box className="flex-row flex-wrap gap-2">
            {UK_ALLERGENS.map((key) => (
              <Chip
                key={key}
                role="checkbox"
                label={t(`dietary.allergens.${UK_ALLERGEN_LABEL_KEYS[key]}`)}
                selected={allergens.includes(key)}
                disabled={dietaryLocked}
                onPress={() => setAllergens((list) => toggle(list, key))}
              />
            ))}
          </Box>
          {renderError('allergens')}

          <Text className="text-ice/80 mb-2 mt-4 text-sm">{t('familyProfiles.form.dietsLabel')}</Text>
          <Box className="flex-row flex-wrap gap-2">
            {DIETS.map((key) => (
              <Chip
                key={key}
                role="checkbox"
                label={t(`dietary.diets.${DIET_LABEL_KEYS[key]}`)}
                selected={diets.includes(key)}
                disabled={dietaryLocked}
                onPress={() => setDiets((list) => toggle(list, key))}
              />
            ))}
          </Box>
          {renderError('diets')}

          {showConsent ? (
            <Box className="mt-4">
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: consent }}
                accessibilityLabel={t('familyProfiles.form.dietaryConsent')}
                onPress={() => setConsent((value) => !value)}
                className="flex-row items-start gap-3"
                testID="family-profile-dietary-consent"
              >
                <Box
                  className={`mt-0.5 h-5 w-5 items-center justify-center rounded border ${
                    consent ? 'border-primary bg-primary' : 'border-white/40'
                  }`}
                >
                  {consent ? <Text className="text-ice text-xs">✓</Text> : null}
                </Box>
                <Text className="text-ice/80 flex-1 text-sm">
                  {t('familyProfiles.form.dietaryConsent')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="link"
                onPress={onOpenPrivacy}
                className="ml-8 mt-1 self-start"
                testID="family-profile-privacy-link"
              >
                <Text className="text-ice/70 text-sm underline">{t('legal.privacyPolicy')}</Text>
              </Pressable>
              {renderError('dietary_consent')}
            </Box>
          ) : null}

          <Text className="text-ice/80 mt-4 text-sm">{t('familyProfiles.form.dislikesLabel')}</Text>
          <Text className="text-ice/60 mb-2 text-xs">
            {t('familyProfiles.form.dislikesHint', { max: MAX_DISLIKES })}
          </Text>
          <TextInput
            className="rounded-lg bg-base px-4 py-3 text-ice"
            value={dislikesText}
            onChangeText={setDislikesText}
            editable={!isSaving}
            accessibilityLabel={t('familyProfiles.form.dislikesLabel')}
            testID="family-profile-dislikes-input"
          />
          {renderError('dislikes')}

          {formError ? (
            <Box className="mt-4 rounded-lg bg-red-500/15 px-4 py-3">
              <Text className="text-red-400" testID="family-profile-form-error">
                {formError}
              </Text>
            </Box>
          ) : null}

          <Box className="mt-6 flex-row justify-end gap-3">
            <Button variant="outline" disabled={isSaving} onPress={handleClose}>
              <ButtonText>{t('familyProfiles.form.cancel')}</ButtonText>
            </Button>
            <Button disabled={isSaving} onPress={handleSave} testID="family-profile-save">
              {isSaving && <ButtonSpinner color="#F1F5F9" />}
              <ButtonText>{t('familyProfiles.form.save')}</ButtonText>
            </Button>
          </Box>
        </ScrollView>
      </DialogPanel>
    </DialogModal>
  );
}
