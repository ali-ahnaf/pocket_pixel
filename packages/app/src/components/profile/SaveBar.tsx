import { StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { color, font, gutter, shadow, space, text } from '../../theme';
import { Button } from '../Button';

// Floats above the tab bar while the player name or avatar has unsaved edits.
export function SaveBar({ onDiscard, onSave }: { onDiscard: () => void; onSave: () => void }) {
  return (
    <View style={styles.bar} accessibilityRole="alert">
      <Text style={styles.label}>Unsaved changes</Text>
      <Button label="Discard" variant="ghost" size="md" onPress={onDiscard} />
      <Button label="Save" size="md" onPress={onSave} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: ms(gutter),
    right: ms(gutter),
    bottom: ms(space[3]),
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(space[2]),
    padding: ms(space[2]),
    paddingLeft: ms(space[3]),
    backgroundColor: color.surface,
    borderWidth: ms(4),
    borderColor: color.border,
    boxShadow: shadow.popover,
  },
  label: { flex: 1, fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.lineHeight), color: color.secondary, textTransform: 'uppercase' },
});
