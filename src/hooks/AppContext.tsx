import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';
import {
  DatabaseExecutor,
  getAppSettings,
  getDatabase,
  setSetting,
} from '../database';
import {
  BiometricCapability,
  getBiometricCapability,
  hasPinConfigured,
  isBiometricEnabled,
  setBiometricEnabled as persistBiometricEnabled,
  shouldAutoLock,
} from '../services';
import { AppSettings, AutoLockTimeoutSec, CurrencyCode, ThemeMode } from '../types';
import { DEFAULT_CURRENCY } from '../utils';

export type LockState = 'loading' | 'needs_setup' | 'locked' | 'unlocked';

interface AppContextValue {
  db: DatabaseExecutor | null;
  ready: boolean;
  initError: string | null;
  settings: AppSettings;
  dataVersion: number;
  notifyDataChanged: () => void;
  refreshSettings: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setDefaultCurrency: (currency: CurrencyCode) => Promise<void>;
  setAutoLockTimeout: (timeout: AutoLockTimeoutSec) => Promise<void>;
  lockState: LockState;
  unlockApp: () => void;
  lockAppNow: () => void;
  completeInitialPinSetup: () => Promise<void>;
  biometricEnabled: boolean;
  biometricCapability: BiometricCapability;
  toggleBiometric: (enabled: boolean) => Promise<void>;
  refreshSecurityState: () => Promise<void>;
  isPrivacyShieldVisible: boolean;
}

const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'light',
  defaultCurrency: DEFAULT_CURRENCY,
  autoLockTimeoutSec: 60,
  lastBackupAt: null,
  lastBackupStatus: null,
  lastBackupFilename: null,
  lastRestoreAt: null,
  lastRestoreStatus: null,
};

const DEFAULT_BIO_CAPABILITY: BiometricCapability = {
  available: false,
  enrolled: false,
  label: 'المصادقة الحيوية',
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DatabaseExecutor | null>(null);
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [dataVersion, setDataVersion] = useState(0);

  const [lockState, setLockState] = useState<LockState>('loading');
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
  const [biometricCapability, setBiometricCapability] =
    useState<BiometricCapability>(DEFAULT_BIO_CAPABILITY);
  const [isPrivacyShieldVisible, setIsPrivacyShieldVisible] = useState(false);

  const backgroundedAtRef = useRef<number | null>(null);
  const lockStateRef = useRef<LockState>('loading');
  const autoLockTimeoutRef = useRef<AutoLockTimeoutSec>(60);

  useEffect(() => {
    lockStateRef.current = lockState;
  }, [lockState]);

  useEffect(() => {
    autoLockTimeoutRef.current = settings.autoLockTimeoutSec;
  }, [settings.autoLockTimeoutSec]);

  const notifyDataChanged = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const refreshSettingsFromDb = useCallback(async (database: DatabaseExecutor) => {
    const loaded = await getAppSettings(database);
    setSettings(loaded);
  }, []);

  const refreshSettings = useCallback(async () => {
    if (!db) return;
    await refreshSettingsFromDb(db);
  }, [db, refreshSettingsFromDb]);

  const refreshSecurityState = useCallback(async () => {
    const [pinReady, bioCap, bioOn] = await Promise.all([
      hasPinConfigured(),
      getBiometricCapability(),
      isBiometricEnabled(),
    ]);
    setBiometricCapability(bioCap);
    setBiometricEnabledState(bioOn && bioCap.available);
    if (!pinReady) {
      setLockState('needs_setup');
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const database = await getDatabase();
        const [loadedSettings, pinReady, bioCap, bioOn] = await Promise.all([
          getAppSettings(database),
          hasPinConfigured(),
          getBiometricCapability(),
          isBiometricEnabled(),
        ]);

        if (!active) return;
        setDb(database);
        setSettings(loadedSettings);
        setBiometricCapability(bioCap);
        setBiometricEnabledState(bioOn && bioCap.available);
        setLockState(pinReady ? 'locked' : 'needs_setup');
        setReady(true);
      } catch (err) {
        if (!active) return;
        setInitError(
          err instanceof Error ? err.message : 'تعذر تهيئة قاعدة البيانات المحلية.'
        );
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        if (lockStateRef.current === 'unlocked') {
          if (backgroundedAtRef.current === null) {
            backgroundedAtRef.current = Date.now();
          }
          if (autoLockTimeoutRef.current !== -1) {
            setIsPrivacyShieldVisible(true);
          }
        }
      } else if (nextState === 'active') {
        setIsPrivacyShieldVisible(false);
        if (
          lockStateRef.current === 'unlocked' &&
          shouldAutoLock(
            backgroundedAtRef.current,
            Date.now(),
            autoLockTimeoutRef.current
          )
        ) {
          setLockState('locked');
        }
        backgroundedAtRef.current = null;
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      subscription.remove();
    };
  }, []);

  const setThemeMode = useCallback(
    async (mode: ThemeMode) => {
      if (!db) return;
      await setSetting(db, 'theme_mode', mode);
      setSettings((prev) => ({ ...prev, themeMode: mode }));
    },
    [db]
  );

  const setDefaultCurrency = useCallback(
    async (currency: CurrencyCode) => {
      if (!db) return;
      await setSetting(db, 'default_currency', currency);
      setSettings((prev) => ({ ...prev, defaultCurrency: currency }));
    },
    [db]
  );

  const setAutoLockTimeout = useCallback(
    async (timeout: AutoLockTimeoutSec) => {
      if (!db) return;
      await setSetting(db, 'auto_lock_timeout_sec', String(timeout));
      setSettings((prev) => ({ ...prev, autoLockTimeoutSec: timeout }));
    },
    [db]
  );

  const unlockApp = useCallback(() => {
    backgroundedAtRef.current = null;
    setLockState('unlocked');
  }, []);

  const lockAppNow = useCallback(() => {
    if (lockStateRef.current === 'unlocked') {
      backgroundedAtRef.current = null;
      setLockState('locked');
    }
  }, []);

  const completeInitialPinSetup = useCallback(async () => {
    backgroundedAtRef.current = null;
    setLockState('unlocked');
  }, []);

  const toggleBiometric = useCallback(async (enabled: boolean) => {
    await persistBiometricEnabled(enabled);
    setBiometricEnabledState(enabled);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      db,
      ready,
      initError,
      settings,
      dataVersion,
      notifyDataChanged,
      refreshSettings,
      setThemeMode,
      setDefaultCurrency,
      setAutoLockTimeout,
      lockState,
      unlockApp,
      lockAppNow,
      completeInitialPinSetup,
      biometricEnabled,
      biometricCapability,
      toggleBiometric,
      refreshSecurityState,
      isPrivacyShieldVisible,
    }),
    [
      db,
      ready,
      initError,
      settings,
      dataVersion,
      notifyDataChanged,
      refreshSettings,
      setThemeMode,
      setDefaultCurrency,
      setAutoLockTimeout,
      lockState,
      unlockApp,
      lockAppNow,
      completeInitialPinSetup,
      biometricEnabled,
      biometricCapability,
      toggleBiometric,
      refreshSecurityState,
      isPrivacyShieldVisible,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
