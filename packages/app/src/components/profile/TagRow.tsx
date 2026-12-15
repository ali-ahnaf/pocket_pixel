import type { TagDto } from '@expense-tracker/shared';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { toPixelIcon } from '../../lib/iconMapper';
import { color, font, shadow, space, text } from '../../theme';
import { PixelIcon } from '../PixelIcon';
import { safeColor } from './ColorPicker';

export interface TagRowProps {
  tag: TagDto;
  transactionCount: number;
  /** Highest count among all tags, so the usage bar reads against the busiest one. */
  maxCount: number;
  /** Opens the edit sheet, which also holds Delete. */
  onPress: (tag: TagDto) => void;
}

// One tag row of the profile Tags tab.
export const TagRow = memo(function TagRow({ tag, transactionCount, maxCount, onPress }: TagRowProps) {
  const share = maxCount > 0 ? transactionCount / maxCount : 0;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${tag.name}`} onPress={() => onPress(tag)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={[styles.iconBox, { backgroundColor: safeColor(tag.backgroundColor) }]}>
        <PixelIcon name={toPixelIcon(tag.icon || 'Tag')} size={ms(22)} />
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {tag.name}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {transactionCount === 0 ? 'Unused' : `${transactionCount} ${transactionCount === 1 ? 'transaction' : 'transactions'}`}
        </Text>
        <View style={styles.meter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.meterFill, { width: `${share * 100}%` }]} />
        </View>
      </View>
      <PixelIcon name="Pencil" size={ms(20)} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[3]),
    padding: ms(space[3]),
    backgroundColor: color.surfaceHigh,
    borderWidth: ms(4),
    borderColor: color.outlineVariant,
    boxShadow: shadow.card,
  },
  pressed: { backgroundColor: color.surfaceHighest, transform: [{ translateY: 2 }] },
  iconBox: { width: ms(44), height: ms(44), alignItems: 'center', justifyContent: 'center', borderWidth: ms(3), borderColor: color.border },
  info: { flex: 1, gap: ms(space[1]) },
  name: { fontFamily: font.heading, fontSize: ms(text.bodyLg.fontSize), lineHeight: ms(text.bodyLg.lineHeight), color: color.onSurface },
  subtitle: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurfaceVariant },
  meter: { height: ms(8), backgroundColor: color.surfaceLowest, borderWidth: ms(2), borderColor: color.border },
  meterFill: { height: '100%', backgroundColor: color.tertiary },
});
