import AsyncStorage from '@react-native-async-storage/async-storage';

const SEEN_VALUE = 'seen';

export function familyProfilesPromptSeenStorageKey(userId: number | string): string {
  return `family_profiles_prompt_seen:${userId}`;
}

export async function loadFamilyProfilesPromptSeen(userId: number | string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(familyProfilesPromptSeenStorageKey(userId))) === SEEN_VALUE;
  } catch {
    // ponytail: read failure counts as seen, so a broken store never nags.
    return true;
  }
}

export async function saveFamilyProfilesPromptSeen(userId: number | string): Promise<void> {
  try {
    await AsyncStorage.setItem(familyProfilesPromptSeenStorageKey(userId), SEEN_VALUE);
  } catch {
    // Caller hides the prompt in memory for this session.
  }
}
