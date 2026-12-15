import type { VaultDto } from '@expense-tracker/shared';
import { Pressable, StyleSheet, Text } from 'react-native';
import { ms } from 'react-native-size-matters';
import { color, font, space, text } from '../../theme';
import { BottomSheetModal } from '../BottomSheetModal';
import { PixelIcon, PixelIconName } from '../PixelIcon';
import { SheetHeader } from '../SheetHeader';

export type VaultAction = 'default' | 'edit' | 'delete';

export interface VaultActionsSheetProps {
  vault: VaultDto;
  /** Called once the sheet has animated out, with null when it was dismissed without a choice. */
  onSelect: (action: VaultAction | null) => void;
}

interface Option {
  action: VaultAction;
  icon: PixelIconName;
  label: string;
}

// Replaces the star, pencil and bin buttons of the old vault card. The default vault cannot be deleted or made default again.
export function VaultActionsSheet({ vault, onSelect }: VaultActionsSheetProps) {
  const options: Option[] = [
    ...(vault.isDefault ? [] : [{ action: 'default', icon: 'Star', label: 'Make default' } as const]),
    { action: 'edit', icon: 'Pencil', label: 'Edit' },
    ...(vault.isDefault ? [] : [{ action: 'delete', icon: 'Trash', label: 'Delete' } as const]),
  ];
  // BottomSheetModal reports the close after its animation, so remember the choice until then.
  let chosen: VaultAction | null = null;

  return (
    <BottomSheetModal onClose={() => onSelect(chosen)}>
      {(close) => (
        <>
          <SheetHeader icon="Vault" title={vault.name} onClose={close} />
          {options.map(({ action, icon, label }) => (
            <Pressable
              key={action}
              accessibilityRole="button"
              onPress={() => {
                chosen = action;
                close();
              }}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
            >
              <PixelIcon name={icon} size={ms(22)} />
              <Text style={[styles.label, action === 'delete' && styles.danger]}>{label}</Text>
            </Pressable>
          ))}
        </>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[3]),
    minHeight: ms(52),
    paddingHorizontal: ms(space[3]),
    backgroundColor: color.surface,
    borderWidth: ms(4),
    borderColor: color.border,
  },
  pressed: { backgroundColor: color.surfaceHighest },
  label: { fontFamily: font.heading, fontSize: ms(text.bodyLg.fontSize), lineHeight: ms(text.bodyLg.lineHeight), color: color.onSurface, textTransform: 'uppercase' },
  danger: { color: color.error },
});
