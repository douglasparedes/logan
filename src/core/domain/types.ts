export type ThemePreference = 'system' | 'dark' | 'light';

export enum InferenceMode {
  LOCAL_ONLY = 'LOCAL_ONLY',
  HYBRID_ALLOWED = 'HYBRID_ALLOWED',
  CLOUD_ONLY = 'CLOUD_ONLY',
}

export enum InferenceSource {
  ON_DEVICE = 'ON_DEVICE',
  IN_CLOUD = 'IN_CLOUD',
  LOCAL_RULES = 'LOCAL_RULES',
}

export type LocalAiEngine =
  | 'AICORE_GEMINI_NANO'
  | 'CHROME_GEMINI_NANO'
  | 'MEDIAPIPE_GEMMA'
  | 'DETERMINISTIC_RULES';

export type AiCoreDiagnostic =
  | 'READY'
  | 'DOWNLOADABLE'
  | 'DOWNLOADING'
  | 'STUB_OR_UNINITIALIZED'
  | 'BOOTLOADER_OR_ATTESTATION'
  | 'UNSUPPORTED_SOC';

export enum RuntimeAvailabilityStatus {
  AVAILABLE = 'AVAILABLE',
  DOWNLOAD_REQUIRED = 'DOWNLOAD_REQUIRED',
  DOWNLOADING = 'DOWNLOADING',
  FALLBACK_MODEL_READY = 'FALLBACK_MODEL_READY',
  FALLBACK_MODEL_DOWNLOADING = 'FALLBACK_MODEL_DOWNLOADING',
  UNSUPPORTED_DEVICE = 'UNSUPPORTED_DEVICE',
  TEMPORARILY_UNAVAILABLE = 'TEMPORARILY_UNAVAILABLE',
  DETERMINISTIC_ONLY = 'DETERMINISTIC_ONLY',
}

export enum SeverityLevel {
  CRITICAL = 'critical',
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
  INFO = 'info',
}

export enum ErrorCategory {
  DATABASE = 'Database',
  NETWORK = 'Network',
  AUTHENTICATION = 'Authentication',
  RUNTIME_EXCEPTION = 'Runtime Exception',
  HTTP_API = 'HTTP / API',
  TIMEOUT = 'Timeout',
  DEPLOYMENT = 'Deployment / Container',
  CONFIGURATION = 'Configuration',
  UNKNOWN = 'General Error',
}

export enum SecretCategory {
  BEARER_TOKEN = 'Bearer Token',
  JWT = 'JWT',
  API_KEY = 'API Key',
  PASSWORD = 'Password',
  AWS_CREDENTIAL = 'AWS Credential',
  CLOUD_KEY = 'Cloud Provider Key',
  DATABASE_URL = 'Database URL',
  CONNECTION_STRING = 'Connection String',
  PRIVATE_KEY = 'Private Key',
  EMAIL = 'Email Address',
  PRIVATE_IP = 'Private IP Address',
  INTERNAL_URL = 'Internal URL',
  CUSTOM_PATTERN = 'Custom Pattern',
}

export enum ConfidenceLevel {
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
}

export enum StepPriority {
  IMMEDIATE = 'immediate',
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
}

export interface LogLine {
  lineNumber: number;
  raw: string;
  timestamp: string | null;
  level: 'FATAL' | 'ERROR' | 'WARN' | 'INFO' | 'DEBUG' | 'TRACE' | null;
  isStackFrame: boolean;
  httpStatus: number | null;
}

export interface ErrorSignal {
  id: string;
  category: ErrorCategory;
  signature: string;
  fingerprint: string;
  lineNumber: number;
  message: string;
  occurrences: number;
}

export interface LogPreprocessingMetadata {
  lineCount: number;
  charCount: number;
  detectedTimestamps: number;
  errorLineCount: number;
  warnLineCount: number;
  stackFrameCount: number;
  httpStatusCodes: number[];
  exceptions: string[];
  signals: ErrorSignal[];
  primaryCategory: ErrorCategory;
  estimatedSeverity: SeverityLevel;
  fingerprint: string;
  suggestedTitle: string;
}

export interface SecretFinding {
  id: string;
  category: SecretCategory;
  placeholder: string;
  originalValue: string;
  lineNumber: number;
  startIndex: number;
  endIndex: number;
  columnStart: number;
  columnEnd: number;
  isRedacted: boolean;
  isFalsePositive?: boolean;
  isManual?: boolean;
  customPlaceholder?: string;
  confidence: ConfidenceLevel;
  contextSnippet: string;
}

export interface RedactionResult {
  sanitizedLog: string;
  findings: SecretFinding[];
  activeRedactionCount: number;
  restoredCount: number;
  falsePositiveCount?: number;
}

export interface ProbableCause {
  title: string;
  explanation: string;
  confidence: ConfidenceLevel;
  isHypothesis: boolean;
  evidenceLines?: number[];
}

export interface DiagnosisEvidence {
  startLine: number;
  endLine: number;
  explanation: string;
  excerpt: string;
}

export interface RecommendedStep {
  title: string;
  explanation: string;
  priority: StepPriority;
}

export interface SecurityFindingSummary {
  category: SecretCategory;
  count: number;
  redactedCount: number;
}

export interface StructuredDiagnosis {
  title: string;
  summary: string;
  severity: SeverityLevel;
  category: ErrorCategory;
  probableCauses: ProbableCause[];
  evidence: DiagnosisEvidence[];
  recommendedSteps: RecommendedStep[];
  missingContext: string[];
  securityFindings: SecurityFindingSummary[];
  caveats: string[];
  undeterminedRootCause: boolean;
}

export interface RemoteAiConfig {
  cloudModelName: string;
  temperature: number;
  maxOnDeviceLogChars: number;
  maxCloudLogChars: number;
  hybridModeEnabled: boolean;
  promptGuidance: string;
  source: 'default' | 'remote';
  lastFetchedAt: string | null;
}

export const CLOUD_MODEL_HYDROGEN = 'gemini-4-hydrogen';
export const CLOUD_MODEL_CARBON = 'gemini-4-carbon';

export interface CloudModelOption {
  id: string;
  title: string;
  tierLabel: string;
  maxSteps: number;
  requiresPaidApiKey?: boolean;
  description: string;
}

export const CLOUD_INVESTIGATOR_MODELS: readonly CloudModelOption[] = [
  {
    id: CLOUD_MODEL_HYDROGEN,
    title: 'Gemini 4 Hydrogen',
    tierLabel: 'Default · Free tier · 6 steps',
    maxSteps: 6,
    requiresPaidApiKey: false,
    description:
      'Default cloud model (included on Firebase AI Logic free tier). Fast 6-step evidence triage for exceptions, connection errors, and service logs.',
  },
  {
    id: CLOUD_MODEL_CARBON,
    title: 'Gemini 4 Carbon',
    tierLabel: 'Own/Paid API key · 10 steps',
    maxSteps: 10,
    requiresPaidApiKey: true,
    description:
      'Works only with your own paid Gemini API key (not included on the free tier). Deeper 10-step reasoning for complex stack traces and cascading failures.',
  },
];

export function isCarbonDeepModel(modelId?: string | null): boolean {
  return Boolean(modelId && modelId.trim().toLowerCase().includes('carbon'));
}

export const DEFAULT_REMOTE_AI_CONFIG: RemoteAiConfig = {
  cloudModelName: CLOUD_MODEL_HYDROGEN,
  temperature: 0.2,
  maxOnDeviceLogChars: 3500,
  maxCloudLogChars: 28000,
  hybridModeEnabled: true,
  promptGuidance: '',
  source: 'default',
  lastFetchedAt: null,
};

export interface FirebaseAuthUser {
  uid: string;
  isAnonymous: boolean;
  email: string | null;
  displayName: string | null;
}

export interface FirebaseEcosystemStatus {
  configured: boolean;
  projectId: string | null;
  appCheckReady: boolean;
  appCheckDebugMode: boolean;
  remoteConfig: RemoteAiConfig;
  authUser: FirebaseAuthUser | null;
  authReady?: boolean;
  firestoreAvailable: boolean;
}

export interface RuntimeStatus {
  availability: RuntimeAvailabilityStatus;
  platform: 'android-capacitor' | 'browser-preview';
  provider?: string;
  localEngine?: LocalAiEngine;
  geminiNanoSupported: boolean;
  modelReady?: boolean;
  warmedUp?: boolean;
  inferenceAvailable?: boolean;
  aiCoreInstalled?: boolean;
  aiCoreDiagnostic?: AiCoreDiagnostic | null;
  localMediaPipeReady?: boolean;
  localMediaPipeBackend?: 'GPU' | 'CPU' | null;
  localMediaPipeSizeMb?: number | null;
  hybridAvailable: boolean;
  appCheckConfigured?: boolean;
  remoteModelName?: string | null;
  modelName: string | null;
  modelVersion: string | null;
  downloadProgressPercent: number | null;
  statusMessage: string;
  lastCheckedAt: string;
}

export interface AnalysisRequest {
  sourceId?: string;
  sourceName?: string;
  sanitizedLog: string;
  cloudSafeLog?: string;
  comparisonLog?: {
    sourceId: string;
    sourceName: string;
    cloudSafeLog: string;
  };
  mode: InferenceMode;
  userQuestion?: string;
  preprocessing: LogPreprocessingMetadata;
  securitySummary: SecurityFindingSummary[];
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
  explicitCloudConsent: boolean;
  preferredModelId?: string;
  geminiApiKey?: string;
  maxInvestigationSteps?: number;
  onTraceStep?: (step: import('./investigationTypes').InvestigationTraceStep) => void;
  signal?: AbortSignal;
}

export interface AnalysisResult {
  diagnosis: StructuredDiagnosis;
  investigation?: import('./investigationTypes').InvestigationResult;
  sourceName?: string;
  inferenceSource: InferenceSource;
  localEngine?: LocalAiEngine;
  modeUsed: InferenceMode;
  elapsedMs: number;
  modelName: string | null;
  isSampleData: boolean;
  caveatNotice: string | null;
}

export interface RedactionRecord {
  id: string;
  analysisId: string;
  category: SecretCategory;
  placeholder: string;
  originalValue: string;
  lineNumber: number;
}

export interface SavedAnalysis {
  id: string;
  title: string;
  sourceName?: string;
  originalLog?: string;
  sanitizedLog: string;
  diagnosis: StructuredDiagnosis;
  investigation?: import('./investigationTypes').InvestigationResult;
  severity: SeverityLevel;
  category: ErrorCategory;
  inferenceSource: InferenceSource;
  localEngine?: LocalAiEngine;
  modeUsed?: InferenceMode;
  modelName: string | null;
  elapsedMs: number;
  redactionCount: number;
  userQuestion?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomRedactionPattern {
  id: string;
  label: string;
  pattern: string;
  enabled: boolean;
}

export interface AppSettings {
  onboardingCompleted: boolean;
  theme: ThemePreference;
  defaultInferenceMode: InferenceMode;
  cloudFallbackPermitted: boolean;
  cloudSyncEnabled: boolean;
  preferredCloudModel?: string;
  geminiApiKey?: string;
  firebaseWebConfigJson?: string;
  appCheckSiteKey?: string;
  appCheckDebugToken?: string;
  saveOriginalLogsLocally: boolean;
  retentionDays: 7 | 30 | 90 | 0; // 0 = forever
  customPatterns: CustomRedactionPattern[];
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  onboardingCompleted: false,
  theme: 'dark',
  defaultInferenceMode: InferenceMode.LOCAL_ONLY,
  cloudFallbackPermitted: false,
  cloudSyncEnabled: false,
  preferredCloudModel: 'gemini-4-hydrogen',
  geminiApiKey: '',
  firebaseWebConfigJson: '',
  appCheckSiteKey: '',
  appCheckDebugToken: '',
  saveOriginalLogsLocally: false,
  retentionDays: 30,
  customPatterns: [],
};

/**
 * Checks whether an LLM runtime (Gemini Nano, Gemma 3 MediaPipe fallback,
 * permitted Firebase AI Logic Hybrid, or user Gemini API key) is configured.
 * Note: Deterministic local diagnostics (`LOCAL_RULES`) are ALWAYS available
 * offline even when `isAiConfigured` returns false — this helper never blocks
 * app entry or local log analysis.
 */
export function isAiConfigured(
  settings: AppSettings,
  runtimeStatus: RuntimeStatus | null
): boolean {
  const nanoReady = runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;
  const fallbackLlmReady =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY ||
    Boolean(runtimeStatus?.localMediaPipeReady);
  const hasApiKey = Boolean(settings.geminiApiKey && settings.geminiApiKey.trim().length > 0);
  const firebaseHybridReady = Boolean(
    runtimeStatus?.hybridAvailable && settings.cloudFallbackPermitted
  );
  return nanoReady || fallbackLlmReady || hasApiKey || firebaseHybridReady;
}
