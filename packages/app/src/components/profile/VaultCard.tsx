import type { VaultDto } from '@expense-tracker/shared';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { formatCurrency } from '../../lib/formatters';
import { toPixelIcon } from '../../lib/iconMapper';
import { color, font, shadow, space, text } from '../../theme';
import { Badge } from '../Badge';
import { PixelIcon } from '../PixelIcon';
import { safeColor } from './ColorPicker';

export interface VaultCardProps {
  vault: VaultDto;
  balance: number;
  /** Opens the Make default / Edit / Delete sheet. */
  onPress: (vault: VaultDto) => void;
}

// One vault row of the profile Vaults tab. The whole row opens the actions sheet.
export const VaultCard = memo(function VaultCard({ vault, balance, onPress }: VaultCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Actions for ${vault.name}`}
      onPress={() => onPress(vault)}
      style={({ pressed }) => [styles.card, vault.isDefault && styles.cardDefault, pressed && styles.pressed]}
    >
      <View style={[styles.iconBox, { backgroundColor: safeColor(vault.backgroundColor) }]}>
        <PixelIcon name={toPixelIcon(vault.icon || 'Briefcase')} size={ms(24)} />
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {vault.name}
        </Text>
        {!!vault.description && (
          <Text style={styles.description} numberOfLines={1}>
            {vault.description}
          </Text>
        )}
      </View>
      <View style={styles.side}>
        <Text style={[styles.balance, balance < 0 && styles.balanceNegative]} numberOfLines={1}>
          {balance < 0 ? '-' : ''}
          {formatCurrency(balance)}
        </Text>
        {vault.isDefault && <Badge label="Default" variant="primary" />}
      </View>
      <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.dot} />
        <View style={styles.dot} />
        <View style={styles.dot} />
      </View>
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
  cardDefault: { borderColor: color.primary },
  pressed: { backgroundColor: color.surfaceHighest, transform: [{ translateY: 2 }] },
  iconBox: { width: ms(44), height: ms(44), alignItems: 'center', justifyContent: 'center', borderWidth: ms(3), borderColor: color.border },
  info: { flex: 1, gap: ms(space[1]) },
  name: { fontFamily: font.heading, fontSize: ms(text.bodyLg.fontSize), lineHeight: ms(text.bodyLg.lineHeight), color: color.onSurface },
  description: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurfaceVariant },
  side: { alignItems: 'flex-end', gap: ms(space[1]), flexShrink: 1 },
  balance: { fontFamily: font.mono, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.primary },
  balanceNegative: { color: color.error },
  dots: { gap: ms(3) },
  dot: { width: ms(4), height: ms(4), backgroundColor: color.onSurfaceVariant },
});
