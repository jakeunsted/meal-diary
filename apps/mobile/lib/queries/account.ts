import { apiFetch } from '@/lib/api/client';

export interface DeleteAccountInput {
  password?: string;
  confirmation?: string;
}

export async function exportUserData(): Promise<unknown> {
  return apiFetch<unknown>('/users/me/export');
}

export async function setAiConsent(allowed: boolean): Promise<string | null> {
  const { ai_consent_at } = await apiFetch<{ ai_consent_at: string | null }>('/users/me/ai-consent', {
    method: 'PUT',
    body: { allowed },
  });
  return ai_consent_at;
}

export async function deleteAccount(input: DeleteAccountInput): Promise<void> {
  await apiFetch('/users/me', {
    method: 'DELETE',
    body: input,
  });
}
