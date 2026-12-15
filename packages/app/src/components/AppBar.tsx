import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ms } from 'react-native-size-matters';
import { useAuth } from '../hooks/AuthProvider';
import { useLevelProgress } from '../hooks/useLevelProgress';
import { useUser } from '../hooks/useUser';
import { useWealth } from '../hooks/useWealth';
import { TIER_LABEL } from '../lib/static';
import { color, font, shadow, gutter, space, text } from '../theme';
import { PixelIcon, PixelIconName } from './PixelIcon';
import { RetroAvatar } from './RetroAvatar';
import { SheetHeader } from './SheetHeader';
import { SidebarModal } from './SidebarModal';

const MENU: { label: string; icon: PixelIconName; href: Href }[] = [
  { label: 'Tabular view', icon: 'ChartColumn', href: '/views/table' },
  { label: 'Adventures', icon: 'Compass', href: '/adventures' },
  { label: 'Settings', icon: 'Settings', href: '/settings' },
  { label: 'OpenRouter AI', icon: 'Sparkles', href: '/settings/ai' },
  { label: 'Gmail', icon: 'Mail', href: '/settings/google-oauth' },
  // Only Android lets an app read SMS.
  ...(Platform.OS === 'android' ? [{ label: 'SMS', icon: 'MessageCircle' as const, href: '/settings/sms' as const }] : []),
];

export interface AppBarProps {
  /** Change it after this month's transactions change, so the avatar reacts to new income or spending. */
  refreshKey?: unknown;
}

// Ported from packages/ui/src/components/AppBar.tsx and Sidebar.tsx.
export function AppBar({ refreshKey }: AppBarProps = {}) {
  const insets = useSafeAreaInsets();
  const { user } = useUser();
  const { tier, cue } = useWealth({ refreshKey });
  const progress = useLevelProgress(refreshKey);
  const { signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <View style={[styles.bar, { paddingTop: insets.top + ms(space[4]) }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open menu" hitSlop={4} onPress={() => setMenuOpen(true)} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
        <PixelIcon name="Menu" size={ms(24)} />
      </Pressable>
      <View style={styles.center}>
        {/* Shrinks to the title's width, so the level bar matches it. */}
        <View>
          <Text style={styles.title} accessibilityRole="header">
            Pocket Pixel
          </Text>
          {progress ? (
            <View
              style={styles.levelRow}
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={`Level ${progress.level}`}
              accessibilityValue={{ min: 0, max: progress.xpForNextLevel, now: progress.xpIntoLevel }}
            >
              <View style={styles.xpTrack}>
                <View style={[styles.xpFill, { width: `${Math.min(progress.xpIntoLevel / progress.xpForNextLevel, 1) * 100}%` }]} />
              </View>
            </View>
          ) : null}
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open profile. Level ${progress?.level ?? 1}. Money status: ${TIER_LABEL[tier]}`}
        hitSlop={4}
        onPress={() => router.navigate('/profile')}
        style={styles.avatar}
      >
        <RetroAvatar avatar={user?.avatar} tier={tier} size={ms(36)} cue={cue} bubbleSide="right" />
        {progress ? (
          <View style={styles.avatarBadge}>
            <Text style={styles.avatarBadgeText}>{progress.level}</Text>
          </View>
        ) : null}
      </Pressable>

      {menuOpen ? (
        <SidebarModal onClose={() => setMenuOpen(false)}>
          {(close) => (
            <>
              <SheetHeader title="Menu" onClose={close} />
              {MENU.map((item) => (
                <Pressable
                  key={item.label}
                  accessibilityRole="link"
                  onPress={() => {
                    close();
                    router.push(item.href);
                  }}
                  style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                >
                  <PixelIcon name={item.icon} size={ms(20)} />
                  <Text style={styles.menuItemLabel}>{item.label}</Text>
                </Pressable>
              ))}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  close();
                  // Clearing the session flips the root layout's route guard, which moves the user to the sign-in screen.
                  signOut();
                }}
                style={({ pressed }) => [styles.menuItem, styles.logout, pressed && styles.pressed]}
              >
                <PixelIcon name="Lock" size={ms(20)} />
                <Text style={[styles.menuItemLabel, styles.logoutText]}>Logout</Text>
              </Pressable>
            </>
          )}
        </SidebarModal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    // Above the screen content, so the avatar's speech bubble can overlap it.
    zIndex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[3]),
    paddingHorizontal: ms(gutter),
    paddingBottom: ms(space[2]),
    backgroundColor: color.surface,
    borderBottomWidth: ms(4),
    borderColor: color.border,
  },
  iconButton: { width: ms(44), height: ms(44), alignItems: 'center', justifyContent: 'center', backgroundColor: color.surfaceHigh, borderWidth: ms(4), borderColor: color.border },
  pressed: { transform: [{ translateY: 2 }] },
  center: { flex: 1, alignItems: 'center' },
  title: { textAlign: 'center', fontFamily: font.heading, fontSize: ms(text.headlineMd.fontSize), color: color.primary, textTransform: 'uppercase' },
  avatar: { width: ms(44), height: ms(44), borderWidth: ms(4), borderColor: color.border, backgroundColor: color.secondaryContainer, boxShadow: shadow.toggleActive },
  levelRow: { flexDirection: 'row', alignItems: 'center', marginTop: ms(space[1]) },
  xpTrack: { flex: 1, height: ms(8), backgroundColor: color.surfaceLowest, borderWidth: ms(2), borderColor: color.border },
  xpFill: { height: '100%', backgroundColor: color.tertiary },
  avatarBadge: {
    position: 'absolute',
    right: ms(-8),
    bottom: ms(-8),
    minWidth: ms(20),
    height: ms(20),
    paddingHorizontal: ms(4),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
    borderWidth: ms(2),
    borderColor: color.border,
  },
  avatarBadgeText: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.onPrimary },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[3]),
    minHeight: ms(52),
    paddingHorizontal: ms(space[3]),
    backgroundColor: color.surfaceLow,
    borderWidth: ms(4),
    borderColor: color.border,
  },
  menuItemPressed: { backgroundColor: color.primary, transform: [{ translateY: 2 }] },
  menuItemLabel: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.onSurface, textTransform: 'uppercase', letterSpacing: 0.8 },
  logout: { backgroundColor: color.errorContainer, marginTop: 'auto' },
  logoutText: { color: color.onErrorContainer },
});
