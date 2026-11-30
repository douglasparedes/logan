import { useRef, useState } from 'react';
import {
  Upload,
  Shield,
  ClipboardPaste,
  FileText,
  GitCompareArrows,
  List,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import { SAMPLE_LOG_FIXTURES } from '../../data/sampleLogs';
import { sanitizeSourceName } from '../../processing';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';

const MAX_INLINE_LOG_BYTES = 2 * 1024 * 1024;
const MAX_EXTRACTABLE_LOG_BYTES = 32 * 1024 * 1024;
const EXTRACTED_CHAR_BUDGET = 1_400_000;

/**
 * Extracts the highest-signal window (startup head + error/stack clusters + recent tail)
 * when a developer imports a large (>2 MB) log file locally.
 */
function extractHighSignalLogWindow(raw: string): { extracted: string; keptLines: number; totalLines: number } {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const totalLines = lines.length;
  const keepSet = new Set<number>();

  // Keep first 120 startup lines
  for (let i = 0; i < Math.min(120, totalLines); i += 1) keepSet.add(i);
  // Keep last 300 recent lines
  for (let i = Math.max(0, totalLines - 300); i < totalLines; i += 1) keepSet.add(i);

  const errorMarker = /\b(FATAL|CRITICAL|ERROR|ERR|Exception|Error:|Traceback|panic:|Caused by:|OOMKilled|HTTP\/[\d.]+\s+5\d\d)\b/i;
  for (let i = 0; i < totalLines; i += 1) {
    if (errorMarker.test(lines[i])) {
      for (let j = Math.max(0, i - 6); j <= Math.min(totalLines - 1, i + 18); j += 1) {
        keepSet.add(j);
      }
    }
  }

  const sortedIndices = Array.from(keepSet).sort((a, b) => a - b);
  const out: string[] = [];
  let chars = 0;
  let prevIdx = -1;

  for (const idx of sortedIndices) {
    if (prevIdx !== -1 && idx > prevIdx + 1) {
      out.push(`... [logan omitted ${idx - prevIdx - 1} routine INFO/DEBUG lines from large file] ...`);
    }
    const line = lines[idx];
    if (chars + line.length > EXTRACTED_CHAR_BUDGET) {
      out.push('... [logan reached 1.4 MB local window budget] ...');
      break;
    }
    out.push(line);
    chars += line.length + 1;
    prevIdx = idx;
  }

  return {
    extracted: out.join('\n'),
    keptLines: out.length,
    totalLines,
  };
}

interface LogInputScreenProps {
  rawLog: string;
  userQuestion: string;
  sourceName?: string;
  baselineRawLog?: string;
  baselineSourceName?: string;
  onChangeRawLog: (value: string) => void;
  onChangeQuestion: (value: string) => void;
  onChangeSourceName?: (value: string) => void;
  onChangeBaselineLog?: (value: string) => void;
  onChangeBaselineSourceName?: (value: string) => void;
  onScan: () => void;
}

export function LogInputScreen({
  rawLog,
  userQuestion,
  sourceName,
  baselineRawLog = '',
  baselineSourceName = 'baseline-log.txt',
  onChangeRawLog,
  onChangeQuestion,
  onChangeSourceName,
  onChangeBaselineLog,
  onChangeBaselineSourceName,
  onScan,
}: LogInputScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const baselineFileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [encodingWarning, setEncodingWarning] = useState<string | null>(null);
  const [clipboardHint, setClipboardHint] = useState<string | null>(null);
  const [importedFilename, setImportedFilename] = useState<string | null>(null);
  const [showSamples, setShowSamples] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [compareOpen, setCompareOpen] = useState(Boolean(baselineRawLog.trim()));

  const trimmedLength = rawLog.trim().length;
  const lineCount = rawLog ? rawLog.replace(/\r\n/g, '\n').split('\n').length : 0;
  const charCount = rawLog.length;
  const displayFilename =
    importedFilename ||
    (sourceName && sourceName !== 'pasted-log.txt' ? sanitizeSourceName(sourceName) : null);

  const handlePasteFromClipboard = async () => {
    setClipboardHint(null);
    setFileError(null);
    setEncodingWarning(null);
    try {
      if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim().length > 0) {
          onChangeRawLog(text);
          setImportedFilename(null);
          onChangeSourceName?.('clipboard-log.txt');
          return;
        }
        setClipboardHint('Clipboard is empty. Copy a log first or paste directly in the editor.');
      } else {
        setClipboardHint('Paste directly inside the log editor below.');
      }
    } catch {
      setClipboardHint('Clipboard permission unavailable — paste directly inside the editor below.');
    }
    textareaRef.current?.focus();
  };

  const loadFileIntoEditor = async (file: File, target: 'primary' | 'baseline' = 'primary') => {
    setFileError(null);
    setEncodingWarning(null);
    setClipboardHint(null);

    const lowerName = file.name.toLowerCase();
    const supportedExt =
      lowerName.endsWith('.log') ||
      lowerName.endsWith('.txt') ||
      lowerName.endsWith('.json') ||
      lowerName.endsWith('.jsonl') ||
      lowerName.endsWith('.ndjson');
    if (
      !supportedExt &&
      file.type &&
      !file.type.startsWith('text/') &&
      file.type !== 'application/json'
    ) {
      setFileError('Only .log, .txt, .json, and .jsonl text files are supported.');
      return;
    }

    if (file.size > MAX_EXTRACTABLE_LOG_BYTES) {
      setFileError('File exceeds 32 MB. Export a narrower time range around the incident first.');
      return;
    }

    try {
      const rawContent = await file.text();
      const cleanName = sanitizeSourceName(file.name);
      let finalContent = rawContent;

      if (file.size > MAX_INLINE_LOG_BYTES) {
        const windowed = extractHighSignalLogWindow(rawContent);
        finalContent = windowed.extracted;
        setClipboardHint(
          `Large file (${(file.size / (1024 * 1024)).toFixed(1)} MB, ${windowed.totalLines.toLocaleString()} lines): automatically extracted ${windowed.keptLines.toLocaleString()} startup, error/stack, and recent lines locally.`
        );
      }

      if (target === 'baseline') {
        onChangeBaselineLog?.(finalContent);
        onChangeBaselineSourceName?.(cleanName);
        setCompareOpen(true);
      } else {
        onChangeRawLog(finalContent);
        setImportedFilename(cleanName);
        onChangeSourceName?.(cleanName);
      }

      if (rawContent.includes('\uFFFD')) {
        setEncodingWarning(
          'Some invalid UTF-8 byte sequences in the imported file were safely replaced so local parsing could continue.'
        );
      }
    } catch {
      setFileError('Could not read the selected file.');
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      await loadFileIntoEditor(file, 'primary');
    }
    event.target.value = '';
  };

  const handleBaselineFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      await loadFileIntoEditor(file, 'baseline');
    }
    event.target.value = '';
  };

  const handleDropFile = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      await loadFileIntoEditor(file, 'primary');
    }
  };

  const handleSelectFixture = (fixture: (typeof SAMPLE_LOG_FIXTURES)[number]) => {
    const cleanName = sanitizeSourceName(`${fixture.id}.log`);
    onChangeRawLog(fixture.content);
    setImportedFilename(cleanName);
    onChangeSourceName?.(cleanName);
    if (fixture.baselineContent && onChangeBaselineLog) {
      onChangeBaselineLog(fixture.baselineContent);
      onChangeBaselineSourceName?.(
        sanitizeSourceName(fixture.baselineSourceName || 'baseline.log')
      );
      setCompareOpen(true);
    } else if (onChangeBaselineLog) {
      onChangeBaselineLog('');
    }
    setFileError(null);
    setEncodingWarning(null);
    setClipboardHint(null);
    setShowSamples(false);
  };

  const handleClear = () => {
    onChangeRawLog('');
    setImportedFilename(null);
    onChangeSourceName?.('pasted-log.txt');
    setFileError(null);
    setEncodingWarning(null);
    setClipboardHint(null);
  };

  return (
    <>
      <div className="space-y-5 max-w-4xl">
        <div className="space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
            New analysis
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Paste an error log or import a file to understand what happened.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".log,.txt,.json,.jsonl,.ndjson,text/plain,application/json"
          onChange={handleFileChange}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
        />

        {/* Quick Input Source Strip */}
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => fileInputRef.current?.click()}
            className="w-full sm:w-auto flex-col sm:flex-row gap-1 sm:gap-2 min-h-[54px] sm:min-h-[44px] py-2 px-2 sm:px-4 text-[11.5px] sm:text-[13.5px]"
          >
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Import file</span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={handlePasteFromClipboard}
            className="w-full sm:w-auto flex-col sm:flex-row gap-1 sm:gap-2 min-h-[54px] sm:min-h-[44px] py-2 px-2 sm:px-4 text-[11.5px] sm:text-[13.5px]"
          >
            <ClipboardPaste className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Paste</span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setShowSamples(true)}
            className="w-full sm:w-auto flex-col sm:flex-row gap-1 sm:gap-2 min-h-[54px] sm:min-h-[44px] py-2 px-2 sm:px-4 text-[11.5px] sm:text-[13.5px]"
          >
            <List className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Sample logs</span>
          </Button>
        </div>

        {/* Darker Well Log Editor (supports drag-and-drop) */}
        <div className="space-y-2">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isDraggingOver) setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={handleDropFile}
            className={`surface-well overflow-hidden focus-within:border-[var(--accent-primary)] focus-within:shadow-[0_0_0_3px_var(--ring-accent)] transition-colors ${
              isDraggingOver
                ? '!border-[var(--accent-primary)] shadow-[0_0_0_3px_var(--ring-accent)]'
                : ''
            }`}
          >
            <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                <span className="font-mono text-xs text-[var(--text-primary)] truncate">
                  {displayFilename || 'pasted-log.txt'}
                </span>
                {isDraggingOver && (
                  <Badge tone="accent">Drop file to import locally</Badge>
                )}
              </div>

              {trimmedLength > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="min-h-[36px] max-md:min-h-[44px] px-2.5 inline-flex items-center gap-1 rounded-[7px] text-xs font-medium text-[var(--status-error)] hover:bg-[var(--status-error-soft)] active:bg-[var(--status-error-soft)] logan-focus-ring cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <label htmlFor="log-editor-textarea" className="sr-only">
              Application logs or stack trace
            </label>
            <Textarea
              ref={textareaRef}
              id="log-editor-textarea"
              mono
              bare
              value={rawLog}
              onChange={(e) => {
                onChangeRawLog(e.target.value);
                if (fileError) setFileError(null);
                if (encodingWarning) setEncodingWarning(null);
                if (clipboardHint) setClipboardHint(null);
              }}
              placeholder="Paste your application logs or stack trace here..."
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              rows={12}
              className="min-h-[220px] sm:min-h-[300px] bg-[var(--bg-surface)] dark:bg-[var(--bg-well)]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums px-0.5">
            <div className="flex items-center gap-2">
              <span>{lineCount.toLocaleString()} lines</span>
              <span aria-hidden="true">·</span>
              <span>{charCount.toLocaleString()} chars</span>
            </div>
            <span>Drop or import .log, .txt, .json, .jsonl · auto-windows files &gt;2 MB</span>
          </div>
        </div>

        {fileError && <Alert tone="error">{fileError}</Alert>}
        {encodingWarning && (
          <Alert tone="warning" title="Encoding notice">
            {encodingWarning}
          </Alert>
        )}
        {clipboardHint && <Alert tone="info">{clipboardHint}</Alert>}

        {/* Optional Baseline / Second Log Comparison */}
        {onChangeBaselineLog && (
          <div className="surface-card overflow-hidden">
            <input
              ref={baselineFileInputRef}
              type="file"
              accept=".log,.txt,.json,.jsonl,.ndjson,text/plain,application/json"
              onChange={handleBaselineFileChange}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => setCompareOpen((v) => !v)}
              aria-expanded={compareOpen}
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/45 active:bg-[var(--bg-elevated)] transition-colors cursor-pointer logan-focus-ring"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <GitCompareArrows
                  className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Compare against baseline or second log
                  </span>
                  <span className="ml-2 text-xs text-[var(--text-muted)]">
                    {baselineRawLog.trim()
                      ? `(${sanitizeSourceName(baselineSourceName)} attached)`
                      : '(optional)'}
                  </span>
                </div>
              </div>
              {compareOpen ? (
                <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
              )}
            </button>

            {compareOpen && (
              <div className="border-t border-[var(--border-subtle)] p-4 space-y-2.5 bg-[var(--bg-well)]/50">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <span>
                    Paste a healthy pre-deploy log or upstream service capture. logan sanitizes both
                    captures locally and highlights new vs. resolved exceptions and status codes.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => baselineFileInputRef.current?.click()}
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Import baseline</span>
                    </Button>
                    {baselineRawLog.trim().length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          onChangeBaselineLog('');
                          onChangeBaselineSourceName?.('baseline-log.txt');
                        }}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
                <label htmlFor="baseline-log-textarea" className="sr-only">
                  Baseline or comparison log
                </label>
                <Textarea
                  id="baseline-log-textarea"
                  mono
                  rows={5}
                  value={baselineRawLog}
                  onChange={(e) => onChangeBaselineLog(e.target.value)}
                  placeholder="Paste healthy baseline log (e.g., pre-deploy v2.4.0) to diff exceptions, error codes, and HTTP statuses..."
                  spellCheck={false}
                />
              </div>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="diagnostic-question-input"
            className="block text-[13px] font-medium text-[var(--text-primary)]"
          >
            Diagnostic question{' '}
            <span className="font-normal text-[var(--text-muted)]">(optional)</span>
          </label>
          <Input
            id="diagnostic-question-input"
            type="text"
            enterKeyHint="done"
            value={userQuestion}
            onChange={(e) => onChangeQuestion(e.target.value)}
            placeholder="e.g., Why did the database pool time out?"
          />
        </div>

        {/* Desktop Inline CTA + Privacy Statement (>= 1024px) */}
        <div className="hidden lg:flex items-center justify-between gap-4 pt-3 border-t border-[var(--border-subtle)]">
          <p className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <Shield className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
            <span>Your log is scanned locally before AI analysis.</span>
          </p>
          <Button size="lg" disabled={trimmedLength === 0} onClick={onScan}>
            <Shield className="w-4 h-4" aria-hidden="true" />
            <span>Scan for sensitive data</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Mobile & Tablet Sticky Bottom CTA (< 1024px) */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 sm:px-6 pt-2.5 pb-[calc(0.625rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] space-y-1.5">
          <div className="max-w-2xl mx-auto space-y-1.5">
            <Button size="lg" fullWidth disabled={trimmedLength === 0} onClick={onScan}>
              <Shield className="w-4 h-4" aria-hidden="true" />
              <span>Scan for sensitive data</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)] text-center">
              <Shield className="w-3 h-3 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <span>Your log is scanned locally before AI analysis.</span>
            </p>
          </div>
        </div>
      </div>

      <Drawer
        open={showSamples}
        title="Synthetic sample logs"
        onClose={() => setShowSamples(false)}
      >
        <div className="surface-list divide-y divide-[var(--border-subtle)]">
          {SAMPLE_LOG_FIXTURES.map((fixture) => (
            <button
              key={fixture.id}
              type="button"
              onClick={() => handleSelectFixture(fixture)}
              className="w-full text-left px-3.5 py-3 hover:bg-[var(--bg-elevated)]/60 active:bg-[var(--bg-elevated)] transition-colors space-y-1 cursor-pointer logan-focus-ring"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] sm:text-sm font-semibold text-[var(--text-primary)]">
                  {fixture.label}
                </span>
                <Badge tone="neutral" mono>
                  {fixture.runtime}
                </Badge>
              </div>
              <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {fixture.description}
              </div>
            </button>
          ))}
        </div>
      </Drawer>
    </>
  );
}
