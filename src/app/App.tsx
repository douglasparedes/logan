import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  InvestigationResult,
  InvestigationTraceStep,
} from '../core/domain/investigationTypes';
import {
  CLOUD_MODEL_HYDROGEN,
  DEFAULT_APP_SETTINGS,
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  isAiConfigured,
  isCarbonDeepModel,
  type AnalysisResult,
  type AppSettings,
  type FirebaseEcosystemStatus,
  type InferenceSource,
  type LocalAiEngine,
  type LogPreprocessingMetadata,
  type RedactionRecord,
  type RedactionResult,
  type RuntimeStatus,
  type SavedAnalysis,
  type SecretFinding,
} from '../core/domain/types';
import { LoganAIError, type AIErrorCode } from '../core/interfaces/ai';
import type { StorageStats } from '../core/interfaces/storage';
import {
  appendManualRedactionAndRecompute,
  buildSavedAnalysisBundle,
  hydrateSavedAnalysisRecord,
  mergePulledCloudHistory,
  updateFindingAndRecompute,
} from '../core/services/analysisWorkflowService';
import {
  buildAllSanitizedHistoryExport,
  buildSanitizedExportPayload,
  formatDiagnosisAsMarkdown,
  triggerFileDownload,
} from '../core/services/exportService';
import { loganAI } from '../ai/orchestration/loganAIService';
import {
  configureFirebaseRuntime,
  deleteSanitizedAnalysisFromFirestore,
  getAllowedJudgeEmail,
  getFirebaseEcosystemStatus,
  isAuthorizedJudgeSession,
  isFirebaseWebConfigured,
  isJudgeGateRequiredOnWeb,
  pullSafePreferencesFromFirestore,
  pullSanitizedAnalysesFromFirestore,
  setExternalRemoteAiConfig,
  setNativeFirebaseOptionsFallback,
  signInWithEmailPasswordToFirebase,
  signInWithGoogleToFirebase,
  signOutFromFirebase,
  subscribeToFirebaseAuth,
  syncSafePreferencesToFirestore,
  syncSanitizedAnalysisToFirestore,
} from '../firebase/firebaseClient';
import type { LocalModelDownloadProgress } from '../platform/native-ai/nativeContract';
import {
  buildCloudSafeLog,
  detectSensitiveData,
  runLocalScanJob,
  summarizeSecurityFindings,
  type ScanStageId,
} from '../processing';
import { SAMPLE_LOG_FIXTURES } from '../data/sampleLogs';
import { getAnalysisRepository } from '../storage/repositories';
import { consumeTopModalClose } from '../utils/modalStack';
import type { AppRoute } from './routes';
import { AppShell } from '../components/layout/AppShell';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { LoadingState } from '../components/feedback/LoadingState';
import { ToastBanner, type ToastMessage } from '../components/feedback/Toast';
import { OnboardingScreen } from '../features/onboarding/OnboardingScreen';
import { DashboardScreen } from '../features/dashboard/DashboardScreen';
import { LogInputScreen } from '../features/log-input/LogInputScreen';
import {
  SecurityScanScreen,
  type ScanStageState,
} from '../features/security-scan/SecurityScanScreen';
import { DiagnosisConfigScreen } from '../features/diagnosis/DiagnosisConfigScreen';
import { AnalysisProgressScreen } from '../features/diagnosis/AnalysisProgressScreen';
import { AiSetupScreen } from '../features/ai-setup/AiSetupScreen';
import { JudgeLoginScreen } from '../features/auth/JudgeLoginScreen';

// Lazy-loaded heavy routes for fast initial load
const RedactionReviewScreen = lazy(() =>
  import('../features/redaction/RedactionReviewScreen').then((m) => ({
    default: m.RedactionReviewScreen,
  }))
);
const DiagnosisReportScreen = lazy(() =>
  import('../features/diagnosis/DiagnosisReportScreen').then((m) => ({
    default: m.DiagnosisReportScreen,
  }))
);
const HistoryScreen = lazy(() =>
  import('../features/history/HistoryScreen').then((m) => ({ default: m.HistoryScreen }))
);
const SettingsScreen = lazy(() =>
  import('../features/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))
);

const INITIAL_SCAN_STAGES: ScanStageState[] = [
  { id: 'reading', label: 'Reading log content', status: 'pending' },
  { id: 'structure', label: 'Detecting log structure', status: 'pending' },
  { id: 'secrets', label: 'Scanning for sensitive information', status: 'pending' },
  { id: 'sanitizing', label: 'Preparing sanitized content', status: 'pending' },
];

const STAGE_ORDER: ScanStageId[] = ['reading', 'structure', 'secrets', 'sanitizing'];

const INITIAL_FIREBASE_STATUS: FirebaseEcosystemStatus = {
  configured: false,
  projectId: null,
  appCheckReady: false,
  appCheckDebugMode: false,
  remoteConfig: { ...DEFAULT_REMOTE_AI_CONFIG },
  authUser: null,
  firestoreAvailable: false,
};

const VALID_HASH_ROUTES = new Set<AppRoute>([
  'onboarding',
  'dashboard',
  'ai-setup',
  'new-analysis',
  'security-scan',
  'redaction-review',
  'diagnosis-config',
  'analysis-progress',
  'diagnosis-report',
  'history',
  'settings',
]);

export default function App() {
  const repo = useMemo(() => getAnalysisRepository(), []);

  const [isReady, setIsReady] = useState(false);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus | null>(null);
  const [firebaseStatus, setFirebaseStatus] =
    useState<FirebaseEcosystemStatus>(INITIAL_FIREBASE_STATUS);
  const [analyses, setAnalyses] = useState<SavedAnalysis[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);

  // Active analysis pipeline state
  const [rawLog, setRawLog] = useState('');
  const [sourceName, setSourceName] = useState('pasted-log.txt');
  const [baselineRawLog, setBaselineRawLog] = useState('');
  const [baselineSourceName, setBaselineSourceName] = useState('baseline-log.txt');
  const [userQuestion, setUserQuestion] = useState('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [scanStages, setScanStages] = useState<ScanStageState[]>(INITIAL_SCAN_STAGES);
  const [scanComplete, setScanComplete] = useState(false);
  const [preprocessing, setPreprocessing] = useState<LogPreprocessingMetadata | null>(null);
  const [findings, setFindings] = useState<SecretFinding[]>([]);
  const [redactionResult, setRedactionResult] = useState<RedactionResult | null>(null);
  const [savedRedactions, setSavedRedactions] = useState<RedactionRecord[]>([]);

  // Diagnosis config & execution state
  const [selectedMode, setSelectedMode] = useState<InferenceMode>(InferenceMode.LOCAL_ONLY);
  const [selectedCloudModel, setSelectedCloudModel] = useState<string>(
    DEFAULT_APP_SETTINGS.preferredCloudModel || DEFAULT_REMOTE_AI_CONFIG.cloudModelName
  );
  const [explicitCloudConsent, setExplicitCloudConsent] = useState(false);
  const [confirmedSource, setConfirmedSource] = useState<InferenceSource | null>(null);
  const [confirmedLocalEngine, setConfirmedLocalEngine] = useState<LocalAiEngine | undefined>(
    undefined
  );
  const [liveTraceSteps, setLiveTraceSteps] = useState<InvestigationTraceStep[]>([]);
  const [analysisError, setAnalysisError] = useState<{
    code: AIErrorCode;
    message: string;
  } | null>(null);
  const [activeResult, setActiveResult] = useState<AnalysisResult | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [activeCreatedAt, setActiveCreatedAt] = useState<string | undefined>(undefined);
  const [reportOrigin, setReportOrigin] = useState<'analysis' | 'history'>('analysis');

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [localModelProgress, setLocalModelProgress] = useState<LocalModelDownloadProgress | null>(
    null
  );
  const abortControllerRef = useRef<AbortController | null>(null);

  const judgeGateRequired = isJudgeGateRequiredOnWeb();
  const judgeAuthorized =
    !judgeGateRequired || isAuthorizedJudgeSession(firebaseStatus.authUser);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!isReady) return;
    if (judgeGateRequired && !judgeAuthorized) return;
    const desiredHash = `#${route}`;
    if (window.location.hash !== desiredHash) {
      window.history.pushState(null, '', desiredHash);
    }
  }, [route, isReady, judgeGateRequired, judgeAuthorized]);

  useEffect(() => {
    if (!isReady) return;
    const onHashOrPop = () => {
      const candidate = window.location.hash.replace(/^#/, '') as AppRoute;
      if (VALID_HASH_ROUTES.has(candidate)) {
        setRoute((prev) => (prev === candidate ? prev : candidate));
      }
    };
    window.addEventListener('popstate', onHashOrPop);
    return () => window.removeEventListener('popstate', onHashOrPop);
  }, [isReady]);

  const showToast = useCallback((tone: ToastMessage['tone'], message: string) => {
    const id = String(Date.now());
    setToast({ id, tone, message });
    const durationMs = tone === 'warning' || tone === 'error' ? 6500 : 4000;
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, durationMs);
  }, []);

  useEffect(() => {
    return subscribeToFirebaseAuth(() => {
      setFirebaseStatus(getFirebaseEcosystemStatus());
    });
  }, []);

  // Theme application (System / Dark / Light) + native Android system bars sync
  useEffect(() => {
    const applyTheme = () => {
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', shouldBeDark);
      void loganAI.setSystemBarsTheme(shouldBeDark);
    };

    applyTheme();
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [settings.theme]);

  // Native Android hardware back button / gesture navigation (dismisses open modals/drawers first)
  useEffect(() => {
    const handleBack = (): boolean => {
      if (consumeTopModalClose()) {
        return true;
      }
      switch (route) {
        case 'analysis-progress':
          abortControllerRef.current?.abort();
          setRoute('diagnosis-config');
          return true;
        case 'diagnosis-report':
          setRoute(reportOrigin === 'history' ? 'history' : 'dashboard');
          return true;
        case 'diagnosis-config':
          setRoute('redaction-review');
          return true;
        case 'redaction-review':
        case 'security-scan':
          setRoute('new-analysis');
          return true;
        case 'new-analysis':
        case 'ai-setup':
        case 'history':
        case 'settings':
          setRoute('dashboard');
          return true;
        case 'dashboard':
        case 'onboarding':
        default:
          return false;
      }
    };

    (window as unknown as { __loganHandleAndroidBack?: () => boolean }).__loganHandleAndroidBack =
      handleBack;
    return () => {
      delete (window as unknown as { __loganHandleAndroidBack?: () => boolean })
        .__loganHandleAndroidBack;
    };
  }, [route, reportOrigin]);

  // Reset scroll position when switching primary screens
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [route]);

  const refreshData = useCallback(async () => {
    const [list, stats] = await Promise.all([
      repo.listAnalyses({ sortOrder: 'newest' }),
      repo.getStorageStats(),
    ]);
    setAnalyses(list);
    setStorageStats(stats);
  }, [repo]);

  const refreshRuntime = useCallback(async () => {
    const status = await loganAI.getRuntimeStatus();
    setRuntimeStatus(status);
    setFirebaseStatus(getFirebaseEcosystemStatus());
    showToast('info', 'AI runtime status updated.');
  }, [showToast]);

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      let loadedSettings = await repo.getSettings();
      const rawEnvGeminiKey = import.meta.env?.VITE_GEMINI_API_KEY;
      const envGeminiKey =
        typeof rawEnvGeminiKey === 'string' ? rawEnvGeminiKey.trim() : '';
      if (envGeminiKey && !loadedSettings.geminiApiKey?.trim()) {
        loadedSettings = {
          ...loadedSettings,
          geminiApiKey: envGeminiKey,
          cloudFallbackPermitted: true,
        };
        await repo.saveSettings(loadedSettings);
      }

      let fbApp = await configureFirebaseRuntime({
        firebaseWebConfigJson: loadedSettings.firebaseWebConfigJson,
        appCheckSiteKey: loadedSettings.appCheckSiteKey,
        appCheckDebugToken: loadedSettings.appCheckDebugToken,
      });

      if (!fbApp) {
        const nativeFbCfg = await loganAI.getNativeFirebaseConfig();
        if (nativeFbCfg) {
          setNativeFirebaseOptionsFallback(nativeFbCfg);
          fbApp = await configureFirebaseRuntime({
            firebaseWebConfigJson: loadedSettings.firebaseWebConfigJson,
            appCheckSiteKey: loadedSettings.appCheckSiteKey,
            appCheckDebugToken: loadedSettings.appCheckDebugToken,
          });
        }
      }

      if (fbApp) {
        const initialFbStatus = getFirebaseEcosystemStatus();
        if (judgeGateRequired) {
          if (initialFbStatus.authUser && !isAuthorizedJudgeSession(initialFbStatus.authUser)) {
            await Promise.all([
              signOutFromFirebase().catch(() => undefined),
              loganAI.signOutNativeAuth(),
            ]);
          } else if (isAuthorizedJudgeSession(initialFbStatus.authUser)) {
            const resolvedModel =
              !loadedSettings.geminiApiKey?.trim() &&
              isCarbonDeepModel(loadedSettings.preferredCloudModel)
                ? CLOUD_MODEL_HYDROGEN
                : loadedSettings.preferredCloudModel?.trim() || CLOUD_MODEL_HYDROGEN;
            if (
              !loadedSettings.cloudFallbackPermitted ||
              loadedSettings.preferredCloudModel !== resolvedModel
            ) {
              loadedSettings = {
                ...loadedSettings,
                cloudFallbackPermitted: true,
                preferredCloudModel: resolvedModel,
              };
              await repo.saveSettings(loadedSettings);
            }
          }
        } else if (initialFbStatus.authUser?.isAnonymous) {
          await Promise.all([
            signOutFromFirebase().catch(() => undefined),
            loganAI.signOutNativeAuth(),
          ]);
        }
      }

      if (loadedSettings.retentionDays > 0) {
        await repo.applyRetentionPolicy(loadedSettings.retentionDays);
      }

      const [status, list, stats, sharedIntent] = await Promise.all([
        loganAI.getRuntimeStatus(),
        repo.listAnalyses({ sortOrder: 'newest' }),
        repo.getStorageStats(),
        loganAI.consumeSharedLogIntent(),
      ]);

      if (fbApp || status.platform === 'android-capacitor') {
        void loganAI
          .refreshRemoteConfig()
          .then((remoteCfg) => {
            setExternalRemoteAiConfig(remoteCfg);
            if (!mounted) return;
            setFirebaseStatus((prev) => ({
              ...prev,
              ...getFirebaseEcosystemStatus(),
              remoteConfig: remoteCfg,
            }));
          })
          .catch(() => undefined);
      }

      if (!mounted) return;
      setSettings(loadedSettings);
      setSelectedMode(loadedSettings.defaultInferenceMode);
      setSelectedCloudModel(
        loadedSettings.preferredCloudModel?.trim() || DEFAULT_REMOTE_AI_CONFIG.cloudModelName
      );
      setRuntimeStatus(status);
      setFirebaseStatus(getFirebaseEcosystemStatus());
      setAnalyses(list);
      setStorageStats(stats);

      if (sharedIntent?.content) {
        setRawLog(sharedIntent.content);
        setSourceName(sharedIntent.sourceName || 'shared-log.txt');
        setRoute('new-analysis');
        setIsReady(true);
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart') === '1';
      const initialHash = window.location.hash.replace(/^#/, '') as AppRoute;
      if (!loadedSettings.onboardingCompleted && !autostart) {
        setRoute('onboarding');
      } else if (
        VALID_HASH_ROUTES.has(initialHash) &&
        initialHash !== 'onboarding' &&
        (initialHash === 'dashboard' ||
          initialHash === 'new-analysis' ||
          initialHash === 'history' ||
          initialHash === 'settings' ||
          initialHash === 'ai-setup')
      ) {
        setRoute(initialHash);
      } else {
        setRoute('dashboard');
      }
      setIsReady(true);
    })();

    const notifyShared = () => {
      void loganAI.consumeSharedLogIntent().then((shared) => {
        if (!mounted || !shared?.content) return;
        setRawLog(shared.content);
        setSourceName(shared.sourceName || 'shared-log.txt');
        setRoute('new-analysis');
        showToast('info', `Imported shared log (${shared.sourceName || 'shared-log.txt'}).`);
      });
    };
    (window as unknown as { __loganNotifySharedIntent?: () => void }).__loganNotifySharedIntent =
      notifyShared;

    return () => {
      mounted = false;
      delete (window as unknown as { __loganNotifySharedIntent?: () => void })
        .__loganNotifySharedIntent;
    };
  }, [repo, showToast]);

  const handleCompleteOnboarding = async () => {
    const nextSettings = { ...settings, onboardingCompleted: true };
    setSettings(nextSettings);
    await repo.saveSettings(nextSettings);
    if (!isAiConfigured(nextSettings, runtimeStatus)) {
      setRoute('ai-setup');
    } else {
      setRoute('dashboard');
    }
  };

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    if (next.preferredCloudModel !== settings.preferredCloudModel) {
      setSelectedCloudModel(
        next.preferredCloudModel?.trim() || DEFAULT_REMOTE_AI_CONFIG.cloudModelName
      );
    }
    await repo.saveSettings(next);
    if (next.cloudSyncEnabled) {
      void syncSafePreferencesToFirestore(next).catch(() => undefined);
    }
    showToast('success', 'Settings updated.');
  };

  const handleConnectFirebaseWeb = async (payload: {
    firebaseWebConfigJson: string;
    appCheckSiteKey: string;
    appCheckDebugToken: string;
  }) => {
    const app = await configureFirebaseRuntime(payload);
    if (!app) {
      throw new Error('Firebase Web configuration could not be parsed.');
    }

    const remoteCfg = await loganAI.refreshRemoteConfig();

    const updatedStatus = await loganAI.getRuntimeStatus();
    setRuntimeStatus(updatedStatus);
    setFirebaseStatus({
      ...getFirebaseEcosystemStatus(),
      remoteConfig: remoteCfg,
    });

    const nextSettings: AppSettings = {
      ...settings,
      firebaseWebConfigJson: payload.firebaseWebConfigJson,
      appCheckSiteKey: payload.appCheckSiteKey,
      appCheckDebugToken: payload.appCheckDebugToken,
      cloudFallbackPermitted: true,
    };
    setSettings(nextSettings);
    await repo.saveSettings(nextSettings);
    showToast('success', `Firebase AI Logic connected (${remoteCfg.cloudModelName}).`);
  };

  const handleRefreshRemoteConfig = async () => {
    const remoteCfg = await loganAI.refreshRemoteConfig();
    setExternalRemoteAiConfig(remoteCfg);
    const status = await loganAI.getRuntimeStatus();
    setRuntimeStatus(status);
    setFirebaseStatus((prev) => ({
      ...prev,
      ...getFirebaseEcosystemStatus(),
      remoteConfig: remoteCfg,
    }));
    showToast('success', `Remote Config synced (${remoteCfg.cloudModelName}).`);
  };

  const handleSignInGoogle = async () => {
    try {
      const user = await signInWithGoogleToFirebase();
      setFirebaseStatus(getFirebaseEcosystemStatus());
      showToast('success', `Signed in as ${user.email || user.displayName || user.uid}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleJudgeSignIn = async (email: string, password: string) => {
    const user = await signInWithEmailPasswordToFirebase(email, password);
    await loganAI.signInNativeAuth(email, password).catch(() => null);
    const [remoteCfg, updatedRuntime] = await Promise.all([
      loganAI.refreshRemoteConfig().catch(() => getFirebaseEcosystemStatus().remoteConfig),
      loganAI.getRuntimeStatus().catch(() => runtimeStatus),
    ]);
    setExternalRemoteAiConfig(remoteCfg);
    if (updatedRuntime) {
      setRuntimeStatus(updatedRuntime);
    }
    setFirebaseStatus({
      ...getFirebaseEcosystemStatus(),
      remoteConfig: remoteCfg,
    });

    const defaultCloudRoute =
      !settings.geminiApiKey?.trim() && isCarbonDeepModel(settings.preferredCloudModel)
        ? CLOUD_MODEL_HYDROGEN
        : settings.preferredCloudModel?.trim() || CLOUD_MODEL_HYDROGEN;

    const nextSettings: AppSettings = {
      ...settings,
      cloudFallbackPermitted: true,
      preferredCloudModel: defaultCloudRoute,
    };
    setSettings(nextSettings);
    setSelectedCloudModel(defaultCloudRoute);
    await repo.saveSettings(nextSettings);
    showToast('success', `Signed in as ${user.email || 'evaluator'}.`);
  };

  const handleSignOutFirebase = async () => {
    try {
      await Promise.all([signOutFromFirebase(), loganAI.signOutNativeAuth()]);
      setFirebaseStatus(getFirebaseEcosystemStatus());
      showToast('info', 'Signed out of Firebase Auth.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Sign-out failed.');
    }
  };

  const handlePullCloudHistory = async () => {
    try {
      const [cloudAnalyses, cloudPrefs] = await Promise.all([
        pullSanitizedAnalysesFromFirestore(),
        pullSafePreferencesFromFirestore(),
      ]);

      const updatedSettings = await mergePulledCloudHistory({
        repo,
        currentSettings: settings,
        cloudAnalyses,
        cloudPrefs,
      });
      if (updatedSettings) {
        setSettings(updatedSettings);
      }

      await refreshData();
      showToast(
        'success',
        `Synced ${cloudAnalyses.length} sanitized report${cloudAnalyses.length === 1 ? '' : 's'} from Cloud Firestore.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Firestore sync failed.');
    }
  };

  const startAnalysisFlow = () => {
    setRawLog('');
    setSourceName('pasted-log.txt');
    setBaselineRawLog('');
    setBaselineSourceName('baseline-log.txt');
    setUserQuestion('');
    setFindings([]);
    setRedactionResult(null);
    setSavedRedactions([]);
    setPreprocessing(null);
    setActiveResult(null);
    setActiveSavedId(null);
    setActiveCreatedAt(undefined);
    setLiveTraceSteps([]);
    setSelectedMode(settings.defaultInferenceMode);
    setSelectedCloudModel(
      settings.preferredCloudModel?.trim() || DEFAULT_REMOTE_AI_CONFIG.cloudModelName
    );
    setExplicitCloudConsent(false);
    setRoute('new-analysis');
  };

  const handleStartNewAnalysis = () => {
    if (activeResult && !activeSavedId) {
      setConfirmDiscardOpen(true);
      return;
    }
    startAnalysisFlow();
  };

  const handleTryLiveDemo = async () => {
    const demoFixture =
      SAMPLE_LOG_FIXTURES.find((f) => f.id === 'adversarial-injection-trap') ??
      SAMPLE_LOG_FIXTURES[0];
    const demoSource = `${demoFixture.id}.log`;

    setRawLog(demoFixture.content);
    setSourceName(demoSource);
    setBaselineRawLog(demoFixture.baselineContent ?? '');
    setBaselineSourceName(demoFixture.baselineSourceName ?? 'baseline-log.txt');
    setUserQuestion('');
    setAnalysisError(null);
    setConfirmedSource(null);
    setConfirmedLocalEngine(undefined);
    setLiveTraceSteps([]);
    setRoute('analysis-progress');

    try {
      const scanned = await runLocalScanJob(demoFixture.content, settings.customPatterns);
      setPreprocessing(scanned.metadata);
      setFindings(scanned.findings);
      setRedactionResult(scanned.redaction);
      setScanComplete(true);

      const securitySummary = summarizeSecurityFindings(scanned.findings);
      const cloudSafeLog = buildCloudSafeLog(demoFixture.content, scanned.findings);

      const result = await loganAI.analyze({
        sourceId: 'src_primary',
        sourceName: demoSource,
        sanitizedLog: scanned.redaction.sanitizedLog,
        cloudSafeLog,
        mode: InferenceMode.LOCAL_ONLY,
        preprocessing: scanned.metadata,
        securitySummary,
        secretFindings: scanned.findings,
        customPatterns: settings.customPatterns,
        explicitCloudConsent: false,
        onTraceStep: (step) => setLiveTraceSteps((prev) => [...prev, step]),
      });

      setConfirmedSource(result.inferenceSource);
      setConfirmedLocalEngine(result.localEngine);
      setActiveResult(result);
      setActiveSavedId(null);
      setSavedRedactions([]);
      setActiveCreatedAt(new Date().toISOString());
      setReportOrigin('analysis');
      setRoute('diagnosis-report');
      showToast(
        'success',
        `Live demo: intercepted & masked ${scanned.findings.length} secret(s) locally and neutralized untrusted log injection.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Demo run failed.');
      setRoute('dashboard');
    }
  };

  const activeCloudSafeLog = useMemo(() => {
    if (activeSavedId && findings.length === 0) {
      return redactionResult?.sanitizedLog ?? '';
    }
    return rawLog ? buildCloudSafeLog(rawLog, findings) : redactionResult?.sanitizedLog ?? '';
  }, [activeSavedId, rawLog, findings, redactionResult]);

  const handleRunScan = async () => {
    if (!rawLog.trim()) return;
    setRoute('security-scan');
    setScanComplete(false);
    setScanStages(
      INITIAL_SCAN_STAGES.map((s, idx) => ({ ...s, status: idx === 0 ? 'active' : 'pending' }))
    );

    const markStageActive = (activeStage: ScanStageId) => {
      const activeIdx = STAGE_ORDER.indexOf(activeStage);
      setScanStages((prev) =>
        prev.map((s) => {
          const idx = STAGE_ORDER.indexOf(s.id);
          if (idx < activeIdx) return { ...s, status: 'done' };
          if (idx === activeIdx) return { ...s, status: 'active' };
          return { ...s, status: 'pending' };
        })
      );
    };

    try {
      const result = await runLocalScanJob(rawLog, settings.customPatterns, markStageActive);
      setScanStages((prev) => prev.map((s) => ({ ...s, status: 'done' })));
      setPreprocessing(result.metadata);
      setFindings(result.findings);
      setRedactionResult(result.redaction);
      setScanComplete(true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Local scan failed.');
      setRoute('new-analysis');
    }
  };

  const handleUpdateFinding = (findingId: string, patch: Partial<SecretFinding>) => {
    const next = updateFindingAndRecompute(rawLog, findings, findingId, patch);
    setFindings(next.findings);
    setRedactionResult(next.redactionResult);
  };

  const handleAddManualRedaction = (targetValue: string): number => {
    const next = appendManualRedactionAndRecompute(rawLog, findings, targetValue);
    if (next.addedCount > 0) {
      setFindings(next.findings);
      setRedactionResult(next.redactionResult);
    }
    return next.addedCount;
  };

  const executeAnalysis = async (modeOverride?: InferenceMode) => {
    if (!redactionResult || !preprocessing) return;

    const rawMode = modeOverride ?? selectedMode;
    // Preserve genuine Firebase AI Logic PREFER_ON_DEVICE when Firebase Hybrid is configured;
    // normalize to multi-step CLOUD_ONLY only when running solely via standalone Gemini API key.
    const modeToUse =
      rawMode === InferenceMode.HYBRID_ALLOWED && !runtimeStatus?.hybridAvailable
        ? InferenceMode.CLOUD_ONLY
        : rawMode;
    setAnalysisError(null);
    setConfirmedSource(null);
    setConfirmedLocalEngine(undefined);
    setLiveTraceSteps([]);
    setRoute('analysis-progress');

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const securitySummary = summarizeSecurityFindings(findings);
      const cloudSafeLog = buildCloudSafeLog(rawLog, findings);
      let comparisonLog:
        | { sourceId: string; sourceName: string; cloudSafeLog: string }
        | undefined;
      if (baselineRawLog.trim()) {
        const baseFindings = detectSensitiveData(baselineRawLog, settings.customPatterns);
        comparisonLog = {
          sourceId: 'src_baseline',
          sourceName: baselineSourceName || 'baseline-log.txt',
          cloudSafeLog: buildCloudSafeLog(baselineRawLog, baseFindings),
        };
      }

      const result = await loganAI.analyze({
        sourceId: 'src_primary',
        sourceName,
        sanitizedLog: redactionResult.sanitizedLog,
        cloudSafeLog,
        comparisonLog,
        mode: modeToUse,
        userQuestion,
        preprocessing,
        securitySummary,
        secretFindings: findings,
        customPatterns: settings.customPatterns,
        preferredModelId: selectedCloudModel || settings.preferredCloudModel,
        explicitCloudConsent: modeToUse === InferenceMode.LOCAL_ONLY ? false : explicitCloudConsent,
        geminiApiKey: settings.geminiApiKey,
        onTraceStep: (step) => setLiveTraceSteps((prev) => [...prev, step]),
        signal: controller.signal,
      });

      setConfirmedSource(result.inferenceSource);
      setConfirmedLocalEngine(result.localEngine);
      setActiveResult(result);
      setActiveSavedId(null);
      setSavedRedactions([]);
      setActiveCreatedAt(new Date().toISOString());
      setReportOrigin('analysis');
      setRoute('diagnosis-report');
    } catch (err) {
      if (err instanceof LoganAIError) {
        if (err.code === 'ABORTED') {
          setRoute('diagnosis-config');
          return;
        }
        setAnalysisError({ code: err.code, message: err.message });
      } else {
        setAnalysisError({
          code: 'INVALID_RESPONSE',
          message: err instanceof Error ? err.message : 'Unexpected analysis error.',
        });
      }
    }
  };

  const handleSaveActiveAnalysis = async () => {
    if (!activeResult || !redactionResult) return;

    const { saved, redactionRecords } = buildSavedAnalysisBundle({
      existingId: activeSavedId,
      createdAt: activeCreatedAt,
      sourceName,
      rawLog,
      findings,
      redactionResult,
      activeResult,
      userQuestion,
      saveOriginalLogsLocally: settings.saveOriginalLogsLocally,
    });

    await repo.saveAnalysis(saved, redactionRecords);
    setActiveSavedId(saved.id);
    setSavedRedactions(redactionRecords);
    await refreshData();

    if (settings.cloudSyncEnabled) {
      try {
        const synced = await syncSanitizedAnalysisToFirestore(saved);
        showToast(
          'success',
          synced
            ? 'Analysis saved locally & sanitized copy synced to Cloud Firestore.'
            : 'Analysis saved locally.'
        );
        return;
      } catch {
        showToast('info', 'Saved locally (Firestore sync skipped while offline).');
        return;
      }
    }

    showToast('success', 'Analysis saved locally.');
  };

  const handleOpenSavedAnalysis = async (saved: SavedAnalysis) => {
    const fullRecord = await repo.getAnalysisById(saved.id).catch(() => null);
    const hydrated = hydrateSavedAnalysisRecord(saved, fullRecord);

    setRawLog(hydrated.resolved.originalLog || hydrated.resolved.sanitizedLog);
    setSourceName(hydrated.resolved.sourceName || 'pasted-log.txt');
    setBaselineRawLog('');
    setBaselineSourceName('baseline-log.txt');
    setUserQuestion(hydrated.resolved.userQuestion || '');
    setFindings(hydrated.reconstructedFindings);
    setRedactionResult(hydrated.redactionResult);
    setSavedRedactions(hydrated.redactions);
    setLiveTraceSteps(hydrated.result.investigation?.trace ?? []);
    setActiveResult(hydrated.result);
    setActiveSavedId(hydrated.resolved.id);
    setActiveCreatedAt(hydrated.resolved.createdAt);
    setReportOrigin('history');
    setRoute('diagnosis-report');
  };

  const handleDeleteSavedAnalysis = async (id: string) => {
    await repo.deleteAnalysis(id);
    if (settings.cloudSyncEnabled) {
      void deleteSanitizedAnalysisFromFirestore(id).catch(() => undefined);
    }
    await refreshData();
    if (activeSavedId === id) {
      setActiveSavedId(null);
      setActiveResult(null);
      setRoute('history');
    }
    showToast('info', 'Analysis deleted.');
  };

  const getSafeExportLog = (): string => {
    if (!redactionResult) return '';
    if (activeSavedId) {
      return redactionResult.sanitizedLog;
    }
    return buildCloudSafeLog(rawLog, findings) || redactionResult.sanitizedLog;
  };

  const handleCopyDiagnosis = async () => {
    if (!activeResult || !redactionResult) return;
    const safeExportLog = getSafeExportLog();
    const md = formatDiagnosisAsMarkdown({
      title: activeResult.diagnosis.title,
      sanitizedLog: safeExportLog,
      result: activeResult,
      createdAt: activeCreatedAt,
      secretFindings: findings,
      customPatterns: settings.customPatterns,
    });
    try {
      await navigator.clipboard.writeText(md);
      showToast('success', 'Sanitized diagnosis copied to clipboard.');
    } catch {
      showToast('error', 'Clipboard write failed. Use Export instead.');
    }
  };

  const handleExportReportJson = () => {
    if (!activeResult || !redactionResult) return;
    const safeExportLog = getSafeExportLog();
    const payload = buildSanitizedExportPayload({
      title: activeResult.diagnosis.title,
      sanitizedLog: safeExportLog,
      result: activeResult,
      createdAt: activeCreatedAt,
      secretFindings: findings,
      customPatterns: settings.customPatterns,
    });
    triggerFileDownload(`logan-diagnosis-${Date.now()}.json`, payload, 'application/json');
    showToast('success', 'Sanitized JSON report exported.');
  };

  const handleExportReportMarkdown = () => {
    if (!activeResult || !redactionResult) return;
    const safeExportLog = getSafeExportLog();
    const md = formatDiagnosisAsMarkdown({
      title: activeResult.diagnosis.title,
      sanitizedLog: safeExportLog,
      result: activeResult,
      createdAt: activeCreatedAt,
      secretFindings: findings,
      customPatterns: settings.customPatterns,
    });
    triggerFileDownload(`logan-diagnosis-${Date.now()}.md`, md, 'text/markdown');
    showToast('success', 'Sanitized Markdown report exported.');
  };

  const handleAskFollowUp = async (question: string, investigation: InvestigationResult) => {
    const safeLog = getSafeExportLog();
    const wasCloudRun = activeResult?.inferenceSource === 'IN_CLOUD' && explicitCloudConsent;
    return loganAI.askFollowUpQuestion({
      question,
      sanitizedLog: redactionResult?.sanitizedLog ?? safeLog,
      cloudSafeLog: safeLog,
      sourceName,
      investigation,
      allowCloud: wasCloudRun,
      explicitCloudConsent: wasCloudRun,
      preferredModelId: selectedCloudModel || settings.preferredCloudModel,
      geminiApiKey: settings.geminiApiKey,
      secretFindings: findings,
      customPatterns: settings.customPatterns,
    });
  };

  const handlePrepareOnDeviceModel = async () => {
    setDownloadProgress(0);
    try {
      const prepared = await loganAI.prepareOnDeviceModel((percent) => {
        setDownloadProgress(percent);
      });
      setRuntimeStatus(prepared.status);
      showToast(prepared.ready ? 'success' : 'info', prepared.message);
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'On-device model preparation unavailable.');
    } finally {
      setDownloadProgress(null);
    }
  };

  const handleDownloadModel = async () => {
    setDownloadProgress(0);
    try {
      const updated = await loganAI.downloadModel((percent) => {
        setDownloadProgress(percent);
      });
      setRuntimeStatus(updated);
      showToast('success', 'Gemini Nano model ready.');
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'Model download unavailable.');
    } finally {
      setDownloadProgress(null);
    }
  };

  const handleWarmUpModel = async () => {
    try {
      const res = await loganAI.warmUp();
      showToast('success', res.message);
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'Warm-up unavailable.');
    }
  };

  const handleOpenAiCorePlayStore = async () => {
    try {
      await loganAI.openAiCorePlayStore();
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'Unable to open Google Play Store.');
    }
  };

  const handleOpenExternalUrl = async (url: string) => {
    try {
      await loganAI.openExternalUrl(url);
    } catch (err) {
      showToast('warning', err instanceof Error ? err.message : 'Unable to open external browser.');
    }
  };

  const handleDownloadLocalModel = async (hfToken?: string) => {
    setLocalModelProgress({ percent: 0, downloadedMb: 0, totalMb: 0, status: 'downloading' });
    try {
      const updated = await loganAI.downloadLocalModel((progress) => {
        setLocalModelProgress(progress);
      }, hfToken);
      setRuntimeStatus(updated);
      showToast('success', 'Local Gemma 3 1B model downloaded and ready.');
    } catch (err) {
      throw err instanceof Error ? err : new Error('Local Gemma 3 download failed.');
    } finally {
      setLocalModelProgress(null);
    }
  };

  const handleImportLocalModel = async () => {
    try {
      const updated = await loganAI.importLocalModel();
      setRuntimeStatus(updated);
      showToast('success', 'Local Gemma 3 model imported and ready.');
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'Model import cancelled or failed.');
    }
  };

  const handleDeleteLocalModel = async () => {
    try {
      const updated = await loganAI.deleteLocalModel();
      setRuntimeStatus(updated);
      showToast('info', 'Local Gemma 3 model removed from device.');
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'Unable to remove local model.');
    }
  };

  const handleExportAllData = () => {
    const payload = buildAllSanitizedHistoryExport(analyses, settings.customPatterns);
    triggerFileDownload(`logan-sanitized-history-${Date.now()}.json`, payload, 'application/json');
    showToast('success', 'All sanitized history exported.');
  };

  const handleClearHistory = async () => {
    await repo.clearAnalyses();
    await refreshData();
    showToast('info', 'Analysis history cleared.');
  };

  const handleDeleteAllLocalData = async () => {
    await repo.deleteAllLocalData();
    setSettings({ ...DEFAULT_APP_SETTINGS, onboardingCompleted: true });
    await repo.saveSettings({ ...DEFAULT_APP_SETTINGS, onboardingCompleted: true });
    await refreshData();
    showToast('info', 'All local data deleted.');
  };

  if (!isReady) {
    return (
      <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-secondary)] flex items-center justify-center">
        <LoadingState title="Initializing local workspace..." />
      </div>
    );
  }

  if (judgeGateRequired && !judgeAuthorized) {
    return (
      <>
        <JudgeLoginScreen
          projectId={firebaseStatus.projectId}
          firebaseConfigured={
            firebaseStatus.configured ||
            isFirebaseWebConfigured({
              firebaseWebConfigJson: settings.firebaseWebConfigJson,
              appCheckSiteKey: settings.appCheckSiteKey,
              appCheckDebugToken: settings.appCheckDebugToken,
            })
          }
          allowedJudgeEmail={getAllowedJudgeEmail() || undefined}
          onSignIn={handleJudgeSignIn}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (route === 'onboarding') {
    return (
      <>
        <OnboardingScreen
          runtimeStatus={runtimeStatus}
          downloadProgress={downloadProgress}
          onDownloadModel={handleDownloadModel}
          onComplete={handleCompleteOnboarding}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const hideMobileNav =
    route === 'new-analysis' ||
    route === 'security-scan' ||
    route === 'redaction-review' ||
    route === 'diagnosis-config' ||
    route === 'analysis-progress' ||
    route === 'diagnosis-report';

  const wideLayout =
    route === 'new-analysis' || route === 'redaction-review' || route === 'diagnosis-report';

  const pipelineStep: 1 | 2 | 3 | null = (() => {
    if (route === 'new-analysis') return 1;
    if (route === 'security-scan' || route === 'redaction-review') return 2;
    if (route === 'diagnosis-config' || route === 'analysis-progress') return 3;
    return null;
  })();

  const mobileNavConfig = (() => {
    switch (route) {
      case 'new-analysis':
        return { title: 'New analysis', onBack: () => setRoute('dashboard') };
      case 'security-scan':
        return { title: 'Security scan', onBack: () => setRoute('new-analysis') };
      case 'redaction-review':
        return { title: 'Review sensitive data', onBack: () => setRoute('new-analysis') };
      case 'diagnosis-config':
        return { title: 'AI diagnosis mode', onBack: () => setRoute('redaction-review') };
      case 'analysis-progress':
        return {
          title: 'Running diagnosis',
          onBack: () => {
            abortControllerRef.current?.abort();
            setRoute('diagnosis-config');
          },
        };
      case 'diagnosis-report':
        return {
          title: reportOrigin === 'history' ? 'Saved report' : 'Diagnosis report',
          onBack: () => setRoute(reportOrigin === 'history' ? 'history' : 'dashboard'),
        };
      case 'ai-setup':
        return { title: 'AI Setup', onBack: () => setRoute('dashboard') };
      case 'history':
        return { title: 'History' };
      case 'settings':
        return { title: 'Settings' };
      default:
        return {};
    }
  })();

  const activeSection: 'dashboard' | 'new-analysis' | 'history' | 'settings' = (() => {
    if (route === 'history') return 'history';
    if (route === 'settings') return 'settings';
    if (route === 'diagnosis-report' && reportOrigin === 'history') return 'history';
    if (
      route === 'new-analysis' ||
      route === 'security-scan' ||
      route === 'redaction-review' ||
      route === 'diagnosis-config' ||
      route === 'analysis-progress' ||
      route === 'diagnosis-report'
    ) {
      return 'new-analysis';
    }
    return 'dashboard';
  })();

  return (
    <>
      <AppShell
        currentRoute={route}
        activeSection={activeSection}
        onNavigate={(target) => {
          if (target === 'new-analysis') {
            handleStartNewAnalysis();
          } else {
            setRoute(target);
          }
        }}
        mobileTitle={mobileNavConfig.title}
        onMobileBack={mobileNavConfig.onBack}
        hideMobileNav={hideMobileNav}
        pipelineStep={pipelineStep}
        wide={wideLayout}
        judgeSessionEmail={
          judgeGateRequired && firebaseStatus.authUser?.email ? firebaseStatus.authUser.email : null
        }
        onJudgeSignOut={judgeGateRequired ? handleSignOutFirebase : undefined}
      >
        <Suspense fallback={<LoadingState title="Loading view..." />}>
          {route === 'dashboard' && (
            <DashboardScreen
              runtimeStatus={runtimeStatus}
              aiReady={isAiConfigured(settings, runtimeStatus)}
              recentAnalyses={analyses}
              hasActiveUnsavedReport={Boolean(activeResult && !activeSavedId)}
              activeReportTitle={activeResult?.diagnosis.title}
              onResumeActiveReport={() => setRoute('diagnosis-report')}
              onTryLiveDemo={handleTryLiveDemo}
              onStartNewAnalysis={handleStartNewAnalysis}
              onOpenAiSetup={() => setRoute('ai-setup')}
              onOpenHistory={() => setRoute('history')}
              onOpenSettings={() => setRoute('settings')}
              onSelectAnalysis={handleOpenSavedAnalysis}
            />
          )}

          {route === 'ai-setup' && (
            <AiSetupScreen
              settings={settings}
              runtimeStatus={runtimeStatus}
              firebaseStatus={firebaseStatus}
              downloadProgress={downloadProgress}
              localModelProgress={localModelProgress}
              onRefreshRuntime={refreshRuntime}
              onConnectFirebaseWeb={handleConnectFirebaseWeb}
              onSignInEmailPassword={handleJudgeSignIn}
              onSignOutFirebase={handleSignOutFirebase}
              onDownloadModel={handleDownloadModel}
              onDownloadLocalModel={handleDownloadLocalModel}
              onImportLocalModel={handleImportLocalModel}
              onDeleteLocalModel={handleDeleteLocalModel}
              onWarmUpModel={handleWarmUpModel}
              onOpenAiCorePlayStore={handleOpenAiCorePlayStore}
              onOpenExternalUrl={handleOpenExternalUrl}
              onUpdateSettings={handleUpdateSettings}
              onContinueToAnalysis={startAnalysisFlow}
              onBackToDashboard={() => setRoute('dashboard')}
            />
          )}

          {route === 'new-analysis' && (
            <LogInputScreen
              rawLog={rawLog}
              userQuestion={userQuestion}
              sourceName={sourceName}
              baselineRawLog={baselineRawLog}
              baselineSourceName={baselineSourceName}
              onChangeRawLog={setRawLog}
              onChangeQuestion={setUserQuestion}
              onChangeSourceName={setSourceName}
              onChangeBaselineLog={setBaselineRawLog}
              onChangeBaselineSourceName={setBaselineSourceName}
              onScan={handleRunScan}
            />
          )}

          {route === 'security-scan' && (
            <SecurityScanScreen
              stages={scanStages}
              isComplete={scanComplete}
              metadata={preprocessing}
              findings={findings}
              onBackToLog={() => setRoute('new-analysis')}
              onProceedToReview={() => setRoute('redaction-review')}
              onSkipToDiagnosis={() => setRoute('diagnosis-config')}
            />
          )}

          {route === 'redaction-review' && redactionResult && (
            <RedactionReviewScreen
              redactionResult={redactionResult}
              onUpdateFinding={handleUpdateFinding}
              onAddManualRedaction={handleAddManualRedaction}
              onBackToLog={() => setRoute('new-analysis')}
              onContinueToDiagnosis={() => setRoute('diagnosis-config')}
            />
          )}

          {route === 'redaction-review' && !redactionResult && (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                No scanned log is currently active.
              </p>
              <button
                type="button"
                onClick={handleStartNewAnalysis}
                className="text-xs font-medium text-[var(--accent-primary)] hover:underline logan-focus-ring rounded cursor-pointer"
              >
                Start a new analysis
              </button>
            </div>
          )}

          {route === 'diagnosis-config' && redactionResult && (
            <DiagnosisConfigScreen
              selectedMode={selectedMode}
              explicitCloudConsent={explicitCloudConsent}
              cloudFallbackPermitted={settings.cloudFallbackPermitted}
              hasGeminiApiKey={Boolean(settings.geminiApiKey?.trim())}
              isFirebaseAuthenticated={Boolean(
                firebaseStatus.authUser && !firebaseStatus.authUser.isAnonymous
              )}
              preferredCloudModel={selectedCloudModel}
              runtimeStatus={runtimeStatus}
              cloudSafeLog={activeCloudSafeLog}
              sourceName={sourceName}
              activeRedactionCount={redactionResult.activeRedactionCount}
              restoredCount={redactionResult.restoredCount}
              falsePositiveCount={redactionResult.falsePositiveCount ?? 0}
              downloadProgress={downloadProgress}
              onSelectMode={setSelectedMode}
              onSelectCloudModel={setSelectedCloudModel}
              onToggleCloudConsent={setExplicitCloudConsent}
              onPrepareModel={handlePrepareOnDeviceModel}
              onOpenAiSetup={() => setRoute('ai-setup')}
              onOpenSettings={() => setRoute('settings')}
              onBackToReview={() => setRoute('redaction-review')}
              onRunAnalysis={() => executeAnalysis()}
            />
          )}

          {route === 'diagnosis-config' && !redactionResult && (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                No scanned log is currently active.
              </p>
              <button
                type="button"
                onClick={handleStartNewAnalysis}
                className="text-xs font-medium text-[var(--accent-primary)] hover:underline logan-focus-ring rounded cursor-pointer"
              >
                Start a new analysis
              </button>
            </div>
          )}

          {route === 'analysis-progress' && (
            <AnalysisProgressScreen
              mode={selectedMode}
              activeCloudModel={selectedCloudModel}
              confirmedSource={confirmedSource}
              confirmedLocalEngine={confirmedLocalEngine}
              liveTraceSteps={liveTraceSteps}
              error={analysisError}
              onCancel={() => {
                abortControllerRef.current?.abort();
                setRoute('diagnosis-config');
              }}
              onFallbackLocal={() => {
                setSelectedMode(InferenceMode.LOCAL_ONLY);
                executeAnalysis(InferenceMode.LOCAL_ONLY);
              }}
              onRetry={() => executeAnalysis()}
            />
          )}

          {route === 'diagnosis-report' && activeResult && redactionResult && (
            <DiagnosisReportScreen
              result={activeResult}
              sanitizedLog={redactionResult.sanitizedLog}
              sourceName={sourceName}
              userQuestion={userQuestion}
              secretFindings={findings}
              customPatterns={settings.customPatterns}
              savedRedactions={savedRedactions}
              createdAt={activeCreatedAt}
              isSaved={Boolean(activeSavedId)}
              onBack={() => setRoute(reportOrigin === 'history' ? 'history' : 'dashboard')}
              onSave={handleSaveActiveAnalysis}
              onAnalyzeAnother={handleStartNewAnalysis}
              onCopyDiagnosis={handleCopyDiagnosis}
              onExportJson={handleExportReportJson}
              onExportMarkdown={handleExportReportMarkdown}
              onDelete={activeSavedId ? () => handleDeleteSavedAnalysis(activeSavedId) : undefined}
              onAskFollowUp={handleAskFollowUp}
              onNotify={showToast}
            />
          )}

          {route === 'diagnosis-report' && (!activeResult || !redactionResult) && (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                This diagnosis report is no longer active.
              </p>
              <button
                type="button"
                onClick={handleStartNewAnalysis}
                className="text-xs font-medium text-[var(--accent-primary)] hover:underline logan-focus-ring rounded cursor-pointer"
              >
                Start a new analysis
              </button>
            </div>
          )}

          {route === 'history' && (
            <HistoryScreen
              analyses={analyses}
              onSelectAnalysis={handleOpenSavedAnalysis}
              onDeleteAnalysis={handleDeleteSavedAnalysis}
              onStartNewAnalysis={handleStartNewAnalysis}
            />
          )}

          {route === 'settings' && (
            <SettingsScreen
              settings={settings}
              runtimeStatus={runtimeStatus}
              firebaseStatus={firebaseStatus}
              downloadProgress={downloadProgress}
              storageStats={storageStats}
              judgeAuthRequired={judgeGateRequired}
              onUpdateSettings={handleUpdateSettings}
              onRefreshRuntime={refreshRuntime}
              onRefreshRemoteConfig={handleRefreshRemoteConfig}
              onSignInEmailPassword={handleJudgeSignIn}
              onSignInGoogle={handleSignInGoogle}
              onSignOutFirebase={handleSignOutFirebase}
              onPullCloudHistory={handlePullCloudHistory}
              onDownloadModel={handleDownloadModel}
              onWarmUpModel={handleWarmUpModel}
              onOpenAiSetup={() => setRoute('ai-setup')}
              onExportAllData={handleExportAllData}
              onClearHistory={handleClearHistory}
              onDeleteAllLocalData={handleDeleteAllLocalData}
            />
          )}
        </Suspense>
      </AppShell>

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Discard unsaved report?"
        description="Your current diagnosis report has not been saved to local history yet. Start a new analysis anyway?"
        confirmLabel="Discard & start new"
        cancelLabel="Keep report"
        destructive
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          startAnalysisFlow();
        }}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
