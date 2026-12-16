import type { GamificationProgressDto } from '@expense-tracker/shared';
import { StyleSheet, View } from 'react-native';
import { ms } from 'react-native-size-matters';
import { space } from '../../theme';
import { ProgressBar } from '../ProgressBar';

export function LevelCard({ progress }: { progress: GamificationProgressDto }) {
  return (
    <View style={styles.wrap}>
      <ProgressBar value={progress.xpIntoLevel} max={progress.xpForNextLevel} label={`${progress.xp} XP total`} showValue />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: ms(space[2]) },
});
