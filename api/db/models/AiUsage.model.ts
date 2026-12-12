import { DataTypes, Model } from 'sequelize';
import type { Optional } from 'sequelize';
import { AI_FEATURES } from '@meal-diary/shared';
import type { AiFeature } from '@meal-diary/shared';
import sequelize from './index.ts';

export const AI_USAGE_OUTCOMES = ['ok', 'invalid_output', 'refused', 'error'] as const;
export type AiUsageOutcome = (typeof AI_USAGE_OUTCOMES)[number];

/** One row per AI provider call. Counts and cost only: never prompt or output content. */
export interface AiUsageAttributes {
  id: number;
  family_group_id: number;
  /** Null once the user deletes their account; the row still counts towards the family's quota. */
  user_id: number | null;
  feature: AiFeature;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cost_usd_micros: number;
  outcome: AiUsageOutcome;
  created_at?: Date;
}

interface AiUsageCreationAttributes extends Optional<AiUsageAttributes, 'id' | 'created_at'> {}

class AiUsage extends Model<AiUsageAttributes, AiUsageCreationAttributes> {}

AiUsage.init(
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
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    feature: {
      type: DataTypes.ENUM(...AI_FEATURES),
      allowNull: false,
    },
    model: {
      type: DataTypes.STRING(64),
      allowNull: false,
    },
    input_tokens: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    output_tokens: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    cache_read_tokens: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    cost_usd_micros: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    outcome: {
      type: DataTypes.ENUM(...AI_USAGE_OUTCOMES),
      allowNull: false,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: 'ai_usage',
    timestamps: false,
    indexes: [
      { name: 'ai_usage_family_feature_created_idx', fields: ['family_group_id', 'feature', 'created_at'] },
      { name: 'ai_usage_created_idx', fields: ['created_at'] },
    ],
  }
);

export default AiUsage;
