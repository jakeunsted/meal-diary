<template>
  <div class="max-w-4xl mx-auto px-4 w-full overflow-x-hidden">
    <div class="flex items-center justify-between gap-2 my-4">
      <button class="btn btn-ghost btn-sm shrink-0" @click="handleBack">
        <fa icon="chevron-left" />
        <span class="hidden sm:inline">{{ $t('Back') }}</span>
      </button>
      <div v-if="recipe" class="flex gap-2 shrink-0">
        <button
          class="btn btn-outline btn-sm"
          data-testid="recipe-edit-button"
          :aria-label="$t('Edit Recipe')"
          @click="handleEdit"
        >
          <fa icon="pencil" class="sm:mr-1" />
          <span class="hidden sm:inline">{{ $t('Edit Recipe') }}</span>
        </button>
        <button
          class="btn btn-error btn-outline btn-sm"
          data-testid="recipe-delete-button"
          :aria-label="$t('Delete Recipe')"
          @click="handleShowDeleteConfirm"
        >
          <fa icon="trash" />
        </button>
      </div>
    </div>

    <RecipeSyncReviewHost />

    <div v-if="recipeStore.refreshing && recipe" class="flex justify-end mb-2" aria-busy="true">
      <span class="loading loading-spinner loading-sm text-primary" :aria-label="$t('recipeSync.refreshing')" data-testid="recipe-refreshing"></span>
    </div>

    <div v-if="recipeStore.loading && !recipe" class="flex justify-center py-8">
      <span class="loading loading-spinner loading-lg"></span>
    </div>

    <div v-else-if="!recipe" class="py-8 text-center">
      <p class="mb-4">{{ $t('recipeDetail.loadFailed') }}</p>
      <button type="button" class="btn btn-primary btn-sm" data-testid="recipe-retry-button" @click="handleRetry">
        {{ $t('Retry') }}
      </button>
    </div>

    <div v-else-if="recipe" class="pb-8">
      <h1 class="text-2xl font-bold mb-4 break-words">{{ recipe.name }}</h1>

      <div
        v-if="recipe.categories?.length"
        class="flex flex-wrap gap-2 mb-4"
        data-testid="recipe-detail-categories"
      >
        <span
          v-for="category in recipe.categories"
          :key="category.id"
          class="badge badge-outline"
          :data-testid="`recipe-category-label-${category.id}`"
        >
          {{ category.name }}
        </span>
      </div>

      <p v-if="recipe.description" class="text-base-content/70 mb-4 break-words">{{ recipe.description }}</p>

      <a
        v-if="recipe.source_url"
        :href="recipe.source_url"
        target="_blank"
        rel="noopener noreferrer nofollow"
        class="link link-primary text-sm inline-block mb-4"
        data-testid="recipe-source-link"
      >
        {{ $t('recipeDetail.sourceLink') }}
      </a>

      <div v-if="recipe.portions" class="badge badge-primary mb-4">
        {{ recipe.portions }} {{ $t('portions') }}
      </div>

      <div v-if="serves" class="mb-4">
        <p data-testid="recipe-serves">
          {{ recipe.portions
            ? $t('whosIn.servesWithRecipe', { serves, portions: recipe.portions })
            : $t('whosIn.serves', { serves }) }}
        </p>
        <p class="text-sm text-base-content/60" data-testid="recipe-serves-hint">
          {{ recipe.portions ? $t('whosIn.recipeScaled', { serves }) : $t('whosIn.recipeNoPortions') }}
        </p>
      </div>

      <RecipeDietarySummary
        v-if="allergenTagsEnabled"
        :recipe="recipe"
        :profiles="familyStore.profiles"
        :profiles-error="familyStore.profilesError"
        :profiles-loaded="familyStore.profilesLoaded"
      />

      <!-- Ingredients -->
      <div v-if="recipe.ingredients?.length" class="mb-6">
        <h2 class="text-lg font-semibold mb-3">{{ $t('Ingredients') }}</h2>
        <div class="card bg-base-200">
          <div class="card-body p-4">
            <ul class="space-y-2">
              <li
                v-for="ingredient in recipe.ingredients"
                :key="ingredient.id"
                class="flex items-start gap-2 min-w-0"
              >
                <span class="w-2 h-2 rounded-full bg-primary flex-shrink-0 mt-2"></span>
                <span class="min-w-0 break-words">
                  <span>{{ ingredient.name }}</span>
                  <span
                    v-if="ingredient.quantity || ingredient.unit"
                    class="text-base-content/50 text-sm"
                  >
                    — {{ ingredient.quantity }}{{ ingredient.unit ? ` ${ingredient.unit}` : '' }}
                  </span>
                </span>
              </li>
            </ul>
          </div>
        </div>
        <button
          class="btn btn-outline btn-primary btn-sm mt-3 w-full sm:w-auto"
          data-testid="recipe-add-to-shopping-list-button"
          :disabled="!canAddToShoppingList"
          @click="handleOpenAddToShoppingListModal"
        >
          <fa icon="list" class="mr-1" />
          {{ $t('Add to Shopping List') }}
        </button>
        <p v-if="!canAddToShoppingList" class="text-sm text-base-content/60 mt-2" data-testid="recipe-shopping-list-premium-hint">
          {{ $t('recipeDetail.shoppingListPremium') }}
          <NuxtLink v-if="billing.isOwner" class="link link-primary ml-1" to="/plans">
            {{ $t('recipeDetail.shoppingListUpgrade') }}
          </NuxtLink>
        </p>
      </div>

      <!-- Instructions -->
      <div v-if="recipe.instructions" class="mb-6">
        <h2 class="text-lg font-semibold mb-3">{{ $t('Instructions') }}</h2>
        <div class="card bg-base-200">
          <div class="card-body p-4">
            <p class="whitespace-pre-wrap break-words">{{ recipe.instructions }}</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Add to shopping list modal -->
    <RecipeAddToShoppingListModal
      ref="addToShoppingListModalRef"
      :ingredients="listIngredients"
      :is-submitting="isAddingToShoppingList"
      @confirm="handleConfirmAddToShoppingList"
    />

    <!-- Delete confirmation modal -->
    <dialog id="delete_recipe_modal" class="modal">
      <div class="modal-box">
        <h3 class="font-bold text-lg">{{ $t('Delete Recipe') }}</h3>
        <p class="py-4">{{ $t('Are you sure you want to delete this recipe? It will also be removed from any meal diary entries.') }}</p>
        <div class="modal-action">
          <form method="dialog">
            <button class="btn btn-ghost mr-2">{{ $t('Cancel') }}</button>
          </form>
          <button class="btn btn-error" data-testid="recipe-confirm-delete-button" @click="handleDelete" :disabled="recipeStore.loading">
            <span v-if="recipeStore.loading" class="loading loading-spinner loading-sm"></span>
            <span v-else>{{ $t('Delete') }}</span>
          </button>
        </div>
      </div>
    </dialog>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  middleware: 'auth'
});

import { FEATURE_FLAGS, scaleQuantity } from '@meal-diary/shared';
import { useRecipeStore } from '~/stores/recipe';
import { useUserStore } from '~/stores/user';
import { useFamilyStore } from '~/stores/family';
import RecipeDietarySummary from '~/components/recipe/RecipeDietarySummary.vue';
import { useApi } from '~/composables/useApi';
import { useToast } from '~/composables/useToast';
import { extractEntitlementError } from '~/utils/httpError';
import { buildShoppingListItemsFromRecipe } from '~/utils/buildShoppingListItemsFromRecipe';
import type { RecipeIngredient } from '~/types/Recipe';

const route = useRoute();
const router = useRouter();
const recipeStore = useRecipeStore();
const userStore = useUserStore();
const { showError } = useToast();
const { track } = useAnalytics();
const { hasFeature, billing, refreshEntitlements } = useEntitlements();
const { openPaywall } = usePaywall();
const { t } = useI18n();
const familyStore = useFamilyStore();
const { enabled: allergenTagsEnabled } = useFeatureFlag(FEATURE_FLAGS.allergenTags);
const { enabled: whosInEnabled } = useFeatureFlag(FEATURE_FLAGS.whosIn);
const { enabled: mergeOnAddEnabled } = useFeatureFlag(FEATURE_FLAGS.mergeOnAdd);

// Clashes need every family profile
// ponytail: refetches on each visit so clashes see other members' edits; the last list stays usable meanwhile.
watch(
  [allergenTagsEnabled, () => userStore.user?.family_group_id],
  ([enabled, familyGroupId]) => {
    if (enabled && familyGroupId) void familyStore.fetchProfiles();
  },
  { immediate: true }
);

const addToShoppingListModalRef = ref<{ showModal: () => void; closeModal: () => void } | null>(null);
const isAddingToShoppingList = ref(false);

const recipe = computed(() => recipeStore.currentRecipe);

if (import.meta.client) {
  recipeStore.hydrateCurrentRecipe(parseInt(String(route.params.id)));
}
const canAddToShoppingList = hasFeature('recipe_to_shopping_list');

// Servings carried from the diary entry; display-only, never written back to the recipe.
const serves = computed(() => {
  const value = Number(route.query.serves);
  return whosInEnabled.value && Number.isFinite(value) && value > 0 && value <= 24 ? value : null;
});

const listIngredients = computed<RecipeIngredient[]>(() => {
  const ingredients = recipe.value?.ingredients ?? [];
  const portions = recipe.value?.portions;
  if (!serves.value || !portions) return ingredients;
  return ingredients.map((ingredient) =>
    ingredient.quantity == null
      ? ingredient
      : { ...ingredient, quantity: scaleQuantity(ingredient.quantity, serves.value as number, portions) }
  );
});

const getIngredientKey = (ingredient: RecipeIngredient, index: number): string => {
  return ingredient.id != null ? String(ingredient.id) : `index-${index}`;
};

const filterIngredientsBySelectedKeys = (
  ingredients: RecipeIngredient[],
  selectedKeys: string[]
): RecipeIngredient[] => {
  const selectedKeySet = new Set(selectedKeys);
  return ingredients.filter((ingredient, index) =>
    selectedKeySet.has(getIngredientKey(ingredient, index))
  );
};

const cameFromDiary = computed(() => route.query.from === 'diary');

const handleRetry = () => {
  void recipeStore.fetchRecipeById(parseInt(route.params.id));
};

const handleBack = () => {
  if (cameFromDiary.value) {
    router.push('/diary');
    return;
  }
  router.push('/recipes');
};

const handleEdit = () => {
  const fromQuery = cameFromDiary.value ? '?from=diary' : '';
  router.push(`/recipes/${route.params.id}/edit${fromQuery}`);
};

const handleShowDeleteConfirm = () => {
  const modal = document.getElementById('delete_recipe_modal');
  if (modal) modal.showModal();
};

const handleDelete = async () => {
  try {
    await recipeStore.deleteRecipe(parseInt(route.params.id));
    track('recipe_deleted');
    const modal = document.getElementById('delete_recipe_modal');
    if (modal) modal.close();
    router.push('/recipes');
  } catch (error) {
    console.error('Error deleting recipe:', error);
  }
};

const handleOpenAddToShoppingListModal = () => {
  if (!canAddToShoppingList.value) {
    openPaywall('recipe_to_shopping_list');
    return;
  }

  if (!recipe.value?.ingredients?.length || !userStore.user?.family_group_id) return;

  addToShoppingListModalRef.value?.showModal();
};

const handleConfirmAddToShoppingList = async (selectedKeys: string[]) => {
  if (!recipe.value?.ingredients?.length || !userStore.user?.family_group_id) return;

  const selectedIngredients = filterIngredientsBySelectedKeys(listIngredients.value, selectedKeys);
  if (!selectedIngredients.length) return;

  isAddingToShoppingList.value = true;

  try {
    const { api } = useApi();
    const familyGroupId = userStore.user.family_group_id;
    const items = buildShoppingListItemsFromRecipe(selectedIngredients);

    const merge = mergeOnAddEnabled.value;
    const result = await api<{ added_count: number; merged_count: number } | unknown[]>(
      `/api/shopping-list/${familyGroupId}/items/bulk`,
      {
        method: 'POST',
        silent: true,
        body: merge ? { items, merge } : { items },
      }
    );

    track('recipe_added_to_shopping_list', { item_count: items.length });
    addToShoppingListModalRef.value?.closeModal();
    const { showSuccess } = useToast();
    const merged = !Array.isArray(result) && result ? result.merged_count : 0;
    const added = !Array.isArray(result) && result ? result.added_count : items.length;
    if (merged > 0) {
      track('shopping_items_merged', { merged_count: merged });
    }
    showSuccess(
      merged === 0
        ? t('recipeDetail.addedToShoppingList', { count: added }, added)
        : added === 0
          ? t('recipeDetail.mergedIntoList', { merged })
          : t('recipeDetail.addedAndMerged', { added, merged })
    );
  } catch (error) {
    const entitlementError = extractEntitlementError(error);
    if (entitlementError?.feature === 'recipe_to_shopping_list') {
      openPaywall('recipe_to_shopping_list');
      return;
    }

    console.error('Error adding ingredients to shopping list:', error);
    showError(t('recipeDetail.addToShoppingListFailed'));
  } finally {
    isAddingToShoppingList.value = false;
  }
};

onMounted(async () => {
  if (!userStore.user?.family_group_id) {
    await userStore.fetchUser();
  }
  recipeStore.hydrateCurrentRecipe(parseInt(route.params.id));
  await refreshEntitlements();
  await recipeStore.fetchRecipeById(parseInt(route.params.id));
  track('recipe_viewed');
});
</script>
