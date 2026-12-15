import type { RecurringDto } from '@expense-tracker/shared';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { formatCurrency } from '../../lib/formatters';
import { color, font, shadow, space, text } from '../../theme';
import { Badge } from '../Badge';
import { PixelIcon } from '../PixelIcon';

export interface QuestRowProps {
  quest: RecurringDto;
  /** Opens the edit sheet, which also holds Delete. */
  onPress: (quest: RecurringDto) => void;
}

// One recurring quest row of the profile Quests tab.
export const QuestRow = memo(function QuestRow({ quest, onPress }: QuestRowProps) {
  const isExpense = quest.type === 'expense';
  const title = quest.title || '';
  const tags = quest.tags.map((tag) => `#${tag.name}`).join(' ');

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${title}`} onPress={() => onPress(quest)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={[styles.iconBox, isExpense ? styles.iconExpense : styles.iconIncome]}>
        <PixelIcon name={isExpense ? 'ArrowDownRight' : 'ArrowUpRight'} size={ms(22)} />
      </View>
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {!!tags && (
          <Text style={styles.tags} numberOfLines={1}>
            {tags}
          </Text>
        )}
      </View>
      <View style={styles.side}>
        <Text style={[styles.amount, isExpense ? styles.expense : styles.income]} numberOfLines={1}>
          {isExpense ? '-' : '+'} {formatCurrency(Number(quest.amount))}
        </Text>
        <Badge label={quest.interval} icon="Calendar" />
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
  pressed: { backgroundColor: color.surfaceHighest, transform: [{ translateY: 2 }] },
  iconBox: { width: ms(44), height: ms(44), alignItems: 'center', justifyContent: 'center', borderWidth: ms(3), borderColor: color.border },
  iconExpense: { backgroundColor: color.error },
  iconIncome: { backgroundColor: color.primary },
  info: { flex: 1, gap: ms(space[1]) },
  title: { fontFamily: font.heading, fontSize: ms(text.bodyLg.fontSize), lineHeight: ms(text.bodyLg.lineHeight), color: color.onSurface },
  tags: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurfaceVariant },
  side: { alignItems: 'flex-end', gap: ms(space[1]), flexShrink: 1 },
  amount: { fontFamily: font.mono, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight) },
  expense: { color: color.error },
  income: { color: color.primary },
});
