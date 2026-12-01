import { StyleSheet, Text as RNText, type TextProps } from 'react-native';

/**
 * App-wide Text: uses the Cairo family (Arabic + Latin) and maps `fontWeight` to the matching
 * Cairo file, because custom fonts on Android don't synthesize weights.
 */
// Four Cairo weights are bundled (400/700/800/900); 500 and 600 map to the nearest one to keep
// the web download small.
export const FONT_BY_WEIGHT: Record<string, string> = {
  '100': 'Cairo_200ExtraLight',
  '200': 'Cairo_200ExtraLight',
  '300': 'Cairo_300Light',
  '400': 'Cairo_400Regular',
  normal: 'Cairo_400Regular',
  '500': 'Cairo_400Regular',
  '600': 'Cairo_700Bold',
  '700': 'Cairo_700Bold',
  bold: 'Cairo_700Bold',
  '800': 'Cairo_800ExtraBold',
  '900': 'Cairo_900Black',
};

let fontsReady = false;
/** Called once the fonts are loaded (falls back to the system font until then / on failure). */
export function setFontsReady(v: boolean) {
  fontsReady = v;
}

/**
 * Follows the system text size (Dynamic Type / Android font scale) up to 1.35× — beyond that the
 * card tables would overflow. Pass `maxFontSizeMultiplier` to override.
 */
const MAX_SCALE = 1.35;

export function Text({ style, maxFontSizeMultiplier = MAX_SCALE, ...rest }: TextProps) {
  if (!fontsReady) return <RNText style={style} maxFontSizeMultiplier={maxFontSizeMultiplier} {...rest} />;
  const flat = StyleSheet.flatten(style) ?? {};
  const family = flat.fontFamily ?? FONT_BY_WEIGHT[String(flat.fontWeight ?? '400')] ?? 'Cairo_400Regular';
  // fontWeight must be dropped, or iOS may try to synthesize bold on top of the bold file.
  return <RNText style={[style, { fontFamily: family, fontWeight: undefined }]} maxFontSizeMultiplier={maxFontSizeMultiplier} {...rest} />;
}
