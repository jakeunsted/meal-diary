import { DataTypes, Model } from 'sequelize';
import type { Optional } from 'sequelize';
import type { Diet, UkAllergen } from '@meal-diary/shared';
import sequelize from './index.ts';

export interface RecipeAttributes {
  id: number;
  family_group_id: number;
  // Nullable so recipes can be anonymised (kept for the family) when their
  // creator deletes their account
  created_by: number | null;
  name: string;
  description?: string;
  instructions?: string;
  portions?: number;
  allergens: UkAllergen[];
  diets: Diet[];
  // Null until someone saves the tags (even as []), so "no tags" and "not checked" differ
  dietary_reviewed_at: Date | null;
  // The post or page a recipe was imported from. Set on create only.
  source_url?: string | null;
  created_at?: Date;
  updated_at?: Date;
}

interface RecipeCreationAttributes extends Optional<RecipeAttributes, 'id' | 'description' | 'instructions' | 'portions' | 'allergens' | 'diets' | 'dietary_reviewed_at' | 'source_url' | 'created_at' | 'updated_at'> {}

class Recipe extends Model<RecipeAttributes, RecipeCreationAttributes> {}

Recipe.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    family_group_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    created_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    name: {
      type: DataTypes.STRING(200),
      allowNull: false,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    instructions: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    portions: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    allergens: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
    },
    diets: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
    },
    // Leave out defaultValue: null, it can make sync({ alter: true }) emit invalid SQL
    dietary_reviewed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    source_url: {
      type: DataTypes.STRING(2048),
      allowNull: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: 'recipes',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      {
        fields: ['family_group_id'],
      },
      {
        fields: ['created_by'],
      },
    ],
  }
);

export default Recipe;
