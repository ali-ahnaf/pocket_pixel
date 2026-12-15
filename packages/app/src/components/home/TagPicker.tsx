import type { TagDto } from '@expense-tracker/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { useLocalUserId } from '../../hooks/DatabaseProvider';
import { toPixelIcon } from '../../lib/iconMapper';
import { logger, tagsService } from '../../services';
import { color, font, shadow, space } from '../../theme';
import { Input } from '../Input';
import { PixelIcon } from '../PixelIcon';

export interface TagPickerProps {
  tags: TagDto[];
  selected: TagDto[];
  onChange: (selected: TagDto[]) => void;
  /** The log sheet stores new tag names in upper case, the edit sheet keeps them as typed. */
  uppercase?: boolean;
  /** Smaller chip text and icons, for the log sheet. */
  compact?: boolean;
}

const SUGGESTION_LIMIT = 5;

// Selected chips, search input, up to 5 suggestions and "CREATE:" chip, shared by the log and edit sheets on the web.
// An empty search shows the most recently used tags; typing searches all tags.
export function TagPicker({ tags, selected, onChange, uppercase = false, compact = false }: TagPickerProps) {
  const iconSize = ms(compact ? 12 : 16);
  const glyphSize = ms(compact ? 8 : 12);
  const userId = useLocalUserId();
  const [available, setAvailable] = useState(tags);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [input, setInput] = useState('');

  useEffect(() => {
    tagsService.listRecent(userId, SUGGESTION_LIMIT).then(
      (recent) => setRecentIds(recent.map((t) => t.id)),
      (err) => logger.error('Load recent tags failed', { err }),
    );
  }, [userId]);

  const typed = uppercase ? input.trim().toUpperCase() : input.trim();
  const unselected = available.filter((tag) => !selected.some((t) => t.id === tag.id));
  const recent = recentIds.map((id) => unselected.find((t) => t.id === id)).filter((t): t is TagDto => t !== undefined);
  const pool = input === '' && recent.length > 0 ? recent : unselected.filter((tag) => tag.name.toLowerCase().includes(input.toLowerCase()));
  const suggestions = pool.slice(0, SUGGESTION_LIMIT);
  const sameName = (t: TagDto): boolean => t.name.toLowerCase() === typed.toLowerCase();
  const showCreate = typed !== '' && !suggestions.some(sameName) && !selected.some(sameName);

  const toggle = (tag: TagDto): void => {
    if (selected.some((t) => t.id === tag.id)) {
      onChange(selected.filter((t) => t.id !== tag.id));
    } else {
      onChange([...selected, tag]);
      setInput('');
    }
  };

  const submit = async (): Promise<void> => {
    if (!typed || selected.some((t) => t.name === typed)) return;
    const existing = available.find((t) => t.name === typed);
    if (existing) return toggle(existing);
    try {
      const created = await tagsService.create(userId, { name: typed });
      setAvailable([...available, created]);
      onChange([...selected, created]);
      setInput('');
    } catch (err) {
      logger.error('Create tag failed', { err });
    }
  };

  return (
    <View>
      {selected.length > 0 && (
        <View style={styles.chips}>
          {selected.map((tag) => (
            <Pressable
              key={tag.id}
              accessibilityRole="button"
              accessibilityLabel={`Remove tag ${tag.name}`}
              onPress={() => toggle(tag)}
              style={({ pressed }) => [styles.selectedChip, compact && styles.compactChip, { backgroundColor: tag.backgroundColor ?? color.outline }, pressed && styles.pressed]}
            >
              <PixelIcon name={toPixelIcon(tag.icon || 'Hash')} size={iconSize} />
              <Text style={[styles.selectedText, compact && styles.compactText]}>{tag.name}</Text>
              <PixelIcon name="X" size={glyphSize} />
            </Pressable>
          ))}
        </View>
      )}

      <Input
        placeholder="Search or create tag..."
        value={input}
        onChangeText={setInput}
        onSubmitEditing={submit}
        submitBehavior="submit"
        returnKeyType="done"
        autoCapitalize={uppercase ? 'characters' : 'none'}
      />

      {suggestions.length > 0 && (
        <View style={[styles.chips, styles.below]}>
          {suggestions.map((tag) => {
            const tint = tag.backgroundColor ?? color.outline;
            return (
              <Pressable
                key={tag.id}
                accessibilityRole="button"
                accessibilityLabel={`Add tag ${tag.name}`}
                onPress={() => toggle(tag)}
                style={({ pressed }) => [styles.suggestion, compact && styles.compactChip, { backgroundColor: `${tint}20`, borderColor: tint }, pressed && styles.pressed]}
              >
                <PixelIcon name={toPixelIcon(tag.icon || 'Hash')} size={iconSize} />
                <Text style={[styles.suggestionText, compact && styles.compactText, { color: tint }]}>{tag.name}</Text>
                <PixelIcon name="Plus" size={glyphSize} />
              </Pressable>
            );
          })}
        </View>
      )}

      {showCreate && (
        <Pressable accessibilityRole="button" onPress={submit} style={({ pressed }) => [styles.create, compact && styles.compactCreate, pressed && styles.pressed]}>
          <Text style={[styles.createText, compact && styles.compactText]}>CREATE: {typed} +</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: ms(space[2]), marginBottom: ms(space[3]) },
  below: { marginTop: ms(space[3]), marginBottom: 0 },
  pressed: { transform: [{ translateY: 2 }] },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[1]),
    borderWidth: ms(4),
    borderColor: color.border,
    paddingHorizontal: ms(space[2]),
    paddingVertical: ms(space[1]),
    boxShadow: shadow.coin,
  },
  selectedText: { fontFamily: font.mono, fontSize: ms(12), color: color.onSurface },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: ms(space[1]), borderWidth: ms(4), paddingHorizontal: ms(space[2]), paddingVertical: ms(space[1]) },
  suggestionText: { fontFamily: font.mono, fontSize: ms(12) },
  compactChip: { borderWidth: ms(3), paddingVertical: ms(2) },
  compactText: { fontSize: ms(10) },
  compactCreate: { borderStyle: 'dashed', borderWidth: ms(3), paddingVertical: ms(2) },
  create: {
    alignSelf: 'flex-start',
    marginTop: ms(space[3]),
    backgroundColor: color.surfaceHighest,
    borderWidth: ms(4),
    borderColor: color.border,
    paddingHorizontal: ms(space[3]),
    paddingVertical: ms(space[1]),
  },
  createText: { fontFamily: font.mono, fontSize: ms(12), color: color.primary },
});
