import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';

interface EvaluatorGuideCardProps {
  open: boolean;
  onToggle: () => void;
}

export function EvaluatorGuideCard({ open, onToggle }: EvaluatorGuideCardProps) {
  return (
    <div className="surface-card overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/45 active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
          <span className="leading-snug">
            Quick evaluator setup guide (30-second API key or full Firebase AI Logic)
          </span>
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="border-t border-[var(--border-subtle)] px-4 py-3.5 space-y-2.5 text-xs text-[var(--text-secondary)] leading-relaxed bg-[var(--bg-well)]/50">
          <p>
            <strong className="text-[var(--text-primary)]">1. Fastest Cloud Setup (30s):</strong>{' '}
            Paste a free Google AI Studio key in <strong>Option 3</strong> below (or set{' '}
            <span className="font-mono">VITE_GEMINI_API_KEY</span> in{' '}
            <span className="font-mono">.env.local</span>). Immediately enables multi-step cloud
            investigations with both <span className="font-mono">gemini-4-hydrogen</span> and{' '}
            <span className="font-mono">gemini-4-carbon</span> on Web and Android—no Firebase
            project needed.
          </p>
          <p>
            <strong className="text-[var(--text-primary)]">
              2. Full Firebase AI Logic + App Check (~3 min):
            </strong>{' '}
            Run <span className="font-mono">npx -y firebase-tools@latest init ailogic</span> in your
            Firebase project, paste the Web config snippet in <strong>Option 2</strong> (or place{' '}
            <span className="font-mono">google-services.json</span> in{' '}
            <span className="font-mono">android/app/</span>), and register your local App Check
            debug token in <em>Firebase Console → App Check → Apps → Manage debug tokens</em>.
          </p>
          <p>
            <strong className="text-[var(--text-primary)]">3. Zero-Setup Offline Triage:</strong>{' '}
            Local log parsing, secret redaction, synthetic sample logs, and deterministic triage
            work 100% offline with zero keys configured.
          </p>
        </div>
      )}
    </div>
  );
}
