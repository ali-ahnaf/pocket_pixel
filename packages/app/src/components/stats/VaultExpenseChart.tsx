import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { color, font, space, text } from '../../theme';
import { type ChartSeries, seriesColorAt } from './chartPalette';

export interface VaultExpenseChartProps {
  /** Self-describing bucket names, e.g. "Nov 9" or "Nov 2026". */
  readonly labels: readonly string[];
  readonly series: readonly ChartSeries[];
  readonly formatValue: (value: number) => string;
}

const compactValue = (value: number): string => {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}k`;
  return String(Math.round(value));
};

/** Rounds the axis top up to a half step of its magnitude: 507 becomes 550, 4,620 becomes 5,000. */
const niceMax = (value: number): number => {
  const step = 10 ** Math.floor(Math.log10(Math.max(value, 10))) / 2;
  return Math.ceil(value / step) * step;
};

// Each bucket is a stacked bar of the vault series. The readout on top shows one bucket's breakdown: the biggest until another bar is tapped.
export function VaultExpenseChart({ labels, series, formatValue }: VaultExpenseChartProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const stackTotals = labels.map((_, i) => series.reduce((sum, s) => sum + s.values[i], 0));
  const max = Math.max(...stackTotals);
  const top = niceMax(max);
  // The bucket count changes with the period, so drop a selection that no longer exists.
  const selected = picked !== null && picked < labels.length ? picked : stackTotals.indexOf(max);
  const rows = series
    .map((s, index) => ({ name: s.name, color: seriesColorAt(index), value: s.values[selected] }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value);
  const ticks = [...new Set([0, Math.floor((labels.length - 1) / 2), labels.length - 1])];

  return (
    <View style={styles.root}>
      <View style={styles.detail} accessibilityLiveRegion="polite">
        <View style={styles.detailRow}>
          <Text style={styles.detailHeading}>{labels[selected]}</Text>
          <Text style={styles.detailTotal}>{formatValue(stackTotals[selected])}</Text>
        </View>
        {rows.length === 0 && <Text style={styles.detailValue}>No expenses</Text>}
        {rows.map((row) => (
          <View key={row.color} style={styles.detailRow}>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: row.color }]} />
              <Text style={styles.detailName} numberOfLines={1}>
                {row.name}
              </Text>
            </View>
            <Text style={styles.detailValue}>{formatValue(row.value)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.plot}>
        <View style={styles.yAxis}>
          <Text style={styles.axisText}>{compactValue(top)}</Text>
          <Text style={styles.axisText}>{compactValue(top / 2)}</Text>
          <Text style={styles.axisText}>0</Text>
        </View>
        <View style={styles.bars}>
          {labels.map((label, i) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${formatValue(stackTotals[i])}`}
              accessibilityState={{ selected: selected === i }}
              onPress={() => setPicked(i)}
              style={[styles.column, selected === i && styles.columnSelected]}
            >
              {series.map((s, index) => (s.values[i] > 0 ? <View key={index} style={[styles.segment, { height: `${(s.values[i] / top) * 100}%`, backgroundColor: seriesColorAt(index) }]} /> : null))}
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.xAxis}>
        {ticks.map((i) => (
          <Text key={i} style={styles.axisText}>
            {labels[i]}
          </Text>
        ))}
      </View>

      {series.length > 1 && (
        <View style={styles.legend} accessibilityLabel="Chart legend">
          {series.map((s, index) => (
            <View key={index} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: seriesColorAt(index) }]} />
              <Text style={styles.legendText}>{s.name}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: ms(space[3]) },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: ms(space[4]), rowGap: ms(space[1]) },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: ms(space[2]), flexShrink: 1 },
  swatch: { width: ms(12), height: ms(12), borderWidth: 2, borderColor: color.border },
  legendText: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurfaceVariant },
  plot: { flexDirection: 'row', height: ms(160), gap: ms(space[1]) },
  yAxis: { width: ms(36), justifyContent: 'space-between', alignItems: 'flex-end' },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: ms(1), borderLeftWidth: 2, borderBottomWidth: 2, borderColor: color.border },
  column: { flex: 1, height: '100%', justifyContent: 'flex-start', flexDirection: 'column-reverse' },
  columnSelected: { backgroundColor: color.outlineVariant },
  segment: { width: '100%' },
  xAxis: { flexDirection: 'row', justifyContent: 'space-between', marginLeft: ms(40) },
  axisText: { fontFamily: font.body, fontSize: ms(10), color: color.outline },
  detail: { backgroundColor: color.surfaceLowest, borderWidth: ms(3), borderColor: color.border, padding: ms(space[3]), gap: ms(space[1]) },
  detailHeading: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.onSurfaceVariant, textTransform: 'uppercase' },
  detailTotal: { fontFamily: font.mono, fontSize: ms(14), color: color.error },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: ms(space[3]) },
  detailName: { flexShrink: 1, fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurface },
  detailValue: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurfaceVariant },
});
