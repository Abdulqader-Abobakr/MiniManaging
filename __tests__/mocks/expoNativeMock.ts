// Clean Jest mock for native-only Expo modules when running in Node test environment.
// Actual SQLite logic runs against real SQLite (sql.js), crypto runs against real @noble/* + WebCrypto.
export const openDatabaseAsync = async () => {
  throw new Error('Use SqlJsExecutor in Jest tests');
};
export const getItemAsync = async () => null;
export const setItemAsync = async () => undefined;
export const deleteItemAsync = async () => undefined;
export const hasHardwareAsync = async () => false;
export const isEnrolledAsync = async () => false;
export const supportedAuthenticationTypesAsync = async () => [];
export const authenticateAsync = async () => ({ success: false });
export const AuthenticationType = {
  FINGERPRINT: 1,
  FACIAL_RECOGNITION: 2,
  IRIS: 3,
};
