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

export enum RuntimeAvailabilityStatus {
  AVAILABLE = 'AVAILABLE',
  DOWNLOAD_REQUIRED = 'DOWNLOAD_REQUIRED',
  DOWNLOADING = 'DOWNLOADING',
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
  customPlaceholder?: string;
  confidence: ConfidenceLevel;
  contextSnippet: string;
}

export interface RedactionResult {
  sanitizedLog: string;
  findings: SecretFinding[];
  activeRedactionCount: number;
  restoredCount: number;
}

export interface ProbableCause {
  title: string;
  explanation: string;
  confidence: ConfidenceLevel;
  isHypothesis: boolean;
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

export interface RuntimeStatus {
  availability: RuntimeAvailabilityStatus;
  platform: 'android-capacitor' | 'browser-preview';
  geminiNanoSupported: boolean;
  localMediaPipeReady?: boolean;
  hybridAvailable: boolean;
  modelName: string | null;
  modelVersion: string | null;
  downloadProgressPercent: number | null;
  statusMessage: string;
  lastCheckedAt: string;
}

export interface AnalysisRequest {
  sanitizedLog: string;
  mode: InferenceMode;
  userQuestion?: string;
  preprocessing: LogPreprocessingMetadata;
  securitySummary: SecurityFindingSummary[];
  explicitCloudConsent: boolean;
  geminiApiKey?: string;
  signal?: AbortSignal;
}

export interface AnalysisResult {
  diagnosis: StructuredDiagnosis;
  inferenceSource: InferenceSource;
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
  originalLog?: string;
  sanitizedLog: string;
  diagnosis: StructuredDiagnosis;
  severity: SeverityLevel;
  category: ErrorCategory;
  inferenceSource: InferenceSource;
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
  geminiApiKey?: string;
  saveOriginalLogsLocally: boolean;
  retentionDays: 7 | 30 | 90 | 0; // 0 = forever
  customPatterns: CustomRedactionPattern[];
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  onboardingCompleted: false,
  theme: 'dark',
  defaultInferenceMode: InferenceMode.LOCAL_ONLY,
  cloudFallbackPermitted: false,
  geminiApiKey: '',
  saveOriginalLogsLocally: false,
  retentionDays: 30,
  customPatterns: [],
};

export function isAiConfigured(
  settings: AppSettings,
  runtimeStatus: RuntimeStatus | null
): boolean {
  const nanoReady = runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;
  const hasApiKey = Boolean(settings.geminiApiKey && settings.geminiApiKey.trim().length > 0);
  const firebaseHybridReady = Boolean(
    runtimeStatus?.hybridAvailable && settings.cloudFallbackPermitted
  );
  return nanoReady || hasApiKey || firebaseHybridReady;
}
