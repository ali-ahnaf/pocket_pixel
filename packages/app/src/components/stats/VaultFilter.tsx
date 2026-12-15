import type { VaultDto } from '@expense-tracker/shared';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { toPixelIcon } from '../../lib/iconMapper';
import { color, font, shadow, space, text } from '../../theme';
import { BottomSheetModal } from '../BottomSheetModal';
import { Button } from '../Button';
import { PixelIcon, type PixelIconName } from '../PixelIcon';

interface OptionProps {
  label: string;
  icon: PixelIconName;
  checked: boolean;
  onPress: () => void;
}

function Option({ label, icon, checked, onPress }: OptionProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, checked && styles.optionChecked, pressed && styles.pressed]}
    >
      <PixelIcon name={icon} size={ms(20)} />
      <Text style={styles.optionText} numberOfLines={1}>
        {label}
      </Text>
      <View style={[styles.box, checked && styles.boxChecked]}>{checked ? <PixelIcon name="Check" size={ms(14)} /> : null}</View>
    </Pressable>
  );
}

export interface VaultFilterProps {
  vaults: VaultDto[];
  /** Empty means every vault. */
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}

// Multi-select vault dropdown. The sheet stays open while picking, unlike the single-select Dropdown.
export function VaultFilter({ vaults, selectedIds, onChange }: VaultFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const selected = vaults.filter((v) => selectedIds.includes(v.id));
  const summary = selected.length === 0 ? 'All vaults' : selected.length === 1 ? selected[0].name : `${selected.length} vaults`;
  const toggle = (id: string): void => onChange(selectedIds.includes(id) ? selectedIds.filter((v) => v !== id) : [...selectedIds, id]);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Source vaults: ${summary}`}
        accessibilityState={{ expanded: isOpen }}
        onPress={() => setIsOpen(true)}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <Text style={styles.triggerLabel}>Source vaults</Text>
        <Text style={styles.triggerValue} numberOfLines={1}>
          {summary}
        </Text>
        <PixelIcon name="ChevronDown" size={ms(16)} />
      </Pressable>

      {isOpen ? (
        <BottomSheetModal onClose={() => setIsOpen(false)}>
          {(close) => (
            <>
              <Text style={styles.triggerLabel} accessibilityRole="header">
                Source vaults
              </Text>
              <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
                <Option label="All vaults" icon="Vault" checked={selected.length === 0} onPress={() => onChange([])} />
                {vaults.map((v) => (
                  <Option key={v.id} label={v.name} icon={toPixelIcon(v.icon || 'Briefcase')} checked={selectedIds.includes(v.id)} onPress={() => toggle(v.id)} />
                ))}
              </ScrollView>
              <Button label="Done" onPress={close} />
            </>
          )}
        </BottomSheetModal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    minHeight: ms(48),
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[3]),
    paddingHorizontal: ms(space[3]),
    backgroundColor: color.surface,
    borderWidth: ms(4),
    borderColor: color.border,
    boxShadow: shadow.card,
  },
  pressed: { backgroundColor: color.surfaceHighest },
  triggerLabel: { fontFamily: font.mono, fontSize: ms(10), color: color.outline, textTransform: 'uppercase', letterSpacing: 1 },
  triggerValue: { flex: 1, fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurface },
  list: { maxHeight: ms(360) },
  listContent: { gap: ms(space[1]) },
  option: {
    minHeight: ms(48),
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[3]),
    paddingHorizontal: ms(space[3]),
    backgroundColor: color.surfaceLowest,
    borderWidth: ms(3),
    borderColor: color.border,
  },
  optionChecked: { borderColor: color.primary },
  optionText: { flex: 1, fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), color: color.onSurface },
  box: { width: ms(22), height: ms(22), alignItems: 'center', justifyContent: 'center', borderWidth: ms(3), borderColor: color.outline },
  boxChecked: { backgroundColor: color.primary, borderColor: color.border },
});
