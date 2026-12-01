import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { gradients } from '../lib/theme';

export function ScreenBackdrop() {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
    <LinearGradient colors={gradients.screen} style={StyleSheet.absoluteFill} />
    <Svg width="100%" height={130} viewBox="0 0 400 130" preserveAspectRatio="none">
      <Path d="M0 0 H400 V18 C278 106 163 31 0 88 Z" fill="#5633CA" opacity={0.16} />
      <Path d="M0 87 C162 34 279 107 400 17" fill="none" stroke="#8054ED" strokeWidth={1} opacity={0.24} />
    </Svg>
  </View>;
}
