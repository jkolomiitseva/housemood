/*
  ROOT LAYOUT: the very first thing the app draws.
  It decides what you see:
  - still checking your login or household -> nothing (the splash screen stays up)
  - not signed in                          -> the sign-in screen
  - signed in, but no household yet        -> create or join a household
  - signed in and in a household           -> the tabs
  HouseholdContext.Provider shares your household with every screen inside it,
  so when Profile says "I left", this layout notices and switches screens.
*/
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/ui/animated-icon';
import AppTabs from '@/components/ui/app-tabs';
import { HouseholdSetupScreen } from '@/components/onboarding/household-setup-screen';
import { SignInScreen } from '@/components/onboarding/sign-in-screen';
import { HouseholdContext, useHouseholdLoader } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { session, loading } = useSession();
  const household = useHouseholdLoader(session?.user.id);

  // Keep the splash screen up until we know who you are and where you live.
  if (loading || household.loading) return null;

  // Pick which screen to show.
  let screen;
  if (!session) screen = <SignInScreen />;
  else if (!household.household) screen = <HouseholdSetupScreen onDone={household.refresh} />;
  else screen = <AppTabs />;

  return (
    // GestureHandlerRootView lets swipe gestures (like swipe to reply) work anywhere
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <HouseholdContext.Provider value={household}>
          <AnimatedSplashOverlay />
          {screen}
        </HouseholdContext.Provider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
