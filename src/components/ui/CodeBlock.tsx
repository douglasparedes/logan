import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export interface CodeBlockProps {
  code: string;
  label?: string;
  copyable?: boolean;
  className?: string;
}

export function CodeBlock({ code, label, copyable = false, className = '' }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in non-secure context
    }
  };

  return (
    <div
      className={`rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden ${className}`}
    >
      {(label || copyable) && (
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span className="font-mono truncate">{label || 'snippet'}</span>
          {copyable && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy snippet"
              className="min-h-[32px] px-2 inline-flex items-center gap-1 rounded text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
      <pre className="p-3 overflow-x-auto log-scroll font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}
