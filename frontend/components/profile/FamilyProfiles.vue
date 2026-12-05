<template>
  <div class="card bg-base-100 shadow-xl" data-testid="family-profiles">
    <div class="card-header bg-base-200 px-6 py-4 rounded-t-lg flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="card-title text-xl font-bold">{{ $t('familyProfiles.title') }}</h2>
        <p class="text-sm text-base-content/70">{{ $t('familyProfiles.subtitle') }}</p>
      </div>
      <div class="flex flex-col items-end gap-1">
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="isAtLimit || profilesLoading"
          data-testid="family-profiles-add"
          @click="handleAdd"
        >
          <i class="fas fa-plus" aria-hidden="true"></i>
          {{ $t('familyProfiles.add') }}
        </button>
        <span v-if="isAtLimit" class="text-xs text-base-content/70" data-testid="family-profiles-limit">
          {{ $t('familyProfiles.limitReached', { max: MAX_FAMILY_PROFILES }) }}
        </span>
      </div>
    </div>

    <div class="card-body rounded-b-lg">
      <div v-if="profilesLoading && profiles.length === 0" class="space-y-3">
        <div v-for="index in 2" :key="index" class="flex items-center gap-3 p-4 bg-base-200 rounded-xl">
          <div class="skeleton w-10 h-10 rounded-full"></div>
          <div class="skeleton h-4 w-32"></div>
        </div>
      </div>
      <div v-else-if="profilesError" class="alert alert-error" data-testid="family-profiles-load-failed">
        <i class="fas fa-exclamation-circle mr-2" aria-hidden="true"></i>
        {{ $t('familyProfiles.loadFailed') }}
      </div>
      <p v-else-if="profiles.length === 0" class="text-base-content/70">{{ $t('familyProfiles.empty') }}</p>
      <ul v-else class="space-y-3">
        <li
          v-for="profile in profiles"
          :key="profile.id"
          class="p-4 bg-base-200 rounded-xl flex flex-wrap items-start justify-between gap-3"
          data-testid="family-profile-row"
        >
          <div class="space-y-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-semibold" data-testid="family-profile-name">{{ profile.display_name }}</span>
              <span class="badge">{{ $t(`familyProfiles.ageBands.${profile.age_band}`) }}</span>
              <span class="text-sm text-base-content/70">{{ $t('familyProfiles.portionSummary', { portion: profile.portion }) }}</span>
            </div>
            <p v-if="profile.user_id !== null" class="text-xs text-base-content/70" data-testid="family-profile-linked-hint">
              {{ $t('familyProfiles.linkedHint') }}
            </p>
            <div v-if="profile.allergens.length || profile.diets.length" class="flex flex-wrap gap-1">
              <span v-for="allergen in profile.allergens" :key="allergen" class="badge badge-warning">
                {{ $t(`dietary.allergens.${UK_ALLERGEN_LABEL_KEYS[allergen]}`) }}
              </span>
              <span v-for="diet in profile.diets" :key="diet" class="badge badge-outline">
                {{ $t(`dietary.diets.${DIET_LABEL_KEYS[diet]}`) }}
              </span>
            </div>
          </div>
          <div class="flex gap-2">
            <button type="button" class="btn btn-ghost btn-sm" data-testid="family-profile-edit" :aria-label="$t('familyProfiles.editNamed', { name: profile.display_name })" @click="handleEdit(profile)">
              {{ $t('familyProfiles.edit') }}
            </button>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              :class="{ 'text-error': profile.user_id === null }"
              :disabled="profile.user_id !== null"
              :aria-label="$t('familyProfiles.removeNamed', { name: profile.display_name })"
              data-testid="family-profile-remove"
              @click="handleRemove(profile)"
            >
              {{ $t('familyProfiles.remove') }}
            </button>
          </div>
        </li>
      </ul>
    </div>

    <FamilyProfileEditorModal ref="editorRef" />

    <dialog ref="removeDialogRef" class="modal" data-testid="family-profile-remove-dialog">
      <div class="modal-box">
        <h3 class="font-bold text-lg">{{ $t('familyProfiles.removeTitle', { name: removeTarget?.display_name ?? '' }) }}</h3>
        <p class="py-4">{{ $t('familyProfiles.removeBody') }}</p>
        <div class="modal-action">
          <button type="button" class="btn btn-ghost" :disabled="isRemoving" @click="handleRemoveCancel">
            {{ $t('familyProfiles.form.cancel') }}
          </button>
          <button
            type="button"
            class="btn btn-error"
            :disabled="isRemoving"
            data-testid="family-profile-remove-confirm"
            @click="handleRemoveConfirm"
          >
            <span v-if="isRemoving" class="loading loading-spinner loading-sm"></span>
            {{ $t('familyProfiles.remove') }}
          </button>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop">
        <button :aria-label="$t('familyProfiles.form.cancel')">{{ $t('familyProfiles.form.cancel') }}</button>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { DIET_LABEL_KEYS, MAX_FAMILY_PROFILES, UK_ALLERGEN_LABEL_KEYS } from '@meal-diary/shared';
import type { FamilyProfile } from '@meal-diary/shared';
import { useFamilyStore } from '~/stores/family';
import { useUserStore } from '~/stores/user';
import { getHttpStatusCode } from '~/utils/httpError';
import FamilyProfileEditorModal from '~/components/profile/FamilyProfileEditorModal.vue';

const { t } = useI18n();
const familyStore = useFamilyStore();
const userStore = useUserStore();
const { profiles, profilesLoading, profilesError } = storeToRefs(familyStore);
const { showSuccess, showError } = useToast();

const editorRef = ref<InstanceType<typeof FamilyProfileEditorModal> | null>(null);
const removeDialogRef = ref<HTMLDialogElement | null>(null);
const removeTarget = ref<FamilyProfile | null>(null);
const isRemoving = ref(false);

const isAtLimit = computed(() => profiles.value.length >= MAX_FAMILY_PROFILES);

const handleAdd = () => {
  editorRef.value?.open(null);
};

const handleEdit = (profile: FamilyProfile) => {
  editorRef.value?.open(profile);
};

const handleRemove = (profile: FamilyProfile) => {
  removeTarget.value = profile;
  removeDialogRef.value?.showModal();
};

const handleRemoveCancel = () => {
  removeDialogRef.value?.close();
};

const handleRemoveConfirm = async () => {
  if (!removeTarget.value) return;
  isRemoving.value = true;
  try {
    await familyStore.deleteProfile(removeTarget.value.id);
    removeDialogRef.value?.close();
    showSuccess(t('familyProfiles.removed'));
  } catch (error) {
    const linked = getHttpStatusCode(error) === 409;
    showError(t(linked ? 'familyProfiles.errors.linked' : 'familyProfiles.saveFailed'));
  } finally {
    isRemoving.value = false;
  }
};

// Runs on mount, and again if the user (and so the family group) loads after mount
watch(
  () => userStore.user?.family_group_id,
  (familyGroupId) => {
    if (familyGroupId) familyStore.fetchProfiles();
  },
  { immediate: true }
);
</script>
