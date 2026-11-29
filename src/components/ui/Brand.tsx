export function Mark({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`logan-mark w-7 h-7 rounded-[8px] inline-flex items-center justify-center shrink-0 font-mono font-bold text-[13px] tracking-[-0.05em] select-none ${className}`}
    >
      &gt;_
    </span>
  );
}

export function Wordmark({
  className = '',
  showCursor = true,
}: {
  className?: string;
  showCursor?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center font-mono font-semibold text-base tracking-[-0.04em] text-[var(--text-primary)] select-none ${className}`}
    >
      <span>logan</span>
      {showCursor && <span className="logan-wordmark-cursor" aria-hidden="true" />}
    </span>
  );
}
