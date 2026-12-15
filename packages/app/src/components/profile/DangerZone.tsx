import { StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { color, font, space, text } from '../../theme';
import { Button } from '../Button';

// Delete button at the bottom of an edit sheet. The caller opens the confirm sheet, so this never closes the sheet itself.
export function DangerZone({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.zone}>
      <Text style={styles.caption}>Danger zone</Text>
      <Button label={label} icon="Trash" variant="danger" size="lg" onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  zone: { gap: ms(space[2]), borderTopWidth: ms(4), borderColor: color.outlineVariant, paddingTop: ms(space[4]) },
  caption: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(text.labelCaps.lineHeight), color: color.onSurfaceVariant, textTransform: 'uppercase' },
});
