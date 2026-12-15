import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { useDisplaySettings } from '../../hooks/useDisplaySettings';
import { color, font, shadow, space, text } from '../../theme';
import { Card } from '../Card';
import { PixelIcon } from '../PixelIcon';
import { ProgressBar } from '../ProgressBar';

const MASK = '*****';

const num = (amount: number, digits = 0): string => Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

function Tile({ label, value, positive }: { label: string; value: string; positive: boolean }) {
  const accent = positive ? color.primary : color.error;
  return (
    <View style={[styles.tile, { borderLeftColor: accent }]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.tileValue, { color: accent }]}>{value}</Text>
    </View>
  );
}

export interface StatusCardProps {
  isLoading: boolean;
  totalIncome: number;
  totalExpenses: number;
  netYield: number;
  totalBudget: number;
  usagePercent: number;
  budgetLeft: number;
  onNetYieldPress: () => void;
}

// "Status" summary card (home redesign, variant A): net yield hero, loot gained / gold spent tiles and budget usage.
export function StatusCard({ isLoading, totalIncome, totalExpenses, netYield, totalBudget, usagePercent, budgetLeft, onNetYieldPress }: StatusCardProps) {
  const { showIncome, showExpense } = useDisplaySettings();
  // null follows the "show income/expense" settings; the eye toggle overrides them for every value on the card.
  const [override, setOverride] = useState<boolean | null>(null);
  const incomeHidden = override ?? !showIncome;
  const expenseHidden = override ?? !showExpense;
  const yieldHidden = override ?? false;
  const anyHidden = incomeHidden || expenseHidden || yieldHidden;
  const yieldColor = netYield >= 0 ? color.primary : color.error;

  return (
    <Card style={styles.card}>
      <View style={styles.topRow}>
        <Text style={styles.label} accessibilityRole="header">
          Net Yield
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={anyHidden ? 'Show amounts' : 'Hide amounts'}
          onPress={() => setOverride(!anyHidden)}
          style={({ pressed }) => [styles.eye, pressed && styles.eyePressed]}
        >
          <PixelIcon name={anyHidden ? 'EyeOff' : 'Eye'} size={ms(22)} />
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.skeletonHero} />
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="Adjust balance" hitSlop={8} onPress={onNetYieldPress} style={styles.hero}>
          {yieldHidden ? (
            <Text style={[styles.heroText, { color: yieldColor }]}>{MASK}</Text>
          ) : (
            <>
              <PixelIcon name="Coins" size={ms(30)} />
              <Text style={[styles.heroText, { color: yieldColor }]}>
                {netYield >= 0 ? '+' : '-'}
                {num(netYield, 2)}
              </Text>
            </>
          )}
        </Pressable>
      )}

      <View style={styles.tiles}>
        <Tile label="Loot Gained" value={isLoading ? '' : incomeHidden ? MASK : `+${num(totalIncome)}`} positive />
        <Tile label="Gold Spent" value={isLoading ? '' : expenseHidden ? MASK : `-${num(totalExpenses)}`} positive={false} />
      </View>

      {totalBudget > 0 && (
        <View style={styles.budget}>
          <ProgressBar value={isLoading ? 0 : usagePercent} max={100} blocks={20} variant={usagePercent >= 90 ? 'error' : 'primary'} />
          <View style={styles.budgetNote}>
            <Text style={styles.note}>{expenseHidden ? MASK : budgetLeft >= 0 ? `${num(budgetLeft)} LEFT` : `OVER BY ${num(budgetLeft)}`}</Text>
            <Text style={styles.note}>
              {usagePercent.toFixed(0)}% OF {num(totalBudget)}
            </Text>
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: ms(space[4]), gap: ms(space[4]) },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(16), color: color.onSurfaceVariant, textTransform: 'uppercase', letterSpacing: 1.4 },
  eye: {
    width: ms(44),
    height: ms(44),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceHigh,
    borderWidth: ms(4),
    borderColor: color.border,
    boxShadow: shadow.button.ghost,
  },
  eyePressed: { boxShadow: shadow.button.pressed },
  hero: { flexDirection: 'row', alignItems: 'center', gap: ms(space[2]) },
  heroText: { fontFamily: font.heading, fontSize: ms(34), lineHeight: ms(40), textShadowColor: color.border, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 },
  skeletonHero: { height: ms(40), width: '60%', backgroundColor: color.surfaceHighest },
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
  tileValue: { fontFamily: font.mono, fontSize: ms(16), lineHeight: ms(22) },
  budget: { gap: ms(space[2]) },
  budgetNote: { flexDirection: 'row', justifyContent: 'space-between' },
  note: { fontFamily: font.mono, fontSize: ms(11), color: color.onSurfaceVariant },
});
