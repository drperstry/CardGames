import { Modal, View, type ModalProps } from 'react-native';
import { useLang } from '../i18n';

/**
 * Modal that keeps the app's writing direction. A React Native Modal is a separate
 * root view (a portal on web), so it doesn't inherit the RTL `direction` set on the
 * app root — without this, Arabic sheets lay out left-to-right.
 */
export function AppModal({ children, ...props }: ModalProps) {
  const { isRTL } = useLang();
  return (
    <Modal {...props}>
      <View style={{ flex: 1, direction: isRTL ? 'rtl' : 'ltr' }}>{children}</View>
    </Modal>
  );
}
