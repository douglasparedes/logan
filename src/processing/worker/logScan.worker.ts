import type {
  CustomRedactionPattern,
  LogPreprocessingMetadata,
  RedactionResult,
  SecretFinding,
} from '../../core/domain/types';
import { parseLogContent } from '../parser/logParser';
import { detectSensitiveData } from '../detection/secretDetector';
import { applyRedactions } from '../redaction/redactionEngine';

export interface WorkerScanRequest {
  rawLog: string;
  customPatterns: CustomRedactionPattern[];
}

export type WorkerScanMessage =
  | { type: 'stage'; stage: 'reading' | 'structure' | 'secrets' | 'sanitizing' }
  | {
      type: 'complete';
      normalizedLog: string;
      metadata: LogPreprocessingMetadata;
      findings: SecretFinding[];
      redaction: RedactionResult;
    }
  | { type: 'error'; message: string };

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerScanRequest>) => void) | null;
  postMessage: (message: WorkerScanMessage) => void;
};

ctx.onmessage = (event: MessageEvent<WorkerScanRequest>) => {
  try {
    const { rawLog, customPatterns } = event.data;
    ctx.postMessage({ type: 'stage', stage: 'reading' });
    const normalizedLog = rawLog.replace(/\r\n/g, '\n');

    ctx.postMessage({ type: 'stage', stage: 'structure' });
    const parsed = parseLogContent(normalizedLog);

    ctx.postMessage({ type: 'stage', stage: 'secrets' });
    const findings = detectSensitiveData(normalizedLog, customPatterns);

    ctx.postMessage({ type: 'stage', stage: 'sanitizing' });
    const redaction = applyRedactions(normalizedLog, findings);

    ctx.postMessage({
      type: 'complete',
      normalizedLog,
      metadata: parsed.metadata,
      findings,
      redaction,
    });
  } catch (err) {
    ctx.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Local scan worker failed.',
    });
  }
};
