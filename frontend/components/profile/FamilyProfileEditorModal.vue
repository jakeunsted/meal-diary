<template>
  <dialog ref="dialogRef" class="modal" data-testid="family-profile-editor" @close="handleDialogClose">
    <div class="modal-box max-w-lg">
      <h3 class="font-bold text-lg mb-4">
        {{ profile ? $t('familyProfiles.form.editTitle', { name: profile.display_name }) : $t('familyProfiles.form.addTitle') }}
      </h3>

      <form class="space-y-4" novalidate @submit.prevent="handleSave">
        <fieldset class="fieldset">
          <label class="fieldset-legend" for="family-profile-name">{{ $t('familyProfiles.form.nameLabel') }}</label>
          <input
            id="family-profile-name"
            v-model="displayName"
            type="text"
            class="input input-bordered w-full"
            :class="{ 'input-error': fieldErrors.display_name }"
            :maxlength="MAX_MEAL_SLOT_NAME_LENGTH"
            :aria-invalid="!!fieldErrors.display_name"
            data-testid="family-profile-name-input"
          />
          <p v-if="fieldErrors.display_name" class="text-error text-sm" data-testid="family-profile-error-display_name">
            {{ fieldErrors.display_name }}
          </p>
        </fieldset>

        <div class="grid grid-cols-2 gap-4">
          <fieldset class="fieldset">
            <label class="fieldset-legend" for="family-profile-age-band">{{ $t('familyProfiles.form.ageBandLabel') }}</label>
            <select
              id="family-profile-age-band"
              v-model="ageBand"
              class="select select-bordered w-full"
              data-testid="family-profile-age-band-select"
              @change="handleAgeBandChange"
            >
              <option v-for="band in AGE_BANDS" :key="band" :value="band">
                {{ $t(`familyProfiles.ageBands.${band}`) }}
              </option>
            </select>
            <p v-if="fieldErrors.age_band" class="text-error text-sm">{{ fieldErrors.age_band }}</p>
          </fieldset>

          <fieldset class="fieldset">
            <label class="fieldset-legend" for="family-profile-portion">{{ $t('familyProfiles.form.portionLabel') }}</label>
            <select
              id="family-profile-portion"
              v-model.number="portion"
              class="select select-bordered w-full"
              data-testid="family-profile-portion-select"
            >
              <option v-for="option in portionOptions" :key="option" :value="option">{{ option }}</option>
            </select>
            <p class="label text-xs">{{ $t('familyProfiles.form.portionHint') }}</p>
            <p v-if="fieldErrors.portion" class="text-error text-sm">{{ fieldErrors.portion }}</p>
          </fieldset>
        </div>

        <fieldset class="fieldset" :disabled="!canEditDietary">
          <legend class="fieldset-legend">{{ $t('familyProfiles.form.allergensLabel') }}</legend>
          <div class="grid grid-cols-2 gap-2">
            <label v-for="allergen in UK_ALLERGENS" :key="allergen" class="label cursor-pointer justify-start gap-2 whitespace-normal">
              <input
                v-model="allergens"
                type="checkbox"
                class="checkbox checkbox-sm"
                :value="allergen"
                :data-testid="`family-profile-allergen-${allergen}`"
              />
              <span>{{ $t(`dietary.allergens.${UK_ALLERGEN_LABEL_KEYS[allergen]}`) }}</span>
            </label>
          </div>
          <p v-if="fieldErrors.allergens" class="text-error text-sm">{{ fieldErrors.allergens }}</p>
        </fieldset>

        <fieldset class="fieldset" :disabled="!canEditDietary">
          <legend class="fieldset-legend">{{ $t('familyProfiles.form.dietsLabel') }}</legend>
          <div class="flex flex-wrap gap-x-4 gap-y-2">
            <label v-for="diet in DIETS" :key="diet" class="label cursor-pointer justify-start gap-2 whitespace-normal">
              <input
                v-model="diets"
                type="checkbox"
                class="checkbox checkbox-sm"
                :value="diet"
                :data-testid="`family-profile-diet-${diet}`"
              />
              <span>{{ $t(`dietary.diets.${DIET_LABEL_KEYS[diet]}`) }}</span>
            </label>
          </div>
          <p v-if="fieldErrors.diets" class="text-error text-sm">{{ fieldErrors.diets }}</p>
        </fieldset>

        <p v-if="!canEditDietary" class="text-sm text-base-content/70" data-testid="family-profile-dietary-self-only">
          {{ $t('familyProfiles.dietarySelfOnly', { name: profile?.display_name }) }}
        </p>

        <div v-if="showConsent" class="space-y-1">
          <label class="label cursor-pointer items-start justify-start gap-2 whitespace-normal">
            <input
              v-model="dietaryConsent"
              type="checkbox"
              class="checkbox checkbox-sm mt-0.5"
              :class="{ 'checkbox-error': fieldErrors.dietary_consent }"
              :aria-invalid="!!fieldErrors.dietary_consent"
              data-testid="family-profile-dietary-consent"
            />
            <span class="text-sm">
              {{ $t('familyProfiles.form.dietaryConsent') }}
              <NuxtLink to="/privacy" target="_blank" class="link link-primary">{{ $t('familyProfiles.form.privacyLink') }}</NuxtLink>
            </span>
          </label>
          <p v-if="fieldErrors.dietary_consent" class="text-error text-sm" data-testid="family-profile-error-dietary_consent">
            {{ fieldErrors.dietary_consent }}
          </p>
        </div>

        <fieldset class="fieldset">
          <label class="fieldset-legend" for="family-profile-dislikes">{{ $t('familyProfiles.form.dislikesLabel') }}</label>
          <input
            id="family-profile-dislikes"
            v-model="dislikesText"
            type="text"
            class="input input-bordered w-full"
            :class="{ 'input-error': fieldErrors.dislikes }"
            :aria-invalid="!!fieldErrors.dislikes"
            data-testid="family-profile-dislikes-input"
          />
          <p class="label text-xs">{{ $t('familyProfiles.form.dislikesHint', { max: MAX_DISLIKES }) }}</p>
          <p v-if="fieldErrors.dislikes" class="text-error text-sm" data-testid="family-profile-error-dislikes">
            {{ fieldErrors.dislikes }}
          </p>
        </fieldset>

        <div v-if="formError" class="alert alert-error text-sm" data-testid="family-profile-form-error">{{ formError }}</div>

        <div class="modal-action">
          <button type="button" class="btn btn-ghost" :disabled="isSaving" @click="handleCancel">
            {{ $t('familyProfiles.form.cancel') }}
          </button>
          <button type="submit" class="btn btn-primary" :disabled="isSaving" data-testid="family-profile-save">
            <span v-if="isSaving" class="loading loading-spinner loading-sm"></span>
            {{ $t('familyProfiles.form.save') }}
          </button>
        </div>
      </form>
    </div>
    <form method="dialog" class="modal-backdrop">
      <button :aria-label="$t('familyProfiles.form.cancel')">{{ $t('familyProfiles.form.cancel') }}</button>
    </form>
  </dialog>
</template>

<script setup lang="ts">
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
} from '@meal-diary/shared';
import type { AgeBand, Diet, FamilyProfile, FamilyProfileFieldError, UkAllergen } from '@meal-diary/shared';
import { useFamilyStore } from '~/stores/family';
import { useUserStore } from '~/stores/user';
import { getHttpStatusCode } from '~/utils/httpError';

const { t } = useI18n();
const familyStore = useFamilyStore();
const userStore = useUserStore();
const { track } = useAnalytics();
const { showSuccess } = useToast();

const dialogRef = ref<HTMLDialogElement | null>(null);
const profile = ref<FamilyProfile | null>(null);
const displayName = ref('');
const ageBand = ref<AgeBand>('adult');
const portion = ref(1);
const allergens = ref<UkAllergen[]>([]);
const diets = ref<Diet[]>([]);
const dislikesText = ref('');
const dietaryConsent = ref(false);
const fieldErrors = ref<Partial<Record<FamilyProfileFieldError['field'], string>>>({});
const formError = ref('');
const isSaving = ref(false);

const portionOptions = Array.from({ length: 8 }, (_, index) => (index + 1) * 0.25);

// Article 9: only the account holder may set a linked profile's allergens and diets
const canEditDietary = computed(() =>
  !profile.value || profile.value.user_id === null || profile.value.user_id === userStore.user?.id
);
const showConsent = computed(() =>
  canEditDietary.value
  && (allergens.value.length > 0 || diets.value.length > 0)
  && !profile.value?.dietary_consent_at
);

const errorMax = (error: FamilyProfileFieldError) => {
  if (error.field === 'display_name') return MAX_MEAL_SLOT_NAME_LENGTH;
  if (error.field === 'dislikes') return error.code === 'too_many' ? MAX_DISLIKES : MAX_DISLIKE_LENGTH;
  return undefined;
};

const applyFieldErrors = (errors: FamilyProfileFieldError[]) => {
  fieldErrors.value = Object.fromEntries(
    errors.map((error) => [error.field, t(`familyProfiles.errors.${error.field}.${error.code}`, { max: errorMax(error) })])
  );
};

const open = (target: FamilyProfile | null = null) => {
  profile.value = target;
  displayName.value = target?.display_name ?? '';
  ageBand.value = target?.age_band ?? 'adult';
  portion.value = target?.portion ?? DEFAULT_PORTION_BY_AGE_BAND.adult;
  allergens.value = [...(target?.allergens ?? [])];
  diets.value = [...(target?.diets ?? [])];
  dislikesText.value = (target?.dislikes ?? []).join(', ');
  dietaryConsent.value = false;
  fieldErrors.value = {};
  formError.value = '';
  dialogRef.value?.showModal();
};

const handleAgeBandChange = () => {
  portion.value = DEFAULT_PORTION_BY_AGE_BAND[ageBand.value];
};

const handleCancel = () => {
  dialogRef.value?.close();
};

const handleDialogClose = () => {
  isSaving.value = false;
};

const handleSaveError = (error: unknown) => {
  const status = getHttpStatusCode(error);
  // Nuxt proxy wraps the API body in data.data; accept the bare body too (same as extractEntitlementError)
  type Payload = { code?: string; errors?: FamilyProfileFieldError[]; data?: Payload };
  const data = (error as { data?: Payload })?.data;
  const payload = data?.data ?? data;

  if (status === 400 && payload?.code === 'family_profile_invalid' && Array.isArray(payload.errors)) {
    applyFieldErrors(payload.errors);
  } else if (status === 400 && payload?.code === 'family_profile_limit') {
    formError.value = t('familyProfiles.limitReached', { max: MAX_FAMILY_PROFILES });
  } else if (status === 409 && payload?.code === 'family_profile_linked') {
    formError.value = t('familyProfiles.errors.linked');
  } else if (status === 403 && payload?.code === 'family_profile_dietary_self_only') {
    formError.value = t('familyProfiles.dietarySelfOnly', { name: profile.value?.display_name ?? '' });
  } else {
    formError.value = t('familyProfiles.saveFailed');
  }
};

const handleSave = async () => {
  fieldErrors.value = {};
  formError.value = '';

  const input: Record<string, unknown> = {
    display_name: displayName.value,
    age_band: ageBand.value,
    portion: portion.value,
    dislikes: dislikesText.value.split(','),
  };
  // Leave dietary fields out entirely when this member may not change them
  if (canEditDietary.value) {
    input.allergens = allergens.value;
    input.diets = diets.value;
    if (showConsent.value && dietaryConsent.value) input.dietary_consent = true;
  }

  const mode = profile.value ? 'update' : 'create';
  const result = validateFamilyProfileInput(input, mode, {
    hasExistingConsent: !!profile.value?.dietary_consent_at,
  });
  if (!result.ok) {
    applyFieldErrors(result.errors);
    return;
  }

  const body: Record<string, unknown> = { ...result.value };
  if (input.dietary_consent) body.dietary_consent = true;

  isSaving.value = true;
  try {
    if (profile.value) {
      await familyStore.updateProfile(profile.value.id, body);
    } else {
      const created = await familyStore.createProfile(body);
      if (created) {
        // Consent-gated: useAnalytics no-ops without analytics consent
        track('family_profile_created', {
          age_band: created.age_band,
          has_allergens: created.allergens.length > 0,
          has_account: created.user_id != null,
          family_group_id: created.family_group_id,
        });
      }
    }
    dialogRef.value?.close();
    showSuccess(t('familyProfiles.saved'));
  } catch (error) {
    handleSaveError(error);
  } finally {
    isSaving.value = false;
  }
};

defineExpose({ open });
</script>
