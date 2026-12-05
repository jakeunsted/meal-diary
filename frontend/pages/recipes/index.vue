<template>
  <div class="max-w-4xl mx-auto px-4">
    <h1 class="text-2xl font-bold text-center m-4">{{ $t('Recipe Book') }}</h1>

    <div
      v-if="recipeUsageLabel"
      class="text-sm text-center text-base-content/70 mb-2"
      data-testid="recipes-usage-label"
    >
      {{ recipeUsageLabel }}
    </div>

    <div
      v-if="!canCreateRecipe"
      class="alert alert-warning mb-4"
      role="alert"
      data-testid="recipes-limit-alert"
    >
      <div class="flex flex-col gap-2 w-full">
        <span>{{ $t('recipesPage.limitReached') }}</span>
        <span class="text-sm">{{ recipeLimitHelperText }}</span>
        <NuxtLink
          v-if="billing.isOwner"
          class="btn btn-primary btn-sm w-fit"
          to="/plans"
        >
          {{ $t('recipesPage.upgradeLink') }}
        </NuxtLink>
      </div>
    </div>

    <div class="flex gap-2 mb-4">
      <div class="relative flex-1">
        <fa icon="magnifying-glass" class="absolute left-3 top-1/2 -translate-y-1/2 text-base-content/50" />
        <input
          type="text"
          class="input input-bordered w-full pl-10"
          data-testid="recipes-search-input"
          :placeholder="$t('Search recipes...')"
          v-model="searchQuery"
          @input="handleSearch"
        />
      </div>
      <button
        type="button"
        class="btn btn-ghost"
        data-testid="recipe-categories-manage"
        @click="handleOpenCategoryManager"
      >
        {{ $t('recipesPage.categories.manage') }}
      </button>
      <button
        class="btn btn-primary"
        data-testid="recipes-new-button"
        :disabled="!canCreateRecipe"
        @click="handleCreateRecipe"
      >
        <fa icon="plus" />
        <span class="hidden sm:inline">{{ $t('New Recipe') }}</span>
      </button>
    </div>

    <RecipeSyncReviewHost />

    <div v-if="isLoadingBook && recipes.length === 0" class="flex justify-center py-8">
      <span class="loading loading-spinner loading-lg"></span>
    </div>

    <template v-else>
      <div v-if="isLoadingBook" class="flex justify-end mb-2" aria-busy="true">
        <span class="loading loading-spinner loading-sm text-primary" data-testid="recipes-refreshing"></span>
      </div>

      <div v-if="allergenTagsEnabled" class="mb-3">
        <label class="label cursor-pointer justify-start gap-3 whitespace-normal">
          <input
            :checked="safeActive"
            type="checkbox"
            class="toggle toggle-primary"
            data-testid="recipes-safe-filter"
            :disabled="!familyStore.profilesLoaded"
            @change="safeOnly = $event.target.checked"
            aria-describedby="recipes-safe-filter-hint"
          />
          <span :class="!familyStore.profilesLoaded ? 'text-base-content/50' : 'text-base-content'">
            {{ $t('recipeDietary.safeFilter') }}
          </span>
        </label>
        <p id="recipes-safe-filter-hint" class="text-xs text-base-content/70">
          {{ $t('recipeDietary.safeFilterHint') }}
        </p>
        <p v-if="familyStore.profilesError" class="text-sm text-base-content/70" data-testid="recipes-safe-filter-failed">
          {{ $t('recipeDietary.profilesFailed') }}
        </p>
      </div>

      <RecipeCategoryTabs
        v-model="selectedFilter"
        :categories="recipeStore.categories"
        :counts="categoryCounts"
      />

      <div v-if="showLibraryEmpty" class="text-center py-12">
        <fa icon="book-open" class="text-5xl text-base-content/30 mb-4" />
        <p class="text-lg font-medium">{{ $t('No recipes yet') }}</p>
        <p class="text-base-content/60 mb-4">{{ $t('Create your first recipe to get started!') }}</p>
        <button class="btn btn-primary" :disabled="!canCreateRecipe" @click="handleCreateRecipe">
          <fa icon="plus" class="mr-1" />
          {{ $t('New Recipe') }}
        </button>
      </div>

      <div v-else-if="emptyCategoryMessage" class="text-center py-12">
        <p class="text-lg font-medium">{{ emptyCategoryMessage }}</p>
      </div>

      <div v-else-if="safeActive && recipes.length === 0 && !searchQuery.trim()" class="text-center py-12" data-testid="recipes-safe-empty">
        <p class="text-lg font-medium">{{ $t('recipeDietary.safeFilterEmpty') }}</p>
      </div>

      <div v-else-if="recipes.length === 0" class="text-center py-12">
        <p class="text-lg font-medium">{{ $t('No recipes found') }}</p>
        <p class="text-base-content/60">{{ $t('Try a different search term') }}</p>
      </div>

      <div v-else class="grid gap-3">
        <RecipeCard
          v-for="recipe in recipes"
          :key="recipe.id"
          :recipe="recipe"
          @click="navigateTo(`/recipes/${recipe.id}`)"
        />
      </div>
    </template>

    <dialog
      ref="categoryManagerDialog"
      class="modal"
      data-testid="recipe-category-manager"
      @close="handleCategoryManagerDialogClose"
    >
      <RecipeCategoryManager v-if="isCategoryManagerOpen" @close="handleCloseCategoryManager" />
      <form method="dialog" class="modal-backdrop">
        <button type="submit">{{ $t('Close') }}</button>
      </form>
    </dialog>
  </div>
</template>

<script setup>
definePageMeta({
  middleware: 'auth'
});

import {
  FEATURE_FLAGS,
  countRecipesForCategoryTabs,
  isRecipeSafeForEveryone,
  recipeMatchesCategoryFilter,
} from '@meal-diary/shared';
import { useRecipeStore } from '~/stores/recipe';
import { useUserStore } from '~/stores/user';
import { useFamilyStore } from '~/stores/family';
import RecipeCard from '~/components/recipe/RecipeCard.vue';
import RecipeCategoryManager from '~/components/recipe/RecipeCategoryManager.vue';
import RecipeCategoryTabs from '~/components/recipe/RecipeCategoryTabs.vue';
import RecipeSyncReviewHost from '~/components/recipe/RecipeSyncReviewHost.vue';

const recipeStore = useRecipeStore();
const userStore = useUserStore();
const router = useRouter();
const { t } = useI18n();
const {
  hasFeature,
  entitlements,
  billing,
  refreshEntitlements,
} = useEntitlements();
const { openPaywall } = usePaywall();

const searchQuery = ref('');
const isLoadingBook = ref(true);
const isCategoryManagerOpen = ref(false);
const categoryManagerDialog = ref(null);
const selectedFilter = ref({ kind: 'all' });
const canCreateRecipe = hasFeature('recipes');
const familyStore = useFamilyStore();
const { enabled: allergenTagsEnabled } = useFeatureFlag(FEATURE_FLAGS.allergenTags);
// Page state only; never persisted
const safeOnly = ref(false);
// Never filter against a missing family: off until profiles have loaded
const safeActive = computed(() => allergenTagsEnabled.value && safeOnly.value && familyStore.profilesLoaded);
// A failed profile load turns the filter off, so it can't silently come back on a later reload
watch(() => familyStore.profilesError, (failed) => {
  if (failed) safeOnly.value = false;
});
// Kept apart from `recipes` so search keystrokes don't rerun the clash checks
const safeRecipeIds = computed(() =>
  safeActive.value
    ? new Set(recipeStore.recipes.filter((recipe) => isRecipeSafeForEveryone(recipe, familyStore.profiles)).map((recipe) => recipe.id))
    : null
);

// ponytail: refetches on each visit so clashes see other members' edits; the last list stays usable meanwhile.
watch(
  [allergenTagsEnabled, () => userStore.user?.family_group_id],
  ([enabled, familyGroupId]) => {
    if (enabled && familyGroupId) void familyStore.fetchProfiles();
  },
  { immediate: true }
);

const recipeUsageLabel = computed(() => {
  const usage = entitlements.value?.usage.recipeCount ?? 0;
  const maxRecipes = entitlements.value?.limits.maxRecipes;

  if (maxRecipes === undefined) {
    return null;
  }

  if (!Number.isFinite(maxRecipes)) {
    return t('recipesPage.usageUnlimited', { count: usage });
  }

  return t('recipesPage.usageLabel', { count: usage, max: maxRecipes });
});

const recipeLimitHelperText = computed(() => {
  if (billing.value.isOwner) {
    return t('recipesPage.upgradeLink');
  }

  if (billing.value.ownerDisplayName) {
    return t('recipesPage.askOwnerToUpgrade', { name: billing.value.ownerDisplayName });
  }

  return t('recipesPage.askOwnerToUpgradeGeneric');
});

const handleCreateRecipe = () => {
  if (!canCreateRecipe.value) {
    openPaywall('recipes');
    return;
  }

  router.push('/recipes/create');
};

const categoryCounts = computed(() =>
  countRecipesForCategoryTabs(
    recipeStore.recipes.map((recipe) => ({ categories: recipe.categories ?? [] })),
    recipeStore.categories
  )
);

const selectedCategory = computed(() => {
  if (selectedFilter.value.kind !== 'category') {
    return null;
  }
  return recipeStore.categories.find((category) => category.id === selectedFilter.value.categoryId) ?? null;
});

const showLibraryEmpty = computed(() =>
  recipeStore.recipes.length === 0 && selectedFilter.value.kind === 'all'
);

const emptyCategoryMessage = computed(() => {
  if (selectedFilter.value.kind === 'category' && selectedCategory.value) {
    const count = categoryCounts.value.byId[selectedCategory.value.id] ?? 0;
    if (count === 0) {
      return t('recipesPage.categories.emptyCategory', { name: selectedCategory.value.name });
    }
  }
  if (selectedFilter.value.kind === 'uncategorized' && categoryCounts.value.uncategorized === 0) {
    return t('recipesPage.categories.emptyUncategorized');
  }
  return '';
});

const recipes = computed(() => {
  const query = searchQuery.value.toLowerCase();
  return recipeStore.recipes.filter((recipe) => {
    const matchesName = !query || recipe.name.toLowerCase().includes(query);
    const matchesCategory = recipeMatchesCategoryFilter(
      { categories: recipe.categories ?? [] },
      selectedFilter.value
    );
    const matchesSafe = !safeRecipeIds.value || safeRecipeIds.value.has(recipe.id);
    return matchesName && matchesCategory && matchesSafe;
  });
});

watch(
  () => recipeStore.categories.map((category) => category.id).join(','),
  () => {
    if (selectedFilter.value.kind !== 'category') {
      return;
    }
    const stillVisible = recipeStore.categories.some(
      (category) => category.id === selectedFilter.value.categoryId
    );
    if (!stillVisible) {
      selectedFilter.value = { kind: 'all' };
    }
  }
);

const handleOpenCategoryManager = async () => {
  isCategoryManagerOpen.value = true;
  await nextTick();
  categoryManagerDialog.value?.showModal();
};

const handleCloseCategoryManager = () => {
  categoryManagerDialog.value?.close();
  isCategoryManagerOpen.value = false;
};

const handleCategoryManagerDialogClose = () => {
  isCategoryManagerOpen.value = false;
};

const handleSearch = () => {
  recipeStore.setSearchQuery(searchQuery.value);
};

const navigateTo = (path) => {
  router.push(path);
};

onMounted(async () => {
  try {
    if (!userStore.user?.family_group_id) {
      await userStore.fetchUser();
    }
    recipeStore.hydrateFromStorage();
    await refreshEntitlements();
    await Promise.all([
      recipeStore.fetchRecipes(),
      recipeStore.fetchCategories(),
    ]);
  } catch (error) {
    console.error('Error loading recipes:', error);
  } finally {
    isLoadingBook.value = false;
  }
});
</script>
