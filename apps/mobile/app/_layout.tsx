import { Inter_400Regular, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, usePathname, useRouter, useSegments, type ErrorBoundaryProps } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import * as SplashScreen from 'expo-splash-screen';
import { PostHogErrorBoundary, PostHogProvider, type PostHogErrorBoundaryFallbackProps } from 'posthog-react-native';
import { useEffect, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { AnalyticsConsentModal } from '@/components/analytics/AnalyticsConsentModal';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';
import { Heading } from '@/components/ui/heading';
import { Text } from '@/components/ui/text';
import { colors } from '@/constants/theme';
import '@/global.css';
import '@/lib/i18n';
import { useAnalyticsConsent } from '@/lib/analytics/consent';
import { captureException, isAnalyticsDevBuild, posthogClient } from '@/lib/analytics/posthog';
import { setSessionExpiredHandler } from '@/lib/api/client';
import { queryClient } from '@/lib/api/queryClient';
import { useAuthStore } from '@/lib/auth/authStore';
import { useAuthResume } from '@/lib/auth/useAuthResume';
import { useRevenueCatIdentity } from '@/lib/billing/useRevenueCatIdentity';
import { RecipeSyncReviewHost } from '@/components/recipe/RecipeSyncReview';
import { useMealDiarySync } from '@/lib/diary/useMealDiarySync';
import { useRecipeSync } from '@/lib/recipe/useRecipeSync';
import { useShoppingListSync } from '@/lib/shopping-list/useShoppingListSync';
import { useFamilyRealtime } from '@/lib/realtime/useFamilyRealtime';

if (Platform.OS !== 'web') {
  require('react-native-gesture-handler');
  require('react-native-reanimated');
}

function AnalyticsErrorFallback({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();

  return (
    <Box className="flex-1 items-center justify-center bg-base px-6">
      <Heading size="md" className="text-ice mb-2 text-center">
        {t('analyticsError.title')}
      </Heading>
      <Text className="text-ice/80 mb-6 text-center">{t('analyticsError.body')}</Text>
      <Button onPress={onRetry}>
        <ButtonText>{t('analyticsError.retry')}</ButtonText>
      </Button>
    </Box>
  );
}

function PostHogAnalyticsErrorFallback({ resetError }: PostHogErrorBoundaryFallbackProps) {
  return <AnalyticsErrorFallback onRetry={resetError} />;
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    captureException(error);
  }, [error]);

  return (
    <AnalyticsErrorFallback
      onRetry={() => {
        void retry();
      }}
    />
  );
}

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

function RootLayoutNav() {
  const router = useRouter();
  const initializeAuth = useAuthStore((state) => state.initializeAuth);
  const familyGroupId = useAuthStore((state) => state.user?.family_group_id);

  useAuthResume();
  useFamilyRealtime();
  useShoppingListSync(familyGroupId ?? undefined);
  useMealDiarySync(familyGroupId ?? undefined);
  useRecipeSync(familyGroupId ?? undefined);
  useRevenueCatIdentity();

  // A post shared from Instagram, TikTok or a browser opens recipe create, which reads it.
  // iOS gets there through +native-intent; Android's SEND intent has no URL, so push here.
  // Only from inside the tabs (signed in, in a family): pushing from login fights its redirect in a loop,
  // and login's post-auth replace would cover the screen. The share stays pending until then.
  const { hasShareIntent } = useShareIntentContext();
  const pathname = usePathname();
  const inTabs = useSegments()[0] === '(tabs)';
  useEffect(() => {
    if (Platform.OS === 'android' && hasShareIntent && inTabs && pathname !== '/recipes/create') {
      router.push('/recipes/create');
    }
  }, [hasShareIntent, inTabs, pathname, router]);

  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      router.replace('/(auth)/login');
    });
    return () => setSessionExpiredHandler(null);
  }, [router]);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.base } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="privacy" />
      <Stack.Screen name="terms" />
      <Stack.Screen name="support" />
      <Stack.Screen name="apple-callback" />
    </Stack>
  );
}

function OptionalPostHogProvider({ children }: { children: ReactNode }) {
  const { loaded, choice } = useAnalyticsConsent();
  const captureScreens = loaded && choice === 'granted' && !isAnalyticsDevBuild;

  if (!posthogClient) {
    return children;
  }

  return (
    <PostHogProvider
      client={posthogClient}
      autocapture={{
        captureTouches: false,
        captureScreens,
      }}
    >
      <PostHogErrorBoundary fallback={PostHogAnalyticsErrorFallback}>
        {children}
      </PostHogErrorBoundary>
    </PostHogProvider>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    ...FontAwesome.font,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      void SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <ShareIntentProvider>
      <GluestackUIProvider mode="dark">
        <OptionalPostHogProvider>
          <QueryClientProvider client={queryClient}>
            <SafeAreaProvider>
              <GestureHandlerRootView style={{ flex: 1 }}>
                <KeyboardProvider
                  statusBarTranslucent
                  navigationBarTranslucent
                  preserveEdgeToEdge
                >
                  <RootLayoutNav />
                  <RecipeSyncReviewHost />
                  <AnalyticsConsentModal />
                </KeyboardProvider>
              </GestureHandlerRootView>
            </SafeAreaProvider>
          </QueryClientProvider>
        </OptionalPostHogProvider>
      </GluestackUIProvider>
    </ShareIntentProvider>
  );
}
