import type {
  CustomRedactionPattern,
  LogPreprocessingMetadata,
  RedactionResult,
  SecretFinding,
} from '../../core/domain/types';
import { parseLogContent } from '../parser/logParser';
import { detectSensitiveData } from '../detection/secretDetector';
import { applyRedactions } from '../redaction/redactionEngine';
import type { WorkerScanMessage } from './logScan.worker';

export type ScanStageId = 'reading' | 'structure' | 'secrets' | 'sanitizing';

export interface LocalScanJobResult {
  normalizedLog: string;
  metadata: LogPreprocessingMetadata;
  findings: SecretFinding[];
  redaction: RedactionResult;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, 0));
}

async function runFallbackAsyncScan(
  rawLog: string,
  customPatterns: CustomRedactionPattern[],
  onStage?: (stage: ScanStageId) => void
): Promise<LocalScanJobResult> {
  onStage?.('reading');
  await yieldFrame();
  const normalizedLog = rawLog.replace(/\r\n/g, '\n');

  onStage?.('structure');
  await yieldFrame();
  const parsed = parseLogContent(normalizedLog);

  onStage?.('secrets');
  await yieldFrame();
  const findings = detectSensitiveData(normalizedLog, customPatterns);

  onStage?.('sanitizing');
  await yieldFrame();
  const redaction = applyRedactions(normalizedLog, findings);

  return {
    normalizedLog,
    metadata: parsed.metadata,
    findings,
    redaction,
  };
}

/**
 * Runs local log parsing, sensitive-data detection, and redaction inside a
 * dedicated Web Worker when available so large logs never block the UI thread,
 * falling back seamlessly to non-blocking async slices in non-Worker environments.
 */
export async function runLocalScanJob(
  rawLog: string,
  customPatterns: CustomRedactionPattern[] = [],
  onStage?: (stage: ScanStageId) => void
): Promise<LocalScanJobResult> {
  if (typeof Worker === 'undefined' || typeof window === 'undefined') {
    return runFallbackAsyncScan(rawLog, customPatterns, onStage);
  }

  try {
    const worker = new Worker(new URL('./logScan.worker.ts', import.meta.url), {
      type: 'module',
    });

    return await new Promise<LocalScanJobResult>((resolve, reject) => {
      let settled = false;
      const watchdog = globalThis.setTimeout(() => {
        if (settled) return;
        settled = true;
        worker.terminate();
        reject(
          new Error(
            'Local security scan timed out after 8 seconds. Check any custom regex patterns in Settings.'
          )
        );
      }, 8_000);

      worker.onmessage = (event: MessageEvent<WorkerScanMessage>) => {
        const msg = event.data;
        if (msg.type === 'stage') {
          onStage?.(msg.stage);
        } else if (msg.type === 'complete') {
          if (settled) return;
          settled = true;
          globalThis.clearTimeout(watchdog);
          worker.terminate();
          resolve({
            normalizedLog: msg.normalizedLog,
            metadata: msg.metadata,
            findings: msg.findings,
            redaction: msg.redaction,
          });
        } else if (msg.type === 'error') {
          if (settled) return;
          settled = true;
          globalThis.clearTimeout(watchdog);
          worker.terminate();
          reject(new Error(msg.message));
        }
      };

      worker.onerror = () => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(watchdog);
        worker.terminate();
        runFallbackAsyncScan(rawLog, customPatterns, onStage).then(resolve, reject);
      };

      worker.postMessage({ rawLog, customPatterns });
    });
  } catch {
    return runFallbackAsyncScan(rawLog, customPatterns, onStage);
  }
}
