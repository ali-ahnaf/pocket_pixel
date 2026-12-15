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
      {progress.recentAwards.length === 0 ? (
        <Text style={styles.muted}>Log a transaction to earn your first XP.</Text>
      ) : (
        progress.recentAwards.map((award) => (
          <Text key={`${award.achievementId}-${award.period}`} style={styles.muted}>
            +{award.xp} XP {award.title} ({award.period})
          </Text>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: ms(space[2]) },
  level: { fontFamily: font.heading, fontSize: ms(text.headlineLg.fontSize), lineHeight: ms(text.headlineLg.lineHeight), color: color.primary },
  muted: { fontFamily: font.body, fontSize: ms(text.bodySm.fontSize), lineHeight: ms(text.bodySm.lineHeight), color: color.onSurfaceVariant },
});
