<template>
  <div class="max-w-4xl mx-auto px-4">
    <div class="flex items-center gap-2 my-4">
      <button class="btn btn-ghost btn-sm" @click="router.push('/recipes')">
        <fa icon="chevron-left" />
        {{ $t('Back') }}
      </button>
    </div>

    <h1 class="text-2xl font-bold mb-4">{{ $t('New Recipe') }}</h1>

    <!-- Entitlements load in the browser, so render this part there too (avoids a hydration mismatch) -->
    <ClientOnly>
    <div
      v-if="!canCreateRecipe"
      class="alert alert-warning mb-4"
      role="alert"
      data-testid="recipe-create-limit-alert"
    >
      <div class="flex flex-col gap-2 w-full">
        <span>{{ $t('recipesPage.limitReached') }}</span>
        <NuxtLink class="btn btn-primary btn-sm w-fit" to="/plans">
          {{ $t('recipesPage.upgradeLink') }}
        </NuxtLink>
      </div>
    </div>

    <div v-else class="space-y-4">
      <button
        v-if="creationMode"
        class="btn btn-outline btn-sm"
        @click="handleOpenCreationOptions"
      >
        {{ $t('recipeImport.changeMethod') }}
      </button>

      <div v-if="creationMode === 'import'" class="card bg-base-200 border border-base-300">
        <div class="card-body gap-4">
          <div>
            <h2 class="card-title">{{ $t('recipeImport.title') }}</h2>
            <p class="text-sm text-base-content/70">{{ $t('recipeImport.description') }}</p>
          </div>

          <label class="form-control">
            <span class="label">
              <span class="label-text font-semibold">{{ $t('recipeImport.urlLabel') }}</span>
            </span>
            <input
              v-model="importUrl"
              type="url"
              class="input input-bordered w-full"
              data-testid="recipe-import-url-input"
              :placeholder="$t('recipeImport.urlPlaceholder')"
              :disabled="isImporting"
            />
          </label>

          <div v-if="importError" class="alert alert-error" data-testid="recipe-import-error">
            <span>{{ importError }}</span>
          </div>

          <div
            v-if="isImporting"
            class="alert alert-info items-start"
            data-testid="recipe-import-loading"
          >
            <span class="loading loading-spinner loading-sm mt-0.5"></span>
            <div>
              <div class="font-medium">{{ $t('recipeImport.loadingTitle') }}</div>
              <div class="text-sm">{{ importProgressMessage }}</div>
            </div>
          </div>

          <div class="flex justify-end gap-2">
            <button class="btn btn-ghost" :disabled="isImporting" @click="router.push('/recipes')">
              {{ $t('Cancel') }}
            </button>
            <button
              class="btn btn-primary"
              data-testid="recipe-import-submit-button"
              :disabled="!canSubmitImport || isImporting"
              @click="handleImportRecipe"
            >
              <span v-if="isImporting" class="loading loading-spinner loading-sm"></span>
              <span>{{ $t('recipeImport.submit') }}</span>
            </button>
          </div>
        </div>
      </div>

      <div
        v-else-if="creationMode === 'social' && !socialDraft"
        class="card bg-base-200 border border-base-300"
        data-testid="social-import-card"
      >
        <div class="card-body gap-4">
          <div>
            <h2 class="card-title">{{ $t('recipeImport.socialOptionTitle') }}</h2>
            <p class="text-sm text-base-content/70">{{ $t('recipeImport.socialOptionDescription') }}</p>
          </div>

          <label class="form-control">
            <span class="label">
              <span class="label-text font-semibold">{{ $t('recipeImport.social.urlLabel') }}</span>
            </span>
            <input
              v-model="socialUrl"
              type="url"
              class="input input-bordered w-full"
              data-testid="social-import-url-input"
              :placeholder="$t('recipeImport.social.urlPlaceholder')"
              :disabled="isDrafting"
            />
          </label>

          <label class="form-control">
            <span class="label">
              <span class="label-text font-semibold">{{ $t('recipeImport.social.captionLabel') }}</span>
            </span>
            <textarea
              v-model="socialCaption"
              class="textarea textarea-bordered w-full min-h-32"
              data-testid="social-import-caption-input"
              :placeholder="$t('recipeImport.social.captionPlaceholder')"
              :maxlength="SOCIAL_CAPTION_MAX_LENGTH"
              :disabled="isDrafting || !!socialUrl.trim()"
            ></textarea>
          </label>

          <div v-if="socialError" class="alert alert-error" role="alert" data-testid="social-import-error">
            <span>{{ socialError }}</span>
          </div>

          <div v-if="isDrafting" class="alert alert-info" data-testid="social-import-loading">
            <span class="loading loading-spinner loading-sm"></span>
            <span>{{ $t('recipeImport.social.loadingTitle') }}</span>
          </div>

          <AiUsageNote feature="social_recipe_import" />

          <div class="flex justify-end gap-2">
            <button class="btn btn-ghost" :disabled="isDrafting" @click="router.push('/recipes')">
              {{ $t('Cancel') }}
            </button>
            <button
              class="btn btn-primary"
              data-testid="social-import-preview-button"
              :disabled="!canPreviewSocial || isDrafting"
              @click="handlePreviewSocialRecipe"
            >
              <span v-if="isDrafting" class="loading loading-spinner loading-sm"></span>
              <span>{{ $t('recipeImport.social.preview') }}</span>
            </button>
          </div>
        </div>
      </div>

      <div
        v-else-if="creationMode === 'photo' && !socialDraft"
        class="card bg-base-200 border border-base-300"
        data-testid="photo-import-card"
      >
        <div class="card-body gap-4">
          <div>
            <h2 class="card-title">{{ $t('recipeImport.photoOptionTitle') }}</h2>
            <p class="text-sm text-base-content/70">{{ $t('recipeImport.photoOptionDescription') }}</p>
          </div>

          <label class="form-control">
            <span class="label">
              <span class="label-text font-semibold">{{ $t('recipeImport.photo.photoLabel') }}</span>
            </span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              class="file-input file-input-bordered w-full"
              data-testid="photo-import-input"
              :disabled="isDrafting"
              @change="photoFile = ($event.target as HTMLInputElement).files?.[0] ?? null"
            />
            <span class="label">
              <span class="label-text-alt text-base-content/70">{{ $t('recipeImport.photo.photoHint') }}</span>
            </span>
          </label>

          <div v-if="socialError" class="alert alert-error" role="alert" data-testid="photo-import-error">
            <span>{{ socialError }}</span>
          </div>

          <div v-if="isDrafting" class="alert alert-info" data-testid="photo-import-loading">
            <span class="loading loading-spinner loading-sm"></span>
            <span>{{ $t('recipeImport.photo.loadingTitle') }}</span>
          </div>

          <AiUsageNote feature="photo_recipe_import" />

          <div class="flex justify-end gap-2">
            <button class="btn btn-ghost" :disabled="isDrafting" @click="router.push('/recipes')">
              {{ $t('Cancel') }}
            </button>
            <button
              class="btn btn-primary"
              data-testid="photo-import-preview-button"
              :disabled="!photoFile || isDrafting"
              @click="handlePreviewPhotoRecipe"
            >
              <span v-if="isDrafting" class="loading loading-spinner loading-sm"></span>
              <span>{{ $t('recipeImport.photo.preview') }}</span>
            </button>
          </div>
        </div>
      </div>

      <template v-else-if="(creationMode === 'social' || creationMode === 'photo') && socialDraft">
        <div
          v-if="socialDraft.missing.length || socialDraft.warnings.length"
          class="alert alert-warning items-start"
          data-testid="social-import-review"
        >
          <div class="space-y-1">
            <template v-if="socialDraft.missing.length">
              <div class="font-semibold">{{ $t('recipeImport.social.missingTitle') }}</div>
              <ul class="list-disc ml-5 text-sm">
                <li v-for="gap in socialDraft.missing" :key="gap" :data-testid="`social-import-missing-${gap}`">
                  {{ $t(`recipeImport.social.missing.${gap}`) }}
                </li>
              </ul>
            </template>
            <p v-for="warning in socialDraft.warnings" :key="warning" class="text-sm">
              {{ $t(`${draftCopy}.warnings.${warning}`) }}
            </p>
          </div>
        </div>
        <p class="text-sm text-base-content/70">{{ $t(`${draftCopy}.checkBeforeSaving`) }}</p>
        <RecipeForm
          :initial-data="socialDraft"
          :submitLabel="$t('Create Recipe')"
          :isLoading="recipeStore.loading"
          :show-dietary="allergenTagsEnabled"
          :suggest-dietary="true"
          @submit="handleSaveSocialRecipe"
          @cancel="handleCancelSocialDraft"
        >
          <template #categories>
            <RecipeCategoryField
              v-model="categoryIds"
              :visible-categories="recipeStore.categories"
              :assigned-categories="[]"
            />
          </template>
        </RecipeForm>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <AiUsageNote :feature="draftFeature" />
          <AiReportLink :feature="draftFeature" />
        </div>
      </template>

      <RecipeForm
        v-else-if="creationMode === 'manual'"
        :submitLabel="$t('Create Recipe')"
        :isLoading="recipeStore.loading"
        :show-dietary="allergenTagsEnabled"
        :suggest-dietary="true"
        @submit="handleCreate"
        @cancel="router.push('/recipes')"
      >
        <template #categories>
          <RecipeCategoryField
            v-model="categoryIds"
            :visible-categories="recipeStore.categories"
            :assigned-categories="[]"
          />
        </template>
      </RecipeForm>
    </div>
    </ClientOnly>

    <dialog
      ref="creationOptionsDialog"
      class="modal"
      data-testid="recipe-create-method-dialog"
      @close="handleDismissCreationOptions"
    >
      <div class="modal-box space-y-4">
        <h2 class="text-xl font-semibold">{{ $t('recipeImport.chooseMethodTitle') }}</h2>
        <p class="text-sm text-base-content/70">
          {{ $t(aiEnabled ? 'recipeImport.chooseMethodDescriptionSocial' : 'recipeImport.chooseMethodDescription') }}
        </p>

        <div class="grid gap-3">
          <button
            class="btn btn-outline justify-start h-auto py-4"
            data-testid="recipe-create-method-manual"
            @click="handleSelectCreationMode('manual')"
          >
            <div class="text-left">
              <div class="font-semibold">{{ $t('recipeImport.manualOptionTitle') }}</div>
              <div class="text-xs text-base-content/70">{{ $t('recipeImport.manualOptionDescription') }}</div>
            </div>
          </button>
          <button
            class="btn btn-outline justify-start h-auto py-4"
            data-testid="recipe-create-method-import"
            @click="handleSelectCreationMode('import')"
          >
            <div class="text-left">
              <div class="font-semibold">{{ $t('recipeImport.importOptionTitle') }}</div>
              <div class="text-xs text-base-content/70">{{ $t('recipeImport.importOptionDescription') }}</div>
            </div>
          </button>
          <button
            v-if="aiEnabled"
            class="btn btn-outline justify-start h-auto py-4"
            data-testid="recipe-create-method-social"
            @click="handleSelectCreationMode('social')"
          >
            <div class="text-left">
              <div class="font-semibold">{{ $t('recipeImport.socialOptionTitle') }}</div>
              <div class="text-xs text-base-content/70">{{ $t('recipeImport.socialOptionDescription') }}</div>
            </div>
          </button>
          <button
            v-if="aiEnabled"
            class="btn btn-outline justify-start h-auto py-4"
            data-testid="recipe-create-method-photo"
            @click="handleSelectCreationMode('photo')"
          >
            <div class="text-left">
              <div class="font-semibold">{{ $t('recipeImport.photoOptionTitle') }}</div>
              <div class="text-xs text-base-content/70">{{ $t('recipeImport.photoOptionDescription') }}</div>
            </div>
          </button>
        </div>

        <div class="modal-action">
          <form method="dialog">
            <button class="btn btn-ghost" @click="handleDismissCreationOptions">
              {{ $t('Cancel') }}
            </button>
          </form>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop">
        <button @click="handleDismissCreationOptions">close</button>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  middleware: 'auth'
});

import {
  FEATURE_FLAGS,
  SOCIAL_CAPTION_MAX_LENGTH,
  classifySharedText,
  recipeTagsSavedProperties,
  type SocialRecipeDraft,
} from '@meal-diary/shared';
import { useRecipeStore } from '~/stores/recipe';
import { useUserStore } from '~/stores/user';
import RecipeForm from '~/components/recipe/RecipeForm.vue';
import RecipeCategoryField from '~/components/recipe/RecipeCategoryField.vue';
import { extractEntitlementError, extractErrorMessage } from '~/utils/httpError';
import AiUsageNote from '~/components/ai/AiUsageNote.vue';
import AiReportLink from '~/components/ai/AiReportLink.vue';
import { downsizeImage } from '~/utils/downsizeImage';

const router = useRouter();
const recipeStore = useRecipeStore();
const userStore = useUserStore();
const { t } = useI18n();
const { track } = useAnalytics();
const { hasFeature, refreshEntitlements } = useEntitlements();
const { openPaywall } = usePaywall();
const { enabled: allergenTagsEnabled } = useFeatureFlag(FEATURE_FLAGS.allergenTags);

const canCreateRecipe = hasFeature('recipes');
const { aiEnabled, ensureConsent, handleAiError, refreshUsage } = useSmartFeatures();
const { api } = useApi();
const categoryIds = ref<number[]>([]);
type CreationMode = 'manual' | 'import' | 'social' | 'photo';
const creationMode = ref<CreationMode | null>(null);
const creationOptionsDialog = ref<HTMLDialogElement | null>(null);
const importUrl = ref('');
const importError = ref('');
const isImporting = ref(false);
const importProgressStep = ref(0);
let importProgressTimeouts: ReturnType<typeof setTimeout>[] = [];

const importProgressKeys = [
  'recipeImport.progress.validating',
  'recipeImport.progress.fetching',
  'recipeImport.progress.creating',
] as const;

const importProgressMessage = computed(() => t(importProgressKeys[importProgressStep.value]));
const canSubmitImport = computed(() => importUrl.value.trim().length > 0);

const clearImportProgress = () => {
  importProgressTimeouts.forEach(clearTimeout);
  importProgressTimeouts = [];
};

const startImportProgress = () => {
  clearImportProgress();
  importProgressStep.value = 0;
  importProgressTimeouts = [
    setTimeout(() => {
      importProgressStep.value = 1;
    }, 900),
    setTimeout(() => {
      importProgressStep.value = 2;
    }, 1800),
  ];
};

const handleOpenCreationOptions = async () => {
  await nextTick();
  creationOptionsDialog.value?.showModal();
};

const handleSelectCreationMode = (mode: CreationMode) => {
  creationMode.value = mode;
  importError.value = '';
  socialError.value = '';
  creationOptionsDialog.value?.close();
};

const handleDismissCreationOptions = () => {
  if (!creationMode.value) {
    router.push('/recipes');
  }
};

const handleCreate = async (formData) => {
  if (!canCreateRecipe.value) {
    openPaywall('recipes');
    return;
  }

  try {
    const recipe = await recipeStore.createRecipe({
      ...formData,
      category_ids: categoryIds.value,
    });
    if (recipe) {
      track('recipe_created');
      if (allergenTagsEnabled.value && formData.allergens) {
        track('recipe_tags_saved', recipeTagsSavedProperties(formData, true, 'create'));
      }
      router.push(`/recipes/${recipe.id}`);
    }
  } catch (error) {
    const entitlementError = extractEntitlementError(error);
    if (entitlementError?.feature === 'recipes') {
      openPaywall('recipes');
      return;
    }
    if (entitlementError?.feature === 'custom_recipe_categories') {
      openPaywall('custom_recipe_categories');
      return;
    }

    console.error('Error creating recipe:', error);
  }
};

const handleImportRecipe = async () => {
  if (!canCreateRecipe.value || !canSubmitImport.value) {
    return;
  }

  importError.value = '';
  isImporting.value = true;
  startImportProgress();

  try {
    const recipe = await recipeStore.importRecipeFromUrl({ url: importUrl.value.trim() });
    if (recipe) {
      track('recipe_imported');
      router.push(`/recipes/${recipe.id}/edit`);
    }
  } catch (error) {
    const entitlementError = extractEntitlementError(error);
    if (entitlementError?.feature === 'recipes') {
      openPaywall('recipes');
      return;
    }

    importError.value = extractErrorMessage(error) || t('recipeImport.genericError');
    console.error('Error importing recipe:', error);
  } finally {
    isImporting.value = false;
    clearImportProgress();
  }
};

// ---- Instagram / TikTok import: draft first, save through the normal create ----
const socialUrl = ref('');
const socialCaption = ref('');
const socialError = ref('');
const isDrafting = ref(false);
const socialDraft = ref<SocialRecipeDraft | null>(null);
const socialSource = ref<'paste' | 'share'>('paste');

// A link in the link field is always sent as `url`; a lone post link pasted as the caption is too.
const socialPayload = computed(() =>
  socialUrl.value.trim() ? { url: socialUrl.value.trim() } : classifySharedText(socialCaption.value)
);
const canPreviewSocial = computed(() => !!socialPayload.value);

const SOCIAL_ERROR_KEYS: Record<string, string> = {
  social_post_unavailable: 'recipeImport.social.errors.unavailable',
  social_caption_missing: 'recipeImport.social.errors.noCaption',
  not_a_social_post: 'recipeImport.social.errors.notSocial',
  social_caption_too_long: 'recipeImport.social.errors.tooLong',
  ai_refused: 'recipeImport.social.errors.refused',
  ai_unavailable: 'recipeImport.social.errors.resting',
};

const handlePreviewSocialRecipe = async () => {
  const payload = socialPayload.value;
  if (!payload || !(await ensureConsent('social_recipe_import'))) return;

  socialError.value = '';
  isDrafting.value = true;
  try {
    socialDraft.value = await api<SocialRecipeDraft>('/api/recipes/import-social-draft', {
      method: 'POST',
      body: { family_group_id: userStore.user?.family_group_id, ...payload },
      silent: true,
      suppressPaywall: true,
    });
    categoryIds.value = [];
    track('social_recipe_drafted', { source: socialSource.value });
    void refreshUsage();
  } catch (error) {
    const e = error as { data?: { code?: string; data?: { code?: string } } };
    const code = e.data?.data?.code ?? e.data?.code;
    // ponytail: a 400 "Invalid recipe URL" (private host, bad link) reads as "not a post".
    const reason = code && SOCIAL_ERROR_KEYS[code] ? code : await handleAiError('social_recipe_import', error);
    track('social_recipe_import_failed', { reason: reason === 'ai_unavailable' ? 'unavailable' : reason });
    if (reason === 'quota') return;
    socialError.value = t(SOCIAL_ERROR_KEYS[reason] ?? 'recipeImport.social.errors.generic');
  } finally {
    isDrafting.value = false;
  }
};

// ---- Photo import: same draft review and save as social ----
const photoFile = ref<File | null>(null);
const draftFeature = computed(() => (creationMode.value === 'photo' ? 'photo_recipe_import' : 'social_recipe_import'));
const draftCopy = computed(() => (creationMode.value === 'photo' ? 'recipeImport.photo' : 'recipeImport.social'));

const PHOTO_ERROR_KEYS: Record<string, string> = {
  photo_invalid: 'recipeImport.photo.errors.invalid',
  photo_too_large: 'recipeImport.photo.errors.tooLarge',
  ai_refused: 'recipeImport.photo.errors.refused',
  ai_unavailable: 'recipeImport.photo.errors.resting',
};

const handlePreviewPhotoRecipe = async () => {
  const file = photoFile.value;
  if (!file || !(await ensureConsent('photo_recipe_import'))) return;

  socialError.value = '';
  isDrafting.value = true;
  try {
    let photo: Awaited<ReturnType<typeof downsizeImage>>;
    try {
      photo = await downsizeImage(file);
    } catch {
      // The browser can't decode it (often HEIC outside Safari).
      track('photo_recipe_import_failed', { reason: 'photo_invalid' });
      socialError.value = t(PHOTO_ERROR_KEYS.photo_invalid);
      return;
    }
    socialDraft.value = await api<SocialRecipeDraft>('/api/recipes/import-photo-draft', {
      method: 'POST',
      body: { family_group_id: userStore.user?.family_group_id, ...photo },
      silent: true,
      suppressPaywall: true,
    });
    categoryIds.value = [];
    track('photo_recipe_drafted');
    void refreshUsage();
  } catch (error) {
    const e = error as { data?: { code?: string; data?: { code?: string } } };
    const code = e.data?.data?.code ?? e.data?.code;
    const reason = code && PHOTO_ERROR_KEYS[code] ? code : await handleAiError('photo_recipe_import', error);
    track('photo_recipe_import_failed', { reason: reason === 'ai_unavailable' ? 'unavailable' : reason });
    if (reason === 'quota') return;
    socialError.value = t(PHOTO_ERROR_KEYS[reason] ?? 'recipeImport.photo.errors.generic');
  } finally {
    isDrafting.value = false;
  }
};

const handleCancelSocialDraft = () => {
  socialDraft.value = null;
  handleOpenCreationOptions();
};

const handleSaveSocialRecipe = async (formData) => {
  const draft = socialDraft.value;
  if (!draft) return;
  try {
    const recipe = await recipeStore.createRecipe({
      ...formData,
      category_ids: categoryIds.value,
      source_url: draft.source_url,
    });
    if (recipe) {
      const edited =
        formData.name !== (draft.name ?? '') ||
        (formData.instructions ?? null) !== draft.instructions ||
        formData.ingredients.length !== draft.ingredients.length;
      if (creationMode.value === 'photo') {
        track('photo_recipe_imported', { missing_count: draft.missing.length, edited });
      } else {
        track('social_recipe_imported', { edited });
      }
      router.push(`/recipes/${recipe.id}`);
    }
  } catch (error) {
    if (extractEntitlementError(error)?.feature === 'recipes') {
      openPaywall('recipes');
      return;
    }
    console.error('Error saving social recipe:', error);
  }
};

onMounted(async () => {
  if (!userStore.user?.family_group_id) {
    await userStore.fetchUser();
  }

  await refreshEntitlements();
  try {
    await recipeStore.fetchCategories();
  } catch (error) {
    console.error('Error loading recipe categories:', error);
  }
  await handleOpenCreationOptions();
});

onBeforeUnmount(() => {
  clearImportProgress();
});
</script>
