import { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, Shield, ChevronDown, ClipboardPaste, X } from 'lucide-react';
import { SAMPLE_LOG_FIXTURES } from '../../data/sampleLogs';
import { Button } from '../../components/ui/Button';

interface LogInputScreenProps {
  rawLog: string;
  userQuestion: string;
  onChangeRawLog: (value: string) => void;
  onChangeQuestion: (value: string) => void;
  onScan: () => void;
}

export function LogInputScreen({
  rawLog,
  userQuestion,
  onChangeRawLog,
  onChangeQuestion,
  onScan,
}: LogInputScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sampleContainerRef = useRef<HTMLDivElement | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [clipboardHint, setClipboardHint] = useState<string | null>(null);
  const [importedFilename, setImportedFilename] = useState<string | null>(null);
  const [showSamples, setShowSamples] = useState(false);

  const trimmedLength = rawLog.trim().length;
  const lineCount = rawLog ? rawLog.replace(/\r\n/g, '\n').split('\n').length : 0;
  const charCount = rawLog.length;

  useEffect(() => {
    if (!showSamples) return;
    const isMobile = window.matchMedia?.('(max-width: 639px)').matches ?? false;
    const previousOverflow = document.body.style.overflow;
    if (isMobile) {
      document.body.style.overflow = 'hidden';
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSamples(false);
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (!isMobile && sampleContainerRef.current && !sampleContainerRef.current.contains(e.target as Node)) {
        setShowSamples(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handlePointerDown);
    return () => {
      if (isMobile) {
        document.body.style.overflow = previousOverflow;
      }
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handlePointerDown);
    };
  }, [showSamples]);

  const handlePasteFromClipboard = async () => {
    setClipboardHint(null);
    setFileError(null);
    try {
      if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim().length > 0) {
          onChangeRawLog(text);
          setImportedFilename(null);
          return;
        }
        setClipboardHint('Clipboard is empty. Copy a log first or paste directly below.');
      } else {
        setClipboardHint('Tap inside the editor below and paste.');
      }
    } catch {
      setClipboardHint('Clipboard permission denied—tap inside the editor and paste.');
    }
    textareaRef.current?.focus();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    setClipboardHint(null);
    const file = event.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.log') && !lowerName.endsWith('.txt') && file.type && !file.type.startsWith('text/')) {
      setFileError('Only .log and .txt text files are supported.');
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
      onChangeRawLog(content);
      setImportedFilename(file.name);
    } catch {
      setFileError('Could not read the selected file.');
    } finally {
      event.target.value = '';
    }
  };

  const handleSelectFixture = (fixture: (typeof SAMPLE_LOG_FIXTURES)[number]) => {
    onChangeRawLog(fixture.content);
    setImportedFilename(`${fixture.id}.log`);
    setFileError(null);
    setClipboardHint(null);
    setShowSamples(false);
  };

  return (
    <>
      <div className="space-y-5 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
              New analysis
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Paste an error log or import a file to understand what happened.
            </p>
          </div>

          <div ref={sampleContainerRef} className="relative self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowSamples((s) => !s)}
              aria-expanded={showSamples}
              aria-haspopup="menu"
              className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 sm:px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] whitespace-nowrap cursor-pointer transition-colors"
            >
              <span>Load synthetic sample</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            {/* Desktop popover menu */}
            {showSamples && (
              <div
                role="menu"
                aria-label="Synthetic sample logs"
                className="hidden sm:block absolute right-0 mt-1.5 w-72 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1 z-20 space-y-0.5"
              >
                {SAMPLE_LOG_FIXTURES.map((fixture) => (
                  <button
                    key={fixture.id}
                    type="button"
                    role="menuitem"
                    onClick={() => handleSelectFixture(fixture)}
                    className="w-full text-left px-2.5 py-2 rounded-md hover:bg-[var(--bg-elevated)] transition-colors space-y-0.5 cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      {fixture.label} <span className="text-[var(--text-muted)]">· {fixture.runtime}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                      {fixture.description}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden focus-within:border-[#0e7c66] dark:focus-within:border-[#259d84] transition-colors">
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-canvas)]/50">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
            <span>{lineCount} lines</span>
            <span aria-hidden="true">·</span>
            <span>{charCount.toLocaleString()} chars</span>
            {importedFilename && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[var(--text-secondary)] truncate max-w-[140px]">
                  {importedFilename}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-0.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".log,.txt,text/plain"
              onChange={handleFileChange}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={handlePasteFromClipboard}
            >
              <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Paste</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Import</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!rawLog}
              onClick={() => {
                onChangeRawLog('');
                setImportedFilename(null);
                setFileError(null);
                setClipboardHint(null);
              }}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </Button>
          </div>
        </div>

        <label htmlFor="log-editor-textarea" className="sr-only">
          Application log or stack trace
        </label>
        <textarea
          ref={textareaRef}
          id="log-editor-textarea"
          value={rawLog}
          onChange={(e) => {
            onChangeRawLog(e.target.value);
            if (fileError) setFileError(null);
            if (clipboardHint) setClipboardHint(null);
          }}
          placeholder="Paste your application logs or stack trace here..."
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          rows={11}
          className="w-full p-3.5 bg-transparent font-mono text-sm sm:text-[13px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none resize-y log-scroll min-h-[210px] sm:min-h-[260px]"
        />
      </div>

      {fileError && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {fileError}
        </p>
      )}
      {clipboardHint && (
        <p role="status" className="text-xs text-[var(--text-secondary)]">
          {clipboardHint}
        </p>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="diagnostic-question-input"
          className="block text-xs font-medium text-[var(--text-secondary)]"
        >
          Optional diagnostic question
        </label>
        <input
          id="diagnostic-question-input"
          type="text"
          enterKeyHint="done"
          value={userQuestion}
          onChange={(e) => onChangeQuestion(e.target.value)}
          placeholder="e.g., Why did the PostgreSQL pool exhaust during startup?"
          className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] transition-colors"
        />
      </div>

      <div className="space-y-2.5 pt-1">
        <Button
          size="lg"
          fullWidth
          className="sm:w-auto"
          disabled={trimmedLength === 0}
          onClick={onScan}
        >
          Scan for sensitive data
        </Button>

        <p className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <Shield className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
          <span>Your log is scanned locally before AI analysis.</span>
        </p>
      </div>
      </div>

      {/* Mobile bottom sheet for sample fixtures (outside space-y container) */}
      {showSamples && (
        <div
          className="sm:hidden fixed inset-0 z-[60] flex items-end bg-black/55"
          role="dialog"
          aria-modal="true"
          aria-label="Synthetic sample logs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSamples(false);
          }}
        >
          <div className="w-full rounded-t-2xl bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] space-y-3 max-h-[75dvh] overflow-y-auto">
            <div aria-hidden="true" className="w-9 h-1 rounded-sm bg-[var(--border-subtle)] mx-auto" />
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Load synthetic sample
              </span>
              <button
                type="button"
                onClick={() => setShowSamples(false)}
                aria-label="Close sample list"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div role="menu" className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
              {SAMPLE_LOG_FIXTURES.map((fixture) => (
                <button
                  key={fixture.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelectFixture(fixture)}
                  className="w-full min-h-[56px] text-left py-3 px-1 active:bg-[var(--bg-elevated)] space-y-0.5 cursor-pointer"
                >
                  <div className="text-sm font-medium text-[var(--text-primary)]">
                    {fixture.label} <span className="text-xs text-[var(--text-muted)]">· {fixture.runtime}</span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {fixture.description}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
