export interface User {
  id: number;
  username: string;
  email: string;
  first_name?: string;
  last_name?: string;
  family_group_id?: number;
  avatar_url?: string;
  has_password?: boolean;
  /** Set when this person allowed smart features (AI); null when off */
  ai_consent_at?: string | null;
  created_at?: Date;
  updated_at?: Date;
}
