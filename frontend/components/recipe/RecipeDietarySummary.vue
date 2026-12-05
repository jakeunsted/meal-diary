<template>
  <div class="card bg-base-200 mb-6" data-testid="recipe-dietary-summary">
    <div class="card-body p-4 gap-3">
      <h2 class="text-lg font-semibold">{{ $t('recipeDietary.title') }}</h2>

      <div v-if="!isReviewed" class="flex flex-wrap items-center gap-2">
        <p data-testid="recipe-dietary-not-reviewed">{{ $t('recipeDietary.notReviewed') }}</p>
        <NuxtLink
          :to="editPath"
          class="btn btn-link btn-sm px-0"
          data-testid="recipe-dietary-review-link"
        >
          {{ $t('recipeDietary.review') }}
        </NuxtLink>
      </div>

      <p v-else-if="!allergens.length && !diets.length" data-testid="recipe-dietary-none">
        {{ $t('recipeDietary.noneTagged') }}
      </p>

      <template v-else>
        <div v-if="allergens.length">
          <p class="text-sm font-medium mb-1">{{ $t('recipeDietary.allergensLabel') }}</p>
          <div class="flex flex-wrap gap-2" data-testid="recipe-dietary-allergens">
            <span v-for="allergen in allergens" :key="allergen" class="badge badge-warning">
              {{ allergenLabel(allergen) }}
            </span>
          </div>
        </div>
        <div v-if="diets.length">
          <p class="text-sm font-medium mb-1">{{ $t('recipeDietary.dietsLabel') }}</p>
          <div class="flex flex-wrap gap-2" data-testid="recipe-dietary-diets">
            <span v-for="diet in diets" :key="diet" class="badge badge-outline">
              {{ dietLabel(diet) }}
            </span>
          </div>
        </div>
      </template>

      <p v-if="profilesError" class="text-sm" data-testid="recipe-dietary-profiles-failed">
        {{ $t('recipeDietary.profilesFailed') }}
      </p>

      <div
        v-else-if="clashRows.length"
        class="alert alert-warning items-start"
        role="status"
        data-testid="recipe-dietary-clashes"
      >
        <div>
          <p class="font-semibold">{{ $t('recipeDietary.clashTitle') }}</p>
          <ul class="mt-1 space-y-1">
            <li v-for="row in clashRows" :key="row.id" :data-testid="`recipe-clash-${row.id}`">
              <p v-for="line in row.lines" :key="line" class="break-words">{{ line }}</p>
            </li>
          </ul>
        </div>
      </div>

      <p v-else-if="isReviewed && profilesLoaded" class="text-sm" data-testid="recipe-dietary-no-clashes">
        {{ $t('recipeDietary.noClashes') }}
      </p>

      <p class="text-sm text-base-content/70" data-testid="recipe-dietary-check-labels">
        {{ $t('recipeDietary.checkLabels') }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  DIET_LABEL_KEYS,
  UK_ALLERGEN_LABEL_KEYS,
  findClashes,
  type Diet,
  type FamilyProfile,
  type UkAllergen,
} from '@meal-diary/shared';
import type { Recipe } from '~/types/Recipe';

interface Props {
  recipe: Recipe;
  profiles: FamilyProfile[];
  profilesError?: boolean;
  profilesLoaded?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  profilesError: false,
  profilesLoaded: true,
});

const { t } = useI18n();
const route = useRoute();

const allergens = computed(() => props.recipe.allergens ?? []);
const diets = computed(() => props.recipe.diets ?? []);
const isReviewed = computed(() => !!props.recipe.dietary_reviewed_at);
const editPath = computed(() => {
  const fromQuery = route.query.from === 'diary' ? '?from=diary' : '';
  return `/recipes/${props.recipe.id}/edit${fromQuery}`;
});

const allergenLabel = (key: UkAllergen) => t(`dietary.allergens.${UK_ALLERGEN_LABEL_KEYS[key]}`);
const dietLabel = (key: Diet) => t(`dietary.diets.${DIET_LABEL_KEYS[key]}`);

const clashRows = computed(() => {
  // Never show clashes worked out from another family's or a failed list
  if (!props.profilesLoaded || props.profilesError) return [];
  const names = new Map(props.profiles.map((profile) => [profile.id, profile.display_name]));
  return findClashes(props.recipe, props.profiles).map((clash) => {
    const name = names.get(Number(clash.eaterId)) ?? '';
    const lines: string[] = [];
    if (clash.allergens.length) {
      lines.push(t('recipeDietary.clashAllergens', { name, list: clash.allergens.map(allergenLabel).join(', ') }));
    }
    if (clash.diets.length) {
      lines.push(t('recipeDietary.clashDiets', { name, list: clash.diets.map(dietLabel).join(', ') }));
    }
    if (clash.dislikes.length) {
      lines.push(t('recipeDietary.clashDislikes', { name, list: clash.dislikes.join(', ') }));
    }
    return { id: clash.eaterId, lines };
  });
});
</script>
