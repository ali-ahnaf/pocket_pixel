import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { BottomSheetModal } from '../BottomSheetModal';
import { toIsoDate } from '../../lib/formatters';
import { color, font, shadow, space, text } from '../../theme';
import { MONTH_NAMES } from '../../lib/stats';
import { ALL_TIME_PERIOD, currentMonthYear } from './useStats';
import { PixelIcon } from '../PixelIcon';

export const displayMonthYear = (yyyyMm: string): string => {
  if (yyyyMm === ALL_TIME_PERIOD) return 'All time';
  const [y, m] = yyyyMm.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
};

const shiftMonth = (yyyyMm: string, delta: number): string => {
  const [y, m] = yyyyMm.split('-').map(Number);
  return toIsoDate(new Date(y, m - 1 + delta, 1)).slice(0, 7);
};

export interface PeriodPickerProps {
  /** YYYY-MM, or ALL_TIME_PERIOD. */
  value: string;
  onChange: (value: string) => void;
}

// Month stepper with an all-time toggle. Tapping the label opens a sheet with a year switcher and a month grid to jump further.
export function PeriodPicker({ value, onChange }: PeriodPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => new Date().getFullYear());
  const isAllTime = value === ALL_TIME_PERIOD;
  // Where the all-time toggle returns to.
  const [lastMonth, setLastMonth] = useState(currentMonthYear);
  const isCurrent = value === currentMonthYear();
  const canGoNext = !isAllTime && value < currentMonthYear();

  const toggleAllTime = (): void => {
    if (!isAllTime) setLastMonth(value);
    onChange(isAllTime ? lastMonth : ALL_TIME_PERIOD);
  };

  return (
    <>
      <View style={styles.root}>
        <View style={styles.stepper}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            accessibilityState={{ disabled: isAllTime }}
            disabled={isAllTime}
            onPress={() => onChange(shiftMonth(value, -1))}
            style={({ pressed }) => [styles.arrow, pressed && styles.pressed, isAllTime && styles.disabled]}
          >
            <PixelIcon name="ChevronLeft" size={ms(18)} />
          </Pressable>
          <View style={styles.middle}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Period: ${displayMonthYear(value)}`} accessibilityState={{ expanded: isOpen }} hitSlop={8} onPress={() => setIsOpen(true)}>
              <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit>
                {displayMonthYear(value)}
              </Text>
            </Pressable>
            {isAllTime || isCurrent ? (
              <Text style={styles.hint}>{isAllTime ? 'Every month so far' : 'Current month'}</Text>
            ) : (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onChange(currentMonthYear())}>
                <Text style={[styles.hint, styles.hintLink]}>Back to current</Text>
              </Pressable>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            accessibilityState={{ disabled: !canGoNext }}
            disabled={!canGoNext}
            onPress={() => onChange(shiftMonth(value, 1))}
            style={({ pressed }) => [styles.arrow, pressed && styles.pressed, !canGoNext && styles.disabled]}
          >
            <PixelIcon name="ChevronRight" size={ms(18)} />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="All time"
          accessibilityState={{ selected: isAllTime }}
          onPress={toggleAllTime}
          style={({ pressed }) => [styles.all, pressed && styles.pressed, isAllTime && styles.allActive]}
        >
          <PixelIcon name="Calendar" size={ms(18)} />
          <Text style={[styles.allText, isAllTime && styles.allTextActive]}>All</Text>
        </Pressable>
      </View>

      {isOpen ? (
        <BottomSheetModal onClose={() => setIsOpen(false)}>
          {(close) => {
            const pick = (next: string): void => {
              onChange(next);
              close();
            };
            return (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isAllTime }}
                  onPress={() => pick(ALL_TIME_PERIOD)}
                  style={[styles.cell, styles.allTime, isAllTime && styles.cellActive]}
                >
                  <Text style={[styles.allTimeText, isAllTime && styles.cellTextActive]}>ALL TIME</Text>
                </Pressable>

                <View style={styles.yearRow}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Previous year" hitSlop={12} onPress={() => setPickerYear((y) => y - 1)} style={styles.yearButton}>
                    <PixelIcon name="ChevronLeft" size={ms(20)} />
                  </Pressable>
                  <Text style={styles.year}>{pickerYear}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Next year" hitSlop={12} onPress={() => setPickerYear((y) => y + 1)} style={styles.yearButton}>
                    <PixelIcon name="ChevronRight" size={ms(20)} />
                  </Pressable>
                </View>

                <View style={styles.grid}>
                  {MONTH_NAMES.map((mon, i) => {
                    const monthValue = `${pickerYear}-${String(i + 1).padStart(2, '0')}`;
                    const isActive = value === monthValue;
                    return (
                      <Pressable
                        key={mon}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive }}
                        onPress={() => pick(monthValue)}
                        style={[styles.cell, styles.month, isActive && styles.cellActive]}
                      >
                        <Text style={[styles.cellText, isActive && styles.cellTextActive]}>{mon}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            );
          }}
        </BottomSheetModal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', gap: ms(space[2]) },
  stepper: { flex: 1, minHeight: ms(52), flexDirection: 'row', backgroundColor: color.surface, borderWidth: ms(4), borderColor: color.border, boxShadow: shadow.card },
  arrow: { width: ms(40), alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: ms(2) },
  label: { fontFamily: font.heading, fontSize: ms(14), lineHeight: ms(18), color: color.primary, textTransform: 'uppercase' },
  hint: { fontFamily: font.mono, fontSize: ms(9), color: color.outline, textTransform: 'uppercase' },
  hintLink: { color: color.tertiary, textDecorationLine: 'underline' },
  all: { width: ms(52), alignItems: 'center', justifyContent: 'center', gap: ms(2), backgroundColor: color.surface, borderWidth: ms(4), borderColor: color.border, boxShadow: shadow.card },
  allActive: { backgroundColor: color.tertiary },
  allText: { fontFamily: font.mono, fontSize: ms(9), color: color.onSurface, textTransform: 'uppercase' },
  allTextActive: { color: color.onTertiaryContainer },
  pressed: { backgroundColor: color.surfaceHighest },
  disabled: { opacity: 0.35 },
  cell: { minHeight: ms(44), alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: color.border, backgroundColor: color.surface },
  cellActive: { backgroundColor: color.primary, boxShadow: shadow.card },
  allTime: { padding: ms(space[2]) },
  allTimeText: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), color: color.onSurface, textTransform: 'uppercase' },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: color.surfaceLow, borderWidth: 2, borderColor: color.border, padding: ms(space[1]) },
  yearButton: { width: ms(36), height: ms(36), alignItems: 'center', justifyContent: 'center' },
  year: { fontFamily: font.heading, fontSize: ms(18), color: color.onSurface },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: ms(space[2]) },
  month: { width: '31%' },
  cellText: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), color: color.onSurface },
  cellTextActive: { color: color.onPrimary },
});
