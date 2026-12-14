import FontAwesome from '@expo/vector-icons/FontAwesome';
import { FEATURE_FLAGS, scaleQuantity } from '@meal-diary/shared';
import { useLocalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddRecipeToShoppingListModal } from '@/components/recipe/AddRecipeToShoppingListModal';
import { RecipeDietarySummary } from '@/components/recipe/RecipeDietarySummary';
import { RecipeSyncStatusBanner } from '@/components/recipe/RecipeSyncReview';
import { DeleteRecipeModal } from '@/components/recipe/DeleteRecipeModal';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { ScreenTitle } from '@/components/ui/ScreenTitle';
import { Text } from '@/components/ui/text';
import { captureEvent } from '@/lib/analytics/posthog';
import { openPlans } from '@/lib/billing/openPlans';
import { isNetworkError } from '@/lib/auth/httpError';
import { getEntitlementFeatureFromError } from '@/lib/entitlements/entitlementErrors';
import { usePaywallStore } from '@/lib/entitlements/paywallStore';
import { useRecipeEntitlements } from '@/lib/entitlements/useRecipeEntitlements';
import { useFeatureFlag } from '@/lib/feature-flags/useFeatureFlag';
import { useFamilyProfiles } from '@/lib/queries/familyProfiles';
import { buildShoppingListItemsFromRecipe, formatIngredientDisplayLine } from '@/lib/recipe/buildShoppingListItemsFromRecipe';
import { useCurrentUser, useEntitlements } from '@/lib/queries/profile';
import { useDeleteRecipe, useRecipe } from '@/lib/queries/recipes';
import {
  previewShoppingListAdd,
  shoppingListKeys,
  useBulkAddShoppingListItems,
} from '@/lib/queries/shoppingList';
import { isShoppingListOfflineQueuedError } from '@/lib/shopping-list/shoppingListOfflineError';
import type { RecipeIngredient } from '@/types/recipe';

function getIngredientKey(ingredient: RecipeIngredient, index: number): string {
  return ingredient.id != null ? String(ingredient.id) : `index-${index}`;
}

function filterIngredientsBySelectedKeys(
  ingredients: RecipeIngredient[],
  selectedKeys: string[]
): RecipeIngredient[] {
  const selectedKeySet = new Set(selectedKeys);
  return ingredients.filter((ingredient, index) =>
    selectedKeySet.has(getIngredientKey(ingredient, index))
  );
}

export default function RecipeDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { id, serves: servesParam } = useLocalSearchParams<{ id: string; serves?: string }>();
  const recipeId = id ? Number.parseInt(id, 10) : undefined;
  const parsedRecipeId = Number.isFinite(recipeId) ? recipeId : undefined;
  const userQuery = useCurrentUser();
  const familyGroupId = userQuery.data?.family_group_id;
  const entitlementsQuery = useEntitlements(familyGroupId);
  const recipeEntitlements = useRecipeEntitlements(entitlementsQuery.data);
  const recipeQuery = useRecipe(parsedRecipeId);
  const allergenTagsEnabled = useFeatureFlag(FEATURE_FLAGS.allergenTags);
  const whosInEnabled = useFeatureFlag(FEATURE_FLAGS.whosIn);
  const mergeOnAddEnabled = useFeatureFlag(FEATURE_FLAGS.mergeOnAdd);
  const queryClient = useQueryClient();
  const profilesQuery = useFamilyProfiles(allergenTagsEnabled ? familyGroupId : undefined);
  const deleteRecipeMutation = useDeleteRecipe();
  const bulkAddShoppingListItemsMutation = useBulkAddShoppingListItems();
  const openPaywall = usePaywallStore((state) => state.openPaywall);
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [isAddToShoppingListModalVisible, setIsAddToShoppingListModalVisible] = useState(false);
  const [addToShoppingListMessage, setAddToShoppingListMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const recipe = recipeQuery.data;
  const isLoading = recipeQuery.isLoading && !recipe;
  const servesValue = Number(servesParam);
  const serves =
    whosInEnabled && Number.isFinite(servesValue) && servesValue > 0 && servesValue <= 24
      ? servesValue
      : null;
  // Display-only scaling for the add-to-list modal; the recipe itself is never changed.
  const listIngredients = useMemo(() => {
    const ingredients = recipe?.ingredients ?? [];
    const portions = recipe?.portions;
    if (!serves || !portions) {
      return ingredients;
    }
    return ingredients.map((ingredient) =>
      ingredient.quantity == null
        ? ingredient
        : { ...ingredient, quantity: scaleQuantity(ingredient.quantity, serves, portions) }
    );
  }, [recipe?.ingredients, recipe?.portions, serves]);

  useEffect(() => {
    if (!parsedRecipeId || recipe?.id == null) {
      return;
    }
    captureEvent('recipe_viewed');
  }, [parsedRecipeId, recipe?.id]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        recipeQuery.refetch(),
        entitlementsQuery.refetch(),
        allergenTagsEnabled && familyGroupId ? profilesQuery.refetch() : null,
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleEdit = () => {
    if (!parsedRecipeId) {
      return;
    }
    router.push(`${pathname}/edit` as Href);
  };

  const handleOpenPlans = () => {
    openPlans(router);
  };

  const handleOpenAddToShoppingListModal = () => {
    if (!recipe?.ingredients?.length || !familyGroupId) {
      return;
    }

    if (!recipeEntitlements.canAddToShoppingList) {
      openPaywall('recipe_to_shopping_list');
      return;
    }

    setAddToShoppingListMessage(null);
    setIsAddToShoppingListModalVisible(true);
  };

  const handleConfirmAddToShoppingList = async (selectedKeys: string[]) => {
    if (!recipe?.ingredients?.length || !familyGroupId) {
      return;
    }

    const selectedIngredients = filterIngredientsBySelectedKeys(listIngredients, selectedKeys);
    if (!selectedIngredients.length) {
      return;
    }

    setAddToShoppingListMessage(null);

    const items = buildShoppingListItemsFromRecipe(selectedIngredients);
    const merge = mergeOnAddEnabled;
    const addedMessage = (added: number, merged: number) => ({
      isError: false,
      text: merged === 0
        ? t('recipeDetail.addedToShoppingList', { count: added })
        : added === 0
          ? t('recipeDetail.mergedIntoList', { merged })
          : t('recipeDetail.addedAndMerged', { added, merged }),
    });
    // Offline the server never answers, so the toast uses the same plan the optimistic list used.
    const preview = merge
      ? previewShoppingListAdd(queryClient.getQueryData(shoppingListKeys.family(familyGroupId)), items)
      : null;

    try {
      const result = await bulkAddShoppingListItemsMutation.mutateAsync({ familyGroupId, items, merge });
      captureEvent('recipe_added_to_shopping_list', { item_count: items.length });
      setIsAddToShoppingListModalVisible(false);
      if (result.mergedCount > 0) {
        captureEvent('shopping_items_merged', { merged_count: result.mergedCount });
      }
      setAddToShoppingListMessage(addedMessage(result.addedCount, result.mergedCount));
    } catch (error) {
      if (isShoppingListOfflineQueuedError(error) || isNetworkError(error)) {
        captureEvent('recipe_added_to_shopping_list', { item_count: items.length });
        if (preview && preview.mergedCount > 0) {
          captureEvent('shopping_items_merged', { merged_count: preview.mergedCount });
        }
        setIsAddToShoppingListModalVisible(false);
        setAddToShoppingListMessage(
          addedMessage(preview?.creates.length ?? items.length, preview?.mergedCount ?? 0)
        );
        return;
      }

      const entitlementFeature = getEntitlementFeatureFromError(error);
      if (entitlementFeature) {
        openPaywall(entitlementFeature);
        return;
      }

      setAddToShoppingListMessage({ text: t('recipeDetail.addToShoppingListFailed'), isError: true });
    }
  };

  const handleDelete = async () => {
    if (!parsedRecipeId || !familyGroupId) {
      return;
    }

    try {
      await deleteRecipeMutation.mutateAsync({
        recipeId: parsedRecipeId,
        familyGroupId,
      });
      captureEvent('recipe_deleted');
      setIsDeleteModalVisible(false);
      if (pathname.startsWith('/diary')) {
        router.dismissAll();
        return;
      }
      router.replace('/(tabs)/recipes' as Href);
    } catch {
      setIsDeleteModalVisible(false);
      setDeleteError(t('recipeForm.deleteFailed'));
    }
  };

  return (
    <Box className="flex-1 bg-base px-4">
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 pb-8"
        contentContainerStyle={{ paddingTop: insets.top + 24 }}
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              void handleRefresh();
            }}
            tintColor="#6366F1"
          />
        }
      >
        <View className="mb-4 flex-row items-center justify-between gap-2">
          <Pressable
            accessibilityRole="button"
            className="flex-row items-center gap-2 py-2"
            onPress={() => router.back()}
          >
            <FontAwesome name="chevron-left" size={14} color="#F1F5F9" />
            <Text className="text-ice">{t('common.back')}</Text>
          </Pressable>

          {recipe ? (
            <View className="flex-row gap-2">
              <Button
                size="sm"
                variant="outline"
                onPress={handleEdit}
                testID="recipe-edit-button"
                accessibilityLabel={t('recipeForm.editRecipe')}
              >
                <FontAwesome name="pencil" size={12} color="#F1F5F9" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-red-400"
                onPress={() => setIsDeleteModalVisible(true)}
                testID="recipe-delete-button"
                accessibilityLabel={t('recipeForm.deleteRecipe')}
              >
                <FontAwesome name="trash" size={12} color="#F87171" />
              </Button>
            </View>
          ) : null}
        </View>

        {recipeQuery.isFetching && recipe ? (
          <Box className="mb-2 items-end" accessibilityLabel={t('recipeSync.refreshing')}>
            <ActivityIndicator size="small" color="#6366F1" testID="recipe-refreshing" />
          </Box>
        ) : null}
        <RecipeSyncStatusBanner />

        {isLoading ? (
          <Box className="items-center py-8">
            <ActivityIndicator size="large" color="#6366F1" />
          </Box>
        ) : !recipe ? (
          <Box className="items-center py-8">
            <Text className="text-ice/70">
              {recipeQuery.isError ? t('recipeDetail.loadFailed') : t('recipeDetail.notFound')}
            </Text>
            {recipeQuery.isError ? (
              <Button className="mt-4 bg-primary" onPress={() => void recipeQuery.refetch()}>
                <ButtonText>{t('diary.retry')}</ButtonText>
              </Button>
            ) : null}
          </Box>
        ) : (
          <>
            {deleteError ? (
              <Box className="mb-4 rounded-lg bg-red-500/15 px-4 py-3" testID="recipe-delete-error">
                <Text className="text-sm text-red-400">{deleteError}</Text>
              </Box>
            ) : null}
            <ScreenTitle align="left">{recipe.name}</ScreenTitle>

            {recipe.categories && recipe.categories.length > 0 ? (
              <View className="mb-4 flex-row flex-wrap gap-2" testID="recipe-assigned-categories">
                {recipe.categories.map((category) => (
                  <View
                    key={category.id}
                    className="rounded-full bg-ice/10 px-3 py-1"
                    testID={`recipe-assigned-category-${category.id}`}
                  >
                    <Text className="text-sm text-ice">{category.name}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {recipe.description ? (
              <Text className="mb-4 text-ice/70">{recipe.description}</Text>
            ) : null}

            {recipe.source_url ? (
              <Pressable
                accessibilityRole="link"
                className="mb-4 self-start"
                onPress={() => void Linking.openURL(recipe.source_url!)}
                testID="recipe-source-link"
              >
                <Text className="text-sm text-primary underline">{t('recipeDetail.sourceLink')}</Text>
              </Pressable>
            ) : null}

            {recipe.portions ? (
              <View className="mb-4 self-start rounded-full bg-primary px-3 py-1">
                <Text className="text-sm text-ice">
                  {recipe.portions} {t('recipeForm.portionsLabel')}
                </Text>
              </View>
            ) : null}

            {serves ? (
              <View className="mb-4 gap-1">
                <Text className="text-sm text-ice" testID="recipe-serves">
                  {recipe.portions
                    ? t('whosIn.servesWithRecipe', { serves, portions: recipe.portions })
                    : t('whosIn.serves', { serves })}
                </Text>
                <Text className="text-xs text-ice/70">
                  {recipe.portions
                    ? t('whosIn.recipeScaled', { serves })
                    : t('whosIn.recipeNoPortions')}
                </Text>
              </View>
            ) : null}

            {allergenTagsEnabled ? (
              <RecipeDietarySummary
                recipe={recipe}
                profiles={profilesQuery.data}
                profilesError={profilesQuery.isError}
                onReview={handleEdit}
              />
            ) : null}

            {recipe.ingredients && recipe.ingredients.length > 0 ? (
              <Box className="mb-6">
                <Heading className="mb-3 text-lg text-ice" size="md">
                  {t('recipeForm.ingredients')}
                </Heading>
                <Box className="rounded-xl border border-white/10 bg-surface p-4">
                  <View className="gap-3">
                    {recipe.ingredients.map((ingredient, index) => (
                      <View
                        key={ingredient.id ?? `${ingredient.name}-${index}`}
                        className="flex-row items-start gap-2"
                      >
                        <View className="mt-2 h-2 w-2 rounded-full bg-primary" />
                        <Text className="flex-1 text-ice">
                          {formatIngredientDisplayLine(ingredient)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </Box>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 w-full border-primary"
                  onPress={handleOpenAddToShoppingListModal}
                  disabled={bulkAddShoppingListItemsMutation.isPending}
                  testID="recipe-add-to-shopping-list-button"
                >
                  {bulkAddShoppingListItemsMutation.isPending ? (
                    <ActivityIndicator size="small" color="#6366F1" />
                  ) : (
                    <FontAwesome name="list" size={12} color="#6366F1" />
                  )}
                  <ButtonText className="ml-2 text-primary">
                    {t('recipeDetail.addToShoppingList')}
                  </ButtonText>
                </Button>
                {!recipeEntitlements.canAddToShoppingList ? (
                  <Text
                    className="mt-2 text-sm text-ice/60"
                    testID="recipe-shopping-list-premium-hint"
                  >
                    {t('recipeDetail.shoppingListPremium')}
                    {recipeEntitlements.billing?.isOwner ? (
                      <Text className="text-primary" onPress={handleOpenPlans}>
                        {' '}
                        {t('recipeDetail.shoppingListUpgrade')}
                      </Text>
                    ) : null}
                  </Text>
                ) : null}
                {addToShoppingListMessage ? (
                  <Text
                    className={`mt-2 text-sm ${
                      addToShoppingListMessage.isError ? 'text-red-400' : 'text-green-400'
                    }`}
                  >
                    {addToShoppingListMessage.text}
                  </Text>
                ) : null}
              </Box>
            ) : null}

            {recipe.instructions ? (
              <Box className="mb-6">
                <Heading className="mb-3 text-lg text-ice" size="md">
                  {t('recipeForm.instructions')}
                </Heading>
                <Box className="rounded-xl border border-white/10 bg-surface p-4">
                  <Text className="text-ice leading-6">{recipe.instructions}</Text>
                </Box>
              </Box>
            ) : null}
          </>
        )}
      </ScrollView>

      <AddRecipeToShoppingListModal
        visible={isAddToShoppingListModalVisible}
        ingredients={listIngredients}
        isSubmitting={bulkAddShoppingListItemsMutation.isPending}
        onClose={() => setIsAddToShoppingListModalVisible(false)}
        onConfirm={(selectedKeys) => void handleConfirmAddToShoppingList(selectedKeys)}
      />

      <DeleteRecipeModal
        visible={isDeleteModalVisible}
        isDeleting={deleteRecipeMutation.isPending}
        onClose={() => setIsDeleteModalVisible(false)}
        onConfirm={() => void handleDelete()}
      />
    </Box>
  );
}
