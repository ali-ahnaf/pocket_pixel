import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ms } from 'react-native-size-matters';
import { BackButton } from '../../components/BackButton';
import { PixelIcon } from '../../components/PixelIcon';
import { color, font, gutter, shadow, space, text } from '../../theme';

interface PolicySection {
  readonly title: string;
  readonly paragraphs: readonly string[];
}

const SECTIONS: readonly PolicySection[] = [
  {
    title: 'I. What the app keeps',
    paragraphs: [
      'Pocket Pixel stores what you put into it: your account name and passphrase hash, transactions, vaults, tags, debts, adventures and settings.',
      'If you connect an email inbox or allow SMS access, the app reads those messages on your device to find transactions. Only the transactions it creates are saved.',
    ],
  },
  {
    title: 'II. Where it lives',
    paragraphs: [
      'All of this data stays on your device, in a local SQLite database. There is no Pocket Pixel server and no Pocket Pixel account in the cloud. We cannot see, copy or recover your data.',
      'Secrets such as your email app password and AI key are kept in the secure storage of your phone (iOS Keychain or Android Keystore), not in the database.',
      'Export Data writes a copy of your database to a place you choose. Where that copy goes afterwards is up to you.',
    ],
  },
  {
    title: 'III. Bring your own AI key',
    paragraphs: [
      'AI features are optional and use your own OpenRouter API key (BYOK). Pocket Pixel does not provide, resell or proxy any AI service.',
      'When you use an AI feature, the text needed for that task, such as a note, an email or an SMS you asked it to parse, is sent from your device straight to OpenRouter and the model you picked.',
      'How that text is stored, logged or used for training is decided by OpenRouter and the model provider, under their own privacy policies and terms. Read them before you turn AI on. Do not send anything you are not comfortable sharing with them.',
    ],
  },
  {
    title: 'IV. Other network calls',
    paragraphs: [
      'Reading your email connects your device directly to your mail provider over TLS. The Attributions page fetches the public contributor list from GitHub. Nothing else leaves your device.',
      'Notifications such as debt reminders and the monthly recap are created locally by your phone.',
    ],
  },
  {
    title: 'V. No tracking',
    paragraphs: ['The app has no ads, no analytics and no third-party trackers. We do not sell or share your data, because we never receive it.'],
  },
  {
    title: 'VI. Your control',
    paragraphs: [
      'You can edit or delete your data inside the app, remove the AI key or email connection, or delete the app to erase everything stored on the device. A backup you exported stays where you saved it until you delete it.',
      'If this policy changes, the new version ships with an app update.',
    ],
  },
];

export default function PrivacyPolicyScreen() {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      // Safe-area padding is applied by hand below; "automatic" would add the top inset a second time on iOS.
      contentInsetAdjustmentBehavior="never"
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + ms(space[4]), paddingBottom: insets.bottom + ms(space[8]) }]}
    >
      <BackButton href="/settings" />

      <View>
        <View style={styles.rod} />
        <View style={styles.paper}>
          <View style={styles.titleRow}>
            <PixelIcon name="Shield" size={ms(28)} />
            <Text accessibilityRole="header" style={styles.title}>
              Privacy Policy
            </Text>
          </View>
          <Text style={styles.subtitle}>The Scroll of Your Data</Text>
          <View style={styles.divider} />

          {SECTIONS.map((section) => (
            <View key={section.title} style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                {section.title}
              </Text>
              {section.paragraphs.map((paragraph) => (
                <Text key={paragraph} style={styles.body}>
                  {paragraph}
                </Text>
              ))}
            </View>
          ))}

          <View style={styles.divider} />
          <Text style={styles.seal}>Your data stays on your device.</Text>
        </View>
        <View style={styles.rod} />
      </View>
    </ScrollView>
  );
}

// Parchment colors are decorative and local to this screen, not theme tokens.
const PARCHMENT = '#e8d3a2';
const INK = '#3b2a14';
const INK_SOFT = '#6b4e2a';
const WOOD = '#7a4a21';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: ms(gutter), gap: ms(space[4]) },
  // The wooden rods the scroll is wrapped around.
  rod: { height: ms(space[5]), backgroundColor: WOOD, borderWidth: ms(4), borderColor: color.border, boxShadow: shadow.card },
  paper: {
    backgroundColor: PARCHMENT,
    borderLeftWidth: ms(4),
    borderRightWidth: ms(4),
    borderColor: color.border,
    marginHorizontal: ms(space[2]),
    padding: ms(space[5]),
    gap: ms(space[4]),
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ms(space[3]) },
  title: { fontFamily: font.heading, fontSize: ms(text.headlineMd.fontSize), lineHeight: ms(text.headlineMd.lineHeight), color: INK, textTransform: 'uppercase' },
  subtitle: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(16), color: INK_SOFT, textAlign: 'center', textTransform: 'uppercase' },
  divider: { height: ms(4), backgroundColor: INK_SOFT },
  section: { gap: ms(space[2]) },
  sectionTitle: { fontFamily: font.heading, fontSize: ms(16), lineHeight: ms(22), color: INK },
  body: { fontFamily: font.body, fontSize: ms(13), lineHeight: ms(20), color: INK },
  seal: { fontFamily: font.mono, fontSize: ms(text.labelCaps.fontSize), lineHeight: ms(16), color: INK_SOFT, textAlign: 'center', textTransform: 'uppercase' },
});
