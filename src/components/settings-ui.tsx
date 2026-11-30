/*
  SETTINGS PIECES: the small building blocks every Settings page uses,
  so all the pages look the same (like the iPhone Settings app).
  Housemood look, not a copy of iPhone Settings: soft rounded cards, every
  icon in the same warm orange circle, friendly sentence-case titles in the
  rounded font.
  - TopBar: page title in the middle, a text button on each side.
  - Section: a rounded card of rows, with a title above and a note below.
  - Row: orange icon circle, label, value, arrow. "soon" adds an orange pill.
  - SwitchRow: a row with an on/off switch.
  - Field / PasswordField: text boxes that sit inside a Section.
  - StrengthMeter: the coloured bar + checklist for new passwords.
*/
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, type TextInputProps, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { checkPassword } from '@/lib/password-strength';

// 1. top bar
export type BarButton = { label: string; onPress: () => void; disabled?: boolean };

export function TopBar({ title, left, right }: { title: string; left?: BarButton; right?: BarButton }) {
  const theme = useTheme();
  const button = (b: BarButton | undefined, side: 'left' | 'right') => (
    <View style={[styles.barSide, { alignItems: side === 'left' ? 'flex-start' : 'flex-end' }]}>
      {b && (
        <Pressable onPress={b.onPress} disabled={b.disabled} hitSlop={12} style={styles.barButton}>
          {side === 'left' && <SymbolView name="chevron.left" size={17} tintColor={theme.accent} />}
          <ThemedText
            style={{
              color: b.disabled ? theme.textSecondary : theme.accent,
              fontWeight: side === 'right' ? 600 : 400,
            }}>
            {b.label}
          </ThemedText>
        </Pressable>
      )}
    </View>
  );
  return (
    <View style={styles.bar}>
      {button(left, 'left')}
      <ThemedText type="smallBold" style={[styles.barTitle, { fontFamily: Fonts.rounded }]} numberOfLines={1}>
        {title}
      </ThemedText>
      {button(right, 'right')}
    </View>
  );
}

// 2. a card of rows
export function Section({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      {title && (
        <ThemedText type="smallBold" style={styles.sectionTitle}>
          {title}
        </ThemedText>
      )}
      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>{children}</View>
      {footer && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.sectionText}>
          {footer}
        </ThemedText>
      )}
    </View>
  );
}

// thin line between rows (starts after the icon)
export function Divider({ inset = Spacing.three }: { inset?: number }) {
  return <View style={[styles.divider, { marginLeft: inset }]} />;
}

// 3. one row
export function Row({
  icon,
  label,
  value,
  onPress,
  soon,
  danger,
}: {
  icon?: SFSymbol;
  label: string;
  value?: string;
  onPress?: () => void;
  soon?: boolean; // shows a "Soon" pill (still tappable, so it can say why)
  danger?: boolean; // red label, for things like "Leave house"
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {icon && (
        <View style={styles.icon}>
          {/* a see-through orange circle behind a solid orange icon */}
          <View style={[styles.tint, { backgroundColor: danger ? theme.danger : theme.accent }]} />
          <SymbolView name={icon} size={15} tintColor={danger ? theme.danger : theme.accent} />
        </View>
      )}
      <ThemedText style={[styles.flex, danger && { color: theme.danger }]}>{label}</ThemedText>
      {soon && (
        <View style={styles.pill}>
          <View style={[styles.tint, { backgroundColor: theme.accent }]} />
          <ThemedText type="small" style={[styles.pillText, { color: theme.accent }]}>
            Soon
          </ThemedText>
        </View>
      )}
      {value !== undefined && (
        <ThemedText themeColor="textSecondary" numberOfLines={1} style={styles.value}>
          {value}
        </ThemedText>
      )}
      {onPress && !danger && (
        <SymbolView name="chevron.right" size={13} tintColor={theme.textSecondary} />
      )}
    </Pressable>
  );
}

// a row with an on/off switch on the right
export function SwitchRow({
  icon,
  label,
  value,
  onChange,
}: {
  icon: SFSymbol;
  label: string;
  value: boolean;
  onChange: (on: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.icon}>
        <View style={[styles.tint, { backgroundColor: theme.accent }]} />
        <SymbolView name={icon} size={15} tintColor={theme.accent} />
      </View>
      <ThemedText style={styles.flex}>{label}</ThemedText>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.accent }} />
    </View>
  );
}

// 4. a text box inside a Section
export function Field(props: TextInputProps) {
  const theme = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.textSecondary}
      {...props}
      style={[styles.input, { color: theme.text }, props.style]}
    />
  );
}

// password box with Show / Hide
export function PasswordField(props: TextInputProps) {
  const theme = useTheme();
  const [shown, setShown] = useState(false);
  return (
    <View style={styles.passwordRow}>
      <Field
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        secureTextEntry={!shown}
        style={styles.flex}
      />
      <Pressable onPress={() => setShown(!shown)} hitSlop={10} style={styles.show}>
        <ThemedText type="small" style={{ color: theme.accent }}>
          {shown ? 'Hide' : 'Show'}
        </ThemedText>
      </Pressable>
    </View>
  );
}

// 5. coloured bar + rules list (same rules as sign-up)
export function StrengthMeter({ password }: { password: string }) {
  const theme = useTheme();
  if (password === '') return null;
  const strength = checkPassword(password);
  const barColor =
    strength.score <= 1 ? theme.danger : strength.score <= 3 ? theme.accent : theme.success;
  return (
    <View style={styles.strength}>
      <View style={styles.bars}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.barPiece,
              { backgroundColor: i < strength.score ? barColor : theme.backgroundSelected },
            ]}
          />
        ))}
      </View>
      {strength.rules.map((rule) => (
        <ThemedText
          key={rule.label}
          type="small"
          style={{ color: rule.met ? theme.success : theme.textSecondary }}>
          {rule.met ? '✓' : '○'} {rule.label}
        </ThemedText>
      ))}
    </View>
  );
}

// a simple "does this look like an email?" check (the server checks properly)
export const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());

export const settingsStyles = StyleSheet.create({
  page: { flex: 1 },
  scroll: { padding: Spacing.three, gap: Spacing.four, paddingBottom: Spacing.five },
  error: { paddingHorizontal: Spacing.three },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: Spacing.three },
  barSide: { flex: 1 },
  barButton: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  barTitle: { fontSize: 17 },
  section: { gap: 6 },
  sectionText: { paddingHorizontal: Spacing.three },
  sectionTitle: { paddingHorizontal: Spacing.two, fontSize: 15, fontFamily: Fonts.rounded },
  card: { borderRadius: 22, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    minHeight: 54,
  },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tint: { ...StyleSheet.absoluteFillObject, opacity: 0.14 },
  value: { maxWidth: '55%' },
  pill: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  pillText: { fontSize: 12, fontWeight: 600, fontFamily: Fonts.rounded },
  pressed: { opacity: 0.6 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128,128,128,0.35)' },
  input: { height: 54, paddingHorizontal: Spacing.three, fontSize: 17 },
  passwordRow: { flexDirection: 'row', alignItems: 'center' },
  show: { paddingHorizontal: Spacing.three },
  strength: { gap: 4, paddingHorizontal: Spacing.three },
  bars: { flexDirection: 'row', gap: 4, marginBottom: 4 },
  barPiece: { flex: 1, height: 4, borderRadius: 2 },
});
