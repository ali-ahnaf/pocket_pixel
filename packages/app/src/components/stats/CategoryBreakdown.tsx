import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { formatCoins } from '../../lib/formatters';
import type { Allocation } from '../../lib/stats';
import { color, font, space, text } from '../../theme';
import { PixelIcon } from '../PixelIcon';
import { CHART_MAX_SERIES, CHART_OVERFLOW_COLOR, seriesColorAt } from './chartPalette';

function Row({ label, amount, percent, swatch }: Allocation & { swatch: string }) {
  return (
    <View style={styles.row}>
      <View style={[styles.swatch, { backgroundColor: swatch }]} />
      <Text style={styles.name} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.amount}>{formatCoins(amount)}</Text>
      <Text style={styles.percent}>{percent}%</Text>
    </View>
  );
}

// Expense share per tag: one stacked bar, then the biggest tags. Tags past the palette share one gray "Other" row that expands.
export function CategoryBreakdown({ allocation }: { allocation: Allocation[] }) {
  const [showRest, setShowRest] = useState(false);
  // Folding a single leftover tag would hide its name for no gain.
  const topCount = allocation.length === CHART_MAX_SERIES + 1 ? allocation.length : CHART_MAX_SERIES;
  const top = allocation.slice(0, topCount);
  const rest = allocation.slice(topCount);
  const restAmount = rest.reduce((sum, a) => sum + a.amount, 0);
  const restPercent = rest.reduce((sum, a) => sum + a.percent, 0);

  return (
    <View style={styles.root}>
      <View style={styles.stack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {top.map((a, i) => (
          <View key={a.label} style={[styles.slice, { flex: a.amount, backgroundColor: seriesColorAt(i) }]} />
        ))}
        {rest.length > 0 && <View style={[styles.slice, { flex: restAmount, backgroundColor: CHART_OVERFLOW_COLOR }]} />}
      </View>

      {top.map((a, i) => (
        <Row key={a.label} {...a} swatch={seriesColorAt(i)} />
      ))}
      {rest.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showRest }} onPress={() => setShowRest((v) => !v)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <View style={[styles.swatch, { backgroundColor: CHART_OVERFLOW_COLOR }]} />
          <View style={styles.other}>
            <Text style={styles.otherText}>Other ({rest.length})</Text>
            <PixelIcon name={showRest ? 'ChevronDown' : 'ChevronRight'} size={ms(12)} />
          </View>
          <Text style={styles.amount}>{formatCoins(restAmount)}</Text>
          <Text style={styles.percent}>{restPercent}%</Text>
        </Pressable>
      )}
      {showRest && rest.map((a) => <Row key={a.label} {...a} swatch={CHART_OVERFLOW_COLOR} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: ms(space[2]) },
  stack: { flexDirection: 'row', height: ms(30), padding: ms(3), gap: ms(3), backgroundColor: color.border, marginBottom: ms(space[1]) },
  slice: { minWidth: ms(3) },
  row: {
    minHeight: ms(44),
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[2]),
    paddingHorizontal: ms(space[3]),
    backgroundColor: color.surfaceLowest,
    borderWidth: ms(3),
    borderColor: color.border,
  },
  pressed: { backgroundColor: color.surfaceHighest },
  swatch: { width: ms(14), height: ms(14), borderWidth: 2, borderColor: color.border },
  name: { flex: 1, fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurface },
  other: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: ms(space[2]) },
  otherText: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurface },
  amount: { fontFamily: font.mono, fontSize: ms(13), color: color.onSurface },
  percent: { width: ms(38), textAlign: 'right', fontFamily: font.mono, fontSize: ms(11), color: color.outline },
});
