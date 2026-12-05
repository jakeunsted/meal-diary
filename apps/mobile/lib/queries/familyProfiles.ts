import type { FamilyProfile } from '@meal-diary/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';

export type FamilyProfileInput = Partial<
  Pick<FamilyProfile, 'display_name' | 'age_band' | 'portion' | 'allergens' | 'diets' | 'dislikes'>
> & { dietary_consent?: boolean };

export const familyProfileKeys = {
  all: ['familyProfiles'] as const,
  family: (familyGroupId: number) => ['familyProfiles', familyGroupId] as const,
};

const basePath = (familyGroupId: number) => `/family-groups/${familyGroupId}/members-profiles`;

export async function fetchFamilyProfiles(familyGroupId: number): Promise<FamilyProfile[]> {
  const response = await apiFetch<{ profiles: FamilyProfile[] }>(basePath(familyGroupId));
  return response.profiles ?? [];
}

export async function createFamilyProfile(
  familyGroupId: number,
  input: FamilyProfileInput
): Promise<FamilyProfile> {
  const response = await apiFetch<{ profile: FamilyProfile }>(basePath(familyGroupId), {
    method: 'POST',
    body: input,
  });
  return response.profile;
}

export async function updateFamilyProfile(
  familyGroupId: number,
  profileId: number,
  input: FamilyProfileInput
): Promise<FamilyProfile> {
  const response = await apiFetch<{ profile: FamilyProfile }>(
    `${basePath(familyGroupId)}/${profileId}`,
    { method: 'PATCH', body: input }
  );
  return response.profile;
}

export async function deleteFamilyProfile(familyGroupId: number, profileId: number): Promise<void> {
  await apiFetch<void>(`${basePath(familyGroupId)}/${profileId}`, { method: 'DELETE' });
}

export function useFamilyProfiles(familyGroupId: number | undefined) {
  return useQuery({
    queryKey: familyProfileKeys.family(familyGroupId ?? 0),
    queryFn: () => fetchFamilyProfiles(familyGroupId!),
    enabled: Boolean(familyGroupId),
  });
}

function useFamilyProfileMutation<TVariables, TResult>(
  familyGroupId: number | undefined,
  mutationFn: (variables: TVariables) => Promise<TResult>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      if (familyGroupId) {
        void queryClient.invalidateQueries({ queryKey: familyProfileKeys.family(familyGroupId) });
      }
    },
  });
}

export function useCreateFamilyProfile(familyGroupId: number | undefined) {
  return useFamilyProfileMutation(familyGroupId, (input: FamilyProfileInput) =>
    createFamilyProfile(familyGroupId!, input)
  );
}

export function useUpdateFamilyProfile(familyGroupId: number | undefined) {
  return useFamilyProfileMutation(
    familyGroupId,
    ({ profileId, input }: { profileId: number; input: FamilyProfileInput }) =>
      updateFamilyProfile(familyGroupId!, profileId, input)
  );
}

export function useDeleteFamilyProfile(familyGroupId: number | undefined) {
  return useFamilyProfileMutation(familyGroupId, (profileId: number) =>
    deleteFamilyProfile(familyGroupId!, profileId)
  );
}
