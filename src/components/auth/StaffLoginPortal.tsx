import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, PreAuthInstallerLoginPayload } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { useAnimation } from '../../context/AnimationContext';
import { MoraJawsLogo } from '../common/MoraJawsLogo';
import { ThemeBrandBackground } from '../common/MoraRepublicBrandVisuals';
import { MoraRocketMark } from '../common/branding/MoraRocketMark';
import { InstallerGpsActivationButton } from './InstallerGpsActivationButton';
import {
  INSTALLER_AUTO_GPS_STAGE_LABELS,
  installerGpsTracker,
  isInstallerGpsGateFailureCode,
  type InstallerLoginGpsBadgeStatus
} from '../../services/installerGpsTrackingService';
import { safeLocalStorageGet, safeLocalStorageRemove, safeLocalStorageSet } from '../../utils/safeStorage';
import { User, UserRole } from '../../types/index.ts';
import {
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Server,
  KeyRound,
  CheckCircle2,
  Check,
  X,
  Navigation
} from 'lucide-react';
import { resetPasswordWithToken } from '../../services/authService';
import { MAX_PASSWORD_LENGTH, validateStrongPasswordClient } from '../../utils/passwordPolicy';

const REMEMBERED_IDENTIFIER_STORAGE_KEY = 'morajaws_remembered_identifier';

interface DetectedAccountIdentity {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  contractor?: string;
  area?: string;
}

interface VerifiedPreAuthState extends PreAuthInstallerLoginPayload {
  identifierKey: string;
  passwordSnapshot: string | null;
  authenticatedWithPassword: boolean;
}

interface StaffLoginPortalProps {
  onLoginSuccess?: (role: UserRole) => void;
}

export const StaffLoginPortal: React.FC<StaffLoginPortalProps> = ({ onLoginSuccess }) => {
  const {
    login,
    completePreAuthenticatedInstallerLogin,
    loginFlashError,
    clearLoginFlashError
  } = useApp();
  const { toast } = useToast();
  const { startLoading, stopLoading, startFloatingLoading, showGlobalError } = useAnimation();

  const [username, setUsername] = useState<string>(() => {
    if (loginFlashError?.identifier) return loginFlashError.identifier;
    return safeLocalStorageGet(REMEMBERED_IDENTIFIER_STORAGE_KEY) || '';
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorActionHint, setErrorActionHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeStageLabel, setActiveStageLabel] = useState<string | null>(null);
  const loginInFlightRef = useRef(false);
  const [rememberSession, setRememberSession] = useState(true);

  const [detectedAccount, setDetectedAccount] = useState<DetectedAccountIdentity | null>(() =>
    loginFlashError?.role && loginFlashError?.identifier
      ? {
          id: '',
          username: loginFlashError.identifier,
          name: loginFlashError.identifier,
          role: loginFlashError.role
        }
      : null
  );
  const [existingAuthSession, setExistingAuthSession] = useState<{
    user: DetectedAccountIdentity;
    sessionId: string | null;
  } | null>(null);
  const [gpsBadgeStatus, setGpsBadgeStatus] = useState<InstallerLoginGpsBadgeStatus>(() =>
    loginFlashError?.role === 'installer' && isInstallerGpsGateFailureCode(loginFlashError?.code)
      ? 'GPS FAILED'
      : 'GPS INACTIVE'
  );
  const [gpsInfoMessage, setGpsInfoMessage] = useState<string | null>(null);
  const [gpsErrorMessage, setGpsErrorMessage] = useState<string | null>(null);
  const [gpsErrorActionHint, setGpsErrorActionHint] = useState<string | null>(null);
  const [gpsCoords, setGpsCoords] = useState<{
    latitude: number | null;
    longitude: number | null;
    accuracyMeters: number | null;
  }>({ latitude: null, longitude: null, accuracyMeters: null });
  const [preAuthVerified, setPreAuthVerified] = useState<VerifiedPreAuthState | null>(null);

  const capturedPositionRef = useRef<GeolocationPosition | null>(null);
  const capturedForIdentifierRef = useRef<string>('');
  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const resolveAbortRef = useRef<AbortController | null>(null);
  const resolveSeqRef = useRef(0);
  const lastResolvedKeyRef = useRef<string>('');
  const gpsActionInFlightRef = useRef(false);
  const usernameEditedRef = useRef(false);

  const [tokenMode, setTokenMode] = useState(false);
  const [tokenIdentifier, setTokenIdentifier] = useState('');
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [tokenNewPassword, setTokenNewPassword] = useState('');
  const [tokenConfirmPassword, setTokenConfirmPassword] = useState('');
  const [showTokenNewPassword, setShowTokenNewPassword] = useState(false);
  const [tokenSubmitting, setTokenSubmitting] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenSuccess, setTokenSuccess] = useState<string | null>(null);

  const isInstallerDetected = detectedAccount?.role === 'installer';

  const matchesIdentity = useCallback(
    (rawInput: string, candidate?: { username?: string | null; id?: string | null } | null) => {
      const normalized = rawInput.trim().toLowerCase();
      if (!normalized || !candidate) return false;
      const candUser = String(candidate.username || '').trim().toLowerCase();
      const candPrefix = normalized.includes('@') ? normalized.split('@')[0] : normalized;
      return normalized === candUser || candPrefix === candUser;
    },
    []
  );

  const resolveAccountRole = useCallback(async (rawIdentifier: string, options?: { force?: boolean }) => {
    const clean = rawIdentifier.trim();
    const key = clean.toLowerCase();
    if (key.length < 2) {
      lastResolvedKeyRef.current = '';
      setDetectedAccount(null);
      return;
    }
    if (!options?.force && lastResolvedKeyRef.current === key) {
      return;
    }

    if (resolveAbortRef.current) {
      resolveAbortRef.current.abort();
    }
    const controller = new AbortController();
    resolveAbortRef.current = controller;
    const seq = ++resolveSeqRef.current;

    try {
      const res = await fetch('/api/auth/resolve-identity', {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: clean })
      });
      if (seq !== resolveSeqRef.current) return;
      if (!res.ok) {
        if (res.status === 404 || res.status === 403) {
          lastResolvedKeyRef.current = key;
          setDetectedAccount(null);
        }
        return;
      }
      const data = await res.json().catch(() => null);
      if (seq !== resolveSeqRef.current) return;
      if (data?.success && data.user?.role) {
        lastResolvedKeyRef.current = key;
        setDetectedAccount({
          id: String(data.user.id || ''),
          username: String(data.user.username || clean),
          name: String(data.user.name || data.user.username || clean),
          role: data.user.role as UserRole,
          contractor: data.user.contractor,
          area: data.user.area
        });
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }
  }, []);

  // Pre-login session & role initialization (never triggers browser GPS permission automatically)
  useEffect(() => {
    let cancelled = false;

    const initializeLoginIdentityAndSession = async () => {
      try {
        const sessionRes = await fetch('/api/auth/session', {
          method: 'GET',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' }
        });
        if (!cancelled && sessionRes.ok) {
          const sessionJson = await sessionRes.json().catch(() => null);
          if (sessionJson?.authenticated && sessionJson.user?.role) {
            const sessUser: DetectedAccountIdentity = {
              id: String(sessionJson.user.id || ''),
              username: String(sessionJson.user.username || ''),
              name: String(sessionJson.user.name || sessionJson.user.username || ''),
              role: sessionJson.user.role as UserRole,
              contractor: sessionJson.user.contractor,
              area: sessionJson.user.area
            };
            const sessId = sessionJson.session?.sessionId ? String(sessionJson.session.sessionId) : null;
            setExistingAuthSession({ user: sessUser, sessionId: sessId });

            if (!usernameEditedRef.current && sessUser.username) {
              setUsername(sessUser.username);
              lastResolvedKeyRef.current = sessUser.username.toLowerCase();
              setDetectedAccount(sessUser);
            }

            if (sessUser.role === 'installer' && sessId) {
              const gpsStatusRes = await fetch('/api/installer-tracking/session/status', {
                method: 'GET',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' }
              });
              if (!cancelled && gpsStatusRes.ok) {
                const gpsJson = await gpsStatusRes.json().catch(() => null);
                if (
                  gpsJson?.success &&
                  gpsJson.gpsVerified === true &&
                  gpsJson.locationStatus === 'Location Fresh' &&
                  typeof gpsJson.latitude === 'number' &&
                  typeof gpsJson.longitude === 'number'
                ) {
                  setGpsCoords({
                    latitude: gpsJson.latitude,
                    longitude: gpsJson.longitude,
                    accuracyMeters:
                      typeof gpsJson.accuracy === 'number' ? Math.round(gpsJson.accuracy) : null
                  });
                  setGpsBadgeStatus('GPS ACTIVE');
                  setGpsErrorMessage(null);
                  setGpsErrorActionHint(null);
                  setGpsInfoMessage(
                    'Lokasi GPS live terverifikasi & tersinkron ke Monitoring Maps.'
                  );
                  setPreAuthVerified({
                    user: sessionJson.user as User,
                    sessionId: gpsJson.sessionId || sessId,
                    latitude: gpsJson.latitude,
                    longitude: gpsJson.longitude,
                    accuracyMeters:
                      typeof gpsJson.accuracy === 'number' ? Math.round(gpsJson.accuracy) : null,
                    lastLocationAt: gpsJson.lastLocationAt || new Date().toISOString(),
                    identifierKey: sessUser.username.toLowerCase(),
                    passwordSnapshot: null,
                    authenticatedWithPassword: false
                  });
                }
              }
            }
            return;
          }
        }
      } catch {}

      if (cancelled) return;
      const initialIdentifier = (
        loginFlashError?.identifier ||
        usernameInputRef.current?.value ||
        safeLocalStorageGet(REMEMBERED_IDENTIFIER_STORAGE_KEY) ||
        ''
      ).trim();

      if (initialIdentifier) {
        if (!usernameEditedRef.current && initialIdentifier !== username) {
          setUsername(initialIdentifier);
        }
        await resolveAccountRole(initialIdentifier, { force: true });
      }
    };

    void initializeLoginIdentityAndSession();

    // Detect browser password-manager autofill right after initial paint without touching GPS API
    const autofillTimer = window.setTimeout(() => {
      if (cancelled || usernameEditedRef.current) return;
      const domVal = usernameInputRef.current?.value?.trim() || '';
      if (domVal && domVal.toLowerCase() !== lastResolvedKeyRef.current) {
        setUsername(domVal);
        void resolveAccountRole(domVal);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(autofillTimer);
      if (resolveAbortRef.current) {
        resolveAbortRef.current.abort();
      }
    };
  }, [loginFlashError?.identifier, resolveAccountRole]);

  // Debounced role detection as user types/changes username or email
  useEffect(() => {
    const clean = username.trim();
    const key = clean.toLowerCase();

    const identityMismatch =
      (preAuthVerified && !matchesIdentity(clean, preAuthVerified.user)) ||
      (Boolean(capturedForIdentifierRef.current) && key !== capturedForIdentifierRef.current);

    if (identityMismatch) {
      setPreAuthVerified(null);
      capturedPositionRef.current = null;
      capturedForIdentifierRef.current = '';
      setGpsBadgeStatus('GPS INACTIVE');
      setGpsCoords({ latitude: null, longitude: null, accuracyMeters: null });
      setGpsInfoMessage(null);
      setGpsErrorMessage(null);
      setGpsErrorActionHint(null);
    }

    if (key.length < 2) {
      lastResolvedKeyRef.current = '';
      setDetectedAccount(null);
      return;
    }
    if (lastResolvedKeyRef.current === key) {
      return;
    }

    const timer = window.setTimeout(() => {
      void resolveAccountRole(clean);
    }, 220);

    return () => {
      window.clearTimeout(timer);
    };
  }, [username, preAuthVerified, matchesIdentity, resolveAccountRole]);

  const tokenPolicy = validateStrongPasswordClient(tokenNewPassword, {
    username: tokenIdentifier.trim()
  });

  const handleUsernameChange = (nextVal: string) => {
    usernameEditedRef.current = true;
    setUsername(nextVal);
    if (error) setError(null);
    if (errorActionHint) setErrorActionHint(null);
  };

  const handleActivateInstallerGps = async () => {
    if (gpsActionInFlightRef.current || gpsBadgeStatus === 'REQUESTING' || loading) return;

    const cleanUser = username.trim();
    if (!cleanUser) {
      setError('Nama pengguna atau email wajib diisi terlebih dahulu.');
      return;
    }

    gpsActionInFlightRef.current = true;
    setError(null);
    setErrorActionHint(null);
    clearLoginFlashError();
    setGpsErrorMessage(null);
    setGpsErrorActionHint(null);
    setGpsInfoMessage(null);
    setGpsBadgeStatus('REQUESTING');

    try {
      // Strictly user-gesture triggered live geolocation acquisition (maximumAge: 0)
      const capture = await installerGpsTracker.captureDeviceGpsPosition();
      if (!capture.ok || !capture.position || capture.latitude === undefined || capture.longitude === undefined) {
        capturedPositionRef.current = null;
        setPreAuthVerified(null);
        setGpsCoords({ latitude: null, longitude: null, accuracyMeters: null });
        setGpsBadgeStatus('GPS FAILED');
        const failMsg = capture.errorMessage || 'Gagal memperoleh koordinat GPS perangkat.';
        setGpsErrorMessage(failMsg);
        setGpsErrorActionHint(capture.actionHint || null);
        toast.error(failMsg, 'Aktivasi GPS Gagal');
        return;
      }

      capturedPositionRef.current = capture.position;
      capturedForIdentifierRef.current = cleanUser.toLowerCase();
      setGpsCoords({
        latitude: capture.latitude,
        longitude: capture.longitude,
        accuracyMeters: capture.accuracyMeters ?? null
      });

      const matchesExistingSession =
        existingAuthSession?.user.role === 'installer' &&
        matchesIdentity(cleanUser, existingAuthSession.user);

      // Case 1: Active authenticated browser cookie session already exists for this Installer -> sync without duplicate session
      if (matchesExistingSession && existingAuthSession?.user.id) {
        const syncRes = await installerGpsTracker.syncExistingAuthenticatedSession({
          userId: existingAuthSession.user.id,
          role: 'installer',
          sessionId: existingAuthSession.sessionId,
          preCapturedPosition: capture.position
        });

        if (!syncRes.ok) {
          capturedPositionRef.current = null;
          capturedForIdentifierRef.current = '';
          setGpsCoords({ latitude: null, longitude: null, accuracyMeters: null });
          setPreAuthVerified(null);
          setGpsBadgeStatus('GPS FAILED');
          const failCode = syncRes.reason || 'MONITORING_SYNC_FAILED';
          const pgCode = syncRes.diagnostic?.originalCode ? `PG:${syncRes.diagnostic.originalCode}` : null;
          const diagPrefix = [failCode, pgCode].filter(Boolean).join(' · ');
          const failMsg = syncRes.errorMessage || 'Gagal menyinkronkan lokasi ke Monitoring Maps.';
          setGpsErrorMessage(diagPrefix ? `[${diagPrefix}] ${failMsg}` : failMsg);
          setGpsErrorActionHint(syncRes.diagnostic?.hint || syncRes.actionHint || null);
          toast.error(failMsg, 'Sinkronisasi Monitoring Maps Gagal');
          return;
        }

        const confirmedSessionId = syncRes.sessionId || existingAuthSession.sessionId || '';
        setExistingAuthSession(prev => (prev ? { ...prev, sessionId: confirmedSessionId } : prev));
        setPreAuthVerified(prev => ({
          user: prev?.user || (existingAuthSession.user as unknown as User),
          accessToken: prev?.accessToken,
          refreshToken: prev?.refreshToken,
          expiresAt: prev?.expiresAt,
          sessionId: confirmedSessionId,
          sessionVersion: prev?.sessionVersion,
          latitude: syncRes.latitude ?? capture.latitude!,
          longitude: syncRes.longitude ?? capture.longitude!,
          accuracyMeters: syncRes.accuracyMeters ?? capture.accuracyMeters ?? null,
          lastLocationAt: new Date().toISOString(),
          identifierKey: cleanUser.toLowerCase(),
          passwordSnapshot: prev?.passwordSnapshot ?? null,
          authenticatedWithPassword: Boolean(prev?.authenticatedWithPassword)
        }));
        setGpsBadgeStatus('GPS ACTIVE');
        setGpsInfoMessage('GPS perangkat aktif & lokasi tersinkron ke Monitoring Maps.');
        toast.success('GPS aktif dan tersinkron ke Monitoring Maps.', 'GPS ACTIVE');
        return;
      }

      // Case 2: Credentials already filled -> authenticate & run CREATE_INSTALLER_TRACKING_SESSION + Monitoring Maps sync immediately
      if (password) {
        const loginRes = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: cleanUser,
            password,
            gpsLocation: {
              latitude: capture.latitude,
              longitude: capture.longitude,
              accuracy: capture.accuracyMeters ?? null,
              speed:
                typeof capture.position.coords.speed === 'number' &&
                Number.isFinite(capture.position.coords.speed) &&
                capture.position.coords.speed >= 0
                  ? Number(capture.position.coords.speed.toFixed(2))
                  : null,
              heading:
                typeof capture.position.coords.heading === 'number' &&
                Number.isFinite(capture.position.coords.heading) &&
                capture.position.coords.heading >= 0
                  ? Number(capture.position.coords.heading.toFixed(1))
                  : null,
              timestamp: new Date(capture.position.timestamp || Date.now()).toISOString()
            }
          })
        });
        const loginData = await loginRes.json().catch(() => null);

        if (!loginRes.ok || !loginData?.success) {
          const code = String(loginData?.code || loginData?.diagnosticCode || '');
          const isTrackingOrDbFailure =
            isInstallerGpsGateFailureCode(code) ||
            code === 'DATABASE_UNAVAILABLE' ||
            code === 'DATABASE_PERMISSION_ERROR' ||
            code === 'DATABASE_QUERY_ERROR';

          if (isTrackingOrDbFailure) {
            capturedPositionRef.current = null;
            capturedForIdentifierRef.current = '';
            setGpsCoords({ latitude: null, longitude: null, accuracyMeters: null });
            setGpsBadgeStatus('GPS FAILED');
            const diagCode = loginData?.diagnostic?.originalCode
              ? `PG:${loginData.diagnostic.originalCode}`
              : null;
            const diagLabel = [code, diagCode].filter(Boolean).join(' · ');
            const msg =
              loginData?.error ||
              'Gagal menginisialisasi sesi GPS Installer pada database authoritative PostgreSQL.';
            setGpsErrorMessage(diagLabel ? `[${diagLabel}] ${msg}` : msg);
            if (loginData?.diagnostic?.hint) {
              setGpsErrorActionHint(String(loginData.diagnostic.hint));
            }
            toast.error(msg, 'Tracking Session Gagal');
            return;
          }
          setGpsBadgeStatus('GPS INACTIVE');
          const authErrMsg =
            loginData?.error ||
            'Kata sandi atau kredensial tidak cocok. Koordinat GPS sudah terkonfirmasi; periksa kata sandi lalu coba lagi.';
          setError(authErrMsg);
          passwordInputRef.current?.focus();
          return;
        }

        const authedUser = loginData.user as User;
        const accessToken = loginData.tokens?.accessToken || loginData.token;
        const refreshToken = loginData.tokens?.refreshToken;
        const expiresIn = loginData.tokens?.expiresIn;
        const expiresAt =
          loginData.tokens?.expiresAt ||
          (expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : undefined);
        const sessionId = String(loginData.sessionId || '');

        setExistingAuthSession({
          user: {
            id: authedUser.id,
            username: authedUser.username,
            name: authedUser.name,
            role: authedUser.role,
            contractor: authedUser.contractor,
            area: authedUser.area
          },
          sessionId: sessionId || null
        });

        const syncRes = await installerGpsTracker.performAutomaticInitialGpsSync({
          userId: authedUser.id,
          role: authedUser.role,
          sessionId,
          accessToken,
          preCapturedPosition: capture.position,
          preSyncedLocation: loginData.trackingLocation || null
        });

        if (!syncRes.ok) {
          capturedPositionRef.current = null;
          capturedForIdentifierRef.current = '';
          setGpsCoords({ latitude: null, longitude: null, accuracyMeters: null });
          setPreAuthVerified(null);
          setGpsBadgeStatus('GPS FAILED');
          const failCode = syncRes.reason || 'MONITORING_SYNC_FAILED';
          const pgCode = syncRes.diagnostic?.originalCode ? `PG:${syncRes.diagnostic.originalCode}` : null;
          const diagPrefix = [failCode, pgCode].filter(Boolean).join(' · ');
          const failMsg = syncRes.errorMessage || 'Gagal menyinkronkan lokasi ke Monitoring Maps.';
          setGpsErrorMessage(diagPrefix ? `[${diagPrefix}] ${failMsg}` : failMsg);
          setGpsErrorActionHint(syncRes.diagnostic?.hint || syncRes.actionHint || null);
          toast.error(failMsg, 'Sinkronisasi Monitoring Maps Gagal');
          return;
        }

        setPreAuthVerified({
          user: authedUser,
          accessToken,
          refreshToken,
          expiresAt,
          sessionId: syncRes.sessionId || sessionId,
          sessionVersion: loginData.sessionVersion || (authedUser as any).sessionVersion || 1,
          latitude: syncRes.latitude ?? capture.latitude,
          longitude: syncRes.longitude ?? capture.longitude,
          accuracyMeters: syncRes.accuracyMeters ?? capture.accuracyMeters ?? null,
          lastLocationAt: new Date().toISOString(),
          identifierKey: cleanUser.toLowerCase(),
          passwordSnapshot: password,
          authenticatedWithPassword: true
        });
        setGpsBadgeStatus('GPS ACTIVE');
        setGpsInfoMessage(null);
        toast.success('Lokasi GPS terkonfirmasi dan tersinkron ke Monitoring Maps.', 'Lokasi GPS Terkonfirmasi');
        return;
      }

      // Case 3: Fresh coordinates captured cleanly before password was entered
      setGpsBadgeStatus('GPS INACTIVE');
      setGpsInfoMessage(null);
      passwordInputRef.current?.focus();
    } catch (err: any) {
      capturedPositionRef.current = null;
      capturedForIdentifierRef.current = '';
      setGpsCoords({ latitude: null, longitude: null, accuracyMeters: null });
      setGpsBadgeStatus('GPS FAILED');
      const errMsg = err?.message || 'Gagal menghubungi server untuk sinkronisasi GPS.';
      setGpsErrorMessage(errMsg);
      toast.error(errMsg, 'Konfirmasi GPS Gagal');
    } finally {
      gpsActionInFlightRef.current = false;
    }
  };

  const handleTokenResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTokenError(null);
    setTokenSuccess(null);

    if (!tokenIdentifier.trim() || !resetTokenInput.trim()) {
      setTokenError('Username/email dan token reset satu-kali wajib diisi.');
      return;
    }
    if (!tokenPolicy.valid) {
      setTokenError(tokenPolicy.error || 'Kata sandi baru belum memenuhi kebijakan keamanan.');
      return;
    }
    if (tokenNewPassword !== tokenConfirmPassword) {
      setTokenError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setTokenSubmitting(true);
    try {
      const res = await resetPasswordWithToken({
        identifier: tokenIdentifier.trim(),
        token: resetTokenInput.trim(),
        newPassword: tokenNewPassword,
        confirmPassword: tokenConfirmPassword
      });
      if (!res.ok || !res.data?.success) {
        setTokenError(res.data?.error || 'Token reset tidak valid atau telah kedaluwarsa.');
        return;
      }
      setTokenSuccess('Kata sandi baru berhasil ditetapkan. Silakan login dengan kata sandi baru Anda.');
      toast.success('Kata sandi berhasil diperbarui melalui token pemulihan.', 'Reset Berhasil');
      setUsername(tokenIdentifier.trim());
      setPassword('');
      setResetTokenInput('');
      setTokenNewPassword('');
      setTokenConfirmPassword('');
      setTokenMode(false);
    } catch (err: any) {
      setTokenError(err?.message || 'Gagal menghubungi server pemulihan sandi.');
    } finally {
      setTokenSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginInFlightRef.current) return;
    setError(null);
    setErrorActionHint(null);
    clearLoginFlashError();

    const cleanUser = username.trim();
    if (!cleanUser) {
      setError('Nama pengguna atau alamat email wajib diisi.');
      return;
    }
    if (!password) {
      setError('Kata sandi wajib diisi.');
      return;
    }

    if (rememberSession) {
      safeLocalStorageSet(REMEMBERED_IDENTIFIER_STORAGE_KEY, cleanUser);
    } else {
      safeLocalStorageRemove(REMEMBERED_IDENTIFIER_STORAGE_KEY);
    }

    // Strict Login Blocking & Deduplication for detected Installer accounts
    if (isInstallerDetected) {
      if (gpsBadgeStatus === 'REQUESTING' || gpsActionInFlightRef.current) {
        setError('Sedang memverifikasi sinyal GPS perangkat. Tunggu hingga proses selesai.');
        return;
      }
      if (gpsBadgeStatus === 'GPS FAILED') {
        const failMsg =
          gpsErrorMessage ||
          'GPS perangkat gagal dideteksi atau disinkronkan ke Monitoring Maps. Konfirmasi ulang lokasi GPS sebelum login.';
        setError(failMsg);
        setErrorActionHint(
          gpsErrorActionHint ||
            'Tekan "Coba Lagi" pada konfirmasi lokasi GPS untuk meminta izin lokasi dan menyinkronkan ke Monitoring Maps.'
        );
        toast.error(failMsg, 'Verifikasi GPS & Monitoring Maps');
        return;
      }
      if (gpsBadgeStatus === 'GPS INACTIVE' && !capturedPositionRef.current) {
        const requireClickMsg =
          'Akun Installer wajib melakukan Konfirmasi Lokasi GPS terlebih dahulu sebelum masuk ke sistem.';
        setError(requireClickMsg);
        setErrorActionHint('Tekan "Konfirmasi Lokasi GPS" di atas untuk memperoleh koordinat perangkat Anda.');
        toast.warning(requireClickMsg, 'Konfirmasi GPS Diperlukan');
        return;
      }
    }

    loginInFlightRef.current = true;
    setLoading(true);
    setActiveStageLabel(INSTALLER_AUTO_GPS_STAGE_LABELS.verifying_account);
    let stopFloating = startFloatingLoading(
      'staff_auth_stage',
      INSTALLER_AUTO_GPS_STAGE_LABELS.verifying_account
    );

    const updateCompactStage = (stageLabel: string) => {
      setActiveStageLabel(stageLabel);
      stopFloating();
      stopFloating = startFloatingLoading('staff_auth_stage', stageLabel);
    };

    try {
      // Zero duplicate tracking sessions: if already password-authenticated + GPS ACTIVE for exact credentials, enter directly
      const canUsePreAuthSession =
        isInstallerDetected &&
        gpsBadgeStatus === 'GPS ACTIVE' &&
        preAuthVerified &&
        preAuthVerified.authenticatedWithPassword &&
        preAuthVerified.passwordSnapshot === password &&
        matchesIdentity(cleanUser, preAuthVerified.user) &&
        preAuthVerified.sessionId;

      if (canUsePreAuthSession && preAuthVerified) {
        updateCompactStage(INSTALLER_AUTO_GPS_STAGE_LABELS.opening_portal);
        const completeRes = await completePreAuthenticatedInstallerLogin(preAuthVerified);
        if (completeRes.success && completeRes.user) {
          stopFloating();
          if (completeRes.user.mustChangePassword) {
            stopLoading({ immediate: true });
          }
          toast.success(`Selamat datang kembali, ${completeRes.user.name}!`, 'LOGIN BERHASIL');
          onLoginSuccess?.(completeRes.user.role);
          return;
        }
      }

      const res = await login(cleanUser, password, {
        onStageChange: updateCompactStage,
        preCapturedPosition: capturedPositionRef.current
      });
      if (res.success && res.user) {
        stopFloating();
        if (res.user.role === 'installer') {
          setGpsBadgeStatus('GPS ACTIVE');
        }
        if (res.user.mustChangePassword) {
          stopLoading({ immediate: true });
        } else if (res.user.role !== 'installer') {
          startLoading({
            fullScreen: true,
            title: 'Initializing Account',
            subtitle: 'Synchronizing Session & Staff Credentials'
          });
          startLoading({
            fullScreen: true,
            title: 'Preparing Workspace',
            subtitle: 'Synchronizing Session & Operational Data'
          });
        }
        toast.success(`Selamat datang kembali, ${res.user.name}!`, 'LOGIN BERHASIL');
        onLoginSuccess?.(res.user.role);
      } else {
        stopFloating();
        stopLoading({ immediate: true });
        const errorMsg = res.error || 'Kredensial login tidak valid. Pastikan nama pengguna dan kata sandi benar.';
        setError(errorMsg);
        setErrorActionHint(res.actionHint || null);

        const isGpsGateError =
          isInstallerGpsGateFailureCode(res.errorCode) ||
          isInstallerGpsGateFailureCode(res.diagnosticCode);

        const dbOutageErrorCodes = new Set([
          'DATABASE_UNAVAILABLE',
          'SUPABASE_NOT_CONFIGURED',
          'INVALID_SUPABASE_CONFIG',
          'DATABASE_STARTING_UP',
          'DATABASE_TIMEOUT',
          'DATABASE_UNREACHABLE',
          'SCHEMA_NOT_INITIALIZED',
          'DATABASE_AUTH_ERROR',
          'DATABASE_PERMISSION_ERROR',
          'DATABASE_QUERY_ERROR',
          'SESSION_PERSIST_FAILED',
          'TRACKING_SESSION_INIT_FAILED',
          'TRACKING_SESSION_INSERT_FAILED',
          'RLS_PERMISSION_DENIED',
          'SERVER_INIT_ERROR',
          'HTML_PROXY_ERROR',
          'HTML_WARMUP_ERROR'
        ]);
        const normalizedCode = String(res.errorCode || '').trim().toUpperCase();
        const normalizedDiagCode = String(res.diagnosticCode || '').trim().toUpperCase();
        const isDbOutageError =
          dbOutageErrorCodes.has(normalizedCode) ||
          dbOutageErrorCodes.has(normalizedDiagCode);
        const isNetworkOrTimeoutError =
          res.errorCode === 'auth/network-request-failed' ||
          res.errorCode === 'NETWORK_OFFLINE' ||
          normalizedCode === 'NETWORK_ERROR' ||
          normalizedCode === 'TIMEOUT';
        const techDetails = res.technicalDetails || errorMsg;
        const backendErrorCode = res.diagnosticCode || res.errorCode;

        if (isGpsGateError) {
          setGpsBadgeStatus('GPS FAILED');
          setGpsErrorMessage(errorMsg);
          setGpsErrorActionHint(res.actionHint || null);
          capturedPositionRef.current = null;
          capturedForIdentifierRef.current = '';
          setGpsCoords({ latitude: null, longitude: null, accuracyMeters: null });
          setPreAuthVerified(null);
          toast.error(errorMsg, 'Verifikasi GPS & Monitoring Maps');
        } else if (res.errorCode === 'ACCOUNT_NOT_FOUND' || res.errorCode === 'auth/user-not-found') {
          showGlobalError({
            errorCode: 'MJ-AUTH-002',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'User Lookup',
            description: 'Akun tidak terdaftar pada direktori internal MoraJaws.',
            message: 'Hubungi Superadmin untuk mendapatkan akses MoraJaws.',
            technicalDetails: techDetails,
            severity: 'MEDIUM',
            status: 'OPEN'
          });
        } else if (res.errorCode === 'ACCOUNT_LOCKED' || res.errorCode === 'auth/too-many-requests') {
          showGlobalError({
            errorCode: 'MJ-AUTH-LOCK',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'Brute Force Protection',
            description: 'Akun dikunci sementara karena terlalu banyak percobaan gagal.',
            message: 'Terlalu banyak percobaan login gagal. Akun dikunci sementara demi keamanan.',
            technicalDetails: techDetails,
            severity: 'HIGH',
            status: 'OPEN'
          });
        } else if (res.errorCode === 'ACCOUNT_DISABLED' || res.errorCode === 'auth/user-disabled') {
          showGlobalError({
            errorCode: 'MJ-AUTH-DISABLED',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'Account Status Check',
            description: 'Akun dinonaktifkan.',
            message: 'Akun Anda telah dinonaktifkan oleh Administrator. Hubungi Superadmin.',
            technicalDetails: techDetails,
            severity: 'HIGH',
            status: 'OPEN'
          });
        } else if (
          res.errorCode === 'MJ-AUTH-001' ||
          res.errorCode === 'AUTH_INVALID_CREDENTIALS' ||
          res.errorCode === 'INVALID_CREDENTIALS' ||
          res.errorCode === 'auth/wrong-password'
        ) {
          showGlobalError({
            errorCode: 'MJ-AUTH-001',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'Staff Credential Login',
            description: 'Autentikasi gagal. Kredensial tidak cocok.',
            message: 'Autentikasi gagal. Kredensial tidak cocok.',
            technicalDetails: techDetails,
            severity: 'MEDIUM',
            status: 'OPEN'
          });
        } else if (isDbOutageError) {
          showGlobalError({
            errorCode: 'MJ-DB-001',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'Database Connectivity',
            description: 'Database Supabase PostgreSQL tidak dapat dijangkau.',
            message: errorMsg,
            technicalDetails: techDetails,
            severity: 'HIGH',
            status: 'OPEN'
          });
        } else if (isNetworkOrTimeoutError) {
          showGlobalError({
            errorCode: 'MJ-NET-001',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'Staff Network Connection',
            description: normalizedCode === 'TIMEOUT' ? 'Permintaan autentikasi melebihi batas waktu.' : 'Koneksi jaringan terputus.',
            message: errorMsg,
            technicalDetails: techDetails,
            severity: 'HIGH',
            status: 'OPEN'
          });
        } else if (String(errorMsg || '').includes('dinonaktifkan')) {
          showGlobalError({
            errorCode: 'MJ-AUTH-003',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'Staff Account Status',
            description: 'Akun staf dinonaktifkan.',
            message: 'Akun telah dinonaktifkan oleh Administrator.',
            technicalDetails: techDetails,
            severity: 'HIGH',
            status: 'OPEN'
          });
        } else if (String(errorMsg || '').includes('tidak ditemukan') || String(errorMsg || '').includes('tidak terdaftar')) {
          showGlobalError({
            errorCode: 'MJ-AUTH-002',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'Staff Identity Lookup',
            description: 'Identitas staf tidak terdaftar.',
            message: 'Akun staf tidak ditemukan dalam direktori MoraJaws.',
            technicalDetails: techDetails,
            severity: 'MEDIUM',
            status: 'OPEN'
          });
        } else {
          showGlobalError({
            errorCode: 'MJ-AUTH-004',
            backendErrorCode,
            requestId: res.requestId,
            module: 'Authentication',
            operation: 'Staff Authentication',
            description: 'Kendala autentikasi akun staf.',
            message: errorMsg,
            technicalDetails: techDetails,
            severity: 'MEDIUM',
            status: 'OPEN'
          });
        }
      }
    } catch (err: any) {
      stopFloating();
      stopLoading({ immediate: true });
      const errTxt = err?.message || 'Terjadi gangguan saat menghubungkan ke server autentikasi.';
      setError(errTxt);
      showGlobalError({
        errorCode: 'MJ-SYS-001',
        module: 'Authentication',
        operation: 'Staff Login Exception',
        description: 'Gagal menghubungi sistem autentikasi.',
        message: 'Gagal menghubungi sistem autentikasi.',
        technicalDetails: errTxt,
        severity: 'HIGH',
        status: 'OPEN'
      });
    } finally {
      loginInFlightRef.current = false;
      setLoading(false);
      setActiveStageLabel(null);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--theme-bg)] dark:bg-[#070B24] flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8 relative overflow-hidden transition-colors selection:bg-purple-500/30 selection:text-white pt-safe pb-safe">
      {/* Dual-Theme Official Visual Identity Background (Light Crystal Sky / Dark Deep Space + Neon Fiber Optic) */}
      <ThemeBrandBackground variant="login" />

      {/* Subtle Floating MoraJaws Rocket Emblem on Desktop Horizon */}
      <div
        aria-hidden="true"
        className="hidden lg:block fixed bottom-10 right-10 z-[1] pointer-events-none opacity-90 drop-shadow-[0_12px_28px_rgba(113,53,181,0.32)]"
      >
        <MoraRocketMark size={74} orientation="angled" withTrail={true} showEngineFlame={true} engineState="idle" />
      </div>

      <div className="relative z-10 w-full max-w-md flex flex-col items-center">
        {/* Brand Header */}
        <div className="text-center mb-5 flex flex-col items-center">
          <div className="mb-3 flex items-center justify-center gap-2">
            <MoraJawsLogo
              size="lg"
              variant="full"
              layout="stacked"
              showSubtitle={true}
              animated={true}
              withGlow={true}
            />
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-white/80 dark:bg-white/[0.10] backdrop-blur-md border border-[var(--theme-primary-border)] dark:border-white/[0.16] rounded-full text-[var(--theme-primary-deep)] dark:text-cyan-200 text-xs font-semibold shadow-sm">
            <Server className="w-3.5 h-3.5 text-[#0891B2] dark:text-[#5de6ff]" />
            <span>MoraRepublic Fiber Operations Command</span>
          </div>

          <p className="text-xs sm:text-sm text-[var(--theme-text-secondary)] dark:text-white/70 mt-2.5 max-w-sm mx-auto leading-relaxed">
            Masukkan identitas akun resmi MoraJaws. Hak akses dan peran staf diverifikasi melalui Supabase Auth.
          </p>
        </div>

        {/* Login Card: Dual-Theme Frosted Crystal Glass (Light Mist Pearl / Dark Midnight Aurora) */}
        <div className="w-full bg-white/85 dark:bg-[#0D0A28]/78 border border-white/95 dark:border-white/[0.16] rounded-2xl shadow-[0_24px_60px_-14px_rgba(67,56,202,0.18),0_0_0_1px_rgba(216,204,243,0.7)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.2)] p-5 sm:p-8 backdrop-blur-2xl relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-[#7135B5]/80 via-[#A380FE] to-[#DAB9FF]/80" />
          {(error || loginFlashError?.message) && (
            <div
              role="alert"
              data-testid="login-error-banner"
              className="mb-5 p-3.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 rounded-xl flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200 animate-in fade-in duration-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed space-y-1">
                <div className="font-semibold">{error || loginFlashError?.message}</div>
                {(errorActionHint || loginFlashError?.actionHint) && (
                  <p className="text-[11px] text-rose-700/90 dark:text-rose-200/85">
                    {errorActionHint || loginFlashError?.actionHint}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Supabase Auth Gateway Notice */}
          <div className="mb-5 p-3.5 bg-[#F4F1FF]/85 dark:bg-white/[0.06] border border-[#DDD6FE] dark:border-white/[0.12] rounded-xl flex items-center justify-between gap-3 text-xs text-[var(--theme-text-primary)] dark:text-white/90 backdrop-blur-md">
            <div className="flex items-center gap-3 min-w-0">
              <ShieldCheck className="w-5 h-5 text-[#6D28D9] dark:text-[#DAB9FF] shrink-0" />
              <div className="leading-snug min-w-0">
                <span className="font-bold text-[#1E1B3A] dark:text-white block truncate">Portal Autentikasi Staf MoraJaws</span>
                <span className="text-[var(--theme-text-secondary)] dark:text-white/60 text-[11px] block truncate">MoraJaws Custom Authentication &amp; Supabase PostgreSQL</span>
              </div>
            </div>
            <div className="hidden sm:block shrink-0 opacity-90">
              <MoraRocketMark size={24} orientation="angled" withTrail={true} showEngineFlame={false} engineState="off" />
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Username / Email field */}
            <div>
              <label className="block text-xs font-bold text-[var(--theme-text-primary)] dark:text-slate-200 mb-1.5">
                Nama Pengguna atau Email
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#64748B] dark:text-slate-400">
                  <UserIcon className="w-4 h-4" />
                </div>
                <input
                  ref={usernameInputRef}
                  type="text"
                  autoFocus
                  required
                  autoComplete="username"
                  placeholder="Masukkan nama pengguna atau email"
                  value={username}
                  onChange={e => handleUsernameChange(e.target.value)}
                  onBlur={() => {
                    if (username.trim().length >= 2) {
                      void resolveAccountRole(username.trim());
                    }
                  }}
                  className="w-full pl-10 pr-3.5 py-2.5 min-h-[44px] bg-[var(--theme-surface-soft)] dark:bg-white/[0.07] border border-[var(--theme-border-strong)] dark:border-white/[0.16] rounded-xl text-sm sm:text-xs font-medium text-[#1E1B3A] dark:text-white placeholder-[var(--theme-text-muted)] dark:placeholder-white/40 shadow-[inset_0_2px_4px_rgba(var(--theme-text-rgb),0.05)] dark:shadow-[inset_0_2px_4px_rgba(0,0,0,0.2)] focus:outline-hidden focus:ring-2 focus:ring-[#7C3AED]/35 dark:focus:ring-purple-400/50 focus:bg-white dark:focus:bg-white/[0.11] transition-all"
                />
              </div>
            </div>

            {/* Password field with show/hide toggle */}
            <div>
              <label className="block text-xs font-bold text-[var(--theme-text-primary)] dark:text-slate-200 mb-1.5">
                Kata Sandi
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#64748B] dark:text-white/45">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  ref={passwordInputRef}
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi akun"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full pl-10 pr-11 py-2.5 min-h-[44px] bg-[var(--theme-surface-soft)] dark:bg-white/[0.07] border border-[var(--theme-border-strong)] dark:border-white/[0.16] rounded-xl text-sm sm:text-xs font-medium text-[#1E1B3A] dark:text-white placeholder-[var(--theme-text-muted)] dark:placeholder-white/40 shadow-[inset_0_2px_4px_rgba(var(--theme-text-rgb),0.05)] dark:shadow-[inset_0_2px_4px_rgba(0,0,0,0.2)] focus:outline-hidden focus:ring-2 focus:ring-[#7C3AED]/35 dark:focus:ring-purple-400/50 focus:bg-white dark:focus:bg-white/[0.11] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 min-w-[44px] flex items-center justify-center text-[#64748B] hover:text-[#1E1B3A] dark:text-white/50 dark:hover:text-white transition-colors cursor-pointer"
                  title={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember session checkbox */}
            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2.5 cursor-pointer select-none text-[var(--theme-text-secondary)] dark:text-white/75 min-h-[36px]">
                <input
                  type="checkbox"
                  checked={rememberSession}
                  onChange={e => setRememberSession(e.target.checked)}
                  className="w-4 h-4 rounded border-[#CBD5E1] dark:border-white/25 bg-white dark:bg-white/10 text-purple-600 focus:ring-purple-500"
                />
                <span>Simpan sesi aktif terproteksi</span>
              </label>
            </div>

            {/* Role-detected Installer subtle GPS confirmation action (strictly rendered ONLY for Installer) */}
            <InstallerGpsActivationButton
              visible={isInstallerDetected}
              status={gpsBadgeStatus}
              onActivate={handleActivateInstallerGps}
              disabled={loading}
              latitude={gpsCoords.latitude}
              longitude={gpsCoords.longitude}
              accuracyMeters={gpsCoords.accuracyMeters}
              infoMessage={gpsInfoMessage}
              errorMessage={gpsErrorMessage}
              actionHint={gpsErrorActionHint}
              installerName={detectedAccount?.name}
            />

            {loading && activeStageLabel && (
              <div
                data-testid="login-compact-stage-indicator"
                className="px-3.5 py-2.5 rounded-xl bg-[#F4F1FF] dark:bg-[#19123B]/90 border border-[#DDD6FE] dark:border-violet-400/30 flex items-center gap-2.5 text-xs text-[#4C1D95] dark:text-cyan-100 shadow-xs"
              >
                <Navigation className="w-3.5 h-3.5 text-[#7C3AED] dark:text-cyan-300 animate-pulse shrink-0" />
                <span className="font-semibold truncate">{activeStageLabel}</span>
              </div>
            )}

            {/* Submit button */}
            <button
              type="submit"
              disabled={loading || (isInstallerDetected && gpsBadgeStatus === 'REQUESTING')}
              className="w-full mt-2 min-h-[48px] py-3 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#7C3AED] via-[#6D28D9] to-[#4F46E5] hover:brightness-110 border border-purple-300/40 shadow-[0_4px_0_#4C1D95,0_10px_22px_-4px_rgba(109,40,217,0.45)] flex items-center justify-center gap-2 cursor-pointer active:translate-y-0.5 transition-all disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
                  <span className="truncate">{activeStageLabel || 'Memverifikasi akun...'}</span>
                </>
              ) : (
                <>
                  <span>Masuk ke Sistem</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {tokenSuccess && !tokenMode && (
            <div className="mt-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-200 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{tokenSuccess}</span>
            </div>
          )}

          {!tokenMode ? (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => {
                  setTokenIdentifier(username);
                  setTokenError(null);
                  setTokenSuccess(null);
                  setTokenMode(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-primary-deep)] hover:text-[#6D28D9] dark:text-cyan-200/90 dark:hover:text-cyan-100 underline underline-offset-4 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Punya Token Reset Sandi? Atur Ulang Kata Sandi</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleTokenResetSubmit} className="mt-5 pt-5 border-t border-[var(--theme-border)] dark:border-white/15 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#1E1B3A] dark:text-white flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-[#6D28D9] dark:text-[#5de6ff]" />
                  <span>Pemulihan Sandi dengan Token Satu-Kali</span>
                </span>
                <button
                  type="button"
                  onClick={() => setTokenMode(false)}
                  className="text-[var(--theme-text-secondary)] hover:text-[#1E1B3A] dark:text-white/60 dark:hover:text-white cursor-pointer"
                >
                  Tutup
                </button>
              </div>

              {tokenError && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 rounded-xl text-rose-800 dark:text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span>{tokenError}</span>
                </div>
              )}

              <input
                type="text"
                required
                placeholder="Username atau Email"
                value={tokenIdentifier}
                onChange={e => setTokenIdentifier(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--theme-surface-soft)] dark:bg-white/[0.06] border border-[var(--theme-border-strong)] dark:border-white/[0.15] rounded-xl text-[#1E1B3A] dark:text-white placeholder-[var(--theme-text-muted)] dark:placeholder-white/40"
              />

              <input
                type="text"
                required
                placeholder="Tempel Token Reset dari Superadmin"
                value={resetTokenInput}
                onChange={e => setResetTokenInput(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--theme-surface-soft)] dark:bg-white/[0.06] border border-[var(--theme-border-strong)] dark:border-white/[0.15] rounded-xl text-[#1E1B3A] dark:text-white font-mono placeholder-[var(--theme-text-muted)] dark:placeholder-white/40"
              />

              <div className="relative">
                <input
                  type={showTokenNewPassword ? 'text' : 'password'}
                  required
                  maxLength={MAX_PASSWORD_LENGTH}
                  placeholder={`Kata Sandi Baru (Maks. ${MAX_PASSWORD_LENGTH} karakter)`}
                  value={tokenNewPassword}
                  onChange={e => setTokenNewPassword(e.target.value.slice(0, MAX_PASSWORD_LENGTH))}
                  className="w-full pl-3 pr-10 py-2 min-h-[40px] bg-[var(--theme-surface-soft)] dark:bg-white/[0.06] border border-[var(--theme-border-strong)] dark:border-white/[0.15] rounded-xl text-[#1E1B3A] dark:text-white placeholder-[var(--theme-text-muted)] dark:placeholder-white/40"
                />
                <button
                  type="button"
                  onClick={() => setShowTokenNewPassword(v => !v)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#64748B] hover:text-[#1E1B3A] dark:text-white/60 dark:hover:text-white cursor-pointer"
                  tabIndex={-1}
                >
                  {showTokenNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <input
                type="password"
                required
                maxLength={MAX_PASSWORD_LENGTH}
                placeholder="Konfirmasi Kata Sandi Baru"
                value={tokenConfirmPassword}
                onChange={e => setTokenConfirmPassword(e.target.value.slice(0, MAX_PASSWORD_LENGTH))}
                className="w-full px-3 py-2 min-h-[40px] bg-[var(--theme-surface-soft)] dark:bg-white/[0.06] border border-[var(--theme-border-strong)] dark:border-white/[0.15] rounded-xl text-[#1E1B3A] dark:text-white placeholder-[var(--theme-text-muted)] dark:placeholder-white/40"
              />

              {tokenNewPassword && (
                <div className="p-2.5 rounded-xl bg-[var(--theme-bg)] dark:bg-black/25 border border-[var(--theme-border)] dark:border-white/10 space-y-1 text-[11px]">
                  {tokenPolicy.rules.map(r => (
                    <div key={r.id} className={`flex items-center gap-1.5 ${r.passed ? 'text-emerald-600 dark:text-emerald-300' : 'text-[#64748B] dark:text-white/55'}`}>
                      {r.passed ? <Check className="w-3 h-3 shrink-0" /> : <X className="w-3 h-3 shrink-0" />}
                      <span>{r.label}</span>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="submit"
                disabled={tokenSubmitting}
                className="w-full min-h-[40px] py-2 px-4 rounded-xl font-bold text-white bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] border border-purple-300/30 hover:brightness-110 cursor-pointer disabled:opacity-50"
              >
                {tokenSubmitting ? 'Memvalidasi Token...' : 'Tetapkan Kata Sandi Baru'}
              </button>
            </form>
          )}

          {/* Security footnote */}
          <div className="mt-6 pt-5 border-t border-[var(--theme-border)] dark:border-white/10 text-center space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] text-[var(--theme-text-secondary)] dark:text-white/60">
              <Lock className="w-3.5 h-3.5 text-[#0891B2] dark:text-[#5de6ff]" />
              <span>Akses dibatasi hanya untuk staf berwenang. Semua aktivitas diaudit.</span>
            </div>
            <div className="text-[10px] font-semibold tracking-wider uppercase text-[var(--theme-primary)]/85 dark:text-purple-300/70">
              Powered by MoraRepublic Technology Ecosystem
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
