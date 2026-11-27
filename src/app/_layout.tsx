/*
  ROOT LAYOUT: the very first thing the app draws.
  It decides what you see:
  - still checking your saved login -> nothing (the splash screen stays up)
  - not signed in                   -> the sign-in screen
  - signed in                       -> the tabs
*/
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { SignInScreen } from '@/components/sign-in-screen';
import { useSession } from '@/hooks/use-session';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { session, loading } = useSession();

  // Keep the splash screen up until we know if someone is signed in.
  if (loading) return null;

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      {session ? <AppTabs /> : <SignInScreen />}
    </ThemeProvider>
  );
}