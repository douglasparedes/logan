import { useRef, useState } from 'react';
import {
  Upload,
  Trash2,
  Shield,
  ClipboardPaste,
  FileCode2,
  ArrowRight,
} from 'lucide-react';
import { SAMPLE_LOG_FIXTURES } from '../../data/sampleLogs';
import { sanitizeSourceName } from '../../processing';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';

interface LogInputScreenProps {
  rawLog: string;
  userQuestion: string;
  sourceName?: string;
  onChangeRawLog: (value: string) => void;
  onChangeQuestion: (value: string) => void;
  onChangeSourceName?: (value: string) => void;
  onScan: () => void;
}

export function LogInputScreen({
  rawLog,
  userQuestion,
  sourceName,
  onChangeRawLog,
  onChangeQuestion,
  onChangeSourceName,
  onScan,
}: LogInputScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [encodingWarning, setEncodingWarning] = useState<string | null>(null);
  const [clipboardHint, setClipboardHint] = useState<string | null>(null);
  const [importedFilename, setImportedFilename] = useState<string | null>(null);
  const [showSamples, setShowSamples] = useState(false);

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

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    setEncodingWarning(null);
    setClipboardHint(null);
    const file = event.target.files?.[0];
    if (!file) return;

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
      event.target.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setFileError('File exceeds the 2 MB local editor limit. Paste the relevant error window instead.');
      event.target.value = '';
      return;
    }

    try {
      const content = await file.text();
      const cleanName = sanitizeSourceName(file.name);
      onChangeRawLog(content);
      setImportedFilename(cleanName);
      onChangeSourceName?.(cleanName);
      if (content.includes('\uFFFD')) {
        setEncodingWarning(
          'Some invalid UTF-8 byte sequences in the imported file were safely replaced so local parsing could continue.'
        );
      }
    } catch {
      setFileError('Could not read the selected file.');
    } finally {
      event.target.value = '';
    }
  };

  const handleSelectFixture = (fixture: (typeof SAMPLE_LOG_FIXTURES)[number]) => {
    const cleanName = sanitizeSourceName(`${fixture.id}.log`);
    onChangeRawLog(fixture.content);
    setImportedFilename(cleanName);
    onChangeSourceName?.(cleanName);
    setFileError(null);
    setEncodingWarning(null);
    setClipboardHint(null);
    setShowSamples(false);
  };

  return (
    <>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-xl sm:text-2xl font-semibold">New analysis</h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Paste an error log or import a file to understand what happened.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowSamples(true)}>
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sample logs</span>
            </Button>
          </div>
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

        {/* Minimal Log Input Editor */}
        <div className="surface-card overflow-hidden focus-within:border-[#0e7c66] dark:focus-within:border-[#259d84] transition-colors">
          <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-elevated)]/40">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums min-w-0">
              <span>{lineCount.toLocaleString()} lines</span>
              <span aria-hidden="true">·</span>
              <span>{charCount.toLocaleString()} chars</span>
              {displayFilename && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[var(--text-secondary)] truncate max-w-[160px]">
                    {displayFilename}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="min-h-[36px] md:min-h-[30px] px-2.5 inline-flex items-center gap-1 rounded text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
              >
                <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Paste</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[36px] md:min-h-[30px] px-2.5 inline-flex items-center gap-1 rounded text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Import file</span>
              </button>
              {trimmedLength > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeRawLog('');
                    setImportedFilename(null);
                    onChangeSourceName?.('pasted-log.txt');
                    setFileError(null);
                    setEncodingWarning(null);
                    setClipboardHint(null);
                  }}
                  className="min-h-[36px] md:min-h-[30px] px-2.5 inline-flex items-center gap-1 rounded text-xs font-medium text-red-600 dark:text-red-400 hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>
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
            className="min-h-[220px] sm:min-h-[300px]"
          />
        </div>

        {fileError && (
          <p role="alert" className="text-xs sm:text-sm text-red-600 dark:text-red-400">
            {fileError}
          </p>
        )}
        {encodingWarning && (
          <p role="status" className="text-xs sm:text-sm text-amber-700 dark:text-amber-300">
            {encodingWarning}
          </p>
        )}
        {clipboardHint && (
          <p role="status" className="text-xs sm:text-sm text-[var(--text-secondary)]">
            {clipboardHint}
          </p>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="diagnostic-question-input"
            className="block text-xs sm:text-[13px] font-medium text-[var(--text-primary)]"
          >
            Diagnostic question <span className="font-normal text-[var(--text-muted)]">(optional)</span>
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

        {/* Desktop CTA + Privacy Statement */}
        <div className="hidden md:flex items-center justify-between gap-4 pt-2">
          <p className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <Shield
              className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <span>Your log is scanned locally before AI analysis.</span>
          </p>
          <Button size="lg" disabled={trimmedLength === 0} onClick={onScan}>
            <span>Scan for sensitive data</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Mobile sticky bottom CTA + Privacy Statement */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] space-y-1.5">
          <Button size="lg" fullWidth disabled={trimmedLength === 0} onClick={onScan}>
            <span>Scan for sensitive data</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
          <p className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)] text-center">
            <Shield
              className="w-3 h-3 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <span>Your log is scanned locally before AI analysis.</span>
          </p>
        </div>
      </div>

      <Drawer
        open={showSamples}
        title="Synthetic sample logs"
        onClose={() => setShowSamples(false)}
      >
        <div className="divide-y divide-[var(--border-subtle)]">
          {SAMPLE_LOG_FIXTURES.map((fixture) => (
            <button
              key={fixture.id}
              type="button"
              onClick={() => handleSelectFixture(fixture)}
              className="w-full text-left py-3 px-1 hover:bg-[var(--bg-elevated)]/50 transition-colors space-y-0.5 cursor-pointer rounded"
            >
              <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                {fixture.label}{' '}
                <span className="text-xs font-normal text-[var(--text-muted)]">
                  · {fixture.runtime}
                </span>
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
