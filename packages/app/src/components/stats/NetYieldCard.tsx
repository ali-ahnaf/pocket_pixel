import { StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import Svg, { Line, Polygon, Polyline } from 'react-native-svg';
import { formatCoins, formatSignedCoins } from '../../lib/formatters';
import { color, font, space, text } from '../../theme';
import { Card } from '../Card';
import { IconText } from '../IconText';

const CHART_HEIGHT = 76;
const PAD = 8;

interface SparklineProps {
  values: number[];
  startLabel: string;
  endLabel: string;
}

/** Cumulative net as a hard-edged line over a zero baseline, with the peak and the end point marked. */
function Sparkline({ values, startLabel, endLabel }: SparklineProps) {
  // A single bucket still needs two points to draw a line.
  const points = values.length === 1 ? [values[0], values[0]] : values;
  const max = Math.max(...points, 0);
  const min = Math.min(...points, 0);
  const y = (v: number): number => PAD + (1 - (v - min) / (max - min || 1)) * (CHART_HEIGHT - PAD * 2);
  const line = points.map((v, i) => `${((i / (points.length - 1)) * 100).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  const peak = Math.max(...points);
  const isPeakLate = points.indexOf(peak) > points.length / 2;
  const isPositive = points[points.length - 1] >= 0;
  const stroke = isPositive ? color.primary : color.error;

  return (
    <View style={styles.spark} accessible accessibilityLabel={`Running net from ${startLabel} to ${endLabel}, peak ${formatSignedCoins(peak)}`}>
      <Text style={[styles.axis, !isPeakLate && styles.alignRight]}>PEAK {formatSignedCoins(peak)}</Text>
      <View style={styles.plot}>
        <Svg width="100%" height="100%" viewBox={`0 0 100 ${CHART_HEIGHT}`} preserveAspectRatio="none">
          <Polygon points={`${line} 100,${y(0)} 0,${y(0)}`} fill={stroke} fillOpacity={0.14} />
          <Line x1={0} x2={100} y1={y(0)} y2={y(0)} stroke={color.outlineVariant} strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          <Polyline points={line} fill="none" stroke={color.border} strokeWidth={6} strokeLinejoin="miter" vectorEffect="non-scaling-stroke" transform="translate(0, 3)" />
          <Polyline points={line} fill="none" stroke={stroke} strokeWidth={4} strokeLinejoin="miter" vectorEffect="non-scaling-stroke" />
        </Svg>
        <View style={[styles.dot, { top: `${(y(points[points.length - 1]) / CHART_HEIGHT) * 100}%`, backgroundColor: stroke }]} />
      </View>
      <View style={styles.between}>
        <Text style={styles.axis}>{startLabel}</Text>
        <Text style={styles.axis}>{endLabel}</Text>
      </View>
    </View>
  );
}

export interface NetYieldCardProps {
  loading: boolean;
  income: number;
  expenses: number;
  /** Cumulative net per day or month, aligned with `labels`. */
  netLine: number[];
  labels: string[];
}

export function NetYieldCard({ loading, income, expenses, netLine, labels }: NetYieldCardProps) {
  const net = income - expenses;
  const isOverspent = net < 0;
  const spentPercent = income > 0 ? Math.min((expenses / income) * 100, 100) : 0;

  return (
    <Card style={styles.card}>
      <View style={styles.between}>
        <IconText icon="Gem" style={styles.label} accessibilityRole="header">
          Net yield
        </IconText>
        {!loading && income > 0 && (
          <View style={[styles.badge, isOverspent && styles.badgeOver]}>
            <Text style={[styles.badgeText, isOverspent && styles.badgeTextOver]}>
              {isOverspent ? 'Overspent' : 'Kept'} {Math.round((Math.abs(net) / income) * 100)}%
            </Text>
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.skeleton} />
      ) : (
        <Text style={[styles.hero, isOverspent && styles.error]} numberOfLines={1} adjustsFontSizeToFit>
          {net === 0 ? formatCoins(0) : formatSignedCoins(net)}
        </Text>
      )}

      {!loading && income > 0 && (
        <View style={styles.flow} accessible accessibilityLabel={`Spent ${Math.round((expenses / income) * 100)}% of income`}>
          {spentPercent > 0 && <View style={[styles.spent, { flex: spentPercent }]} />}
          {spentPercent < 100 && <View style={[styles.kept, { flex: 100 - spentPercent }]} />}
        </View>
      )}

      <View style={styles.tiles}>
        <View style={[styles.tile, styles.tileIn]}>
          <IconText icon="ArrowUpRight" iconSize={14} style={styles.label}>
            In
          </IconText>
          <Text style={[styles.tileValue, styles.primary]} numberOfLines={1} adjustsFontSizeToFit>
            {loading ? '' : formatCoins(income)}
          </Text>
        </View>
        <View style={[styles.tile, styles.tileOut]}>
          <IconText icon="ArrowDownRight" iconSize={14} style={styles.label}>
            Out
          </IconText>
          <Text style={[styles.tileValue, styles.error]} numberOfLines={1} adjustsFontSizeToFit>
            {loading ? '' : formatCoins(expenses)}
          </Text>
        </View>
      </View>

      {!loading && netLine.length > 0 && <Sparkline values={netLine} startLabel={labels[0]} endLabel={labels[labels.length - 1]} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: ms(space[4]), gap: ms(space[3]) },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(16), color: color.onSurfaceVariant, textTransform: 'uppercase', letterSpacing: 1.2 },
  badge: { backgroundColor: color.primary, borderWidth: 2, borderColor: color.border, paddingHorizontal: ms(space[2]), paddingVertical: ms(2) },
  badgeOver: { backgroundColor: color.errorContainer },
  badgeText: { fontFamily: font.mono, fontSize: ms(10), color: color.onPrimary, textTransform: 'uppercase' },
  badgeTextOver: { color: color.onErrorContainer },
  hero: {
    fontFamily: font.heading,
    fontSize: ms(34),
    lineHeight: ms(40),
    color: color.primary,
    textShadowColor: color.border,
    textShadowOffset: { width: 3, height: 3 },
    textShadowRadius: 0,
  },
  skeleton: { height: ms(40), width: '60%', backgroundColor: color.surfaceHighest },
  primary: { color: color.primary },
  error: { color: color.error },
  flow: { flexDirection: 'row', height: ms(22), padding: ms(3), gap: ms(3), backgroundColor: color.border },
  spent: { backgroundColor: color.error },
  kept: { backgroundColor: color.primary },
  tiles: { flexDirection: 'row', gap: ms(space[2]) },
  tile: {
    flex: 1,
    gap: ms(2),
    paddingHorizontal: ms(space[3]),
    paddingVertical: ms(space[2]),
    backgroundColor: color.surfaceLowest,
    borderWidth: ms(3),
    borderLeftWidth: ms(6),
    borderColor: color.border,
  },
  tileIn: { borderLeftColor: color.primary },
  tileOut: { borderLeftColor: color.error },
  tileValue: { fontFamily: font.mono, fontSize: ms(16), lineHeight: ms(22) },
  spark: { gap: ms(space[1]) },
  plot: { height: ms(CHART_HEIGHT) },
  dot: { position: 'absolute', right: 0, width: ms(12), height: ms(12), marginTop: ms(-6), borderWidth: ms(3), borderColor: color.border },
  axis: { fontFamily: font.mono, fontSize: ms(10), color: color.outline },
  alignRight: { textAlign: 'right' },
});
