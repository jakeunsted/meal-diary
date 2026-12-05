import { DataTypes, Model } from 'sequelize';
import type { Optional } from 'sequelize';
import type { AgeBand, Diet, UkAllergen } from '@meal-diary/shared';
import sequelize from './index.ts';

export interface FamilyMemberAttributes {
  id: number;
  family_group_id: number;
  /** Set only for a member's own profile. Deleted (never unlinked) when they leave the group. */
  user_id: number | null;
  display_name: string;
  age_band: AgeBand;
  portion: number;
  allergens: UkAllergen[];
  diets: Diet[];
  dislikes: string[];
  /** Article 9 explicit consent for allergens/diets. Null until given; cleared when both are emptied. */
  dietary_consent_at: Date | null;
  dietary_consent_by: number | null;
  created_at?: Date;
  updated_at?: Date;
}

interface FamilyMemberCreationAttributes
  extends Optional<
    FamilyMemberAttributes,
    | 'id'
    | 'user_id'
    | 'allergens'
    | 'diets'
    | 'dislikes'
    | 'dietary_consent_at'
    | 'dietary_consent_by'
    | 'created_at'
    | 'updated_at'
  > {}

class FamilyMember extends Model<FamilyMemberAttributes, FamilyMemberCreationAttributes> {}

FamilyMember.init(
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
    // ponytail: no defaultValue on nullable FKs — sequelize alter emits invalid "SET DEFAULT NULL REFERENCES" SQL.
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    display_name: {
      type: DataTypes.STRING(32),
      allowNull: false,
    },
    // Validated by isAgeBand in code, not a Postgres ENUM, to avoid enum alters.
    age_band: {
      type: DataTypes.STRING(16),
      allowNull: false,
    },
    // FLOAT, not DECIMAL, so pg returns a number.
    portion: {
      type: DataTypes.FLOAT,
      allowNull: false,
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
    dislikes: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
    },
    dietary_consent_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    dietary_consent_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'SET NULL',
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
    tableName: 'family_members',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      {
        fields: ['family_group_id'],
      },
      {
        // Postgres allows any number of NULL user_ids, so hand-made profiles are unaffected.
        unique: true,
        fields: ['family_group_id', 'user_id'],
      },
    ],
  }
);

export default FamilyMember;
