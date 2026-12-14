import FontAwesome from '@expo/vector-icons/FontAwesome';
import {
  FEATURE_FLAGS,
  SOCIAL_CAPTION_MAX_LENGTH,
  classifySharedText,
  isSocialHost,
  recipeTagsSavedProperties,
  type SocialRecipeDraft,
} from '@meal-diary/shared';
import { useRouter, type Href } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  Pressable,
  TextInput,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiReportLink } from '@/components/ai/AiReportLink';
import { AiUsageNote } from '@/components/ai/AiUsageNote';
import { RecipeForm, type RecipeFormValues } from '@/components/recipe/RecipeForm';
import { DialogModal, DialogPanel } from '@/components/ui/DialogModal';
import { Box } from '@/components/ui/box';
import { Button, ButtonSpinner, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { ScreenTitle } from '@/components/ui/ScreenTitle';
import { Text } from '@/components/ui/text';
import { pickRecipePhoto, type RecipePhoto } from '@/lib/ai/recipePhoto';
import { ensureConsent, handleAiError, refreshAiUsage } from '@/lib/ai/smartFeatures';
import { captureEvent, captureException } from '@/lib/analytics/posthog';
import { apiFetch, ApiError } from '@/lib/api/client';
import { openPlans } from '@/lib/billing/openPlans';
import { getEntitlementFeatureFromError } from '@/lib/entitlements/entitlementErrors';
import { usePaywallStore } from '@/lib/entitlements/paywallStore';
import { useRecipeEntitlements } from '@/lib/entitlements/useRecipeEntitlements';
import { useFeatureFlag } from '@/lib/feature-flags/useFeatureFlag';
import { useCurrentUser, useEntitlements } from '@/lib/queries/profile';
import { useCreateRecipe, useImportRecipeFromUrl } from '@/lib/queries/recipes';
import type { CreateRecipePayload, ImportRecipeFromUrlPayload, Recipe } from '@/types/recipe';

type CreationMode = 'manual' | 'import' | 'social' | 'photo';

const SOCIAL_ERROR_KEYS: Record<string, string> = {
  social_post_unavailable: 'recipeImport.social.errors.unavailable',
  social_caption_missing: 'recipeImport.social.errors.noCaption',
  not_a_social_post: 'recipeImport.social.errors.notSocial',
  social_caption_too_long: 'recipeImport.social.errors.tooLong',
  ai_refused: 'recipeImport.social.errors.refused',
  ai_unavailable: 'recipeImport.social.errors.resting',
};

const PHOTO_ERROR_KEYS: Record<string, string> = {
  photo_invalid: 'recipeImport.photo.errors.invalid',
  photo_too_large: 'recipeImport.photo.errors.tooLarge',
  ai_refused: 'recipeImport.photo.errors.refused',
  ai_unavailable: 'recipeImport.photo.errors.resting',
};

export default function CreateRecipeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userQuery = useCurrentUser();
  const familyGroupId = userQuery.data?.family_group_id;
  const entitlementsQuery = useEntitlements(familyGroupId);
  const recipeEntitlements = useRecipeEntitlements(entitlementsQuery.data);
  const createRecipeMutation = useCreateRecipe();
  const importRecipeMutation = useImportRecipeFromUrl();
  const openPaywall = usePaywallStore((state) => state.openPaywall);
  const allergenTagsEnabled = useFeatureFlag(FEATURE_FLAGS.allergenTags);
  const aiEnabled = useFeatureFlag(FEATURE_FLAGS.aiEnabled);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [creationMode, setCreationMode] = useState<CreationMode | null>(null);
  const [creationMethodVisible, setCreationMethodVisible] = useState(true);
  const [importUrl, setImportUrl] = useState('');
  const [importProgressStep, setImportProgressStep] = useState(0);
  const [socialUrl, setSocialUrl] = useState('');
  const [socialCaption, setSocialCaption] = useState('');
  const [socialError, setSocialError] = useState<string | null>(null);
  const [isDrafting, setIsDrafting] = useState(false);
  const [socialDraft, setSocialDraft] = useState<SocialRecipeDraft | null>(null);
  // A link in the link field is always sent as `url`; a lone post link pasted as the caption is too.
  const socialPayload = socialUrl.trim() ? { url: socialUrl.trim() } : classifySharedText(socialCaption);
  const [socialSource, setSocialSource] = useState<'paste' | 'share'>('paste');
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const [photo, setPhoto] = useState<RecipePhoto | null>(null);
  // Photo and social drafts share the review and save.
  const isPhoto = creationMode === 'photo';
  const draftFeature = isPhoto ? 'photo_recipe_import' : 'social_recipe_import';
  const draftCopy = isPhoto ? 'recipeImport.photo' : 'recipeImport.social';

  useEffect(() => {
    if (!importRecipeMutation.isPending) {
      setImportProgressStep(0);
      return;
    }

    const fetchingTimeout = setTimeout(() => setImportProgressStep(1), 900);
    const creatingTimeout = setTimeout(() => setImportProgressStep(2), 1800);

    return () => {
      clearTimeout(fetchingTimeout);
      clearTimeout(creatingTimeout);
    };
  }, [importRecipeMutation.isPending]);

  // A shared post opens social import with the link (or text) filled in. The draft route is the gate:
  // with Smart features off it answers "resting".
  useEffect(() => {
    if (!hasShareIntent) return;
    const link = shareIntent.webUrl && isSocialHost(shareIntent.webUrl) ? shareIntent.webUrl : null;
    const shared = classifySharedText(link ?? shareIntent.text ?? shareIntent.webUrl ?? '');
    resetShareIntent();
    if (!shared) return;
    setSocialDraft(null);
    setSocialError(null);
    setSocialUrl('url' in shared ? shared.url : '');
    setSocialCaption('caption' in shared ? shared.caption : '');
    setSocialSource('share');
    setCreationMode('social');
    setCreationMethodVisible(false);
  }, [hasShareIntent, shareIntent, resetShareIntent]);

  const handleOpenPlans = () => {
    openPlans(router);
  };

  const handleCloseMethodDialog = () => {
    if (creationMode) {
      setCreationMethodVisible(false);
      return;
    }

    router.back();
  };

  const handleSelectCreationMode = (mode: CreationMode) => {
    setCreationMode(mode);
    setCreationMethodVisible(false);
    setSubmitError(null);
    setImportError(null);
    setSocialError(null);
  };

  const handlePreviewSocialRecipe = async () => {
    if (!familyGroupId || !socialPayload || !(await ensureConsent('social_recipe_import'))) return;

    setSocialError(null);
    setIsDrafting(true);
    try {
      const draft = await apiFetch<SocialRecipeDraft>('/recipes/import-social-draft', {
        method: 'POST',
        body: { family_group_id: familyGroupId, ...socialPayload },
      });
      setSocialDraft(draft);
      captureEvent('social_recipe_drafted', { source: socialSource });
      refreshAiUsage();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      const reason =
        code && SOCIAL_ERROR_KEYS[code]
          ? code
          : await handleAiError('social_recipe_import', error, entitlementsQuery.data?.plan ?? 'free');
      captureEvent('social_recipe_import_failed', { reason: reason === 'ai_unavailable' ? 'unavailable' : reason });
      if (reason !== 'quota') setSocialError(t(SOCIAL_ERROR_KEYS[reason] ?? 'recipeImport.social.errors.generic'));
    } finally {
      setIsDrafting(false);
    }
  };

  const handlePickPhoto = async (source: 'camera' | 'library') => {
    setSocialError(null);
    try {
      const picked = await pickRecipePhoto(source);
      if (picked) setPhoto(picked);
    } catch {
      setSocialError(t(PHOTO_ERROR_KEYS.photo_invalid));
    }
  };

  const handlePreviewPhotoRecipe = async () => {
    if (!familyGroupId || !photo || !(await ensureConsent('photo_recipe_import'))) return;

    setSocialError(null);
    setIsDrafting(true);
    try {
      const draft = await apiFetch<SocialRecipeDraft>('/recipes/import-photo-draft', {
        method: 'POST',
        body: { family_group_id: familyGroupId, image: photo.image, media_type: photo.media_type },
      });
      setSocialDraft(draft);
      captureEvent('photo_recipe_drafted');
      refreshAiUsage();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      const reason =
        code && PHOTO_ERROR_KEYS[code]
          ? code
          : await handleAiError('photo_recipe_import', error, entitlementsQuery.data?.plan ?? 'free');
      captureEvent('photo_recipe_import_failed', { reason: reason === 'ai_unavailable' ? 'unavailable' : reason });
      if (reason !== 'quota') setSocialError(t(PHOTO_ERROR_KEYS[reason] ?? 'recipeImport.photo.errors.generic'));
    } finally {
      setIsDrafting(false);
    }
  };

  const handleCancelSocialDraft = () => {
    setSocialDraft(null);
    setCreationMethodVisible(true);
  };

  const handleSaveSocialRecipe = async (formData: RecipeFormValues) => {
    if (!familyGroupId || !socialDraft) return;
    setSubmitError(null);
    try {
      const recipe = await createRecipeMutation.mutateAsync({
        familyGroupId,
        payload: { ...(formData as CreateRecipePayload), source_url: socialDraft.source_url },
      });
      const edited =
        formData.name !== (socialDraft.name ?? '') ||
        (formData.ingredients?.length ?? 0) !== socialDraft.ingredients.length;
      if (isPhoto) {
        captureEvent('photo_recipe_imported', { missing_count: socialDraft.missing.length, edited });
      } else {
        captureEvent('social_recipe_imported', { edited });
      }
      void entitlementsQuery.refetch();
      router.replace(`/(tabs)/recipes/${recipe.id}` as Href);
    } catch (error) {
      const entitlementFeature = getEntitlementFeatureFromError(error);
      if (entitlementFeature) {
        openPaywall(entitlementFeature);
        return;
      }
      setSubmitError(t('recipeForm.createFailed'));
    }
  };

  const handleCreate = async (formData: RecipeFormValues) => {
    if (!familyGroupId) {
      return;
    }

    if (!recipeEntitlements.canCreateRecipe) {
      openPaywall('recipes');
      return;
    }

    setSubmitError(null);

    try {
      const recipe = await createRecipeMutation.mutateAsync({
        familyGroupId,
        payload: formData as CreateRecipePayload,
      });
      captureEvent('recipe_created');
      if (allergenTagsEnabled && formData.allergens) {
        captureEvent('recipe_tags_saved', recipeTagsSavedProperties(formData, true, 'create'));
      }
      void entitlementsQuery.refetch();
      router.replace(`/(tabs)/recipes/${recipe.id}` as Href);
    } catch (error) {
      const entitlementFeature = getEntitlementFeatureFromError(error);
      if (entitlementFeature) {
        openPaywall(entitlementFeature);
        return;
      }

      setSubmitError(t('recipeForm.createFailed'));
    }
  };

  const handleImportRecipe = async () => {
    if (!familyGroupId || !importUrl.trim()) {
      return;
    }

    if (!recipeEntitlements.canCreateRecipe) {
      openPaywall('recipes');
      return;
    }

    setImportError(null);

    try {
      const recipe = await importRecipeMutation.mutateAsync({
        familyGroupId,
        payload: { url: importUrl.trim() } as ImportRecipeFromUrlPayload,
      });
      captureEvent('recipe_imported');
      void entitlementsQuery.refetch();
      router.replace(`/(tabs)/recipes/${recipe.id}/edit` as Href);
    } catch (error) {
      const entitlementFeature = getEntitlementFeatureFromError(error);
      if (entitlementFeature) {
        openPaywall(entitlementFeature);
        return;
      }

      captureException(error, { category: 'recipe_import' });
      setImportError(error instanceof Error ? error.message : t('recipeImport.genericError'));
    }
  };

  const importProgressMessages = [
    t('recipeImport.progress.validating'),
    t('recipeImport.progress.fetching'),
    t('recipeImport.progress.creating'),
  ];
  const importInputClassName =
    'rounded-lg border border-white/10 bg-surface px-4 py-3 text-base text-ice';

  return (
    <Box className="flex-1 bg-base">
      <KeyboardAwareScrollView
        bottomOffset={24}
        contentContainerStyle={{
          paddingTop: insets.top + 24,
          paddingHorizontal: 16,
          paddingBottom: 32,
        }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        mode="layout"
        style={{ flex: 1 }}
      >
          <Pressable
            accessibilityRole="button"
            className="mb-4 flex-row items-center gap-2 py-2"
            onPress={() => router.back()}
          >
            <FontAwesome name="chevron-left" size={14} color="#F1F5F9" />
            <Text className="text-ice">{t('common.back')}</Text>
          </Pressable>

          <ScreenTitle align="left">{t('recipeForm.newRecipe')}</ScreenTitle>

          {!recipeEntitlements.canCreateRecipe ? (
            <Box
              className="mb-4 rounded-lg border border-warning/40 bg-warning/15 px-4 py-3"
              testID="recipe-create-limit-alert"
            >
              <Text className="text-sm text-ice">{t('recipesPage.limitReached')}</Text>
              <Text className="mt-2 text-sm text-ice/80">
                {recipeEntitlements.recipeLimitHelperText}
              </Text>
              {recipeEntitlements.billing?.isOwner ? (
                <Pressable
                  accessibilityRole="link"
                  className="mt-3 self-start rounded-lg bg-primary px-3 py-2"
                  onPress={handleOpenPlans}
                >
                  <Text className="text-sm font-medium text-ice">
                    {t('recipesPage.upgradeLink')}
                  </Text>
                </Pressable>
              ) : null}
            </Box>
          ) : (
            <>
              {creationMode ? (
                <Box className="mb-4">
                  <Button variant="outline" size="sm" onPress={() => setCreationMethodVisible(true)}>
                    <ButtonText>{t('recipeImport.changeMethod')}</ButtonText>
                  </Button>
                </Box>
              ) : null}

              {creationMode === 'import' ? (
                <Box className="rounded-2xl border border-white/10 bg-surface px-4 py-4">
                  <Heading className="text-ice" size="md">
                    {t('recipeImport.title')}
                  </Heading>
                  <Text className="mt-2 text-sm text-ice/70">
                    {t('recipeImport.description')}
                  </Text>

                  <Text className="mb-2 mt-4 text-sm font-semibold text-ice">
                    {t('recipeImport.urlLabel')}
                  </Text>
                  <TextInput
                    className={importInputClassName}
                    placeholder={t('recipeImport.urlPlaceholder')}
                    placeholderTextColor="rgba(241, 245, 249, 0.4)"
                    value={importUrl}
                    onChangeText={setImportUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    editable={!importRecipeMutation.isPending}
                    testID="recipe-import-url-input"
                  />

                  {importError ? (
                    <Box className="mt-4 rounded-lg bg-red-500/15 px-4 py-3" testID="recipe-import-error">
                      <Text className="text-sm text-red-400">{importError}</Text>
                    </Box>
                  ) : null}

                  {importRecipeMutation.isPending ? (
                    <Box
                      className="mt-4 rounded-lg bg-primary/15 px-4 py-3"
                      testID="recipe-import-loading"
                    >
                      <Text className="text-sm font-semibold text-ice">
                        {t('recipeImport.loadingTitle')}
                      </Text>
                      <Text className="mt-1 text-sm text-ice/80">
                        {importProgressMessages[importProgressStep]}
                      </Text>
                    </Box>
                  ) : null}

                  <Box className="mt-4 flex-row justify-end gap-2">
                    <Button
                      variant="ghost"
                      onPress={() => router.back()}
                      disabled={importRecipeMutation.isPending}
                    >
                      <ButtonText>{t('common.cancel')}</ButtonText>
                    </Button>
                    <Button
                      className="bg-primary"
                      onPress={handleImportRecipe}
                      disabled={!importUrl.trim() || importRecipeMutation.isPending}
                      testID="recipe-import-submit-button"
                    >
                      {importRecipeMutation.isPending ? <ButtonSpinner color="#F1F5F9" /> : null}
                      <ButtonText className="text-ice">{t('recipeImport.submit')}</ButtonText>
                    </Button>
                  </Box>
                </Box>
              ) : creationMode === 'social' && !socialDraft ? (
                <Box className="rounded-2xl border border-white/10 bg-surface px-4 py-4" testID="social-import-card">
                  <Heading className="text-ice" size="md">
                    {t('recipeImport.socialOptionTitle')}
                  </Heading>
                  <Text className="mt-2 text-sm text-ice/70">{t('recipeImport.socialOptionDescription')}</Text>

                  <Text className="mb-2 mt-4 text-sm font-semibold text-ice">{t('recipeImport.social.urlLabel')}</Text>
                  <TextInput
                    className={importInputClassName}
                    placeholder={t('recipeImport.social.urlPlaceholder')}
                    placeholderTextColor="rgba(241, 245, 249, 0.4)"
                    value={socialUrl}
                    onChangeText={setSocialUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    editable={!isDrafting}
                    testID="social-import-url-input"
                  />

                  <Text className="mb-2 mt-4 text-sm font-semibold text-ice">
                    {t('recipeImport.social.captionLabel')}
                  </Text>
                  <TextInput
                    className={`${importInputClassName} min-h-32`}
                    placeholder={t('recipeImport.social.captionPlaceholder')}
                    placeholderTextColor="rgba(241, 245, 249, 0.4)"
                    value={socialCaption}
                    onChangeText={setSocialCaption}
                    multiline
                    textAlignVertical="top"
                    maxLength={SOCIAL_CAPTION_MAX_LENGTH}
                    editable={!isDrafting && !socialUrl.trim()}
                    testID="social-import-caption-input"
                  />

                  {socialError ? (
                    <Box className="mt-4 rounded-lg bg-red-500/15 px-4 py-3" testID="social-import-error">
                      <Text className="text-sm text-red-400">{socialError}</Text>
                    </Box>
                  ) : null}

                  {isDrafting ? (
                    <Box className="mt-4 rounded-lg bg-primary/15 px-4 py-3" testID="social-import-loading">
                      <Text className="text-sm font-semibold text-ice">{t('recipeImport.social.loadingTitle')}</Text>
                    </Box>
                  ) : null}

                  <Box className="mt-4">
                    <AiUsageNote feature="social_recipe_import" />
                  </Box>

                  <Box className="mt-4 flex-row justify-end gap-2">
                    <Button variant="ghost" onPress={() => router.back()} disabled={isDrafting}>
                      <ButtonText>{t('common.cancel')}</ButtonText>
                    </Button>
                    <Button
                      className="bg-primary"
                      onPress={handlePreviewSocialRecipe}
                      disabled={!socialPayload || isDrafting}
                      testID="social-import-preview-button"
                    >
                      {isDrafting ? <ButtonSpinner color="#F1F5F9" /> : null}
                      <ButtonText className="text-ice">{t('recipeImport.social.preview')}</ButtonText>
                    </Button>
                  </Box>
                </Box>
              ) : creationMode === 'photo' && !socialDraft ? (
                <Box className="rounded-2xl border border-white/10 bg-surface px-4 py-4" testID="photo-import-card">
                  <Heading size="md" className="text-ice">
                    {t('recipeImport.photoOptionTitle')}
                  </Heading>
                  <Text className="mt-2 text-sm text-ice/70">{t('recipeImport.photoOptionDescription')}</Text>

                  <Text className="mb-2 mt-4 text-sm font-semibold text-ice">{t('recipeImport.photo.photoLabel')}</Text>
                  {photo ? (
                    <Image
                      source={{ uri: photo.uri }}
                      resizeMode="contain"
                      className="mb-3 h-48 w-full rounded-lg bg-base"
                      testID="photo-import-preview-image"
                    />
                  ) : null}
                  <Box className="flex-row gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      onPress={() => handlePickPhoto('camera')}
                      disabled={isDrafting}
                      testID="photo-import-camera-button"
                    >
                      <ButtonText>{t('recipeImport.photo.takePhoto')}</ButtonText>
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1"
                      onPress={() => handlePickPhoto('library')}
                      disabled={isDrafting}
                      testID="photo-import-library-button"
                    >
                      <ButtonText>{t('recipeImport.photo.choosePhoto')}</ButtonText>
                    </Button>
                  </Box>
                  <Text className="mt-2 text-xs text-ice/60">{t('recipeImport.photo.photoHint')}</Text>

                  {socialError ? (
                    <Box className="mt-4 rounded-lg bg-red-500/15 px-4 py-3" testID="photo-import-error">
                      <Text className="text-sm text-red-400">{socialError}</Text>
                    </Box>
                  ) : null}

                  {isDrafting ? (
                    <Box className="mt-4 rounded-lg bg-primary/15 px-4 py-3" testID="photo-import-loading">
                      <Text className="text-sm font-semibold text-ice">{t('recipeImport.photo.loadingTitle')}</Text>
                    </Box>
                  ) : null}

                  <Box className="mt-4">
                    <AiUsageNote feature="photo_recipe_import" />
                  </Box>

                  <Box className="mt-4 flex-row justify-end gap-2">
                    <Button variant="ghost" onPress={() => router.back()} disabled={isDrafting}>
                      <ButtonText>{t('common.cancel')}</ButtonText>
                    </Button>
                    <Button
                      className="bg-primary"
                      onPress={handlePreviewPhotoRecipe}
                      disabled={!photo || isDrafting}
                      testID="photo-import-preview-button"
                    >
                      {isDrafting ? <ButtonSpinner color="#F1F5F9" /> : null}
                      <ButtonText className="text-ice">{t('recipeImport.photo.preview')}</ButtonText>
                    </Button>
                  </Box>
                </Box>
              ) : (creationMode === 'social' || creationMode === 'photo') && socialDraft ? (
                <>
                  {socialDraft.missing.length || socialDraft.warnings.length ? (
                    <Box
                      className="mb-4 rounded-lg border border-warning/40 bg-warning/15 px-4 py-3"
                      testID="social-import-review"
                    >
                      {socialDraft.missing.length ? (
                        <>
                          <Text className="font-semibold text-ice">{t('recipeImport.social.missingTitle')}</Text>
                          {socialDraft.missing.map((gap) => (
                            <Text key={gap} className="text-sm text-ice" testID={`social-import-missing-${gap}`}>
                              • {t(`recipeImport.social.missing.${gap}`)}
                            </Text>
                          ))}
                        </>
                      ) : null}
                      {socialDraft.warnings.map((warning) => (
                        <Text key={warning} className="mt-1 text-sm text-ice">
                          {t(`${draftCopy}.warnings.${warning}`)}
                        </Text>
                      ))}
                    </Box>
                  ) : null}
                  <Text className="mb-4 text-sm text-ice/70">{t(`${draftCopy}.checkBeforeSaving`)}</Text>
                  {submitError ? (
                    <Box className="mb-4 rounded-lg bg-red-500/15 px-4 py-3">
                      <Text className="text-sm text-red-400">{submitError}</Text>
                    </Box>
                  ) : null}
                  <RecipeForm
                    initialData={
                      { ...socialDraft, id: 0, family_group_id: familyGroupId ?? 0, created_by: 0, name: socialDraft.name ?? '' } as Recipe
                    }
                    submitLabel={t('recipeForm.createRecipe')}
                    showDietary={allergenTagsEnabled}
                    suggestDietary
                    isLoading={createRecipeMutation.isPending}
                    onSubmit={handleSaveSocialRecipe}
                    onCancel={handleCancelSocialDraft}
                  />
                  <Box className="mt-4 flex-row flex-wrap items-center justify-between gap-2">
                    <AiUsageNote feature={draftFeature} />
                    <AiReportLink feature={draftFeature} />
                  </Box>
                </>
              ) : creationMode === 'manual' ? (
                <>
                  {submitError ? (
                    <Box className="mb-4 rounded-lg bg-red-500/15 px-4 py-3">
                      <Text className="text-sm text-red-400">{submitError}</Text>
                    </Box>
                  ) : null}
                  <RecipeForm
                    submitLabel={t('recipeForm.createRecipe')}
                    showDietary={allergenTagsEnabled}
                    suggestDietary
                    isLoading={createRecipeMutation.isPending}
                    onSubmit={handleCreate}
                    onCancel={() => router.back()}
                  />
                </>
              ) : null}
            </>
          )}
        </KeyboardAwareScrollView>

      <DialogModal visible={creationMethodVisible} onClose={handleCloseMethodDialog}>
        <DialogPanel>
          <Heading size="lg" className="mb-3 text-ice">
            {t('recipeImport.chooseMethodTitle')}
          </Heading>
          <Text className="mb-6 text-ice/80">
            {t(aiEnabled ? 'recipeImport.chooseMethodDescriptionSocial' : 'recipeImport.chooseMethodDescription')}
          </Text>
          <Box className="gap-3">
            <Pressable
              accessibilityRole="button"
              className="rounded-xl border border-white/10 bg-base px-4 py-4"
              onPress={() => handleSelectCreationMode('manual')}
              testID="recipe-create-method-manual"
            >
              <Text className="font-semibold text-ice">{t('recipeImport.manualOptionTitle')}</Text>
              <Text className="mt-1 text-sm text-ice/70">
                {t('recipeImport.manualOptionDescription')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              className="rounded-xl border border-white/10 bg-base px-4 py-4"
              onPress={() => handleSelectCreationMode('import')}
              testID="recipe-create-method-import"
            >
              <Text className="font-semibold text-ice">{t('recipeImport.importOptionTitle')}</Text>
              <Text className="mt-1 text-sm text-ice/70">
                {t('recipeImport.importOptionDescription')}
              </Text>
            </Pressable>
            {aiEnabled ? (
              <Pressable
                accessibilityRole="button"
                className="rounded-xl border border-white/10 bg-base px-4 py-4"
                onPress={() => handleSelectCreationMode('social')}
                testID="recipe-create-method-social"
              >
                <Text className="font-semibold text-ice">{t('recipeImport.socialOptionTitle')}</Text>
                <Text className="mt-1 text-sm text-ice/70">{t('recipeImport.socialOptionDescription')}</Text>
              </Pressable>
            ) : null}
            {aiEnabled ? (
              <Pressable
                accessibilityRole="button"
                className="rounded-xl border border-white/10 bg-base px-4 py-4"
                onPress={() => handleSelectCreationMode('photo')}
                testID="recipe-create-method-photo"
              >
                <Text className="font-semibold text-ice">{t('recipeImport.photoOptionTitle')}</Text>
                <Text className="mt-1 text-sm text-ice/70">{t('recipeImport.photoOptionDescription')}</Text>
              </Pressable>
            ) : null}
          </Box>
          <Box className="mt-6 flex-row justify-end">
            <Button variant="ghost" onPress={handleCloseMethodDialog}>
              <ButtonText>{t('common.cancel')}</ButtonText>
            </Button>
          </Box>
        </DialogPanel>
      </DialogModal>
    </Box>
  );
}
