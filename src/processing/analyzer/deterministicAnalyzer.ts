import {
  ConfidenceLevel,
  ErrorCategory,
  StepPriority,
  type DiagnosisEvidence,
  type LogLine,
  type LogPreprocessingMetadata,
  type ProbableCause,
  type RecommendedStep,
  type SecurityFindingSummary,
  type StructuredDiagnosis,
} from '../../core/domain/types';

function extractEvidence(lines: LogLine[], metadata: LogPreprocessingMetadata): DiagnosisEvidence[] {
  const evidence: DiagnosisEvidence[] = [];
  const usedLines = new Set<number>();

  for (const signal of metadata.signals.slice(0, 4)) {
    const startLine = Math.max(1, signal.lineNumber);
    let endLine = startLine;
    // Include immediate stack trace lines below the error if present
    while (endLine < lines.length && lines[endLine]?.isStackFrame && endLine - startLine < 4) {
      endLine += 1;
    }
    if (usedLines.has(startLine)) continue;
    usedLines.add(startLine);

    const excerpt = lines
      .slice(startLine - 1, endLine)
      .map((l) => l.raw)
      .join('\n');

    evidence.push({
      startLine,
      endLine,
      explanation: `${signal.category} signal (${signal.signature})${signal.occurrences > 1 ? ` repeated ${signal.occurrences} times` : ''}.`,
      excerpt,
    });
  }

  if (evidence.length === 0 && lines.length > 0) {
    const fallbackEnd = Math.min(lines.length, 3);
    evidence.push({
      startLine: 1,
      endLine: fallbackEnd,
      explanation: 'Initial log lines inspected without explicit fatal or exception markers.',
      excerpt: lines.slice(0, fallbackEnd).map((l) => l.raw).join('\n'),
    });
  }

  return evidence;
}

function buildCategoryInsights(
  category: ErrorCategory,
  sanitizedLog: string,
  metadata: LogPreprocessingMetadata
): {
  summary: string;
  causes: ProbableCause[];
  steps: RecommendedStep[];
  missingContext: string[];
  undetermined: boolean;
} {
  const lower = sanitizedLog.toLowerCase();

  switch (category) {
    case ErrorCategory.DATABASE:
      return {
        summary:
          'Database operation or connection handshake failed. The application could not complete the query or acquire a healthy database connection.',
        causes: [
          {
            title: 'Database host unreachable or refusing connections',
            explanation:
              'Connection attempts to the database socket failed or timed out, often due to stopped database services, wrong host/port configuration, or firewall rules.',
            confidence: /econnrefused|could not connect|connection refused/i.test(lower)
              ? ConfidenceLevel.HIGH
              : ConfidenceLevel.MEDIUM,
            isHypothesis: true,
          },
          {
            title: 'Exhausted connection pool or invalid credentials',
            explanation:
              'Under load or after credential rotation, pool acquisition times out or authentication fails before queries execute.',
            confidence: /pool|timeout|password|authentication|role/i.test(lower)
              ? ConfidenceLevel.HIGH
              : ConfidenceLevel.LOW,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Verify database service reachability and port',
            explanation: 'Confirm the database instance is running and accepting TCP connections on the configured host and port.',
            priority: StepPriority.IMMEDIATE,
          },
          {
            title: 'Validate connection string and rotated secrets',
            explanation: 'Check that the database username, password, database name, and SSL mode match environment configuration.',
            priority: StepPriority.HIGH,
          },
          {
            title: 'Inspect connection pool limits and idle timeouts',
            explanation: 'Review max pool size, acquire timeout settings, and ensure connections are properly released after errors.',
            priority: StepPriority.MEDIUM,
          },
        ],
        missingContext: [
          'Database server logs around the failure timestamp',
          'Connection pool configuration (max connections, acquireTimeoutMs)',
          'Recent schema migrations or credential rotations',
        ],
        undetermined: false,
      };

    case ErrorCategory.AUTHENTICATION:
      return {
        summary:
          'Authentication or authorization check rejected the request, indicating an invalid, expired, or insufficient credential.',
        causes: [
          {
            title: 'Expired, malformed, or mismatched signing secret for token',
            explanation:
              'Bearer tokens or JWTs failed signature verification or expired prior to the request.',
            confidence: /jwt|expired|signature|bearer|401/i.test(lower)
              ? ConfidenceLevel.HIGH
              : ConfidenceLevel.MEDIUM,
            isHypothesis: true,
          },
          {
            title: 'Insufficient role or scope permissions',
            explanation:
              'The caller authenticated successfully but lacks required RBAC scopes or API key permissions (HTTP 403).',
            confidence: /403|forbidden|permission/i.test(lower) ? ConfidenceLevel.HIGH : ConfidenceLevel.LOW,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Inspect token expiration (exp) and issuer claims locally',
            explanation: 'Verify whether the token was issued for the current environment and has not expired.',
            priority: StepPriority.IMMEDIATE,
          },
          {
            title: 'Rotate exposed credentials detected during scan',
            explanation: 'If real tokens appeared in plaintext logs, revoke and rotate them immediately and scrub authorization headers from log middleware.',
            priority: StepPriority.IMMEDIATE,
          },
          {
            title: 'Verify server clock skew and signing key configuration',
            explanation: 'Ensure verification keys/JWKS endpoints match the token issuer and system clocks are synchronized via NTP.',
            priority: StepPriority.MEDIUM,
          },
        ],
        missingContext: [
          'Middleware or auth provider configuration (audience, issuer, JWKS URI)',
          'Request headers (sanitized) showing which auth scheme was sent',
        ],
        undetermined: false,
      };

    case ErrorCategory.TIMEOUT:
      return {
        summary:
          'An upstream call or internal task exceeded its configured deadline before completing.',
        causes: [
          {
            title: 'Slow or unresponsive downstream dependency',
            explanation:
              'The target API, database, or socket did not respond within the client timeout budget.',
            confidence: ConfidenceLevel.HIGH,
            isHypothesis: true,
          },
          {
            title: 'Blocked event loop or thread starvation',
            explanation:
              'High CPU work, synchronous I/O, or queue saturation delayed response handling past the deadline.',
            confidence: ConfidenceLevel.LOW,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Measure downstream latency at the same timestamp',
            explanation: 'Check health and p95/p99 latency of the upstream endpoint or database called on the failing line.',
            priority: StepPriority.IMMEDIATE,
          },
          {
            title: 'Confirm timeout budget and retry backoff',
            explanation: 'Ensure client timeouts are shorter than gateway timeouts and retries use bounded exponential backoff with jitter.',
            priority: StepPriority.HIGH,
          },
        ],
        missingContext: [
          'Configured timeout thresholds on both caller and upstream proxy',
          'Concurrent request volume or CPU/memory utilization at the time of failure',
        ],
        undetermined: false,
      };

    case ErrorCategory.NETWORK:
      return {
        summary:
          'Network transport or DNS resolution failed before an application-level response was received.',
        causes: [
          {
            title: 'Target service down, DNS resolution failure, or TLS handshake mismatch',
            explanation:
              'Socket-level errors (ECONNREFUSED, ECONNRESET, ENOTFOUND) indicate the remote endpoint could not be reached or closed the connection.',
            confidence: ConfidenceLevel.HIGH,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Check target service health and DNS records',
            explanation: 'Verify hostname resolution and confirm the destination listener is up in the same VPC/network.',
            priority: StepPriority.IMMEDIATE,
          },
          {
            title: 'Inspect egress firewall rules and TLS certificate chain',
            explanation: 'Confirm security groups permit outbound traffic on the port and intermediate certificates are trusted.',
            priority: StepPriority.HIGH,
          },
        ],
        missingContext: [
          'Target hostname/port (non-sensitive) and deployment network topology',
          'Whether the failure is intermittent or affects 100% of requests',
        ],
        undetermined: false,
      };

    case ErrorCategory.DEPLOYMENT:
      return {
        summary:
          'Container or deployment runtime reported an infrastructure-level failure (such as OOM termination, port conflict, or startup crash).',
        causes: [
          {
            title: 'Container memory limit exceeded or startup healthcheck failed',
            explanation:
              'Exit codes (137/143) or OOMKilled events occur when process memory exceeds container cgroup limits or readiness probes fail.',
            confidence: /oom|137|memory/i.test(lower) ? ConfidenceLevel.HIGH : ConfidenceLevel.MEDIUM,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Inspect container exit code and memory ceiling',
            explanation: 'Compare peak process RSS against container memory limits and adjust heap flags or resource requests.',
            priority: StepPriority.IMMEDIATE,
          },
          {
            title: 'Verify startup environment variables and bound ports',
            explanation: 'Ensure no conflicting process binds the target port and required config maps are mounted.',
            priority: StepPriority.HIGH,
          },
        ],
        missingContext: [
          'Container manifest resource limits and liveness/readiness probe settings',
          'Full startup stdout preceding the exit event',
        ],
        undetermined: false,
      };

    case ErrorCategory.CONFIGURATION:
      return {
        summary:
          'Application startup or request handling failed due to a missing environment variable, missing config file (ENOENT), or invalid configuration syntax.',
        causes: [
          {
            title: 'Missing required environment variable or unmounted secret/config file',
            explanation:
              'The runtime expected a required configuration key or file path that was unset or inaccessible in the current environment.',
            confidence: /missing env|environment variable|enoent/i.test(lower)
              ? ConfidenceLevel.HIGH
              : ConfidenceLevel.MEDIUM,
            isHypothesis: true,
          },
          {
            title: 'Malformed JSON/YAML configuration payload',
            explanation:
              'Configuration parsing threw a syntax or schema validation error before the service could initialize.',
            confidence: /yaml|json parse|invalid configuration/i.test(lower)
              ? ConfidenceLevel.HIGH
              : ConfidenceLevel.LOW,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Verify required environment variables and mounted config paths',
            explanation:
              'Compare active environment keys (without printing secret values) against `.env.example` or deployment manifests.',
            priority: StepPriority.IMMEDIATE,
          },
          {
            title: 'Validate JSON/YAML configuration syntax locally',
            explanation:
              'Run schema validation at boot and fail fast with the non-sensitive key name when a required setting is absent.',
            priority: StepPriority.HIGH,
          },
        ],
        missingContext: [
          'Non-sensitive list of defined environment variable keys or config mount paths',
          'Recent deployment or config-map diff preceding the failure',
        ],
        undetermined: false,
      };

    case ErrorCategory.HTTP_API:
      return {
        summary: `HTTP request handling failed with status ${metadata.httpStatusCodes.join(', ') || '4xx/5xx'}.`,
        causes: [
          {
            title: 'Request payload validation failure or unhandled downstream error',
            explanation:
              'Server returned an error status code in response to malformed input, missing resources, or upstream dependency failure.',
            confidence: ConfidenceLevel.MEDIUM,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Correlate status code with route handler validation and upstream calls',
            explanation: 'Check request schema validation rules for 4xx responses or server exception logs for 5xx responses.',
            priority: StepPriority.HIGH,
          },
        ],
        missingContext: [
          'Server-side stack trace corresponding to the failing HTTP request ID',
          'Sanitized request payload and route path',
        ],
        undetermined: metadata.stackFrameCount === 0,
      };

    case ErrorCategory.RUNTIME_EXCEPTION:
      return {
        summary: `Runtime exception (${metadata.exceptions.join(', ') || 'unhandled error'}) interrupted execution.`,
        causes: [
          {
            title: 'Unhandled null/undefined state or unexpected input type',
            explanation:
              'Execution reached a code path that threw an uncaught exception, as indicated by the captured stack frames.',
            confidence: metadata.stackFrameCount > 0 ? ConfidenceLevel.HIGH : ConfidenceLevel.MEDIUM,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Inspect the top application stack frame',
            explanation: 'Check the first non-library frame in the stack trace for unvalidated inputs, null references, or missing error boundaries.',
            priority: StepPriority.IMMEDIATE,
          },
          {
            title: 'Add defensive guards and structured error logging',
            explanation: 'Validate preconditions before dereferencing properties and log contextual correlation IDs without secrets.',
            priority: StepPriority.MEDIUM,
          },
        ],
        missingContext: [
          'Source snippet around the top stack frame',
          'Input payload or state that triggered the failing branch',
        ],
        undetermined: false,
      };

    default:
      return {
        summary:
          metadata.errorLineCount > 0
            ? `Detected ${metadata.errorLineCount} error line(s), but the log lacks sufficient structural context to pinpoint a single root cause.`
            : 'No explicit error signatures or exceptions were found in the submitted log snippet.',
        causes: [
          {
            title: 'Insufficient diagnostic context in log excerpt',
            explanation:
              'The log snippet does not include a definitive exception signature, stack trace, or failure code.',
            confidence: ConfidenceLevel.LOW,
            isHypothesis: true,
          },
        ],
        steps: [
          {
            title: 'Capture surrounding log lines and stack traces',
            explanation: 'Include 20–50 lines prior to the failure and ensure debug or structured error logging is enabled.',
            priority: StepPriority.MEDIUM,
          },
        ],
        missingContext: [
          'Stack trace or exception class name',
          'Surrounding INFO/WARN log lines leading up to the incident',
          'Service name, runtime version, and failing endpoint or job',
        ],
        undetermined: true,
      };
  }
}

export function runDeterministicDiagnosis(
  sanitizedLog: string,
  lines: LogLine[],
  metadata: LogPreprocessingMetadata,
  securityFindings: SecurityFindingSummary[],
  userQuestion?: string
): StructuredDiagnosis {
  const insights = buildCategoryInsights(metadata.primaryCategory, sanitizedLog, metadata);
  const evidence = extractEvidence(lines, metadata);
  const primaryEvidenceLines = evidence.map((ev) => ev.startLine);
  const causesWithEvidence: ProbableCause[] = insights.causes.map((cause) => ({
    ...cause,
    evidenceLines: primaryEvidenceLines.length > 0 ? primaryEvidenceLines.slice(0, 2) : undefined,
  }));

  const caveats: string[] = [
    'Generated by logan deterministic local rules engine without cloud or LLM inference.',
  ];
  if (insights.undetermined) {
    caveats.push('Root cause cannot be conclusively determined from the provided log alone.');
  }
  if (userQuestion?.trim()) {
    caveats.push(`Deterministic rules evaluated log patterns; specific question ("${userQuestion.trim()}") may benefit from on-device Gemini Nano or authorized hybrid AI.`);
  }

  return {
    title: metadata.suggestedTitle,
    summary: insights.summary,
    severity: metadata.estimatedSeverity,
    category: metadata.primaryCategory,
    probableCauses: causesWithEvidence,
    evidence,
    recommendedSteps: insights.steps,
    missingContext: insights.missingContext,
    securityFindings,
    caveats,
    undeterminedRootCause: insights.undetermined,
  };
}
