import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { color, font, shadow, space, text } from '../../theme';

export type ProfileTab = 'vaults' | 'quests' | 'tags';

const TABS: { key: ProfileTab; label: string }[] = [
  { key: 'vaults', label: 'Vaults' },
  { key: 'quests', label: 'Quests' },
  { key: 'tags', label: 'Tags' },
];

export interface ProfileTabsProps {
  value: ProfileTab;
  onChange: (tab: ProfileTab) => void;
  counts: Record<ProfileTab, number>;
}

// Sticky switcher that replaces the three collapsible sections. Opaque so rows scroll under it.
export function ProfileTabs({ value, onChange, counts }: ProfileTabsProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.track} accessibilityRole="tablist">
        {TABS.map(({ key, label }) => {
          const selected = key === value;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}, ${counts[key]}`}
              onPress={() => onChange(key)}
              style={[styles.tab, selected && styles.selected]}
            >
              <Text style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
              <View style={[styles.count, selected && styles.countSelected]}>
                <Text style={[styles.countText, selected && styles.countTextSelected]}>{counts[key]}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: color.bg, paddingVertical: ms(space[3]) },
  track: { flexDirection: 'row', gap: ms(space[1]), padding: ms(space[1]), backgroundColor: color.border },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ms(space[2]), minHeight: ms(48), backgroundColor: color.surface, boxShadow: shadow.card },
  selected: { backgroundColor: color.primary, boxShadow: shadow.button.pressed },
  label: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.lineHeight), color: color.onSurfaceVariant, textTransform: 'uppercase' },
  labelSelected: { color: color.onPrimary },
  count: { paddingHorizontal: ms(space[1]), backgroundColor: color.surfaceLowest },
  countSelected: { backgroundColor: color.onPrimary },
  countText: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.lineHeight), color: color.outline },
  countTextSelected: { color: color.primary },
});
