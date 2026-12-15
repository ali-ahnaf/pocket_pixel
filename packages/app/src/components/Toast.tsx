import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ms } from 'react-native-size-matters';
import { color, font, gutter, shadow, space, text } from '../theme';
import { PixelIcon, PixelIconName } from './PixelIcon';

const VISIBLE_MS = 3000;

export type ToastPosition = 'top' | 'bottom';
export type ToastKind = 'info' | 'success' | 'xp' | 'levelup' | 'error';

const KINDS: Record<ToastKind, { label: string; icon: PixelIconName; accent: string }> = {
  info: { label: 'Info', icon: 'MessageCircle', accent: color.outline },
  success: { label: 'Done', icon: 'Check', accent: color.primary },
  xp: { label: 'XP', icon: 'Sparkles', accent: color.secondary },
  levelup: { label: 'Level up', icon: 'TrendingUp', accent: color.tertiary },
  error: { label: 'Error', icon: 'TriangleAlert', accent: color.error },
};

// Module-level so any screen or sheet can call showToast without a context provider. One toast at a time; a new one replaces the current one.
let show: ((message: string, kind: ToastKind, position: ToastPosition) => void) | null = null;

export const showToast = (message: string, kind: ToastKind = 'info', position: ToastPosition = 'top'): void => show?.(message, kind, position);

/** Mount once at the app root. Renders the latest `showToast` message near the top (default) or bottom of the screen. */
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const [kind, setKind] = useState<ToastKind>('info');
  const [position, setPosition] = useState<ToastPosition>('top');
  const [opacity] = useState(() => new Animated.Value(0));
  // 1 -> 0 over the toast's lifetime; drives the countdown strip.
  const [remaining] = useState(() => new Animated.Value(1));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    show = (next, nextKind, nextPosition) => {
      clearTimeout(timer);
      setMessage(next);
      setKind(nextKind);
      setPosition(nextPosition);
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      remaining.setValue(1);
      Animated.timing(remaining, { toValue: 0, duration: VISIBLE_MS, easing: Easing.linear, useNativeDriver: false }).start();
      timer = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(({ finished }) => finished && setMessage(null)), VISIBLE_MS);
    };
    return () => {
      show = null;
      clearTimeout(timer);
    };
  }, [opacity, remaining]);

  if (!message) return null;
  const { label, icon, accent } = KINDS[kind];
  const slide = opacity.interpolate({ inputRange: [0, 1], outputRange: [position === 'top' ? -ms(16) : ms(16), 0] });
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[styles.toast, position === 'top' ? { top: insets.top + ms(space[2]) } : { bottom: insets.bottom + ms(space[2]) }, { opacity, transform: [{ translateY: slide }] }]}
    >
      <View style={[styles.tile, { backgroundColor: accent }]}>
        <PixelIcon name={icon} size={ms(28)} />
      </View>
      <View style={styles.body}>
        <Text style={[styles.label, { color: accent }]}>{label}</Text>
        <Text style={styles.text}>{message}</Text>
      </View>
      <Animated.View style={[styles.timer, { backgroundColor: accent, width: remaining.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: ms(gutter),
    right: ms(gutter),
    flexDirection: 'row',
    backgroundColor: color.surfaceHigh,
    borderWidth: ms(4),
    borderColor: color.border,
    boxShadow: `${shadow.card}, ${shadow.popover}`,
  },
  tile: { width: ms(52), alignItems: 'center', justifyContent: 'center', borderRightWidth: ms(4), borderRightColor: color.border },
  body: { flex: 1, gap: ms(space[1]), paddingTop: ms(10), paddingBottom: ms(14), paddingHorizontal: ms(space[3]) },
  label: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.lineHeight), letterSpacing: ms(0.6), textTransform: 'uppercase' },
  text: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurface },
  timer: { position: 'absolute', left: 0, bottom: 0, height: ms(4) },
});
