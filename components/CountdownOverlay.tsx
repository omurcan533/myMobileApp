import { StyleSheet, View } from 'react-native';
import { useNow } from '../hooks/useNow';
import { translate } from '../lib/i18n';
import { colors } from '../lib/theme';
import { Muted, Text } from './ui';

export function CountdownOverlay({ until, paused = false, pausedAt, now: sharedNow }: {
  until: string | null; paused?: boolean; pausedAt?: string | null; now?:number;
}) {
  const now = useNow(100,null,sharedNow===undefined);
  const remaining = until ? Math.ceil((Date.parse(until) - (paused && pausedAt ? Date.parse(pausedAt) : sharedNow ?? now)) / 1000) : 0;
  if (remaining <= 0) return null;
  return <View style={styles.overlay} accessibilityLiveRegion="polite" testID="pre-game-countdown">
    <Text display style={styles.count} testID="pre-game-countdown-value">{Math.min(3, remaining)}</Text>
    <Muted style={{ textAlign: 'center' }}>{translate("Hazır ol. Süre geri sayımdan sonra başlayacak.")}</Muted>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 30, backgroundColor: 'rgba(12,21,34,0.94)',
    alignItems: 'center', justifyContent: 'center', gap: 20, paddingHorizontal: 28 },
  count: { color: colors.mint, fontSize: 76, fontWeight: '800' },
});
