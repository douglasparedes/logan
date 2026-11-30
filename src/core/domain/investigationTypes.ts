import type {
  CustomRedactionPattern,
  LocalAiEngine,
  LogPreprocessingMetadata,
  RuntimeStatus,
  SecretFinding,
  SecurityFindingSummary,
} from './types';

export const INVESTIGATION_SCHEMA_VERSION = 1;

export type NormalizedLogLevel = 'TRACE' | 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL';

export interface ParsedLogLine {
  sourceId: string;
  lineNumber: number;
  timestamp?: string;
  level?: NormalizedLogLevel;
  service?: string;
  component?: string;
  message: string;
  rawText: string;
  redactedText: string;
  metadata?: Record<string, string>;
}

export interface ParsedStackFrame {
  frameIndex: number;
  sourceLineNumber: number;
  raw: string;
  functionName?: string;
  fileName?: string;
  fileLineNumber?: number;
  columnNumber?: number;
  isApplicationFrame: boolean;
}

export interface ParsedStackTrace {
  id: string;
  sourceId: string;
  lineStart: number;
  lineEnd: number;
  exceptionType: string;
  message: string;
  frames: ParsedStackFrame[];
  chainedCauses: Array<{
    lineNumber: number;
    exceptionType: string;
    message: string;
  }>;
  relatedEventIds: string[];
}

export type ExtractedEventKind =
  | 'fatal'
  | 'error'
  | 'warning'
  | 'exception'
  | 'stacktrace'
  | 'network_failure'
  | 'timeout'
  | 'database_error'
  | 'memory_event'
  | 'auth_failure';

export interface ExtractedLogEvent {
  id: string;
  sourceId: string;
  kind: ExtractedEventKind;
  lineStart: number;
  lineEnd: number;
  timestamp?: string;
  level?: NormalizedLogLevel;
  service?: string;
  component?: string;
  summary: string;
  exceptionType?: string;
  errorCode?: string;
  httpStatus?: number;
  durationMs?: number;
  retryCount?: number;
  requestId?: string;
  correlationId?: string;
  processId?: string;
  threadId?: string;
  fingerprint: string;
  occurrences: number;
}

export type EvidenceCategory =
  | 'error'
  | 'exception'
  | 'warning'
  | 'event'
  | 'stacktrace'
  | 'correlation'
  | 'other';

export interface EvidenceReference {
  id: string;
  sourceId: string;
  sourceName: string;
  lineStart: number;
  lineEnd: number;
  excerpt: string;
  normalizationNote?: string;
  category: EvidenceCategory;
  collectedBy: 'parser' | 'investigator';
  verificationStatus: 'pending' | 'valid' | 'invalid';
  verificationMessage?: string;
}

export interface InvestigationClaim {
  id: string;
  type: 'observed_fact' | 'hypothesis' | 'recommendation';
  title?: string;
  text: string;
  supportingEvidenceIds: string[];
  contradictingEvidenceIds?: string[];
  confidence?: 'low' | 'medium' | 'high';
  verificationNote?: string;
  verificationStatus?:
    | 'verified_evidence'
    | 'hypothesis_supported'
    | 'unverified'
    | 'invalid_citation';
  priority?: 'immediate' | 'high' | 'medium' | 'low';
}

export interface VerificationCheck {
  id: string;
  label: string;
  status: 'passed' | 'failed' | 'warning' | 'not_applicable';
  message: string;
  affectedClaimIds?: string[];
}

export interface VerificationReport {
  status: 'passed' | 'partial' | 'failed';
  checkedAt: string;
  checks: VerificationCheck[];
}

export type InvestigationTraceAction =
  | 'initial_triage'
  | 'search_logs'
  | 'read_log_range'
  | 'inspect_stacktrace'
  | 'correlate_events'
  | 'extract_event_facts'
  | 'finish';

export interface InvestigationTraceStep {
  id: string;
  stepNumber: number;
  action: InvestigationTraceAction;
  shortReason: string;
  returnedEvidenceIds: string[];
  completedAt: string;
}

export type InvestigationStatus =
  | 'complete'
  | 'partial'
  | 'insufficient_evidence'
  | 'failed';

export type InvestigationSeverity =
  | 'critical'
  | 'high'
  | 'medium'
  | 'low'
  | 'info'
  | 'unknown';

export interface InvestigationUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

export interface InvestigationInferenceMetadata {
  provider: string;
  modelId?: string;
  inferenceSource: 'on_device' | 'cloud';
  localEngine?: LocalAiEngine;
  analysisMode: 'local' | 'cloud';
  requestedAt?: string;
  elapsedMs?: number;
  usageMetadata?: InvestigationUsageMetadata;
}

export interface LogComparisonSummaryInfo {
  baselineSourceId: string;
  baselineSourceName: string;
  newExceptionTypes: string[];
  resolvedExceptionTypes: string[];
  newErrorCodes: string[];
  newHttpStatuses: number[];
  summaryText: string;
}

export interface InvestigationResult {
  schemaVersion: number;
  id: string;
  createdAt: string;

  status: InvestigationStatus;

  title: string;
  severity: InvestigationSeverity;

  summary: string;
  aiConfidence?: 'low' | 'medium' | 'high';

  observedFacts: InvestigationClaim[];
  rootCauseHypotheses: InvestigationClaim[];
  recommendedActions: InvestigationClaim[];

  evidence: EvidenceReference[];

  missingContext: string[];
  caveats: string[];
  omittedMaterialNote?: string;
  comparison?: LogComparisonSummaryInfo;

  inference: InvestigationInferenceMetadata;

  verification: VerificationReport;

  trace: InvestigationTraceStep[];
}

export interface ModelPreparationResult {
  ready: boolean;
  warmedUp: boolean;
  latencyMs: number;
  status: RuntimeStatus;
  message: string;
}

export interface LocalAnalysisRequest {
  sourceId?: string;
  sourceName?: string;
  sanitizedLog: string;
  comparisonLog?: {
    sourceId: string;
    sourceName: string;
    cloudSafeLog: string;
  };
  userQuestion?: string;
  preprocessing: LogPreprocessingMetadata;
  securitySummary: SecurityFindingSummary[];
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
  maxLocalChars?: number;
  allowDeterministicFallback?: boolean;
  onProgressStep?: (step: InvestigationTraceStep) => void;
  signal?: AbortSignal;
}

export interface AIAnalysisResponse {
  provider: string;
  modelId?: string;
  inferenceSource: 'on_device' | 'cloud';
  localEngine?: LocalAiEngine;
  analysisMode: 'local' | 'cloud';
  requestedAt: string;
  elapsedMs: number;
  usageMetadata?: InvestigationUsageMetadata;
  result: InvestigationResult;
}

export interface CloudInvestigationRequest {
  sourceId?: string;
  sourceName?: string;
  sanitizedLog: string;
  cloudSafeLog: string;
  comparisonLog?: {
    sourceId: string;
    sourceName: string;
    cloudSafeLog: string;
  };
  userQuestion?: string;
  preprocessing: LogPreprocessingMetadata;
  securitySummary: SecurityFindingSummary[];
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
  explicitCloudConsent: boolean;
  preferredModelId?: string;
  geminiApiKey?: string;
  maxSteps?: number;
  onProgressStep?: (step: InvestigationTraceStep) => void;
  signal?: AbortSignal;
}

export type CloudInvestigationResponse = AIAnalysisResponse;
