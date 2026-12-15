import type { GamificationProgressDto } from '@expense-tracker/shared';
import { StyleSheet, Text, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { color, font, space, text } from '../../theme';
import { ProgressBar } from '../ProgressBar';

export function LevelCard({ progress }: { progress: GamificationProgressDto }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.level}>LEVEL {progress.level}</Text>
      <ProgressBar value={progress.xpIntoLevel} max={progress.xpForNextLevel} label={`${progress.xp} XP total`} showValue />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: ms(space[2]) },
  level: { fontFamily: font.heading, fontSize: ms(text.headlineLg.fontSize), lineHeight: ms(text.headlineLg.lineHeight), color: color.primary },
});
