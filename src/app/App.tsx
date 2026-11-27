import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_APP_SETTINGS,
  InferenceMode,
  InferenceSource,
  isAiConfigured,
  type AnalysisResult,
  type AppSettings,
  type LogPreprocessingMetadata,
  type RedactionRecord,
  type RedactionResult,
  type RuntimeStatus,
  type SavedAnalysis,
  type SecretFinding,
} from '../core/domain/types';
import { LoganAIError, type AIErrorCode } from '../core/interfaces/ai';
import type { StorageStats } from '../core/interfaces/storage';
import { loganAI } from '../ai/orchestration/loganAIService';
import type { LocalModelDownloadProgress } from '../platform/native-ai/nativeContract';
import {
  applyRedactions,
  detectSensitiveData,
  parseLogContent,
  summarizeSecurityFindings,
} from '../processing';
import { getAnalysisRepository } from '../storage/repositories';
import {
  buildAllSanitizedHistoryExport,
  buildSanitizedExportPayload,
  formatDiagnosisAsMarkdown,
  triggerFileDownload,
} from '../core/services/exportService';
import type { AppRoute } from './routes';
import { AppShell } from '../components/layout/AppShell';
import { ToastBanner, type ToastMessage } from '../components/ui/Toast';
import { OnboardingScreen } from '../features/onboarding/OnboardingScreen';
import { DashboardScreen } from '../features/dashboard/DashboardScreen';
import { LogInputScreen } from '../features/log-input/LogInputScreen';
import {
  SecurityScanScreen,
  type ScanStageState,
} from '../features/security-scan/SecurityScanScreen';
import { RedactionReviewScreen } from '../features/redaction/RedactionReviewScreen';
import { DiagnosisConfigScreen } from '../features/diagnosis/DiagnosisConfigScreen';
import { AnalysisProgressScreen } from '../features/diagnosis/AnalysisProgressScreen';
import { DiagnosisReportScreen } from '../features/diagnosis/DiagnosisReportScreen';
import { HistoryScreen } from '../features/history/HistoryScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { AiSetupScreen } from '../features/ai-setup/AiSetupScreen';

const INITIAL_SCAN_STAGES: ScanStageState[] = [
  { id: 'reading', label: 'Reading log content', status: 'pending' },
  { id: 'structure', label: 'Detecting log structure', status: 'pending' },
  { id: 'secrets', label: 'Scanning for sensitive information', status: 'pending' },
  { id: 'sanitizing', label: 'Preparing sanitized content', status: 'pending' },
];

function nextTick(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 16));
}

export default function App() {
  const repo = useMemo(() => getAnalysisRepository(), []);

  const [isReady, setIsReady] = useState(false);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus | null>(null);
  const [analyses, setAnalyses] = useState<SavedAnalysis[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);

  // Active analysis pipeline state
  const [rawLog, setRawLog] = useState('');
  const [userQuestion, setUserQuestion] = useState('');
  const [scanStages, setScanStages] = useState<ScanStageState[]>(INITIAL_SCAN_STAGES);
  const [scanComplete, setScanComplete] = useState(false);
  const [preprocessing, setPreprocessing] = useState<LogPreprocessingMetadata | null>(null);
  const [findings, setFindings] = useState<SecretFinding[]>([]);
  const [redactionResult, setRedactionResult] = useState<RedactionResult | null>(null);

  // Diagnosis config & execution state
  const [selectedMode, setSelectedMode] = useState<InferenceMode>(InferenceMode.LOCAL_ONLY);
  const [explicitCloudConsent, setExplicitCloudConsent] = useState(false);
  const [confirmedSource, setConfirmedSource] = useState<InferenceSource | null>(null);
  const [analysisError, setAnalysisError] = useState<{ code: AIErrorCode; message: string } | null>(null);
  const [activeResult, setActiveResult] = useState<AnalysisResult | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [activeCreatedAt, setActiveCreatedAt] = useState<string | undefined>(undefined);
  const [reportOrigin, setReportOrigin] = useState<'analysis' | 'history'>('analysis');

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [localModelProgress, setLocalModelProgress] = useState<LocalModelDownloadProgress | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  const showToast = useCallback((tone: ToastMessage['tone'], message: string) => {
    const id = String(Date.now());
    setToast({ id, tone, message });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3500);
  }, []);

  // Theme application (System / Dark / Light)
  useEffect(() => {
    const applyTheme = () => {
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [settings.theme]);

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
    showToast('info', 'Local AI runtime status updated.');
  }, [showToast]);

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedSettings, status] = await Promise.all([
        repo.getSettings(),
        loganAI.getRuntimeStatus(),
      ]);

      if (loadedSettings.retentionDays > 0) {
        await repo.applyRetentionPolicy(loadedSettings.retentionDays);
      }

      const [list, stats] = await Promise.all([
        repo.listAnalyses({ sortOrder: 'newest' }),
        repo.getStorageStats(),
      ]);

      if (!mounted) return;
      setSettings(loadedSettings);
      setSelectedMode(loadedSettings.defaultInferenceMode);
      setRuntimeStatus(status);
      setAnalyses(list);
      setStorageStats(stats);

      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart') === '1';
      if (!loadedSettings.onboardingCompleted && !autostart) {
        setRoute('onboarding');
      } else {
        setRoute('dashboard');
      }
      setIsReady(true);
    })();

    return () => {
      mounted = false;
    };
  }, [repo]);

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
    await repo.saveSettings(next);
    showToast('success', 'Settings updated.');
  };

  const startAnalysisFlow = () => {
    setRawLog('');
    setUserQuestion('');
    setFindings([]);
    setRedactionResult(null);
    setPreprocessing(null);
    setActiveResult(null);
    setActiveSavedId(null);
    setActiveCreatedAt(undefined);
    setSelectedMode(settings.defaultInferenceMode);
    setExplicitCloudConsent(false);
    setRoute('new-analysis');
  };

  const handleStartNewAnalysis = () => {
    if (!isAiConfigured(settings, runtimeStatus)) {
      showToast('info', 'Set up Gemini Nano or a Gemini API key before analyzing logs.');
      setRoute('ai-setup');
      return;
    }
    startAnalysisFlow();
  };

  const handleRunScan = async () => {
    if (!rawLog.trim()) return;
    setRoute('security-scan');
    setScanComplete(false);
    setScanStages(INITIAL_SCAN_STAGES.map((s, idx) => ({ ...s, status: idx === 0 ? 'active' : 'pending' })));

    await nextTick();
    const normalizedLog = rawLog.replace(/\r\n/g, '\n');

    setScanStages((prev) =>
      prev.map((s) =>
        s.id === 'reading' ? { ...s, status: 'done' } : s.id === 'structure' ? { ...s, status: 'active' } : s
      )
    );
    await nextTick();
    const parsed = parseLogContent(normalizedLog);

    setScanStages((prev) =>
      prev.map((s) =>
        s.id === 'structure' ? { ...s, status: 'done' } : s.id === 'secrets' ? { ...s, status: 'active' } : s
      )
    );
    await nextTick();
    const detected = detectSensitiveData(normalizedLog, settings.customPatterns);

    setScanStages((prev) =>
      prev.map((s) =>
        s.id === 'secrets' ? { ...s, status: 'done' } : s.id === 'sanitizing' ? { ...s, status: 'active' } : s
      )
    );
    await nextTick();
    const redacted = applyRedactions(normalizedLog, detected);

    setScanStages((prev) => prev.map((s) => ({ ...s, status: 'done' })));
    setPreprocessing(parsed.metadata);
    setFindings(detected);
    setRedactionResult(redacted);
    setScanComplete(true);

    // Move smoothly to redaction review after brief confirmation paint
    window.setTimeout(() => {
      setRoute('redaction-review');
    }, 220);
  };

  const handleUpdateFinding = (findingId: string, patch: Partial<SecretFinding>) => {
    setFindings((prev) => {
      const updated = prev.map((f) => (f.id === findingId ? { ...f, ...patch } : f));
      const nextRedaction = applyRedactions(rawLog.replace(/\r\n/g, '\n'), updated);
      setRedactionResult(nextRedaction);
      return updated;
    });
  };

  const executeAnalysis = async (modeOverride?: InferenceMode) => {
    if (!redactionResult || !preprocessing) return;

    const modeToUse = modeOverride ?? selectedMode;
    setAnalysisError(null);
    setConfirmedSource(null);
    setRoute('analysis-progress');

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const securitySummary = summarizeSecurityFindings(findings);
      const result = await loganAI.analyze({
        sanitizedLog: redactionResult.sanitizedLog,
        mode: modeToUse,
        userQuestion,
        preprocessing,
        securitySummary,
        explicitCloudConsent: modeToUse === InferenceMode.LOCAL_ONLY ? false : explicitCloudConsent,
        geminiApiKey: settings.geminiApiKey,
        signal: controller.signal,
      });

      setConfirmedSource(result.inferenceSource);
      setActiveResult(result);
      setActiveSavedId(null);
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

    const now = activeCreatedAt || new Date().toISOString();
    const id = activeSavedId || `an_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const saved: SavedAnalysis = {
      id,
      title: activeResult.diagnosis.title,
      originalLog: settings.saveOriginalLogsLocally ? rawLog : undefined,
      sanitizedLog: redactionResult.sanitizedLog,
      diagnosis: activeResult.diagnosis,
      severity: activeResult.diagnosis.severity,
      category: activeResult.diagnosis.category,
      inferenceSource: activeResult.inferenceSource,
      modelName: activeResult.modelName,
      elapsedMs: activeResult.elapsedMs,
      redactionCount: redactionResult.activeRedactionCount,
      userQuestion: userQuestion.trim() || undefined,
      createdAt: now,
      updatedAt: new Date().toISOString(),
    };

    const redactionRecords: RedactionRecord[] = findings.map((f) => ({
      id: `${id}_${f.id}`,
      analysisId: id,
      category: f.category,
      placeholder: f.customPlaceholder || f.placeholder,
      originalValue: settings.saveOriginalLogsLocally ? f.originalValue : '[NOT_STORED]',
      lineNumber: f.lineNumber,
    }));

    await repo.saveAnalysis(saved, redactionRecords);
    setActiveSavedId(id);
    await refreshData();
    showToast('success', 'Analysis saved locally.');
  };

  const handleOpenSavedAnalysis = async (saved: SavedAnalysis) => {
    setRawLog(saved.originalLog || saved.sanitizedLog);
    setUserQuestion(saved.userQuestion || '');
    setRedactionResult({
      sanitizedLog: saved.sanitizedLog,
      findings: [],
      activeRedactionCount: saved.redactionCount,
      restoredCount: 0,
    });
    setActiveResult({
      diagnosis: saved.diagnosis,
      inferenceSource: saved.inferenceSource,
      modeUsed:
        saved.inferenceSource === InferenceSource.IN_CLOUD
          ? InferenceMode.HYBRID_ALLOWED
          : InferenceMode.LOCAL_ONLY,
      elapsedMs: saved.elapsedMs,
      modelName: saved.modelName,
      isSampleData: false,
      caveatNotice: null,
    });
    setActiveSavedId(saved.id);
    setActiveCreatedAt(saved.createdAt);
    setReportOrigin('history');
    setRoute('diagnosis-report');
  };

  const handleDeleteSavedAnalysis = async (id: string) => {
    await repo.deleteAnalysis(id);
    await refreshData();
    if (activeSavedId === id) {
      setActiveSavedId(null);
      setActiveResult(null);
      setRoute('history');
    }
    showToast('info', 'Analysis deleted.');
  };

  const handleCopyDiagnosis = async () => {
    if (!activeResult || !redactionResult) return;
    const md = formatDiagnosisAsMarkdown({
      title: activeResult.diagnosis.title,
      sanitizedLog: redactionResult.sanitizedLog,
      result: activeResult,
      createdAt: activeCreatedAt,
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
    const payload = buildSanitizedExportPayload({
      title: activeResult.diagnosis.title,
      sanitizedLog: redactionResult.sanitizedLog,
      result: activeResult,
      createdAt: activeCreatedAt,
    });
    triggerFileDownload(`logan-diagnosis-${Date.now()}.json`, payload, 'application/json');
    showToast('success', 'Sanitized JSON report exported.');
  };

  const handleExportReportMarkdown = () => {
    if (!activeResult || !redactionResult) return;
    const md = formatDiagnosisAsMarkdown({
      title: activeResult.diagnosis.title,
      sanitizedLog: redactionResult.sanitizedLog,
      result: activeResult,
      createdAt: activeCreatedAt,
    });
    triggerFileDownload(`logan-diagnosis-${Date.now()}.md`, md, 'text/markdown');
    showToast('success', 'Sanitized Markdown report exported.');
  };

  const handleDownloadModel = async () => {
    setDownloadProgress(0);
    try {
      const updated = await loganAI.downloadModel((percent) => {
        setDownloadProgress(percent);
      });
      setRuntimeStatus(updated);
      showToast('success', 'Gemini Nano model downloaded.');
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

  const handleDownloadLocalModel = async () => {
    setLocalModelProgress({ percent: 0, downloadedMb: 0, totalMb: 0, status: 'downloading' });
    try {
      const updated = await loganAI.downloadLocalModel((progress) => {
        setLocalModelProgress(progress);
      });
      setRuntimeStatus(updated);
      showToast('success', 'Offline MediaPipe model downloaded and ready.');
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'Offline model download failed.');
    } finally {
      setLocalModelProgress(null);
    }
  };

  const handleImportLocalModel = async () => {
    try {
      const updated = await loganAI.importLocalModel();
      setRuntimeStatus(updated);
      showToast('success', 'Offline MediaPipe model imported and ready.');
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'Model import cancelled or failed.');
    }
  };

  const handleDeleteLocalModel = async () => {
    try {
      const updated = await loganAI.deleteLocalModel();
      setRuntimeStatus(updated);
      showToast('info', 'Offline model removed from device.');
    } catch (err) {
      showToast('info', err instanceof Error ? err.message : 'Unable to remove offline model.');
    }
  };

  const handleExportAllData = () => {
    const payload = buildAllSanitizedHistoryExport(analyses);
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
      <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-secondary)] flex items-center justify-center text-sm">
        Initializing local workspace...
      </div>
    );
  }

  if (route === 'onboarding') {
    return (
      <>
        <OnboardingScreen runtimeStatus={runtimeStatus} onComplete={handleCompleteOnboarding} />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const hideMobileNav =
    route === 'security-scan' ||
    route === 'redaction-review' ||
    route === 'diagnosis-config' ||
    route === 'analysis-progress';

  const mobileNavConfig = (() => {
    switch (route) {
      case 'security-scan':
        return { title: 'Local scan', onBack: () => setRoute('new-analysis') };
      case 'redaction-review':
        return { title: 'Step 2 of 3 · Review', onBack: () => setRoute('new-analysis') };
      case 'diagnosis-config':
        return { title: 'Step 3 of 3 · Mode', onBack: () => setRoute('redaction-review') };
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
          onBack: () => setRoute(reportOrigin === 'history' ? 'history' : 'diagnosis-config'),
        };
      case 'new-analysis':
        return { title: 'Step 1 of 3 · Input' };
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
        onNavigate={setRoute}
        mobileTitle={mobileNavConfig.title}
        onMobileBack={mobileNavConfig.onBack}
        hideMobileNav={hideMobileNav}
      >
        {route === 'dashboard' && (
          <DashboardScreen
            runtimeStatus={runtimeStatus}
            aiReady={isAiConfigured(settings, runtimeStatus)}
            hasGeminiApiKey={Boolean(settings.geminiApiKey?.trim())}
            recentAnalyses={analyses}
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
            downloadProgress={downloadProgress}
            localModelProgress={localModelProgress}
            onRefreshRuntime={refreshRuntime}
            onDownloadModel={handleDownloadModel}
            onDownloadLocalModel={handleDownloadLocalModel}
            onImportLocalModel={handleImportLocalModel}
            onDeleteLocalModel={handleDeleteLocalModel}
            onWarmUpModel={handleWarmUpModel}
            onOpenAiCorePlayStore={handleOpenAiCorePlayStore}
            onUpdateSettings={handleUpdateSettings}
            onContinueToAnalysis={() => startAnalysisFlow()}
            onBackToDashboard={() => setRoute('dashboard')}
          />
        )}

        {route === 'new-analysis' && (
          <LogInputScreen
            rawLog={rawLog}
            userQuestion={userQuestion}
            onChangeRawLog={setRawLog}
            onChangeQuestion={setUserQuestion}
            onScan={handleRunScan}
          />
        )}

        {route === 'security-scan' && (
          <SecurityScanScreen
            stages={scanStages}
            isComplete={scanComplete}
            metadata={preprocessing}
            findings={findings}
            onProceedToReview={() => setRoute('redaction-review')}
          />
        )}

        {route === 'redaction-review' && redactionResult && (
          <RedactionReviewScreen
            redactionResult={redactionResult}
            onUpdateFinding={handleUpdateFinding}
            onBackToLog={() => setRoute('new-analysis')}
            onContinueToDiagnosis={() => setRoute('diagnosis-config')}
          />
        )}

        {route === 'redaction-review' && !redactionResult && (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">No scanned log is currently active.</p>
            <button
              type="button"
              onClick={handleStartNewAnalysis}
              className="text-xs font-medium text-[#0e7c66] dark:text-[#259d84] hover:underline cursor-pointer"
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
            runtimeStatus={runtimeStatus}
            activeRedactionCount={redactionResult.activeRedactionCount}
            restoredCount={redactionResult.restoredCount}
            onSelectMode={setSelectedMode}
            onToggleCloudConsent={setExplicitCloudConsent}
            onOpenSettings={() => setRoute('settings')}
            onBackToReview={() => setRoute('redaction-review')}
            onRunAnalysis={() => executeAnalysis()}
          />
        )}

        {route === 'diagnosis-config' && !redactionResult && (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">No scanned log is currently active.</p>
            <button
              type="button"
              onClick={handleStartNewAnalysis}
              className="text-xs font-medium text-[#0e7c66] dark:text-[#259d84] hover:underline cursor-pointer"
            >
              Start a new analysis
            </button>
          </div>
        )}

        {route === 'analysis-progress' && (
          <AnalysisProgressScreen
            mode={selectedMode}
            confirmedSource={confirmedSource}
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
            createdAt={activeCreatedAt}
            isSaved={Boolean(activeSavedId)}
            onSave={handleSaveActiveAnalysis}
            onAnalyzeAnother={handleStartNewAnalysis}
            onCopyDiagnosis={handleCopyDiagnosis}
            onExportJson={handleExportReportJson}
            onExportMarkdown={handleExportReportMarkdown}
            onDelete={activeSavedId ? () => handleDeleteSavedAnalysis(activeSavedId) : undefined}
          />
        )}

        {route === 'diagnosis-report' && (!activeResult || !redactionResult) && (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">This diagnosis report is no longer active.</p>
            <button
              type="button"
              onClick={handleStartNewAnalysis}
              className="text-xs font-medium text-[#0e7c66] dark:text-[#259d84] hover:underline cursor-pointer"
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
            downloadProgress={downloadProgress}
            storageStats={storageStats}
            onUpdateSettings={handleUpdateSettings}
            onRefreshRuntime={refreshRuntime}
            onDownloadModel={handleDownloadModel}
            onWarmUpModel={handleWarmUpModel}
            onOpenAiSetup={() => setRoute('ai-setup')}
            onExportAllData={handleExportAllData}
            onClearHistory={handleClearHistory}
            onDeleteAllLocalData={handleDeleteAllLocalData}
          />
        )}
      </AppShell>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
