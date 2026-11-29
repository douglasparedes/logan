import { useState } from 'react';
import {
  Check,
  Copy,
  FileSearch,
  Moon,
  Search,
  Share2,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  InferenceSource,
  RuntimeAvailabilityStatus,
  SeverityLevel,
  type RuntimeStatus,
} from '../../core/domain/types';
import { Alert } from '../feedback/Alert';
import { EmptyState } from '../feedback/EmptyState';
import { ErrorState } from '../feedback/ErrorState';
import { LoadingState } from '../feedback/LoadingState';
import { ToastBanner } from '../feedback/Toast';
import { Badge } from '../ui/Badge';
import { Mark, Wordmark } from '../ui/Brand';
import { Button } from '../ui/Button';
import { ClaimCard } from '../ui/ClaimCard';
import { CodeBlock } from '../ui/CodeBlock';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Drawer } from '../ui/Drawer';
import { EvidenceCard } from '../ui/EvidenceCard';
import { Input } from '../ui/Input';
import { KeyValueRow } from '../ui/KeyValueRow';
import { LogViewer } from '../ui/LogViewer';
import { SectionHeader } from '../ui/SectionHeader';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Select } from '../ui/Select';
import { InferenceSourceBadge, SeverityBadge, SeverityText } from '../ui/SeverityLabel';
import { StatusIndicator } from '../ui/StatusIndicator';
import { Tabs } from '../ui/Tabs';
import { TermReadout, TermRow } from '../ui/TermReadout';
import { Textarea } from '../ui/Textarea';
import { Tooltip } from '../ui/Tooltip';

const SAMPLE_LOG = `2026-11-27T09:14:01.002Z INFO  [api] GET /health 200
2026-11-27T09:14:01.487Z DEBUG [db-pool] checkout active=19/20
2026-11-27T09:14:02.110Z INFO  Authorization: Bearer [REDACTED_JWT_001]
2026-11-27T09:14:02.904Z WARN  [db-pool] acquire timeout 5000ms user=alice.dev@example.com
2026-11-27T09:14:03.020Z ERROR [order-svc] ECONNREFUSED [REDACTED_PRIVATE_IP_001]:5432
    at ConnectionManager.getConnection (/srv/db/pool.ts:154:11)`;

const MOCK_STATUS_READY: RuntimeStatus = {
  availability: RuntimeAvailabilityStatus.AVAILABLE,
  platform: 'android-capacitor',
  localEngine: 'AICORE_GEMINI_NANO',
  geminiNanoSupported: true,
  warmedUp: true,
  hybridAvailable: true,
  modelName: 'gemini-nano',
  modelVersion: 'AICore',
  downloadProgressPercent: 100,
  statusMessage: 'Ready',
  lastCheckedAt: new Date().toISOString(),
};

const MOCK_STATUS_DOWNLOAD: RuntimeStatus = {
  ...MOCK_STATUS_READY,
  availability: RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED,
  downloadProgressPercent: null,
};

const MOCK_STATUS_UNSUPPORTED: RuntimeStatus = {
  ...MOCK_STATUS_READY,
  availability: RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE,
  localEngine: 'DETERMINISTIC_RULES',
  geminiNanoSupported: false,
  modelName: null,
};

export function PrimitivesGallery() {
  const [dark, setDark] = useState(
    () => document.documentElement.classList.contains('dark')
  );
  const [seg, setSeg] = useState<'system' | 'dark' | 'light'>('dark');
  const [tab, setTab] = useState<'findings' | 'preview'>('findings');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
  };

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] p-4 sm:p-8 max-w-6xl mx-auto space-y-8 pb-24">
      <header className="relative overflow-hidden surface-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="logan-dots absolute inset-0" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center gap-2">
          <Mark />
          <Wordmark />
          <Badge tone="outline" mono>
            Phase 2 · Primitives Gallery (dev-only)
          </Badge>
        </div>
        <div className="relative flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{dark ? 'Switch to light' : 'Switch to dark'}</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setDrawerOpen(true)}>
            Open Drawer
          </Button>
          <Button variant="danger" size="sm" onClick={() => setDialogOpen(true)}>
            Open Confirm
          </Button>
        </div>
      </header>

      {/* Buttons */}
      <section className="space-y-3">
        <SectionHeader title="Buttons & Focus States" subtitle="Gradient primary, elevated secondary, ghost, tinted danger, loading & disabled." />
        <div className="surface-card p-4 flex flex-wrap items-center gap-2.5">
          <Button variant="primary" size="lg">
            <Terminal className="w-4 h-4" />
            <span>Primary Large (52dp mobile)</span>
          </Button>
          <Button variant="primary" size="md">Primary Medium</Button>
          <Button variant="secondary" size="md">Secondary</Button>
          <Button variant="ghost" size="md">Ghost</Button>
          <Button variant="danger" size="md">
            <Trash2 className="w-4 h-4" />
            <span>Destructive</span>
          </Button>
          <Button variant="primary" size="md" loading>Loading</Button>
          <Button variant="primary" size="md" disabled>Disabled</Button>
          <Tooltip content="Tooltip preview">
            <Button variant="secondary" size="sm">
              <Copy className="w-3.5 h-3.5" />
              <span>Hover/Focus Tooltip</span>
            </Button>
          </Tooltip>
        </div>
      </section>

      {/* Badges, Severity, Sources */}
      <section className="space-y-3">
        <SectionHeader title="Badges, Severity Shapes & Local vs Cloud Sources" />
        <div className="surface-card p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="ok"><Check className="w-3 h-3" />Verified</Badge>
            <Badge tone="accent">Redacted</Badge>
            <Badge tone="warning">Hypothesis</Badge>
            <Badge tone="danger">Invalid citation</Badge>
            <Badge tone="info">Cloud</Badge>
            <Badge tone="neutral" mono>gemini-4-hydrogen</Badge>
            <Badge tone="outline">Not proven</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <SeverityText severity={SeverityLevel.CRITICAL} />
            <SeverityText severity={SeverityLevel.HIGH} />
            <SeverityText severity={SeverityLevel.MEDIUM} />
            <SeverityText severity={SeverityLevel.LOW} />
            <SeverityText severity={SeverityLevel.INFO} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={SeverityLevel.CRITICAL} />
            <SeverityBadge severity={SeverityLevel.HIGH} />
            <SeverityBadge severity={SeverityLevel.MEDIUM} />
            <SeverityBadge severity={SeverityLevel.LOW} />
            <SeverityBadge severity={SeverityLevel.INFO} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <InferenceSourceBadge source={InferenceSource.ON_DEVICE} localEngine="AICORE_GEMINI_NANO" />
            <InferenceSourceBadge source={InferenceSource.ON_DEVICE} localEngine="MEDIAPIPE_GEMMA" />
            <InferenceSourceBadge source={InferenceSource.LOCAL_RULES} />
            <InferenceSourceBadge source={InferenceSource.IN_CLOUD} />
          </div>
        </div>
      </section>

      {/* Signature Epistemic Rule: Facts vs Hypotheses */}
      <section className="space-y-3">
        <SectionHeader title="Signature Rule · Observed Facts vs Root-Cause Hypotheses" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <ClaimCard
            variant="fact"
            title="Pool acquire timed out at 20/20 active"
            body="Line 4–5 recorded acquire timeout followed by ECONNREFUSED on port 5432."
            citations={<Badge tone="neutral" mono>ev_001 · L4–L5</Badge>}
          />
          <ClaimCard
            variant="hypothesis"
            title="Unreleased client in transaction path"
            body="Stack trace points at ConnectionManager.getConnection; confirm in code before editing."
            meta={<Badge tone="neutral">Medium estimate</Badge>}
            citations={<Badge tone="neutral" mono>ev_001 · L5–L6</Badge>}
          />
          <ClaimCard
            variant="fact"
            invalid
            title="Rejected out-of-bounds citation"
            body="Line 99 is outside the imported log bounds."
            citations={<Badge tone="danger" mono>ev_999 (unverified)</Badge>}
          />
        </div>
      </section>

      {/* Log Viewer & Evidence Card */}
      <section className="space-y-3">
        <SectionHeader title="LogViewer (.rd teal, .rs amber, cited-line highlight, level colors) & EvidenceCard" />
        <EvidenceCard
          highlighted
          headerLeft={
            <>
              <span className="font-mono font-semibold text-[var(--accent-primary)]">ev_001</span>
              <span className="font-mono text-[var(--text-secondary)]">order-service.log</span>
              <Badge tone="neutral" mono>L1–L6</Badge>
              <Badge tone="danger">Error</Badge>
              <Badge tone="ok">Validated</Badge>
            </>
          }
          headerRight={
            <Button variant="ghost" size="sm">
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </Button>
          }
        >
          <LogViewer
            content={SAMPLE_LOG}
            startLineNumber={1}
            restoredTokens={new Set(['alice.dev@example.com'])}
            citedLines={new Set([4, 5])}
          />
        </EvidenceCard>
      </section>

      {/* Inputs, Controls, KeyValue, TermReadout */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="surface-card p-4 space-y-3">
          <SectionHeader title="Controls & Inputs" />
          <Input leadingIcon={<Search className="w-4 h-4" />} placeholder="Search logs or history..." />
          <Input mono invalid defaultValue="([unclosed" aria-label="Invalid regex sample" />
          <Select
            aria-label="Retention sample"
            options={[
              { value: 7, label: '7 days' },
              { value: 30, label: '30 days' },
              { value: 0, label: 'Keep indefinitely' },
            ]}
          />
          <Textarea mono rows={2} defaultValue="Paste application logs here..." aria-label="Textarea sample" />
          <SegmentedControl
            ariaLabel="Sample theme"
            value={seg}
            onChange={setSeg}
            options={[
              { value: 'system', label: 'System' },
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
            ]}
          />
          <Tabs
            ariaLabel="Sample tabs"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'findings', label: 'Findings & manual mask', count: 5 },
              { value: 'preview', label: 'Sanitized log', count: 6 },
            ]}
          />
        </div>

        <div className="space-y-4">
          <div className="surface-card p-4 space-y-3">
            <SectionHeader title="TermReadout & KeyValueRow" />
            <TermReadout>
              <TermRow label="engine" value="gemini-nano · aicore" dotTone="ok" />
              <TermRow label="state" value="ready · warmed" dotTone="ok" />
              <TermRow label="platform" value="android-capacitor" dotTone="info" />
            </TermReadout>
            <div className="pt-1">
              <KeyValueRow label="Provider" value="firebase-ai-logic-web" mono />
              <KeyValueRow label="Model" value="gemini-4-hydrogen" mono />
              <KeyValueRow label="Elapsed" value="420 ms" mono />
            </div>
          </div>

          <div className="surface-card p-4 space-y-3">
            <SectionHeader title="StatusIndicator States" />
            <StatusIndicator status={MOCK_STATUS_READY} />
            <StatusIndicator status={MOCK_STATUS_DOWNLOAD} />
            <StatusIndicator status={MOCK_STATUS_UNSUPPORTED} />
          </div>
        </div>
      </section>

      {/* Alerts, CodeBlock, Feedback */}
      <section className="space-y-3">
        <SectionHeader title="Alerts, CodeBlock, EmptyState, LoadingState, ErrorState" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Alert tone="info" title="Info alert">Sanitized evidence only leaves the device with consent.</Alert>
          <Alert tone="success" title="Evidence checks passed">Citations match source bounds. Hypotheses remain estimates.</Alert>
          <Alert tone="warning" title="Locally restored value">Visible to you only; auto re-masked before cloud calls.</Alert>
          <Alert tone="error" title="Citation rejected">One or more model citations failed deterministic verification.</Alert>
        </div>

        <CodeBlock label="firebase.json" copyable code={'{\n  "model": "gemini-4-hydrogen",\n  "mode": "ONLY_IN_CLOUD"\n}'} />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <EmptyState
            icon={<FileSearch className="w-5 h-5" />}
            title="No saved analyses yet"
            description="Paste an application log to scan locally and generate a structured report."
            actionLabel="Analyze logs"
            onAction={() => undefined}
          />
          <div className="surface-card flex items-center justify-center">
            <LoadingState title="Initializing local workspace..." subtitle="Checking local AI runtime" />
          </div>
        </div>

        <ErrorState
          code="OFFLINE_STATE"
          message="Network connection unavailable for cloud investigation."
          onRetry={() => undefined}
          onFallbackLocal={() => undefined}
          onBack={() => undefined}
        />
      </section>

      <ToastBanner
        toast={{ id: 'demo', tone: 'success', message: 'Sanitized export copied to clipboard.' }}
        onDismiss={() => undefined}
      />

      <Drawer open={drawerOpen} title="Preview drawer sheet" onClose={() => setDrawerOpen(false)}>
        <div className="space-y-3 text-sm text-[var(--text-secondary)]">
          <p>Solid surface bottom sheet on mobile, centered modal on desktop. Zero backdrop blur.</p>
          <Button variant="primary" fullWidth onClick={() => setDrawerOpen(false)}>
            <ShieldCheck className="w-4 h-4" />
            <span>Close preview</span>
          </Button>
        </div>
      </Drawer>

      <ConfirmDialog
        open={dialogOpen}
        title="Delete all local data?"
        description="This permanently deletes all saved analyses, redaction records, custom patterns, and settings from local storage."
        confirmLabel="Delete everything"
        destructive
        onCancel={() => setDialogOpen(false)}
        onConfirm={() => setDialogOpen(false)}
      />
    </div>
  );
}
