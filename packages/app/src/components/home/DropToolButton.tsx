import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { color, font, shadow, space } from '../../theme';
import { PixelIcon, type PixelIconName } from '../PixelIcon';

export interface DropToolButtonProps {
  icon: PixelIconName;
  /** Without a label the button is a square icon button. */
  label?: string;
  /** Count shown next to the label, e.g. active filters. Hidden at 0. */
  badge?: number;
  /** Pressed-in look for toggles whose panel is open. */
  active?: boolean;
  accessibilityLabel: string;
  onPress: () => void;
}

// Beveled pixel button for the Drops toolbar (search, filters, sort).
export function DropToolButton({ icon, label, badge = 0, active = false, accessibilityLabel, onPress }: DropToolButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.button, label ? styles.withLabel : styles.square, (active || pressed) && styles.pressed]}
    >
      <PixelIcon name={icon} size={ms(16)} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {badge > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(space[2]),
    height: ms(40),
    backgroundColor: color.surfaceHigh,
    borderWidth: ms(3),
    borderColor: color.border,
    boxShadow: shadow.button.ghost,
  },
  square: { width: ms(40) },
  withLabel: { paddingHorizontal: ms(space[3]) },
  pressed: { boxShadow: shadow.button.pressed, transform: [{ translateY: 1 }] },
  label: { fontFamily: font.heading, fontSize: ms(13), color: color.onSurface, textTransform: 'uppercase', letterSpacing: 0.8 },
  badge: { backgroundColor: color.primary, borderWidth: ms(2), borderColor: color.border, paddingHorizontal: ms(5) },
  badgeText: { fontFamily: font.mono, fontSize: ms(10), color: color.onPrimary },
});
