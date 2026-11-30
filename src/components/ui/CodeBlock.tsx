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
    <div className={`surface-well overflow-hidden ${className}`}>
      {(label || copyable) && (
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span className="font-mono text-[11px] truncate">{label || 'snippet'}</span>
          {copyable && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy snippet"
              className="min-h-[32px] max-md:min-h-[44px] px-2.5 inline-flex items-center gap-1.5 rounded-[7px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--status-ok)]" aria-hidden="true" />
                  <span className="text-[var(--status-ok)]">Copied</span>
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
      <pre className="p-3 overflow-x-auto log-scroll font-mono text-[12px] leading-[1.65] text-[var(--text-primary)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}
