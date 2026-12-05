import FontAwesome from '@expo/vector-icons/FontAwesome';
import {
  FEATURE_FLAGS,
  countRecipesForCategoryTabs,
  isRecipeSafeForEveryone,
  recipeMatchesCategoryFilter,
  type RecipeCategoryFilter,
} from '@meal-diary/shared';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TourTarget } from '@/components/onboarding/TourTarget';
import { RecipeCard } from '@/components/recipe/RecipeCard';
import { RecipeSyncStatusBanner } from '@/components/recipe/RecipeSyncReview';
import { RecipeCategoryTabs } from '@/components/recipe/RecipeCategoryTabs';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { ScreenTitle } from '@/components/ui/ScreenTitle';
import { Text } from '@/components/ui/text';
import { openPlans } from '@/lib/billing/openPlans';
import { usePaywallStore } from '@/lib/entitlements/paywallStore';
import { useRecipeEntitlements } from '@/lib/entitlements/useRecipeEntitlements';
import { useFeatureFlag } from '@/lib/feature-flags/useFeatureFlag';
import { useFamilyProfiles } from '@/lib/queries/familyProfiles';
import { useCurrentUser, useEntitlements } from '@/lib/queries/profile';
import { useRecipeCategories } from '@/lib/queries/recipeCategories';
import { useFamilyRecipes } from '@/lib/queries/recipes';
import type { RecipeCategory } from '@/types/recipe';

const EMPTY_RECIPE_CATEGORIES: RecipeCategory[] = [];

export default function RecipesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userQuery = useCurrentUser();
  const familyGroupId = userQuery.data?.family_group_id;
  const entitlementsQuery = useEntitlements(familyGroupId);
  const recipesQuery = useFamilyRecipes(familyGroupId);
  const categoriesQuery = useRecipeCategories(familyGroupId);
  const openPaywall = usePaywallStore((state) => state.openPaywall);
  const recipeEntitlements = useRecipeEntitlements(entitlementsQuery.data);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<RecipeCategoryFilter>({ kind: 'all' });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const allergenTagsEnabled = useFeatureFlag(FEATURE_FLAGS.allergenTags);
  const profilesQuery = useFamilyProfiles(allergenTagsEnabled ? familyGroupId : undefined);
  const [safeOnly, setSafeOnly] = useState(false);
  const safeFilterDisabled = !profilesQuery.isSuccess;
  // Never filter (or show the toggle on) against profiles we couldn't load.
  const safeActive = allergenTagsEnabled && safeOnly && !safeFilterDisabled;
  const profiles = profilesQuery.data;
  // A failed profile load turns the filter off, so it can't silently come back on a later refetch.
  useEffect(() => {
    if (profilesQuery.isError) setSafeOnly(false);
  }, [profilesQuery.isError]);

  const allRecipes = recipesQuery.data ?? [];
  const visibleCategories = categoriesQuery.data ?? EMPTY_RECIPE_CATEGORIES;
  const categoryCounts = useMemo(
    () =>
      countRecipesForCategoryTabs(
        allRecipes.map((recipe) => ({ categories: recipe.categories ?? [] })),
        visibleCategories
      ),
    [allRecipes, visibleCategories]
  );
  // Kept apart from the search filter so keystrokes don't rerun the clash checks.
  const safeRecipeIds = useMemo(
    () =>
      safeActive && profiles
        ? new Set(allRecipes.filter((recipe) => isRecipeSafeForEveryone(recipe, profiles)).map((recipe) => recipe.id))
        : null,
    [allRecipes, safeActive, profiles]
  );
  const filteredRecipes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return allRecipes.filter((recipe) => {
      if (
        !recipeMatchesCategoryFilter(
          { categories: recipe.categories ?? [] },
          categoryFilter
        )
      ) {
        return false;
      }

      if (safeRecipeIds && !safeRecipeIds.has(recipe.id)) {
        return false;
      }

      if (!query) {
        return true;
      }

      return recipe.name.toLowerCase().includes(query);
    });
  }, [allRecipes, categoryFilter, searchQuery, safeRecipeIds]);
  const selectedCategoryName =
    categoryFilter.kind === 'category'
      ? (visibleCategories.find((category) => category.id === categoryFilter.categoryId)?.name ??
        '')
      : '';

  const hasRecipeData = allRecipes.length > 0;
  const showSkeleton = recipesQuery.isLoading && !hasRecipeData;

  const handleOpenPlans = () => {
    openPlans(router);
  };

  const handleCreateRecipe = () => {
    if (!recipeEntitlements.canCreateRecipe) {
      openPaywall('recipes');
      return;
    }

    router.push('/(tabs)/recipes/create' as Href);
  };

  const handleRecipePress = (recipeId: number) => {
    router.push(`/(tabs)/recipes/${recipeId}` as Href);
  };

  const handleManageCategories = () => {
    router.push('/(tabs)/recipes/categories' as Href);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        recipesQuery.refetch(),
        categoriesQuery.refetch(),
        entitlementsQuery.refetch(),
        allergenTagsEnabled && familyGroupId ? profilesQuery.refetch() : null,
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (!familyGroupId) {
        return;
      }

      void entitlementsQuery.refetch();
      void recipesQuery.refetch();
      void categoriesQuery.refetch();
    }, [
      familyGroupId,
      entitlementsQuery.refetch,
      recipesQuery.refetch,
      categoriesQuery.refetch,
    ])
  );

  useEffect(() => {
    if (!categoriesQuery.isSuccess || categoryFilter.kind !== 'category') {
      return;
    }

    const stillVisible = visibleCategories.some(
      (category) => category.id === categoryFilter.categoryId
    );
    if (!stillVisible) {
      setCategoryFilter({ kind: 'all' });
    }
  }, [categoriesQuery.isSuccess, categoryFilter, visibleCategories]);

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
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor="#6366F1"
          />
        }
        style={{ flex: 1 }}
      >
        <ScreenTitle>{t('recipeForm.title')}</ScreenTitle>
        {recipesQuery.isFetching && hasRecipeData ? (
          <Box className="mb-2 items-end" accessibilityLabel={t('recipeSync.refreshing')}>
            <ActivityIndicator size="small" color="#6366F1" testID="recipes-refreshing" />
          </Box>
        ) : null}
        <RecipeSyncStatusBanner />

        {recipeEntitlements.recipeUsageLabel ? (
          <Text
            className="mb-2 text-center text-sm text-ice/70"
            testID="recipes-usage-label"
          >
            {recipeEntitlements.recipeUsageLabel}
          </Text>
        ) : null}

        {recipesQuery.isError && !hasRecipeData ? (
          <Box className="mb-4 rounded-lg bg-red-500/15 px-4 py-3" testID="recipes-load-error">
            <Text className="text-sm text-red-400">{t('recipesPage.loadFailed')}</Text>
            <Button className="mt-3 self-start bg-primary" onPress={handleRefresh}>
              <ButtonText>{t('diary.retry')}</ButtonText>
            </Button>
          </Box>
        ) : null}

        {!recipeEntitlements.canCreateRecipe ? (
          <Box
            className="mb-4 rounded-lg border border-warning/40 bg-warning/15 px-4 py-3"
            testID="recipes-limit-alert"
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
        ) : null}

        <TourTarget id="recipes-content">
          <View className="mb-4 flex-row items-center gap-2">
            <View className="min-w-0 flex-1 flex-row items-center rounded-lg border border-white/10 bg-surface">
              <View className="pl-3">
                <FontAwesome name="search" size={14} color="rgba(241, 245, 249, 0.5)" />
              </View>
              <TextInput
                className="min-w-0 flex-1 py-3 pr-3 pl-2 text-base text-ice"
                placeholder={t('recipeForm.searchPlaceholder')}
                placeholderTextColor="rgba(241, 245, 249, 0.4)"
                value={searchQuery}
                onChangeText={setSearchQuery}
                testID="recipes-search-input"
              />
            </View>
            <Button
              size="sm"
              className={recipeEntitlements.canCreateRecipe ? 'bg-primary' : 'bg-primary/40'}
              disabled={!recipeEntitlements.canCreateRecipe}
              onPress={handleCreateRecipe}
              testID="recipes-new-button"
            >
              <ButtonText className="text-ice">{t('recipeForm.newRecipe')}</ButtonText>
            </Button>
          </View>

          {!showSkeleton ? (
            <>
              <Pressable
                accessibilityRole="button"
                className="mb-3 self-start py-1"
                onPress={handleManageCategories}
                testID="recipe-categories-manage"
              >
                <Text className="text-sm font-medium text-primary">
                  {t('recipes.categories.manage')}
                </Text>
              </Pressable>
              {allergenTagsEnabled ? (
                <Pressable
                  accessibilityRole="switch"
                  accessibilityLabel={t('recipeDietary.safeFilter')}
                  accessibilityHint={t('recipeDietary.safeFilterHint')}
                  accessibilityState={{ checked: safeActive, disabled: safeFilterDisabled }}
                  disabled={safeFilterDisabled}
                  onPress={() => setSafeOnly(!safeActive)}
                  // The whole row is the 44 dp touch target; the native switch alone is ~27 dp tall.
                  className={`mb-3 min-h-[44px] flex-row items-center gap-3 ${safeFilterDisabled ? 'opacity-60' : ''}`}
                  testID="recipes-safe-filter"
                >
                  <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
                    <Switch
                      value={safeActive}
                      disabled={safeFilterDisabled}
                      trackColor={{ false: 'rgba(241, 245, 249, 0.2)', true: '#6366F1' }}
                      thumbColor="#F1F5F9"
                    />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm font-medium text-ice">
                      {t('recipeDietary.safeFilter')}
                    </Text>
                    <Text className="text-xs text-ice/60">
                      {profilesQuery.isError
                        ? t('recipeDietary.profilesFailed')
                        : t('recipeDietary.safeFilterHint')}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
              <RecipeCategoryTabs
                categories={visibleCategories}
                selected={categoryFilter}
                counts={categoryCounts}
                onChange={setCategoryFilter}
              />
            </>
          ) : null}

          {showSkeleton ? (
            <Box className="items-center py-8">
              <ActivityIndicator size="large" color="#6366F1" />
            </Box>
          ) : categoryFilter.kind === 'all' && allRecipes.length === 0 ? (
            <Box className="items-center py-12">
              <FontAwesome name="book" size={48} color="rgba(241, 245, 249, 0.3)" />
              <Text className="mt-4 text-lg font-medium text-ice">
                {t('recipeForm.emptyTitle')}
              </Text>
              <Text className="mt-2 text-center text-ice/60">
                {t('recipeForm.emptyDescription')}
              </Text>
              <Button
                className={`mt-4 ${recipeEntitlements.canCreateRecipe ? 'bg-primary' : 'bg-primary/40'}`}
                disabled={!recipeEntitlements.canCreateRecipe}
                onPress={handleCreateRecipe}
              >
                <FontAwesome name="plus" size={14} color="#F1F5F9" />
                <ButtonText className="ml-2 text-ice">{t('recipeForm.newRecipe')}</ButtonText>
              </Button>
            </Box>
          ) : categoryFilter.kind === 'category' &&
            (categoryCounts.byId[categoryFilter.categoryId] ?? 0) === 0 ? (
            <Box className="items-center py-12">
              <Text className="text-center text-lg font-medium text-ice">
                {t('recipes.categories.emptyCategory', { name: selectedCategoryName })}
              </Text>
            </Box>
          ) : categoryFilter.kind === 'uncategorized' && categoryCounts.uncategorized === 0 ? (
            <Box className="items-center py-12">
              <Text className="text-center text-lg font-medium text-ice">
                {t('recipes.categories.emptyUncategorized')}
              </Text>
            </Box>
          ) : safeActive && filteredRecipes.length === 0 && !searchQuery.trim() ? (
            <Box className="items-center py-12" testID="recipes-safe-empty">
              <Text className="text-center text-lg font-medium text-ice">
                {t('recipeDietary.safeFilterEmpty')}
              </Text>
            </Box>
          ) : filteredRecipes.length === 0 ? (
            <Box className="items-center py-12">
              <Text className="text-lg font-medium text-ice">
                {t('recipeForm.noResultsTitle')}
              </Text>
              <Text className="mt-2 text-ice/60">{t('recipeForm.noResultsDescription')}</Text>
            </Box>
          ) : (
            <View className="gap-3">
              {filteredRecipes.map((recipe) => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  onPress={() => handleRecipePress(recipe.id)}
                />
              ))}
            </View>
          )}
        </TourTarget>
      </KeyboardAwareScrollView>
    </Box>
  );
}
