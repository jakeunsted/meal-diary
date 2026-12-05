import {
  DIET_LABEL_KEYS,
  UK_ALLERGEN_LABEL_KEYS,
  findClashes,
  type FamilyProfile,
} from '@meal-diary/shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { Box } from '@/components/ui/box';
import { Heading } from '@/components/ui/heading';
import { Tag } from '@/components/ui/Tag';
import { Text } from '@/components/ui/text';
import type { Recipe } from '@/types/recipe';

interface RecipeDietarySummaryProps {
  recipe: Recipe;
  /** Undefined while loading. */
  profiles: FamilyProfile[] | undefined;
  profilesError: boolean;
  onReview: () => void;
}

function TagList({ labels, warning }: { labels: string[]; warning?: boolean }) {
  return (
    <View className="mb-3 flex-row flex-wrap gap-2">
      {labels.map((label) => (
        <Tag key={label} label={label} tone={warning ? 'warning' : 'outline'} />
      ))}
    </View>
  );
}

export function RecipeDietarySummary({
  recipe,
  profiles,
  profilesError,
  onReview,
}: RecipeDietarySummaryProps) {
  const { t } = useTranslation();
  const reviewed = !!recipe.dietary_reviewed_at;
  const allergens = recipe.allergens ?? [];
  const diets = recipe.diets ?? [];
  const allergenLabel = (key: string) =>
    t(`dietary.allergens.${UK_ALLERGEN_LABEL_KEYS[key as keyof typeof UK_ALLERGEN_LABEL_KEYS]}`);
  const dietLabel = (key: string) =>
    t(`dietary.diets.${DIET_LABEL_KEYS[key as keyof typeof DIET_LABEL_KEYS]}`);
  const clashes = useMemo(
    () => (profiles && !profilesError ? findClashes(recipe, profiles) : []),
    [recipe, profiles, profilesError]
  );
  const names = useMemo(
    () => new Map((profiles ?? []).map((profile) => [String(profile.id), profile.display_name])),
    [profiles]
  );
  const nameFor = (id: number | string) => names.get(String(id)) ?? '';

  return (
    <Box
      className="mb-6 rounded-xl border border-white/10 bg-surface p-4"
      testID="recipe-dietary-summary"
    >
      <Heading className="mb-3 text-lg text-ice" size="md">
        {t('recipeDietary.title')}
      </Heading>

      {reviewed ? (
        <>
          {allergens.length > 0 ? (
            <>
              <Text className="mb-2 text-sm font-semibold text-ice">
                {t('recipeDietary.allergensLabel')}
              </Text>
              <TagList labels={allergens.map(allergenLabel)} warning />
            </>
          ) : null}
          {diets.length > 0 ? (
            <>
              <Text className="mb-2 text-sm font-semibold text-ice">
                {t('recipeDietary.dietsLabel')}
              </Text>
              <TagList labels={diets.map(dietLabel)} />
            </>
          ) : null}
          {allergens.length === 0 && diets.length === 0 ? (
            <Text className="mb-3 text-sm text-ice/80">{t('recipeDietary.noneTagged')}</Text>
          ) : null}
        </>
      ) : (
        <View className="mb-3">
          <Text className="text-sm text-ice/80" testID="recipe-dietary-not-reviewed">
            {t('recipeDietary.notReviewed')}
          </Text>
          <Pressable
            accessibilityRole="button"
            className="min-h-[44px] justify-center self-start"
            onPress={onReview}
            testID="recipe-dietary-review"
          >
            <Text className="text-sm font-medium text-primary">{t('recipeDietary.review')}</Text>
          </Pressable>
        </View>
      )}

      <Text className="text-xs text-ice/70" testID="recipe-dietary-check-labels">
        {t('recipeDietary.checkLabels')}
      </Text>

      {profilesError ? (
        <Text className="mt-3 text-sm text-ice/80" testID="recipe-dietary-profiles-failed">
          {t('recipeDietary.profilesFailed')}
        </Text>
      ) : clashes.length > 0 ? (
        <View
          className="mt-3 rounded-lg border border-warning/40 bg-warning/15 px-4 py-3"
          accessibilityLiveRegion="polite"
          testID="recipe-clashes"
        >
          <Text className="mb-2 font-semibold text-ice">{t('recipeDietary.clashTitle')}</Text>
          {clashes.map((clash) => {
            const name = nameFor(clash.eaterId);
            return (
              <View key={clash.eaterId} className="mb-1" testID={`recipe-clash-${clash.eaterId}`}>
                {clash.allergens.length > 0 ? (
                  <Text className="text-sm text-ice">
                    {t('recipeDietary.clashAllergens', {
                      name,
                      list: clash.allergens.map(allergenLabel).join(', '),
                    })}
                  </Text>
                ) : null}
                {clash.diets.length > 0 ? (
                  <Text className="text-sm text-ice">
                    {t('recipeDietary.clashDiets', {
                      name,
                      list: clash.diets.map(dietLabel).join(', '),
                    })}
                  </Text>
                ) : null}
                {clash.dislikes.length > 0 ? (
                  <Text className="text-sm text-ice">
                    {t('recipeDietary.clashDislikes', { name, list: clash.dislikes.join(', ') })}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : reviewed && profiles ? (
        <Text className="mt-3 text-sm text-ice/80" testID="recipe-dietary-no-clashes">
          {t('recipeDietary.noClashes')}
        </Text>
      ) : null}
    </Box>
  );
}
