/*
  SETTINGS: opens from the gear on Profile and slides up as a card
  (swipe down or tap ✕ to close). Just the list of settings, in our own warm
  look: a big rounded title, then friendly sections. (You, your home and
  your vibe live on the Profile screen.) The whole layout is there already.
  Rows marked "Soon" show a little message for now and get built one by one.
  - You: name, photo, email, phone, password (pages in settings-account.tsx)
  - Your home, Look & feel, Heads-ups (notifications), Safety, Help
  - Sign out, with our own "are you sure?" sheet (no plain iPhone pop-up)
*/
import Constants from 'expo-constants';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { SlideInLeft, SlideInRight } from 'react-native-reanimated';

import { ActionSheet, type SheetSpec, Toast } from '@/components/action-sheet';
import { EmailPage, NamePage, PasswordPage, PhonePage } from '@/components/settings-account';
import { ThemePage } from '@/components/settings-theme';
import { Divider, Row, Section, settingsStyles as s } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Spacing, Themes } from '@/constants/theme';
import { useHousehold } from '@/hooks/use-household';
import { useTheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { supabase } from '@/lib/supabase';

type Props = {
  open: boolean;
  onClose: () => void;
  name: string;
  email: string | undefined;
  myId: string | undefined;
  onNameChanged: (name: string) => void;
};

type Page = 'main' | 'name' | 'email' | 'password' | 'phone' | 'theme';

// rows that line up after the 29px icon get a longer divider inset
const ICON_INSET = Spacing.three + 32 + Spacing.three;

export function SettingsScreen({ open, onClose, ...rest }: Props) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {open && <Settings onClose={onClose} {...rest} />}
    </Modal>
  );
}

function Settings({ onClose, name, email, myId, onNameChanged }: Omit<Props, 'open'>) {
  const theme = useTheme();
  const { household, refresh } = useHousehold();
  const look = useAppearance();
  // 1. which page is showing, and did we just come back from a sub-page?
  const [page, setPage] = useState<Page>('main');
  const [cameBack, setCameBack] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);

  const say = (text: string) => setToast({ text, key: Date.now() });
  const back = () => {
    setCameBack(true);
    setPage('main');
  };
  const doneWith = (text: string) => {
    back();
    say(text);
  };
  const soon = (what: string) => () => say(`${what} is coming soon`);

  // 2. sign out asks first (easy to tap by accident)
  function confirmSignOut() {
    setSheet({
      title: 'Sign out of Housemood?',
      options: [
        {
          label: 'Sign out',
          icon: 'rectangle.portrait.and.arrow.right',
          destructive: true,
          run: () => supabase.auth.signOut(), // the layout sees "nobody" and shows sign-in
        },
      ],
    });
  }

  // 3. leave the house: our own "are you sure?" sheet first
  function confirmLeave() {
    if (!household) return;
    setSheet({
      title: `Leave ${household.name}?`,
      message: "You'll need a new invite to come back. Your chores stay with the house.",
      options: [
        {
          label: 'Leave house',
          icon: 'door.left.hand.open',
          destructive: true,
          run: async () => {
            const { error } = await supabase.rpc('leave_household');
            if (error) return say("Couldn't leave. Try again?");
            onClose();
            refresh(); // the layout sees "no house" and shows the setup screen
          },
        },
      ],
    });
  }

  // 4. sub-pages slide in from the right
  if (page !== 'main') {
    return (
      <Animated.View
        entering={SlideInRight.duration(220)}
        style={[s.page, { backgroundColor: theme.background }]}>
        {page === 'name' && (
          <NamePage
            name={name}
            myId={myId}
            onBack={back}
            onSaved={(n) => {
              onNameChanged(n);
              doneWith('Name updated');
            }}
          />
        )}
        {page === 'email' && <EmailPage email={email} onBack={back} onDone={doneWith} />}
        {page === 'password' && <PasswordPage email={email} onBack={back} onDone={doneWith} />}
        {page === 'phone' && <PhonePage onBack={back} onDone={doneWith} />}
        {page === 'theme' && <ThemePage onBack={back} />}
      </Animated.View>
    );
  }

  // 5. the main list
  const version = Constants.expoConfig?.version ?? '1.0.0';
  return (
    <Animated.View
      entering={cameBack ? SlideInLeft.duration(220) : undefined}
      style={[s.page, { backgroundColor: theme.background }]}>
      {/* big rounded title + round close button */}
      <View style={styles.titleRow}>
        <ThemedText style={styles.bigTitle}>Settings</ThemedText>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityLabel="Close"
          style={[styles.close, { backgroundColor: theme.backgroundElement }]}>
          <SymbolView name="xmark" size={14} weight="bold" tintColor={theme.textSecondary} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={s.scroll}>
        <Section title="You">
          <Row icon="person.fill" label="Name" value={name} onPress={() => setPage('name')} />
          <Divider inset={ICON_INSET} />
          <Row icon="camera.fill" label="Profile photo" soon onPress={soon('Profile photo')} />
          <Divider inset={ICON_INSET} />
          <Row icon="envelope.fill" label="Email" value={email} onPress={() => setPage('email')} />
          <Divider inset={ICON_INSET} />
          <Row icon="phone.fill" label="Phone number" value="Add" onPress={() => setPage('phone')} />
          <Divider inset={ICON_INSET} />
          <Row icon="key.fill" label="Password" onPress={() => setPage('password')} />
        </Section>

        <Section title="Your home">
          <Row icon="house.fill" label="House name" soon onPress={soon('Renaming the house')} />
          <Divider inset={ICON_INSET} />
          <Row icon="cart.fill" label="Take turns buying" soon onPress={soon('This switch')} />
          <Divider inset={ICON_INSET} />
          <Row icon="trophy.fill" label="Weekly recap" soon onPress={soon('The weekly recap')} />
          <Divider inset={ICON_INSET} />
          <Row icon="arrow.triangle.2.circlepath" label="Reset invite code" soon onPress={soon('Resetting the code')} />
          <Divider inset={ICON_INSET} />
          <Row icon="door.left.hand.open" label="Leave house" danger onPress={confirmLeave} />
        </Section>

        <Section title="Look & feel">
          <Row
            icon="paintpalette.fill"
            label="Theme"
            value={`${Themes[look.theme].emoji} ${Themes[look.theme].name}`}
            onPress={() => setPage('theme')}
          />
          <Divider inset={ICON_INSET} />
          <Row icon="photo.fill" label="Chat wallpaper" soon onPress={soon('Chat wallpapers')} />
          <Divider inset={ICON_INSET} />
          <Row icon="app.fill" label="App icon" soon onPress={soon('Choosing an app icon')} />
          <Divider inset={ICON_INSET} />
          <Row icon="globe" label="Language" value="English" soon onPress={soon('More languages')} />
        </Section>

        <Section title="Heads-ups">
          <Row icon="bell.badge.fill" label="Notifications" soon onPress={soon('Notifications')} />
        </Section>

        <Section title="Safety">
          <Row icon="hand.raised.fill" label="Blocked people" soon onPress={soon('The blocked list')} />
          <Divider inset={ICON_INSET} />
          <Row icon="trash.fill" label="Delete account" danger soon onPress={soon('Deleting your account')} />
        </Section>

        <Section title="Help">
          <Row icon="questionmark.circle.fill" label="Help & feedback" soon onPress={soon('Help & feedback')} />
          <Divider inset={ICON_INSET} />
          <Row icon="lock.shield.fill" label="Privacy policy" soon onPress={soon('The privacy policy')} />
        </Section>

        <Pressable
          onPress={confirmSignOut}
          style={({ pressed }) => [styles.signOut, { borderColor: theme.danger }, pressed && styles.pressed]}>
          <ThemedText style={[styles.signOutText, { color: theme.danger }]}>Sign out</ThemedText>
        </Pressable>

        <ThemedText type="small" themeColor="textSecondary" style={styles.footer}>
          Housemood {version}{'\n'}made for people who share a home 🏡
        </ThemedText>
      </ScrollView>

      <ActionSheet spec={sheet} onClose={() => setSheet(null)} />
      <Toast toast={toast} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.one,
  },
  bigTitle: { fontSize: 32, lineHeight: 40, fontWeight: 800, fontFamily: Fonts.rounded },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  signOut: {
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: { fontWeight: 700, fontFamily: Fonts.rounded },
  footer: { textAlign: 'center', lineHeight: 20 },
  pressed: { opacity: 0.7 },
});
