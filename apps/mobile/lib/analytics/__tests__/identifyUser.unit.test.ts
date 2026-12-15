import { describe, expect, it, vi } from 'vitest';

const identify = vi.fn();
vi.mock('posthog-react-native', () => ({
  default: class {
    identify = identify;
    optOut = vi.fn(async () => undefined);
    optIn = vi.fn(async () => undefined);
    reset = vi.fn();
    register = vi.fn();
    unregister = vi.fn();
  },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@/constants/env', () => ({ env: { posthogKey: 'test-key', posthogHost: 'https://eu.i.posthog.com' } }));

describe('identifyUser', () => {
  it('identifies by id only while capture is off, so person-targeted flags work', async () => {
    const { identifyUser } = await import('../posthog');
    identifyUser({ id: 19, email: 'someone@example.com', first_name: 'A', family_group_id: 14 } as never);
    expect(identify).toHaveBeenCalledWith('19');
  });
});
