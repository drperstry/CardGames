import { Modal, View, type ModalProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLang } from '../i18n';

export interface AppModalProps extends ModalProps {
  /**
   * Screen edges to keep clear of the status bar / Dynamic Island (top) and the home indicator
   * (bottom). Bottom sheets that pad themselves pass `['top']`.
   */
  safeEdges?: ('top' | 'bottom')[];
}

/**
 * The app's modal:
 * - keeps the writing direction (a React Native Modal is a separate root view — a portal on web —
 *   so it doesn't inherit the RTL `direction` set on the app root);
 * - keeps content inside the safe area, so cards never slide under the notch, Dynamic Island,
 *   status bar or home indicator (iOS) or the edge-to-edge system bars (Android);
 * - draws the dim backdrop once, edge to edge (children's backdrops are transparent).
 */
export function AppModal({ children, safeEdges = ['top', 'bottom'], ...props }: AppModalProps) {
  const { isRTL } = useLang();
  const insets = useSafeAreaInsets();
  return (
    <Modal statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait']} {...props}>
      <View
        style={{
          flex: 1,
          direction: isRTL ? 'rtl' : 'ltr',
          backgroundColor: props.transparent ? 'rgba(0,0,0,0.55)' : undefined,
          paddingTop: safeEdges.includes('top') ? insets.top : 0,
          paddingBottom: safeEdges.includes('bottom') ? insets.bottom : 0,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
      >
        {children}
      </View>
    </Modal>
  );
}
