import User from './User.model.ts';
import FamilyGroup from './FamilyGroup.model.ts';
import ShoppingList from './ShoppingList.model.ts';
import MealDiary from './MealDiary.model.ts';
import DailyMeal from './DailyMeal.model.ts';
import MealSlot from './MealSlot.model.ts';
import FamilyMember from './FamilyMember.model.ts';
import DailyMealEntry from './DailyMealEntry.model.ts';
import RefreshToken from './RefreshToken.model.ts';
import PasswordResetToken from './PasswordResetToken.model.ts';
import OAuthExchangeCode from './OAuthExchangeCode.model.ts';
import OAuthLinkChallenge from './OAuthLinkChallenge.model.ts';
import EmailChangeToken from './EmailChangeToken.model.ts';
import ShoppingListItem from './ShoppingListItem.model.ts';
import Recipe from './Recipe.model.ts';
import RecipeIngredient from './RecipeIngredient.model.ts';
import RecipeCategory from './RecipeCategory.model.ts';
import RecipeCategoryAssignment from './RecipeCategoryAssignment.model.ts';
import Subscription from './Subscription.model.ts';
import TrialRedemption from './TrialRedemption.model.ts';
import SubscriptionEvent from './SubscriptionEvent.model.ts';
import AiUsage from './AiUsage.model.ts';

// User <-> FamilyGroup associations
User.belongsTo(FamilyGroup, { 
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
});
FamilyGroup.hasMany(User, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
});

// FamilyGroup <-> Subscription associations
FamilyGroup.hasOne(Subscription, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
  as: 'subscription',
});
Subscription.belongsTo(FamilyGroup, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
});

Subscription.hasMany(SubscriptionEvent, {
  foreignKey: 'subscription_id',
  foreignKeyConstraint: true,
  as: 'events',
});
SubscriptionEvent.belongsTo(Subscription, {
  foreignKey: 'subscription_id',
  foreignKeyConstraint: true,
});

FamilyGroup.hasMany(TrialRedemption, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
  as: 'trialRedemptions',
});
TrialRedemption.belongsTo(FamilyGroup, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
});

// FamilyGroup <-> ShoppingList associations
FamilyGroup.hasOne(ShoppingList, { 
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
  as: 'shoppingList'
});
ShoppingList.belongsTo(FamilyGroup, { 
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true
});

// ShoppingList <-> ShoppingListItem associations
ShoppingList.hasMany(ShoppingListItem, {
  foreignKey: 'shopping_list_id',
  foreignKeyConstraint: true,
  as: 'items'
});
ShoppingListItem.belongsTo(ShoppingList, {
  foreignKey: 'shopping_list_id',
  foreignKeyConstraint: true
});

// FamilyGroup <-> MealDiary associations
FamilyGroup.hasMany(MealDiary, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true
});
MealDiary.belongsTo(FamilyGroup, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true
});

// MealDiary <-> DailyMeal associations
MealDiary.hasMany(DailyMeal, {
  foreignKey: 'meal_diary_id',
  foreignKeyConstraint: true
});
DailyMeal.belongsTo(MealDiary, {
  foreignKey: 'meal_diary_id',
  foreignKeyConstraint: true
});

// FamilyGroup <-> Recipe associations
FamilyGroup.hasMany(Recipe, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
  as: 'recipes'
});
Recipe.belongsTo(FamilyGroup, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true
});

// User <-> Recipe associations
User.hasMany(Recipe, {
  foreignKey: 'created_by',
  foreignKeyConstraint: true,
  as: 'createdRecipes'
});
Recipe.belongsTo(User, {
  foreignKey: 'created_by',
  foreignKeyConstraint: true,
  as: 'creator'
});

// Recipe <-> RecipeIngredient associations
Recipe.hasMany(RecipeIngredient, {
  foreignKey: 'recipe_id',
  foreignKeyConstraint: true,
  as: 'ingredients',
  onDelete: 'CASCADE'
});
RecipeIngredient.belongsTo(Recipe, {
  foreignKey: 'recipe_id',
  foreignKeyConstraint: true
});

FamilyGroup.hasMany(RecipeCategory, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
  as: 'recipeCategories',
  onDelete: 'CASCADE',
});
RecipeCategory.belongsTo(FamilyGroup, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
});

Recipe.belongsToMany(RecipeCategory, {
  through: RecipeCategoryAssignment,
  foreignKey: 'recipe_id',
  otherKey: 'recipe_category_id',
  as: 'categories',
  onDelete: 'CASCADE',
});
RecipeCategory.belongsToMany(Recipe, {
  through: RecipeCategoryAssignment,
  foreignKey: 'recipe_category_id',
  otherKey: 'recipe_id',
  as: 'categorizedRecipes',
  onDelete: 'CASCADE',
});

// DailyMeal <-> Recipe associations (for each meal type)
DailyMeal.belongsTo(Recipe, {
  foreignKey: 'breakfast_recipe_id',
  foreignKeyConstraint: false,
  as: 'breakfastRecipe'
});
DailyMeal.belongsTo(Recipe, {
  foreignKey: 'lunch_recipe_id',
  foreignKeyConstraint: false,
  as: 'lunchRecipe'
});
DailyMeal.belongsTo(Recipe, {
  foreignKey: 'dinner_recipe_id',
  foreignKeyConstraint: false,
  as: 'dinnerRecipe'
});

// FamilyGroup <-> MealSlot associations
FamilyGroup.hasMany(MealSlot, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
  as: 'mealSlots',
});
MealSlot.belongsTo(FamilyGroup, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
});

// FamilyGroup <-> FamilyMember associations
FamilyGroup.hasMany(FamilyMember, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
  as: 'familyMembers',
});
FamilyMember.belongsTo(FamilyGroup, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
});

// User <-> FamilyMember associations (linked account profile)
User.hasMany(FamilyMember, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
});
FamilyMember.belongsTo(User, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
});

// DailyMeal <-> DailyMealEntry associations
DailyMeal.hasMany(DailyMealEntry, {
  foreignKey: 'daily_meal_id',
  foreignKeyConstraint: true,
  as: 'entries',
});
DailyMealEntry.belongsTo(DailyMeal, {
  foreignKey: 'daily_meal_id',
  foreignKeyConstraint: true,
});

// MealSlot <-> DailyMealEntry associations
MealSlot.hasMany(DailyMealEntry, {
  foreignKey: 'meal_slot_id',
  foreignKeyConstraint: true,
  as: 'entries',
});
DailyMealEntry.belongsTo(MealSlot, {
  foreignKey: 'meal_slot_id',
  foreignKeyConstraint: true,
  as: 'slot',
});

DailyMealEntry.belongsTo(Recipe, {
  foreignKey: 'recipe_id',
  foreignKeyConstraint: false,
  as: 'recipe',
});

// User <-> RefreshToken associations
RefreshToken.belongsTo(User, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'user'
});
User.hasMany(RefreshToken, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'refreshTokens'
});

PasswordResetToken.belongsTo(User, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'user',
});
User.hasMany(PasswordResetToken, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'passwordResetTokens',
});

OAuthExchangeCode.belongsTo(User, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'user',
});
User.hasMany(OAuthExchangeCode, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'oauthExchangeCodes',
});

OAuthLinkChallenge.belongsTo(User, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'user',
});
User.hasMany(OAuthLinkChallenge, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'oauthLinkChallenges',
});

EmailChangeToken.belongsTo(User, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'user',
});
User.hasMany(EmailChangeToken, {
  foreignKey: 'user_id',
  foreignKeyConstraint: true,
  as: 'emailChangeTokens',
});

FamilyGroup.hasMany(AiUsage, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
  as: 'aiUsage',
});
AiUsage.belongsTo(FamilyGroup, {
  foreignKey: 'family_group_id',
  foreignKeyConstraint: true,
});

// Export all models
export {
  User,
  FamilyGroup,
  ShoppingList,
  MealDiary,
  DailyMeal,
  MealSlot,
  FamilyMember,
  DailyMealEntry,
  RefreshToken,
  PasswordResetToken,
  OAuthExchangeCode,
  OAuthLinkChallenge,
  EmailChangeToken,
  ShoppingListItem,
  Recipe,
  RecipeIngredient,
  RecipeCategory,
  RecipeCategoryAssignment,
  Subscription,
  TrialRedemption,
  SubscriptionEvent,
  AiUsage,
};
