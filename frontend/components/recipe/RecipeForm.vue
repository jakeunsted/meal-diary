<template>
  <div class="max-w-4xl mx-auto">
    <div class="space-y-4">
      <!-- Name -->
      <div class="form-control">
        <label class="label">
          <span class="label-text font-semibold">{{ $t('Recipe Name') }} *</span>
        </label>
        <input
          type="text"
          class="input input-bordered w-full"
          data-testid="recipe-form-name-input"
          :placeholder="$t('Recipe Name')"
          v-model="form.name"
          required
        />
      </div>

      <!-- Description -->
      <div class="form-control">
        <label class="label">
          <span class="label-text font-semibold">{{ $t('Description') }}</span>
        </label>
        <textarea
          class="textarea textarea-bordered w-full"
          data-testid="recipe-form-description-input"
          :placeholder="$t('Description')"
          v-model="form.description"
          rows="2"
        ></textarea>
      </div>

      <!-- Portions -->
      <div class="form-control">
        <label class="label">
          <span class="label-text font-semibold">{{ $t('Portions') }}</span>
        </label>
        <input
          type="number"
          class="input input-bordered w-24"
          data-testid="recipe-form-portions-input"
          :placeholder="$t('Portions')"
          v-model.number="form.portions"
          min="1"
        />
      </div>

      <slot name="categories" />

      <!-- Ingredients -->
      <div class="form-control">
        <label class="label">
          <span class="label-text font-semibold">{{ $t('Ingredients') }}</span>
        </label>
        <div class="space-y-2">
          <div
            v-for="(ingredient, index) in form.ingredients"
            :key="index"
            class="flex gap-2 items-center"
          >
            <input
              type="text"
              class="input input-bordered input-sm flex-1"
              :data-testid="`recipe-form-ingredient-name-${index}`"
              :placeholder="$t('Ingredient name')"
              v-model="ingredient.name"
            />
            <input
              type="number"
              class="input input-bordered input-sm w-20"
              :data-testid="`recipe-form-ingredient-quantity-${index}`"
              :placeholder="$t('Qty')"
              v-model.number="ingredient.quantity"
              step="0.1"
              min="0"
            />
            <input
              type="text"
              class="input input-bordered input-sm w-20"
              :data-testid="`recipe-form-ingredient-unit-${index}`"
              :placeholder="$t('Unit')"
              v-model="ingredient.unit"
            />
            <button
              class="btn btn-ghost btn-sm btn-circle text-error"
              :data-testid="`recipe-form-remove-ingredient-${index}`"
              @click="handleRemoveIngredient(index)"
            >
              <fa icon="circle-minus" />
            </button>
          </div>
        </div>
        <button
          class="btn btn-ghost btn-sm mt-2 self-start"
          data-testid="recipe-form-add-ingredient-button"
          @click="handleAddIngredient"
        >
          <fa icon="circle-plus" class="mr-1" />
          {{ $t('Add Ingredient') }}
        </button>
      </div>

      <!-- Allergens and diets -->
      <template v-if="showDietary">
        <fieldset class="fieldset" data-testid="recipe-dietary-allergens">
          <legend class="fieldset-legend">{{ $t('recipeDietary.allergensLabel') }}</legend>
          <p v-if="suggested.length" class="text-sm text-base-content/70" data-testid="recipe-dietary-suggestions-hint">
            {{ $t('recipeDietary.suggestionsHint') }}
          </p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label v-for="allergen in UK_ALLERGENS" :key="allergen" class="label cursor-pointer justify-start gap-2 whitespace-normal">
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                :value="allergen"
                :checked="form.allergens.includes(allergen)"
                :data-testid="`recipe-allergen-${allergen}`"
                @change="handleAllergenChange(allergen, $event.target.checked)"
              />
              <span class="text-base-content">{{ $t(`dietary.allergens.${UK_ALLERGEN_LABEL_KEYS[allergen]}`) }}</span>
              <span
                v-if="suggested.includes(allergen)"
                class="badge badge-ghost badge-sm"
                :data-testid="`recipe-allergen-suggested-${allergen}`"
              >
                {{ $t('recipeDietary.suggested') }}
              </span>
            </label>
          </div>
        </fieldset>

        <fieldset class="fieldset" data-testid="recipe-dietary-diets">
          <legend class="fieldset-legend">{{ $t('recipeDietary.dietsLabel') }}</legend>
          <div class="flex flex-wrap gap-x-4 gap-y-2">
            <label v-for="diet in DIETS" :key="diet" class="label cursor-pointer justify-start gap-2 whitespace-normal">
              <input
                v-model="form.diets"
                type="checkbox"
                class="checkbox checkbox-sm"
                :value="diet"
                :data-testid="`recipe-diet-${diet}`"
              />
              <span class="text-base-content">{{ $t(`dietary.diets.${DIET_LABEL_KEYS[diet]}`) }}</span>
            </label>
          </div>
        </fieldset>

        <p class="text-sm text-base-content/70" data-testid="recipe-dietary-check-labels">
          {{ $t('recipeDietary.checkLabels') }}
        </p>
      </template>

      <!-- Instructions -->
      <div class="form-control">
        <label class="label">
          <span class="label-text font-semibold">{{ $t('Instructions') }}</span>
        </label>
        <textarea
          class="textarea textarea-bordered w-full"
          data-testid="recipe-form-instructions-input"
          :placeholder="$t('Instructions')"
          v-model="form.instructions"
          rows="6"
        ></textarea>
      </div>

      <!-- Submit -->
      <div class="flex justify-end gap-2 pt-2 pb-4">
        <button class="btn btn-ghost" data-testid="recipe-form-cancel-button" @click="$emit('cancel')">
          {{ $t('Cancel') }}
        </button>
        <button
          class="btn btn-primary"
          data-testid="recipe-form-submit-button"
          @click="handleSubmit"
          :disabled="!form.name || isLoading"
        >
          <span v-if="isLoading" class="loading loading-spinner loading-sm"></span>
          <span v-else>{{ submitLabel }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  DIETS,
  DIET_LABEL_KEYS,
  UK_ALLERGENS,
  UK_ALLERGEN_LABEL_KEYS,
  mergeSuggestedAllergens,
  suggestAllergens,
} from '@meal-diary/shared';

const props = defineProps({
  initialData: {
    type: Object,
    default: null,
  },
  submitLabel: {
    type: String,
    default: 'Create Recipe',
  },
  isLoading: {
    type: Boolean,
    default: false,
  },
  showDietary: {
    type: Boolean,
    default: false,
  },
  suggestDietary: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['submit', 'cancel', 'dirty']);

const form = reactive({
  name: props.initialData?.name || '',
  description: props.initialData?.description || '',
  instructions: props.initialData?.instructions || '',
  portions: props.initialData?.portions || null,
  ingredients: props.initialData?.ingredients?.map(i => ({ ...i })) || [],
  allergens: [...(props.initialData?.allergens ?? [])],
  diets: [...(props.initialData?.diets ?? [])],
});

// Suggested allergens the person unticked; never re-added while the form is open
const dismissed = ref([]);
const suggested = computed(() =>
  props.showDietary && props.suggestDietary ? suggestAllergens(form.ingredients.map(i => i.name ?? '')) : []
);

const applySuggestions = () => {
  const merged = mergeSuggestedAllergens(form.allergens, suggested.value, dismissed.value);
  if (merged.length !== form.allergens.length) {
    form.allergens = merged;
  }
};

const hasEdited = ref(false);
let ignoreFormEdits = 0;

const applyInitialData = (newData) => {
  if (!newData || hasEdited.value) {
    return;
  }
  ignoreFormEdits += 1;
  form.name = newData.name || '';
  form.description = newData.description || '';
  form.instructions = newData.instructions || '';
  form.portions = newData.portions || null;
  form.ingredients = newData.ingredients?.map(i => ({ ...i })) || [];
  form.allergens = [...(newData.allergens ?? [])];
  form.diets = [...(newData.diets ?? [])];
  applySuggestions();
  nextTick(() => {
    ignoreFormEdits -= 1;
  });
};

// A later refresh can fill the form until the person edits a field.
watch(() => props.initialData, applyInitialData, { deep: true });

// Registered before the dirty watcher so pre-ticking on open doesn't count as an edit
watch(suggested, applySuggestions, { immediate: true });

watch(form, () => {
  if (ignoreFormEdits > 0 || hasEdited.value) {
    return;
  }
  hasEdited.value = true;
  emit('dirty');
}, { deep: true });

const handleAddIngredient = () => {
  form.ingredients.push({ name: '', quantity: null, unit: '' });
};

const handleRemoveIngredient = (index) => {
  form.ingredients.splice(index, 1);
};

const handleAllergenChange = (allergen, checked) => {
  form.allergens = checked
    ? UK_ALLERGENS.filter(key => key === allergen || form.allergens.includes(key))
    : form.allergens.filter(key => key !== allergen);
  if (!suggested.value.includes(allergen)) {
    return;
  }
  dismissed.value = checked
    ? dismissed.value.filter(key => key !== allergen)
    : [...dismissed.value, allergen];
};

const handleSubmit = () => {
  const cleanedIngredients = form.ingredients.filter(i => i.name.trim() !== '');
  emit('submit', {
    name: form.name,
    description: form.description || null,
    instructions: form.instructions || null,
    portions: form.portions || null,
    ingredients: cleanedIngredients,
    ...(props.showDietary ? { allergens: [...form.allergens], diets: [...form.diets] } : {}),
  });
};
</script>
