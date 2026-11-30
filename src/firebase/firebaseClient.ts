import { Capacitor } from '@capacitor/core';
import { deleteApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  ReCaptchaEnterpriseProvider,
  initializeAppCheck,
  type AppCheck,
} from 'firebase/app-check';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import {
  fetchAndActivate,
  getRemoteConfig,
  getValue,
  type RemoteConfig,
} from 'firebase/remote-config';
import {
  DEFAULT_REMOTE_AI_CONFIG,
  type AppSettings,
  type CustomRedactionPattern,
  type FirebaseAuthUser,
  type FirebaseEcosystemStatus,
  type RemoteAiConfig,
  type SavedAnalysis,
} from '../core/domain/types';
import { sanitizeGeneratedText, sanitizeStructuredDiagnosis } from '../processing';

export interface FirebaseRuntimeOverrides {
  firebaseWebConfigJson?: string;
  appCheckSiteKey?: string;
  appCheckDebugToken?: string;
}

type PublicFirebaseEnvKey =
  | 'VITE_FIREBASE_API_KEY'
  | 'VITE_FIREBASE_AUTH_DOMAIN'
  | 'VITE_FIREBASE_PROJECT_ID'
  | 'VITE_FIREBASE_STORAGE_BUCKET'
  | 'VITE_FIREBASE_MESSAGING_SENDER_ID'
  | 'VITE_FIREBASE_APP_ID'
  | 'VITE_RECAPTCHA_ENTERPRISE_SITE_KEY'
  | 'VITE_REQUIRE_JUDGE_AUTH'
  | 'VITE_ALLOWED_JUDGE_EMAIL';

/**
 * Reads public Vite env vars via static property access so Vite never serializes
 * the full `import.meta.env` object (or local debug secrets) into production bundles.
 */
function readEnv(key: PublicFirebaseEnvKey): string {
  let staticVal: unknown;
  switch (key) {
    case 'VITE_FIREBASE_API_KEY':
      staticVal = import.meta.env?.VITE_FIREBASE_API_KEY;
      break;
    case 'VITE_FIREBASE_AUTH_DOMAIN':
      staticVal = import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN;
      break;
    case 'VITE_FIREBASE_PROJECT_ID':
      staticVal = import.meta.env?.VITE_FIREBASE_PROJECT_ID;
      break;
    case 'VITE_FIREBASE_STORAGE_BUCKET':
      staticVal = import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET;
      break;
    case 'VITE_FIREBASE_MESSAGING_SENDER_ID':
      staticVal = import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID;
      break;
    case 'VITE_FIREBASE_APP_ID':
      staticVal = import.meta.env?.VITE_FIREBASE_APP_ID;
      break;
    case 'VITE_RECAPTCHA_ENTERPRISE_SITE_KEY':
      staticVal = import.meta.env?.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
      break;
    case 'VITE_REQUIRE_JUDGE_AUTH':
      staticVal = import.meta.env?.VITE_REQUIRE_JUDGE_AUTH;
      break;
    case 'VITE_ALLOWED_JUDGE_EMAIL':
      staticVal = import.meta.env?.VITE_ALLOWED_JUDGE_EMAIL;
      break;
  }

  if (typeof staticVal === 'string' && staticVal.trim()) {
    return staticVal.trim();
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    return process.env[key]!.trim();
  }
  return '';
}

export function isDevRuntimeEnvironment(options?: {
  isViteDev?: boolean;
  isNativePlatform?: boolean;
  hostname?: string;
}): boolean {
  const viteDev =
    options?.isViteDev ??
    (import.meta.env?.DEV === true || import.meta.env?.MODE === 'development');
  if (viteDev) {
    return true;
  }

  const isNative = options?.isNativePlatform ?? Capacitor.isNativePlatform();
  if (isNative) {
    return false;
  }

  const host =
    options?.hostname ?? (typeof window !== 'undefined' ? window.location?.hostname || '' : '');
  return host === 'localhost' || host === '127.0.0.1';
}

function isDevEnvironment(): boolean {
  return isDevRuntimeEnvironment();
}

function readDevDebugToken(overrides?: FirebaseRuntimeOverrides): string {
  if (import.meta.env?.DEV) {
    const devEnvToken = import.meta.env?.VITE_APPCHECK_DEBUG_TOKEN;
    if (typeof devEnvToken === 'string' && devEnvToken.trim()) {
      return devEnvToken.trim();
    }
  }
  if (isDevEnvironment() && overrides?.appCheckDebugToken?.trim()) {
    return overrides.appCheckDebugToken.trim();
  }
  return '';
}

export function resolveAppCheckMode(params: {
  siteKey?: string;
  explicitDebugToken?: string;
  isDev: boolean;
}): {
  enabled: boolean;
  debugMode: boolean;
  providerSiteKey: string | null;
  debugTokenValue: string | boolean | null;
} {
  const cleanSiteKey = params.siteKey?.trim() || '';
  const cleanDebugToken = params.isDev ? params.explicitDebugToken?.trim() || '' : '';

  if (params.isDev) {
    return {
      enabled: true,
      debugMode: true,
      providerSiteKey: cleanSiteKey || 'debug-local-development-placeholder',
      debugTokenValue: cleanDebugToken || true,
    };
  }

  if (cleanSiteKey) {
    return {
      enabled: true,
      debugMode: false,
      providerSiteKey: cleanSiteKey,
      debugTokenValue: null,
    };
  }

  return {
    enabled: false,
    debugMode: false,
    providerSiteKey: null,
    debugTokenValue: null,
  };
}

export function parseFirebaseConfigInput(raw?: string): FirebaseOptions | null {
  if (!raw || !raw.trim()) return null;
  let cleaned = raw.trim();
  // Support pasting either pure JSON or `const firebaseConfig = { ... };` snippet from Firebase Console
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    if (typeof parsed.apiKey === 'string' && typeof parsed.projectId === 'string' && typeof parsed.appId === 'string') {
      return {
        apiKey: parsed.apiKey.trim(),
        authDomain: typeof parsed.authDomain === 'string' ? parsed.authDomain.trim() : undefined,
        projectId: parsed.projectId.trim(),
        storageBucket: typeof parsed.storageBucket === 'string' ? parsed.storageBucket.trim() : undefined,
        messagingSenderId:
          typeof parsed.messagingSenderId === 'string' ? parsed.messagingSenderId.trim() : undefined,
        appId: parsed.appId.trim(),
      };
    }
  } catch {
    // Support unquoted JS object keys from Firebase Console snippet (e.g. apiKey: "...")
    const extractField = (field: string): string | undefined => {
      const re = new RegExp(`\\b${field}\\s*:\\s*["']([^"']+)["']`);
      const m = cleaned.match(re);
      return m?.[1]?.trim();
    };
    const apiKey = extractField('apiKey');
    const projectId = extractField('projectId');
    const appId = extractField('appId');
    if (apiKey && projectId && appId) {
      return {
        apiKey,
        authDomain: extractField('authDomain'),
        projectId,
        storageBucket: extractField('storageBucket'),
        messagingSenderId: extractField('messagingSenderId'),
        appId,
      };
    }
  }
  return null;
}

let nativeFirebaseOptionsFallback: FirebaseOptions | null = null;

export function setNativeFirebaseOptionsFallback(options: FirebaseOptions | null): void {
  nativeFirebaseOptionsFallback = options;
}

export function resolveFirebaseOptions(overrides?: FirebaseRuntimeOverrides): FirebaseOptions | null {
  const fromOverride = parseFirebaseConfigInput(overrides?.firebaseWebConfigJson);
  if (fromOverride) return fromOverride;

  const apiKey = readEnv('VITE_FIREBASE_API_KEY');
  const projectId = readEnv('VITE_FIREBASE_PROJECT_ID');
  const appId = readEnv('VITE_FIREBASE_APP_ID');
  if (!apiKey || !projectId || !appId) {
    return nativeFirebaseOptionsFallback;
  }

  return {
    apiKey,
    authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN') || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET') || undefined,
    messagingSenderId: readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') || undefined,
    appId,
  };
}

const APP_NAME = 'logan-firebase';

let activeConfigSignature: string | null = null;
let cachedApp: FirebaseApp | null = null;
let cachedAppCheck: AppCheck | null = null;
let appCheckDebugActive = false;
let cachedRemoteConfig: RemoteConfig | null = null;
let cachedRemoteValues: RemoteAiConfig = { ...DEFAULT_REMOTE_AI_CONFIG };
let cachedAuth: Auth | null = null;
let authHydrated = false;
let authHydrationPromise: Promise<void> | null = null;
let cachedFirestore: Firestore | null = null;
let currentOverrides: FirebaseRuntimeOverrides = {};

const authListeners = new Set<(user: FirebaseAuthUser | null) => void>();
let internalAuthUnsub: Unsubscribe | null = null;

function mapFirebaseUser(user: User | null): FirebaseAuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    isAnonymous: user.isAnonymous,
    email: user.email,
    displayName: user.displayName,
  };
}

export function isJudgeGateRequiredOnWeb(options?: {
  isNativePlatform?: boolean;
  requireJudgeAuthEnv?: string;
}): boolean {
  const isNative = options?.isNativePlatform ?? Capacitor.isNativePlatform();
  if (isNative) return false;
  const raw = (options?.requireJudgeAuthEnv ?? readEnv('VITE_REQUIRE_JUDGE_AUTH')).toLowerCase();
  return raw === 'true' || raw === '1';
}

export function getAllowedJudgeEmail(overrideEnv?: string): string {
  return (overrideEnv ?? readEnv('VITE_ALLOWED_JUDGE_EMAIL')).trim().toLowerCase();
}

export function isAuthorizedJudgeSession(
  user: FirebaseAuthUser | null | undefined,
  allowedEmailOverride?: string
): boolean {
  if (!user || user.isAnonymous) return false;
  const email = user.email?.trim().toLowerCase() || '';
  if (!email) return false;
  const expected = (allowedEmailOverride ?? getAllowedJudgeEmail()).trim().toLowerCase();
  if (expected) {
    return email === expected;
  }
  return true;
}

export function mapFirebaseAuthErrorMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Invalid judge email or password. Please verify the temporary credentials provided for evaluation.';
    case 'auth/too-many-requests':
      return 'Too many failed sign-in attempts. Please wait a minute before trying again.';
    case 'auth/user-disabled':
      return 'This temporary judge account has been disabled.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled on this Firebase project yet.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Sign-in failed. Please verify your credentials and try again.';
  }
}

function setupAppCheck(app: FirebaseApp, overrides?: FirebaseRuntimeOverrides): void {
  if (typeof window === 'undefined' && typeof self === 'undefined') return;

  // Native Android uses Play Integrity / Debug AppCheckProviderFactory in Kotlin;
  // skip Web reCAPTCHA Enterprise inside Capacitor WebView unless explicitly overridden.
  if (Capacitor.isNativePlatform() && !overrides?.appCheckSiteKey?.trim()) {
    cachedAppCheck = null;
    appCheckDebugActive = false;
    return;
  }

  const siteKey =
    overrides?.appCheckSiteKey?.trim() || readEnv('VITE_RECAPTCHA_ENTERPRISE_SITE_KEY');
  const explicitDebugToken = readDevDebugToken(overrides);
  const plan = resolveAppCheckMode({
    siteKey,
    explicitDebugToken,
    isDev: isDevEnvironment(),
  });

  if (!plan.enabled || !plan.providerSiteKey) {
    cachedAppCheck = null;
    appCheckDebugActive = false;
    return;
  }

  if (typeof self !== 'undefined' && plan.debugMode && plan.debugTokenValue !== null) {
    (
      self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }
    ).FIREBASE_APPCHECK_DEBUG_TOKEN = plan.debugTokenValue;
    appCheckDebugActive = true;
  } else {
    appCheckDebugActive = false;
  }

  try {
    cachedAppCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(plan.providerSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    // Keep existing instance if App Check was already initialized on this app
  }
}

function setupRemoteConfigInstance(app: FirebaseApp): void {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return;
  try {
    const rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = isDevEnvironment() ? 10_000 : 3_600_000;
    rc.defaultConfig = {
      ai_cloud_model_name: DEFAULT_REMOTE_AI_CONFIG.cloudModelName,
      ai_temperature: DEFAULT_REMOTE_AI_CONFIG.temperature,
      ai_max_on_device_log_chars: DEFAULT_REMOTE_AI_CONFIG.maxOnDeviceLogChars,
      ai_max_cloud_log_chars: DEFAULT_REMOTE_AI_CONFIG.maxCloudLogChars,
      ai_hybrid_mode_enabled: DEFAULT_REMOTE_AI_CONFIG.hybridModeEnabled,
      ai_prompt_guidance: DEFAULT_REMOTE_AI_CONFIG.promptGuidance,
    };
    cachedRemoteConfig = rc;
    cachedRemoteValues = extractRemoteConfigValues(rc, 'default');
  } catch {
    cachedRemoteConfig = null;
  }
}

function extractRemoteConfigValues(
  rc: RemoteConfig,
  fallbackSource: 'default' | 'remote'
): RemoteAiConfig {
  const modelVal = getValue(rc, 'ai_cloud_model_name');
  const tempVal = getValue(rc, 'ai_temperature');
  const onDeviceMaxVal = getValue(rc, 'ai_max_on_device_log_chars');
  const cloudMaxVal = getValue(rc, 'ai_max_cloud_log_chars');
  const hybridVal = getValue(rc, 'ai_hybrid_mode_enabled');
  const guidanceVal = getValue(rc, 'ai_prompt_guidance');

  const isRemote =
    modelVal.getSource() === 'remote' ||
    tempVal.getSource() === 'remote' ||
    hybridVal.getSource() === 'remote' ||
    guidanceVal.getSource() === 'remote';

  const cloudModelName =
    modelVal.asString().trim() || DEFAULT_REMOTE_AI_CONFIG.cloudModelName;
  const temperature = Math.max(
    0,
    Math.min(1, Number.isFinite(tempVal.asNumber()) ? tempVal.asNumber() : 0.2)
  );
  const maxOnDeviceLogChars = Math.max(
    1200,
    Math.min(24000, onDeviceMaxVal.asNumber() || DEFAULT_REMOTE_AI_CONFIG.maxOnDeviceLogChars)
  );
  const maxCloudLogChars = Math.max(
    4000,
    Math.min(120000, cloudMaxVal.asNumber() || DEFAULT_REMOTE_AI_CONFIG.maxCloudLogChars)
  );

  return {
    cloudModelName,
    temperature,
    maxOnDeviceLogChars,
    maxCloudLogChars,
    hybridModeEnabled: hybridVal.asBoolean(),
    promptGuidance: guidanceVal.asString().trim(),
    source: isRemote ? 'remote' : fallbackSource,
    lastFetchedAt: cachedRemoteValues.lastFetchedAt,
  };
}

export async function configureFirebaseRuntime(
  overrides?: FirebaseRuntimeOverrides
): Promise<FirebaseApp | null> {
  if (overrides) {
    currentOverrides = { ...overrides };
  }

  const options = resolveFirebaseOptions(currentOverrides);
  if (!options) {
    return null;
  }

  const signature = JSON.stringify({
    options,
    siteKey: currentOverrides.appCheckSiteKey || readEnv('VITE_RECAPTCHA_ENTERPRISE_SITE_KEY'),
    debugToken: readDevDebugToken(currentOverrides),
  });

  if (cachedApp && activeConfigSignature === signature) {
    if (authHydrationPromise) {
      await authHydrationPromise;
    }
    return cachedApp;
  }

  if (internalAuthUnsub) {
    internalAuthUnsub();
    internalAuthUnsub = null;
  }

  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) {
    try {
      await deleteApp(existing);
    } catch {
      // Ignore cleanup errors
    }
  }

  cachedApp = initializeApp(options, APP_NAME);
  activeConfigSignature = signature;
  cachedAppCheck = null;
  cachedRemoteConfig = null;
  cachedAuth = null;
  authHydrated = false;
  authHydrationPromise = null;
  cachedFirestore = null;

  setupAppCheck(cachedApp, currentOverrides);
  setupRemoteConfigInstance(cachedApp);

  if (typeof window !== 'undefined') {
    try {
      cachedAuth = getAuth(cachedApp);
      let resolveInitialAuth: (() => void) | null = null;
      authHydrationPromise = new Promise<void>((resolve) => {
        resolveInitialAuth = resolve;
      });
      const safetyTimer = window.setTimeout(() => {
        authHydrated = true;
        resolveInitialAuth?.();
        resolveInitialAuth = null;
      }, 2500);

      internalAuthUnsub = onAuthStateChanged(cachedAuth, (user) => {
        authHydrated = true;
        if (resolveInitialAuth) {
          window.clearTimeout(safetyTimer);
          resolveInitialAuth();
          resolveInitialAuth = null;
        }
        const mapped = mapFirebaseUser(user);
        for (const listener of authListeners) {
          listener(mapped);
        }
      });

      await authHydrationPromise;
    } catch {
      cachedAuth = null;
      authHydrated = true;
      authHydrationPromise = null;
    }

    try {
      cachedFirestore = getFirestore(cachedApp);
    } catch {
      cachedFirestore = null;
    }
  } else {
    authHydrated = true;
  }

  return cachedApp;
}

export function getConfiguredFirebaseApp(): FirebaseApp | null {
  return cachedApp;
}

export function isFirebaseWebConfigured(overrides?: FirebaseRuntimeOverrides): boolean {
  return Boolean(resolveFirebaseOptions(overrides ?? currentOverrides));
}

export async function refreshFirebaseRemoteConfig(): Promise<RemoteAiConfig> {
  if (!cachedApp) {
    await configureFirebaseRuntime();
  }
  if (!cachedRemoteConfig) {
    return { ...cachedRemoteValues };
  }

  try {
    await fetchAndActivate(cachedRemoteConfig);
    cachedRemoteValues = {
      ...extractRemoteConfigValues(cachedRemoteConfig, 'remote'),
      lastFetchedAt: new Date().toISOString(),
    };
  } catch {
    cachedRemoteValues = extractRemoteConfigValues(cachedRemoteConfig, cachedRemoteValues.source);
  }
  return { ...cachedRemoteValues };
}

export function getActiveRemoteAiConfig(): RemoteAiConfig {
  return { ...cachedRemoteValues };
}

/**
 * Syncs native Android Remote Config values into the JS runtime cache so
 * `getActiveRemoteAiConfig()` stays consistent even without Web Firebase keys.
 */
export function setExternalRemoteAiConfig(cfg: RemoteAiConfig): void {
  cachedRemoteValues = { ...cfg };
}

export function subscribeToFirebaseAuth(
  callback: (user: FirebaseAuthUser | null) => void
): () => void {
  authListeners.add(callback);
  if (cachedAuth) {
    callback(mapFirebaseUser(cachedAuth.currentUser));
  } else {
    callback(null);
  }
  return () => {
    authListeners.delete(callback);
  };
}

export async function signInAnonymouslyToFirebase(): Promise<FirebaseAuthUser> {
  const app = cachedApp ?? (await configureFirebaseRuntime());
  if (!app) {
    throw new Error('Firebase Web configuration is required before signing in.');
  }
  const auth = cachedAuth ?? getAuth(app);
  cachedAuth = auth;
  if (auth.currentUser) {
    return mapFirebaseUser(auth.currentUser)!;
  }
  const cred = await signInAnonymously(auth);
  return mapFirebaseUser(cred.user)!;
}

export async function signInWithEmailPasswordToFirebase(
  email: string,
  password: string
): Promise<FirebaseAuthUser> {
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    throw new Error('Enter both the temporary judge email and password.');
  }

  const app = cachedApp ?? (await configureFirebaseRuntime());
  if (!app) {
    throw new Error('Firebase Web configuration is not initialized for this deployment.');
  }

  const auth = cachedAuth ?? getAuth(app);
  cachedAuth = auth;

  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    const mapped = mapFirebaseUser(cred.user)!;
    if (!isAuthorizedJudgeSession(mapped)) {
      await signOut(auth).catch(() => undefined);
      throw new Error('This account is not authorized for judge access on this deployment.');
    }
    return mapped;
  } catch (err) {
    throw new Error(mapFirebaseAuthErrorMessage(err));
  }
}

export async function signInWithGoogleToFirebase(): Promise<FirebaseAuthUser> {
  const app = cachedApp ?? (await configureFirebaseRuntime());
  if (!app) {
    throw new Error('Firebase Web configuration is required before signing in with Google.');
  }
  const auth = cachedAuth ?? getAuth(app);
  cachedAuth = auth;
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  return mapFirebaseUser(cred.user)!;
}

export async function signOutFromFirebase(): Promise<void> {
  if (!cachedAuth) return;
  await signOut(cachedAuth);
}

export function getFirebaseEcosystemStatus(): FirebaseEcosystemStatus {
  const options = resolveFirebaseOptions(currentOverrides);
  return {
    configured: Boolean(options && cachedApp),
    projectId: options?.projectId ?? null,
    appCheckReady: Boolean(cachedAppCheck),
    appCheckDebugMode: appCheckDebugActive,
    remoteConfig: { ...cachedRemoteValues },
    authUser: mapFirebaseUser(cachedAuth?.currentUser ?? null),
    authReady: cachedAuth ? authHydrated : true,
    firestoreAvailable: Boolean(cachedFirestore),
  };
}

/**
 * Syncs ONLY the sanitized diagnosis report to Cloud Firestore (`/users/{uid}/analyses/{id}`).
 * Explicitly strips `originalLog` and any local-only fields to match `firestore.rules`.
 */
export async function syncSanitizedAnalysisToFirestore(analysis: SavedAnalysis): Promise<boolean> {
  if (!cachedApp) {
    await configureFirebaseRuntime();
  }
  if (!cachedFirestore || !cachedAuth) return false;

  // Require a non-anonymous authenticated session on logan-423da (Anonymous Auth is disabled)
  const currentUser = cachedAuth.currentUser;
  if (!currentUser?.uid || currentUser.isAnonymous) {
    throw new Error(
      'Sign in with your evaluator email and password in AI Setup or Settings before syncing to Cloud Firestore.'
    );
  }
  const uid = currentUser.uid;

  const scrubbedDiag = sanitizeStructuredDiagnosis(analysis.diagnosis);
  const scrubbedLog = sanitizeGeneratedText(analysis.sanitizedLog).sanitizedText;
  const scrubbedTitle = sanitizeGeneratedText(analysis.title).sanitizedText;
  const scrubbedQuestion = analysis.userQuestion
    ? sanitizeGeneratedText(analysis.userQuestion).sanitizedText
    : null;

  const cleanDiagnosis = {
    title: scrubbedDiag.title.slice(0, 1000),
    summary: scrubbedDiag.summary.slice(0, 20000),
    severity: scrubbedDiag.severity,
    category: scrubbedDiag.category.slice(0, 80),
    probableCauses: scrubbedDiag.probableCauses.slice(0, 50),
    evidence: scrubbedDiag.evidence.slice(0, 100),
    recommendedSteps: scrubbedDiag.recommendedSteps.slice(0, 50),
    missingContext: scrubbedDiag.missingContext.slice(0, 50),
    securityFindings: scrubbedDiag.securityFindings.slice(0, 50),
    caveats: scrubbedDiag.caveats.slice(0, 50),
    undeterminedRootCause: Boolean(scrubbedDiag.undeterminedRootCause),
  };

  const inv = analysis.investigation;
  const cleanInvestigation = inv
    ? {
        schemaVersion: inv.schemaVersion || 1,
        id: inv.id.slice(0, 128),
        createdAt: inv.createdAt.slice(0, 64),
        status: inv.status,
        title: sanitizeGeneratedText(inv.title).sanitizedText.slice(0, 1000),
        severity: inv.severity,
        summary: sanitizeGeneratedText(inv.summary).sanitizedText.slice(0, 20000),
        ...(inv.aiConfidence ? { aiConfidence: inv.aiConfidence } : {}),
        observedFacts: inv.observedFacts.slice(0, 50).map((f) => ({
          ...f,
          ...(f.title ? { title: sanitizeGeneratedText(f.title).sanitizedText } : {}),
          text: sanitizeGeneratedText(f.text).sanitizedText,
        })),
        rootCauseHypotheses: inv.rootCauseHypotheses.slice(0, 50).map((h) => ({
          ...h,
          ...(h.title ? { title: sanitizeGeneratedText(h.title).sanitizedText } : {}),
          text: sanitizeGeneratedText(h.text).sanitizedText,
          ...(h.verificationNote
            ? { verificationNote: sanitizeGeneratedText(h.verificationNote).sanitizedText }
            : {}),
        })),
        recommendedActions: inv.recommendedActions.slice(0, 50).map((a) => ({
          ...a,
          ...(a.title ? { title: sanitizeGeneratedText(a.title).sanitizedText } : {}),
          text: sanitizeGeneratedText(a.text).sanitizedText,
        })),
        evidence: inv.evidence.slice(0, 100).map((ev) => ({
          ...ev,
          excerpt: sanitizeGeneratedText(ev.excerpt).sanitizedText,
        })),
        missingContext: inv.missingContext
          .slice(0, 50)
          .map((m) => sanitizeGeneratedText(m).sanitizedText),
        caveats: inv.caveats.slice(0, 50).map((c) => sanitizeGeneratedText(c).sanitizedText),
        ...(inv.omittedMaterialNote
          ? {
              omittedMaterialNote: sanitizeGeneratedText(inv.omittedMaterialNote).sanitizedText.slice(
                0,
                2000
              ),
            }
          : {}),
        inference: inv.inference,
        verification: inv.verification,
        trace: inv.trace.slice(0, 30),
      }
    : null;

  // Strictly matches `hasOnlyAllowedFields` in firestore.rules (no originalLog, no redactions!)
  const sanitizedPayload: Record<string, unknown> = {
    id: analysis.id,
    title: scrubbedTitle.slice(0, 300),
    ...(analysis.sourceName ? { sourceName: analysis.sourceName.slice(0, 160) } : {}),
    sanitizedLog: scrubbedLog.slice(0, 200000),
    diagnosis: cleanDiagnosis,
    ...(cleanInvestigation ? { investigation: cleanInvestigation } : {}),
    severity: analysis.severity,
    category: analysis.category.slice(0, 80),
    inferenceSource: analysis.inferenceSource,
    modeUsed: analysis.modeUsed ?? null,
    modelName: analysis.modelName ? analysis.modelName.slice(0, 120) : null,
    elapsedMs: Math.max(0, Math.round(analysis.elapsedMs)),
    redactionCount: Math.max(0, Math.floor(analysis.redactionCount)),
    userQuestion: scrubbedQuestion ? scrubbedQuestion.slice(0, 2000) : null,
    createdAt: analysis.createdAt,
    updatedAt: analysis.updatedAt,
  };

  await setDoc(doc(cachedFirestore, 'users', uid, 'analyses', analysis.id), sanitizedPayload);
  return true;
}

export async function deleteSanitizedAnalysisFromFirestore(analysisId: string): Promise<void> {
  if (!cachedFirestore || !cachedAuth?.currentUser) return;
  await deleteDoc(doc(cachedFirestore, 'users', cachedAuth.currentUser.uid, 'analyses', analysisId));
}

export async function pullSanitizedAnalysesFromFirestore(): Promise<SavedAnalysis[]> {
  if (!cachedApp) {
    await configureFirebaseRuntime();
  }
  if (!cachedFirestore || !cachedAuth?.currentUser) return [];

  const uid = cachedAuth.currentUser.uid;
  const q = query(
    collection(cachedFirestore, 'users', uid, 'analyses'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  const snap = await getDocs(q);
  const items: SavedAnalysis[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    if (typeof d.id === 'string' && typeof d.sanitizedLog === 'string' && d.diagnosis) {
      items.push({
        id: d.id,
        title: String(d.title || 'Diagnosis'),
        ...(typeof d.sourceName === 'string' && d.sourceName
          ? { sourceName: d.sourceName }
          : {}),
        sanitizedLog: d.sanitizedLog,
        diagnosis: d.diagnosis as SavedAnalysis['diagnosis'],
        ...(d.investigation && typeof d.investigation === 'object'
          ? { investigation: d.investigation as SavedAnalysis['investigation'] }
          : {}),
        severity: d.severity as SavedAnalysis['severity'],
        category: d.category as SavedAnalysis['category'],
        inferenceSource: d.inferenceSource as SavedAnalysis['inferenceSource'],
        modeUsed: (d.modeUsed as SavedAnalysis['modeUsed']) || undefined,
        modelName: typeof d.modelName === 'string' ? d.modelName : null,
        elapsedMs: typeof d.elapsedMs === 'number' ? d.elapsedMs : 1,
        redactionCount: typeof d.redactionCount === 'number' ? d.redactionCount : 0,
        userQuestion: typeof d.userQuestion === 'string' ? d.userQuestion : undefined,
        createdAt: String(d.createdAt || new Date().toISOString()),
        updatedAt: String(d.updatedAt || new Date().toISOString()),
      });
    }
  });
  return items;
}

/**
 * Syncs ONLY non-sensitive preferences & custom regex patterns to `/users/{uid}/settings/preferences`.
 * Never uploads `geminiApiKey`, `firebaseWebConfigJson`, `appCheckDebugToken`, or `saveOriginalLogsLocally`.
 */
export async function syncSafePreferencesToFirestore(settings: AppSettings): Promise<boolean> {
  if (!cachedFirestore || !cachedAuth?.currentUser) return false;
  const uid = cachedAuth.currentUser.uid;

  const cleanPatterns: CustomRedactionPattern[] = settings.customPatterns.slice(0, 10).map((p) => ({
    id: p.id.slice(0, 128),
    label: p.label.slice(0, 300),
    pattern: p.pattern.slice(0, 2000),
    enabled: Boolean(p.enabled),
  }));

  await setDoc(
    doc(cachedFirestore, 'users', uid, 'settings', 'preferences'),
    {
      theme: settings.theme,
      defaultInferenceMode: settings.defaultInferenceMode,
      cloudFallbackPermitted: Boolean(settings.cloudFallbackPermitted),
      ...(settings.preferredCloudModel?.trim()
        ? { preferredCloudModel: settings.preferredCloudModel.trim().slice(0, 120) }
        : {}),
      retentionDays: settings.retentionDays,
      customPatterns: cleanPatterns,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
  return true;
}

export async function pullSafePreferencesFromFirestore(): Promise<Partial<AppSettings> | null> {
  if (!cachedFirestore || !cachedAuth?.currentUser) return null;
  const snap = await getDoc(
    doc(cachedFirestore, 'users', cachedAuth.currentUser.uid, 'settings', 'preferences')
  );
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, unknown>;
  const patch: Partial<AppSettings> = {};
  if (data.theme === 'system' || data.theme === 'dark' || data.theme === 'light') {
    patch.theme = data.theme;
  }
  if (typeof data.preferredCloudModel === 'string' && data.preferredCloudModel.trim()) {
    patch.preferredCloudModel = data.preferredCloudModel.trim();
  }
  if (Array.isArray(data.customPatterns)) {
    patch.customPatterns = data.customPatterns as CustomRedactionPattern[];
  }
  if (data.retentionDays === 0 || data.retentionDays === 7 || data.retentionDays === 30 || data.retentionDays === 90) {
    patch.retentionDays = data.retentionDays;
  }
  return patch;
}
