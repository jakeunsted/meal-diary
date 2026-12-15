import { DataTypes, Model } from 'sequelize';
import type { Optional } from 'sequelize';
import sequelize from './index.ts';

export interface UserAttributes {
  id: number;
  username: string;
  email: string;
  normalized_email?: string | null;
  password_hash?: string | null;
  google_id?: string;
  apple_id?: string;
  first_name?: string;
  last_name?: string;
  family_group_id?: number | null;
  avatar_url?: string;
  terms_accepted_at?: Date;
  /** When the user allowed smart features (AI). Null means not allowed; draft routes return 403 ai_consent_required. */
  ai_consent_at?: Date | null;
  created_at?: Date;
  updated_at?: Date;
}

interface UserCreationAttributes extends Optional<UserAttributes, 'id' | 'created_at' | 'updated_at'> {}

class User extends Model<UserAttributes, UserCreationAttributes> {}

User.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    username: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    normalized_email: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    password_hash: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    google_id: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    apple_id: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    first_name: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    last_name: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    family_group_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    avatar_url: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    terms_accepted_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    ai_consent_at: {
      type: DataTypes.DATE,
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
    tableName: 'users',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      {
        fields: ['family_group_id'],
      },
      {
        unique: true,
        name: 'users_username_unique',
        fields: ['username'],
      },
      {
        unique: true,
        name: 'users_email_unique',
        fields: ['email'],
      },
      {
        name: 'users_normalized_email_idx',
        fields: ['normalized_email'],
      },
      {
        unique: true,
        name: 'users_google_id_unique',
        fields: ['google_id'],
      },
      {
        unique: true,
        name: 'users_apple_id_unique',
        fields: ['apple_id'],
      },
    ],
  }
);

export default User;
