# Logan UI Redesign — Phase 0 Codebase Audit

Generated on branch `redesign/ui-v2` prior to any UI edits. Source of truth: `src/app/App.tsx`, `src/app/routes.tsx`, `src/features/**`, `src/components/**`, `src/core/domain/*.ts`, `src/core/services/*.ts`, `src/data/sampleLogs.ts`, `src/styles/index.css`, `src/tests/*`, `android/app/src/main/java/dev/logan/assistant/MainActivity.kt`, `README.md`, and `docs/*`.

---

## 1. Route and Navigation Map

### 1.1 Route Union (`src/app/routes.tsx`)
`AppRoute` has 11 values:
- `onboarding`
- `ai-setup`
- `dashboard`
- `new-analysis`
- `security-scan`
- `redaction-review`
- `diagnosis-config`
- `analysis-progress`
- `diagnosis-report`
- `history`
- `settings`

*(Initial boot gate: while `!isReady`, `App.tsx` renders `<LoadingState title="Initializing local workspace..." />` centered in `min-h-dvh` outside `AppShell`. Lazy-loaded routes `RedactionReviewScreen`, `DiagnosisReportScreen`, `HistoryScreen`, and `SettingsScreen` are wrapped in `<Suspense fallback={<LoadingState title="Loading view..." />}>`.)*

### 1.2 Route Reachability, Back Behaviour, Shell Config & Section Mapping

| Route | How Reached | `activeSection` | `hideMobileNav` | `wideLayout` | `pipelineStep` | Mobile Top Bar (`mobileTitle` / `onMobileBack`) | Android Hardware Back (`__loganHandleAndroidBack`) |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| `onboarding` | Boot when `!loadedSettings.onboardingCompleted && params.get('autostart') !== '1'` | N/A (renders outside `AppShell`) | N/A | N/A | N/A | N/A (standalone full-viewport layout) | Returns `false` (delegates to Android OS exit) |
| `dashboard` | Boot when onboarding completed or `?autostart=1`; Onboarding finish when `isAiConfigured(...) === true`; Sidebar/MobileNav Home; Mobile top-bar logo click; Back from `new-analysis`, `ai-setup`, `history`, `settings`, or `diagnosis-report` (`reportOrigin === 'analysis'`) | `'dashboard'` | `false` | `false` | `null` | Brand logo button (`logan`) → `dashboard`, no back button | Returns `false` (delegates to Android OS exit) |
| `ai-setup` | Onboarding finish when `!isAiConfigured(...)`; Dashboard `Set up AI runtime` / `Set up AI`; DiagnosisConfig `AI runtime options` / `Open AI Setup`; Settings `AI runtime options` | `'dashboard'` | `false` | `false` | `null` | Title: `'AI Setup'`, Back → `'dashboard'` | Sets route `'dashboard'`, returns `true` |
| `new-analysis` | Sidebar/MobileNav `New analysis`; Dashboard `Investigate logs` / empty-state `Analyze logs`; History empty-state `Analyze logs`; Report `Investigate another log`; AiSetup `Continue to log analysis`; fallback guards (`Start a new analysis`); Back from `security-scan` or `redaction-review`; scan failure fallback | `'new-analysis'` | `true` | `true` | `1` | Title: `'New analysis'`, Back → `'dashboard'` | Sets route `'dashboard'`, returns `true` |
| `security-scan` | `LogInputScreen.onScan` (`handleRunScan` when `rawLog.trim()` non-empty) | `'new-analysis'` | `true` | `false` | `2` | Title: `'Security scan'`, Back → `'new-analysis'` | Sets route `'new-analysis'`, returns `true` |
| `redaction-review` | `SecurityScanScreen.onProceedToReview`; Back from `diagnosis-config` | `'new-analysis'` | `true` | `true` | `2` | Title: `'Review sensitive data'`, Back → `'new-analysis'` | Sets route `'new-analysis'`, returns `true` |
| `diagnosis-config` | `RedactionReviewScreen.onContinueToDiagnosis`; Cancel/abort from `analysis-progress` | `'new-analysis'` | `true` | `false` | `3` | Title: `'AI diagnosis mode'`, Back → `'redaction-review'` | Sets route `'redaction-review'`, returns `true` |
| `analysis-progress` | `DiagnosisConfigScreen.onRunAnalysis` (`executeAnalysis`); Error retry / local fallback re-invokes `executeAnalysis` | `'new-analysis'` | `true` | `false` | `3` | Title: `'Running diagnosis'`, Back → aborts `abortControllerRef` & routes to `'diagnosis-config'` | Aborts `abortControllerRef`, sets route `'diagnosis-config'`, returns `true` |
| `diagnosis-report` | Successful `executeAnalysis` (`reportOrigin = 'analysis'`); Selecting item in `DashboardScreen` or `HistoryScreen` (`handleOpenSavedAnalysis`, `reportOrigin = 'history'`) | `reportOrigin === 'history' ? 'history' : 'new-analysis'` | `true` | `true` | `null` | Title: `reportOrigin === 'history' ? 'Saved report' : 'Diagnosis report'`, Back → `reportOrigin === 'history' ? 'history' : 'dashboard'` | Sets route `reportOrigin === 'history' ? 'history' : 'dashboard'`, returns `true` |
| `history` | Sidebar/MobileNav `History`; Dashboard `View history` / `View all`; Deleting the currently open saved report (`activeSavedId === id`) | `'history'` | `false` | `false` | `null` | Title: `'History'` (right-side subtitle), Brand logo left, no back button | Sets route `'dashboard'`, returns `true` |
| `settings` | Sidebar/MobileNav `Settings`; Dashboard `Model & privacy` (when `aiReady`); DiagnosisConfig `Open Privacy settings` | `'settings'` | `false` | `false` | `null` | Title: `'Settings'` (right-side subtitle), Brand logo left, no back button | Sets route `'dashboard'`, returns `true` |

> **Pipeline Reset Behaviour (`App.tsx` `onNavigate`)**: Clicking `'new-analysis'` in `Sidebar` or `MobileNav` calls `handleStartNewAnalysis()` → `startAnalysisFlow()`, which clears `rawLog`, resets `sourceName` to `'pasted-log.txt'`, clears `userQuestion`, `findings`, `redactionResult`, `savedRedactions`, `preprocessing`, `activeResult`, `activeSavedId`, `activeCreatedAt`, `liveTraceSteps`, resets `selectedMode` to `settings.defaultInferenceMode`, resets `selectedCloudModel` to `settings.preferredCloudModel || DEFAULT_REMOTE_AI_CONFIG.cloudModelName`, resets `explicitCloudConsent` to `false`, and navigates to `'new-analysis'`.
>
> **Fallback Empty-Pipeline Guards (`App.tsx`)**:
> - `route === 'redaction-review' && !redactionResult` → renders `"No scanned log is currently active."` + `"Start a new analysis"` button.
> - `route === 'diagnosis-config' && !redactionResult` → renders `"No scanned log is currently active."` + `"Start a new analysis"` button.
> - `route === 'diagnosis-report' && (!activeResult || !redactionResult)` → renders `"This diagnosis report is no longer active."` + `"Start a new analysis"` button.
>
> **Android Native Integration (`MainActivity.kt` + `App.tsx`)**:
> - `OnBackPressedCallback` evaluates `window.__loganHandleAndroidBack ? Boolean(window.__loganHandleAndroidBack()) : false`. Only if it returns non-`"true"` does Android execute default back behavior.
> - Theme `useEffect` in `App.tsx` toggles `.dark` on `document.documentElement` and calls `loganAI.setSystemBarsTheme(shouldBeDark)` which calls `MainActivity.applySystemBarsTheme(isDark)` to update `statusBarColor`, `navigationBarColor`, and `WindowInsetsControllerCompat` appearance.
> - Safe area helpers `.pt-safe`, `.pb-safe`, `.px-safe` in `src/styles/index.css` use `max(env(safe-area-inset-*, 0px), var(--safe-area-inset-*, 0px))`.
> - Route changes trigger `window.scrollTo(0, 0)`.

### 1.3 Shell & Navigation Components
- **`AppShell` (`src/components/layout/AppShell.tsx`)**:
  - Skip link `<a href="#main-content">Skip to main content</a>` (`sr-only focus:not-sr-only`).
  - Persistent desktop `<Sidebar>` (`hidden md:flex md:w-56 sticky top-0 h-screen`).
  - Mobile top bar (`md:hidden sticky top-0 z-30 pt-safe px-safe`):
    - If `onMobileBack` is provided: `<button aria-label="Go back">` (44×44px target) + `mobileTitle || 'logan'`.
    - Otherwise: Brand button (`ShieldCheck` + `logan`) navigating to `'dashboard'`.
    - Right slot: if `pipelineStep` is `1 | 2 | 3`, displays 3-segment progress bar + `{pipelineStep}/3` with `aria-label="Step {pipelineStep} of 3"`; else if `mobileTitle && !onMobileBack`, renders `mobileTitle` muted right label.
  - `<main id="main-content" tabIndex={-1}>`: width `max-w-5xl` when `wide` else `max-w-3xl`; bottom padding reserves `6.75rem + safe-area` when `hideMobileNav` (for sticky mobile action footers) or `6rem + safe-area` when `MobileNav` is visible.
  - Renders `<MobileNav>` when `!hideMobileNav`.
- **`Sidebar` (`src/components/layout/Sidebar.tsx`)**:
  - `<aside aria-label="Primary desktop navigation">` visible `md:flex`.
  - Header: `ShieldCheck` + `logan`.
  - 4 nav items: `Dashboard` (`dashboard`), `New analysis` (`new-analysis`), `History` (`history`), `Settings` (`settings`). Uses `aria-current="page"` when active (`activeSection === item.route` or fallback analysis-flow check).
  - Footer tagline: `"Debug smarter. Leak less."`.
- **`MobileNav` (`src/components/layout/MobileNav.tsx`)**:
  - `<nav aria-label="Mobile bottom navigation">` fixed bottom (`md:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe px-safe`).
  - 3-column tab grid (`Home`, `History`, `Settings`, `min-h-[48px]`, `aria-current="page"` when active) + right primary CTA button (`Plus` + `New analysis`, `min-h-[44px]`).

---

## 2. Per-Screen Behaviour Inventory

### 2.1 `App.tsx` (Root State & Orchestration)
- **State**: `isReady`, `route`, `settings`, `runtimeStatus`, `firebaseStatus`, `analyses`, `storageStats`, `rawLog`, `sourceName`, `userQuestion`, `scanStages`, `scanComplete`, `preprocessing`, `findings`, `redactionResult`, `savedRedactions`, `selectedMode`, `selectedCloudModel`, `explicitCloudConsent`, `confirmedSource`, `confirmedLocalEngine`, `liveTraceSteps`, `analysisError`, `activeResult`, `activeSavedId`, `activeCreatedAt`, `reportOrigin`, `toast`, `downloadProgress`, `localModelProgress`.
- **Refs**: `abortControllerRef` (`AbortController | null`).
- **Auto-boot logic**:
  - Checks `import.meta.env.VITE_GEMINI_API_KEY`; if present and `settings.geminiApiKey` is blank, auto-saves key & sets `cloudFallbackPermitted: true`.
  - Calls `configureFirebaseRuntime(...)`; if configured and `cloudSyncEnabled`, calls `signInAnonymouslyToFirebase()`.
  - Applies `retentionDays` if `> 0`.
  - Refreshes `RemoteConfig` when `fbApp || status.platform === 'android-capacitor'`.
- **Toasts**: `showToast(tone, message)` — auto-dismisses after `6500ms` for `'warning' | 'error'`, `4000ms` for `'success' | 'info'`.

### 2.2 `OnboardingScreen` (`src/features/onboarding/OnboardingScreen.tsx`)
- **Props & Callbacks**:
  - `runtimeStatus: RuntimeStatus | null`
  - `downloadProgress: number | null`
  - `onDownloadModel?: () => void`
  - `onComplete: () => void`
- **Local State**: None.
- **Derived / Conditional Branches**:
  - `canOptionalDownload`: `runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED && Boolean(onDownloadModel)`.
  - `isDownloading`: `downloadProgress !== null || runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOADING`.
  - Renders optional secondary button `Download model (optional)` (or `Downloading (N%)` / `Downloading...`, disabled when `isDownloading`) ONLY when `canOptionalDownload` is true.
  - Always renders `Get started` primary button (`onComplete` → navigates to `ai-setup` if `!isAiConfigured`, else `dashboard`).
  - Always renders 3 value pillars (Local-first analysis, Automatic sensitive-data detection, Gemini Nano on supported Android devices), `<StatusIndicator status={runtimeStatus} />`, and privacy guarantee footer.
- **Dialogs/Drawers/Toasts**: None directly (App-level `ToastBanner` renders alongside it).
- **Platform / Enum Reactions**: `RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED`, `DOWNLOADING`, plus all statuses inside `StatusIndicator`.

### 2.3 `DashboardScreen` (`src/features/dashboard/DashboardScreen.tsx`)
- **Props & Callbacks**:
  - `runtimeStatus: RuntimeStatus | null`
  - `aiReady: boolean`
  - `recentAnalyses: SavedAnalysis[]`
  - `onStartNewAnalysis: () => void`
  - `onOpenAiSetup: () => void`
  - `onOpenHistory: () => void`
  - `onOpenSettings: () => void`
  - `onSelectAnalysis: (analysis: SavedAnalysis) => void`
- **Local State**: None (computes time-of-day greeting via `getContextualGreeting()`: `Good morning.` / `Good afternoon.` / `Good evening.`).
- **Conditional Render Branches**:
  - Hero actions: `Investigate logs` (always), `Set up AI runtime` (only when `!aiReady`), `View history` (always).
  - Status card (`<section aria-label="Local AI runtime status">`): `<StatusIndicator status={runtimeStatus} />` + action button: when `aiReady`, `variant="secondary"`, label `"Model & privacy"`, `onClick={onOpenSettings}`; when `!aiReady`, `variant="primary"`, label `"Set up AI"`, `onClick={onOpenAiSetup}`.
  - Recent analyses (`<section aria-labelledby="recent-analyses-heading">`):
    - Header `View all` button shown only when `recentAnalyses.length > 0`.
    - When `recentAnalyses.length === 0`: `<EmptyState title="No saved analyses yet" actionLabel="Analyze logs" onAction={onStartNewAnalysis} />`.
    - Otherwise: renders `recentAnalyses.slice(0, 5)` list buttons showing `title`, `formatRelativeOrDate(createdAt)`, `<SeverityBadge severity={item.severity} />`, `item.category`, `formatInferenceSource(item.inferenceSource, item.localEngine, item.modelName)`.
- **ARIA**: `aria-label="Local AI runtime status"`, `aria-labelledby="recent-analyses-heading"`.

### 2.4 `LogInputScreen` (`src/features/log-input/LogInputScreen.tsx`)
- **Props & Callbacks**:
  - `rawLog: string`
  - `userQuestion: string`
  - `sourceName?: string`
  - `onChangeRawLog: (value: string) => void`
  - `onChangeQuestion: (value: string) => void`
  - `onChangeSourceName?: (value: string) => void`
  - `onScan: () => void`
- **Local State & Refs**:
  - `fileInputRef`, `textareaRef`
  - `fileError: string | null`
  - `encodingWarning: string | null`
  - `clipboardHint: string | null`
  - `importedFilename: string | null`
  - `showSamples: boolean`
- **Conditional Render Branches & Validation**:
  - `displayFilename` shown in toolbar when `importedFilename` or `sourceName !== 'pasted-log.txt'`.
  - Live `lineCount` and `charCount` counters.
  - Toolbar buttons: `Paste` (reads `navigator.clipboard.readText()`, handles empty/denied/unsupported gracefully and focuses textarea), `Import file` (triggers hidden `<input type="file" accept=".log,.txt,.json,.jsonl,.ndjson,text/plain,application/json">`), `Clear` (shown only when `trimmedLength > 0`, resets log, filename, `sourceName='pasted-log.txt'`, and alerts).
  - File validation: rejects unsupported extensions/MIME types (`Only .log, .txt, .json, and .jsonl text files are supported.`), rejects `> 2 MB` (`File exceeds the 2 MB local editor limit...`), warns if `\uFFFD` replacement character found (`encodingWarning`).
  - Inline status/error lines: `fileError` (`role="alert"`), `encodingWarning` (`role="status"`), `clipboardHint` (`role="status"`).
  - Optional `Diagnostic question` input (`#diagnostic-question-input`, `enterKeyHint="done"`).
  - Primary CTA `Scan for sensitive data`: disabled when `trimmedLength === 0`. Rendered in desktop inline footer (`hidden md:flex`) AND mobile fixed sticky bottom bar (`md:hidden fixed bottom-0`, safe-area padded), both with privacy statement `"Your log is scanned locally before AI analysis."`.
- **Dialogs/Drawers**: `<Drawer open={showSamples} title="Synthetic sample logs">` listing all 8 `SAMPLE_LOG_FIXTURES` (label, runtime, description); selecting sets `rawLog`, `importedFilename`, `sourceName`, clears errors, closes drawer.
- **ARIA**: `<label htmlFor="log-editor-textarea" className="sr-only">Application logs or stack trace</label>`, hidden file input `aria-hidden="true" tabIndex={-1}`, `role="alert"` / `role="status"` on messages.

### 2.5 `SecurityScanScreen` (`src/features/security-scan/SecurityScanScreen.tsx`)
- **Props & Callbacks**:
  - `stages: ScanStageState[]` (`id: 'reading' | 'structure' | 'secrets' | 'sanitizing'`, `label`, `status: 'pending' | 'active' | 'done'`)
  - `isComplete: boolean`
  - `metadata: LogPreprocessingMetadata | null`
  - `findings: SecretFinding[]`
  - `onBackToLog: () => void`
  - `onProceedToReview: () => void`
- **Local State**: None (`categoryBreakdown` computed via `useMemo` grouping `findings` by `SecretCategory`).
- **Conditional Render Branches**:
  - Title switches: `isComplete ? 'Local security scan complete' : 'Scanning log locally'`.
  - Stage rows (`aria-live="polite"`): `'done'` (green check), `'active'` (spinning loader), `'pending'` (`Queued` text).
  - Completion card rendered when `isComplete && metadata`:
    - `findings.length > 0`: warning icon + `"{N} potential exposure(s) detected"` + category breakdown list (`category` + `"{count} potential exposure(s)"`).
    - `findings.length === 0`: green check + `"No built-in secret patterns matched"`.
    - Metadata summary: `lineCount` lines · `errorLineCount` error lines · `primaryCategory`.
    - Disclaimer about automated pattern scanning limitations.
    - Actions: `Back to log` (secondary) and `Review redactions` (primary).

### 2.6 `RedactionReviewScreen` (`src/features/redaction/RedactionReviewScreen.tsx`)
- **Props & Callbacks**:
  - `redactionResult: RedactionResult`
  - `onUpdateFinding: (findingId: string, patch: Partial<SecretFinding>) => void`
  - `onAddManualRedaction: (targetValue: string) => number`
  - `onBackToLog: () => void`
  - `onContinueToDiagnosis: () => void`
- **Local State**:
  - `mobileTab: 'preview' | 'findings'` (initial `'findings'` if `findings.length > 0`, else `'preview'`)
  - `revealedIds: Set<string>`
  - `editingId: string | null`
  - `draftPlaceholder: string`
  - `manualText: string`
  - `manualFeedback: string | null`
- **Conditional Render Branches & Controls**:
  - Subtitle summarizes findings count, `activeRedactionCount`, optional `restoredCount`, optional `falsePositiveCount`, or `"0 potential exposures detected by built-in rules."`.
  - `<Alert tone={findings.length > 0 ? 'warning' : 'info'}>` explaining local placeholder replacement and automatic cloud re-masking unless marked `Not a secret`.
  - Responsive layout:
    - `< lg`: `<Tabs>` switching `Findings & manual mask` (count: `findings.length`) and `Sanitized log` (count: `sanitizedLineCount`).
    - `>= lg`: 12-column grid (`col-span-5` findings + manual mask, `col-span-7 sticky top-6` sanitized log preview).
  - Manual redaction box: `#manual-redaction-input` (`Enter` submits), `Mask text` button disabled when `!manualText.trim()`, `manualFeedback` (`role="status"`).
  - Bulk toggle (`findings.length > 1`): `Restore all locally` when `allActiveRedacted` else `Redact all` (skips false positives).
  - Empty findings card (`findings.length === 0`): guidance to verify preview / use manual mask.
  - Per-finding card:
    - Title (`finding.isManual ? 'Manual Redaction' : finding.category`) + `L{finding.lineNumber}`.
    - Status badge: `isFp` → neutral `False positive`; `finding.isRedacted` → accent `Redacted`; else → warning `Local restore only`.
    - Edit mode (`isEditing`): inline `<Input>` (`Enter` saves, `Escape` cancels) + `Save placeholder` (`aria-label="Save placeholder"`) + `Cancel edit` (`aria-label="Cancel edit"`). Saving sets `{ customPlaceholder: trimmed, isRedacted: true, isFalsePositive: false }`.
    - View mode: shows `Sanitized: {activeReplacement}` (amber if active, strikethrough if restored/FP) and optional `Original: {finding.originalValue}` when `isRevealed`.
    - Per-finding action buttons (hidden while editing):
      1. `Inspect` / `Hide` (toggles `revealedIds`)
      2. `Edit` (enters placeholder edit mode)
      3. `Restore locally` / `Redact` (shown only when `!isFp`; toggles `isRedacted`)
      4. `Not a secret` / `Unmark false positive` (toggles `isFalsePositive`, sets `isRedacted: isFp ? true : false`).
  - Sanitized log preview: `<LogViewer content={sanitizedLog} highlightTokens={activeTokens} maxHeightClass="max-h-[460px]" />` (includes `_CONT]` continuation tokens for multiline PEM keys).
  - Footers: Desktop inline (`hidden md:flex`) + Mobile fixed sticky bar (`md:hidden fixed bottom-0`) with `Back to log` and `Continue to diagnosis`.

### 2.7 `DiagnosisConfigScreen` (`src/features/diagnosis/DiagnosisConfigScreen.tsx`)
- **Props & Callbacks**:
  - `selectedMode: InferenceMode`
  - `explicitCloudConsent: boolean`
  - `cloudFallbackPermitted: boolean`
  - `hasGeminiApiKey: boolean`
  - `preferredCloudModel?: string`
  - `runtimeStatus: RuntimeStatus | null`
  - `cloudSafeLog: string`
  - `sourceName?: string`
  - `activeRedactionCount: number`
  - `restoredCount: number`
  - `falsePositiveCount: number`
  - `downloadProgress?: number | null`
  - `onSelectMode: (mode: InferenceMode) => void`
  - `onSelectCloudModel?: (modelId: string) => void`
  - `onToggleCloudConsent: (accepted: boolean) => void`
  - `onPrepareModel?: () => Promise<void> | void`
  - `onOpenAiSetup: () => void`
  - `onOpenSettings: () => void`
  - `onBackToReview: () => void`
  - `onRunAnalysis: () => void`
- **Local State**: `showOutboundPreview: boolean`, `isPreparing: boolean`.
- **Mode & Platform Logic**:
  - `isLocalOnly = selectedMode === InferenceMode.LOCAL_ONLY`.
  - `isCloudMode = selectedMode === InferenceMode.CLOUD_ONLY || selectedMode === InferenceMode.HYBRID_ALLOWED`.
  - Radio group (`aria-label="Investigation mode"`):
    - Card 1 (`LOCAL_ONLY`): `Private local investigation`, badge dynamically shows `'Gemini Nano · AICore'` / `'Gemini Nano · Chrome'` / `'Gemma 3 1B · On-device'` / `'Offline deterministic'`; subtitle reacts to `nanoAvailable`, `isAndroid`, and `gemmaFallbackReady`.
    - Card 2 (`CLOUD_ONLY` on click; checked when `isCloudMode`, covering both `CLOUD_ONLY` and `HYBRID_ALLOWED`): `Deep cloud investigation`, badge shows `ONLY_IN_CLOUD · ${activeCloudModel}` when `cloudBackendReady` else `'AI setup required'`.
  - **When `isLocalOnly`**:
    - Local runtime readiness box showing model/warmed-up state and `runtimeStatus?.statusMessage`.
    - When `nanoDownloadable || (!nanoAvailable && !gemmaFallbackReady)`:
      - If `nanoDownloadable && onPrepareModel`: `Download & warm up Gemini Nano` button (disabled while `isPreparing || nanoDownloading`, shows `Downloading (N%)` / `Preparing...`).
      - Always in that branch: `AI runtime options` button (`onOpenAiSetup`).
  - **When `isCloudMode`**:
    - If `!cloudFallbackPermitted`: warning text + `Open Privacy settings` (`onOpenSettings`) + `AI runtime options` (`onOpenAiSetup`).
    - If `cloudFallbackPermitted`:
      - Cloud investigator model radio group (`aria-label="Cloud investigator model"`) rendering `CLOUD_INVESTIGATOR_MODELS` (`gemini-4-hydrogen`, `gemini-4-carbon`). Switching to Carbon resets `explicitCloudConsent` to `false` if previously checked!
      - Custom model ID banner when `activeCloudModel` is neither Hydrogen nor Carbon, with `Use Hydrogen` reset button.
      - If `!cloudBackendReady`: `<Alert tone="warning" title="Cloud provider not configured">` + `Open AI Setup` button.
      - If `restoredCount > 0`: `<Alert tone="info">` noting locally inspected secrets are auto re-masked.
      - If `falsePositiveCount > 0`: `<Alert tone="warning">` noting false positives remain unmasked.
      - Collapsible outbound preview (`aria-expanded={showOutboundPreview}`): `Inspect sanitized evidence summary to be sent` showing `buildInitialCloudTriageBundle(buildEvidenceWorkspace(...))`.
      - Explicit consent checkbox: `"I have reviewed the redactions and confirm sending only the approved sanitized evidence to {activeCloudModel} for this cloud investigation."`
  - **Primary CTA Disabled Rule**: `primaryDisabled = isCloudMode && (!cloudFallbackPermitted || !explicitCloudConsent || !cloudBackendReady)`.
  - **Primary CTA Labels**:
    - Desktop: local + LLM ready → `'Investigate privately on device'`; local deterministic → `'Run offline deterministic triage'`; cloud Carbon → `'Start deep Carbon investigation'`; cloud standard → `'Start cloud investigation'`.
    - Mobile: `'Investigate locally'` / `'Run offline triage'` / `'Start Carbon investigation'` / `'Start cloud investigation'`.
  - Footers: Desktop inline + Mobile sticky bottom bar with `Back to review` / `Back` and primary CTA.

### 2.8 `AnalysisProgressScreen` (`src/features/diagnosis/AnalysisProgressScreen.tsx`)
- **Props & Callbacks**:
  - `mode: InferenceMode`
  - `activeCloudModel?: string`
  - `confirmedSource: InferenceSource | null`
  - `confirmedLocalEngine?: LocalAiEngine`
  - `liveTraceSteps?: InvestigationTraceStep[]`
  - `error: { code: AIErrorCode; message: string } | null`
  - `onCancel: () => void`
  - `onFallbackLocal: () => void`
  - `onRetry: () => void`
- **Local State**: `elapsedMs: number` (150ms interval timer, resets/stops on `error`).
- **Conditional Render Branches**:
  - When `error !== null`: renders `<ErrorState code={error.code} message={error.message} onRetry={onRetry} onFallbackLocal={onFallbackLocal} onBack={onCancel} />`.
  - When running (`aria-live="polite"`):
    - Icon: `Cpu` when `LOCAL_ONLY`, `Cloud` otherwise.
    - Title: `Investigating on your device` (local) vs `Investigating sanitized evidence` (cloud).
    - Cloud model badge (`!isLocal && activeCloudModel`, accent tone if Carbon).
    - Subtitle tailored to local vs Carbon vs standard cloud.
    - Elapsed seconds counter `(elapsedMs / 1000).toFixed(1)s`.
    - Live trace steps `<ol>` when `liveTraceSteps.length > 0`.
    - Spinner footer: `'Validating evidence & synthesizing findings...'` (if steps present) else `'Awaiting investigator step...'`.
    - `<InferenceSourceBadge>` rendered ONLY when `confirmedSource` is non-null (never displays requested mode as confirmed source).
    - `Cancel investigation` button (`onCancel`).

### 2.9 `DiagnosisReportScreen` (`src/features/diagnosis/DiagnosisReportScreen.tsx`, 1525 lines)
- **Props & Callbacks**:
  - `result: AnalysisResult`
  - `sanitizedLog: string`
  - `sourceName?: string`
  - `userQuestion?: string`
  - `secretFindings?: SecretFinding[]`
  - `customPatterns?: CustomRedactionPattern[]`
  - `savedRedactions?: RedactionRecord[]`
  - `createdAt?: string`
  - `isSaved: boolean`
  - `onBack?: () => void`
  - `onSave: () => void`
  - `onAnalyzeAnother: () => void`
  - `onCopyDiagnosis: () => void`
  - `onExportJson: () => void`
  - `onExportMarkdown: () => void`
  - `onDelete?: () => void`
  - `onNotify?: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void`
- **Local State**:
  - `actionsDrawerOpen: boolean`
  - `confirmDeleteOpen: boolean`
  - `traceExpanded: boolean`
  - `verificationExpanded: boolean`
  - `categoryFilter: EvidenceCategory | 'all'`
  - `collapsedEvidenceIds: Set<string>`
  - `highlightedEvidenceId: string | null`
  - `selectedEvidenceIds: Set<string>`
  - `shareModalMode: null | { kind: 'result' } | { kind: 'fix_prompt' } | { kind: 'evidence'; targetIds?: string[] }`
  - `evidenceFormat: EvidenceExportFormat` (`'txt' | 'md'`)
  - `includeFixPromptExcerpts: boolean`
- **Sections & Conditional Branches (in order)**:
  1. **Sample Banner**: shown when `result.isSampleData === true` (`<Alert tone="warning" title="Sample diagnostic report">`).
  2. **Header**:
     - Desktop back button (`hidden md:inline-flex`, only when `onBack`), `"Investigation result"` label + `<time>` (`formatRelativeOrDate`).
     - Header actions: `AI fix prompt` (secondary), `Share result` (primary), More actions icon button (`aria-label="More report actions"` → opens `actionsDrawerOpen`).
     - Metadata badges row: `<SeverityBadge>`, `<VerificationStatusPill>` (`passed` → `Evidence checks passed`; `partial` → `Partially validated`; `failed` → `Verification failed`), `<InferenceSourceBadge>`, model name `<Badge mono>`, optional `<ConfidenceBars>` (only if `investigation.aiConfidence`, with tooltip `"Confidence is an AI estimate, not mathematical proof"`).
     - Title (`<h1>`) + Summary paragraph.
     - Desktop secondary action bar (`hidden md:flex`): `Save investigation` / `Saved locally` (disabled when `isSaved`), `Investigate another log`, `Copy Markdown`, optional `Delete` (only when `onDelete`, opens `confirmDeleteOpen`).
  3. **Alert Banners**:
     - Insufficient evidence (`investigation.status === 'insufficient_evidence' || diagnosis.undeterminedRootCause`): `<Alert tone="warning" title="Insufficient log evidence for a definitive cause">`.
     - Failed verification (`investigation.verification.status === 'failed'`): `<Alert tone="error" title="One or more citation or factual checks failed">`.
  4. **Observed Facts (`#observed-facts-heading`)**:
     - Empty copy if 0 items.
     - Per fact: optional title, badge (`Unverified citation` danger if `verificationStatus === 'invalid_citation' || 'unverified'`, else `Evidence validated` accent), clickable citation chips (`jumpToEvidence(evId)` resets filter, uncollapses target card, scrolls smoothly, highlights for 2.8s; rejected/missing citations render non-clickable red `{evId} (unverified)` span), fact text, optional red `verificationNote` when `hasIssue`.
  5. **Root-Cause Hypotheses (`#hypotheses-heading`)**:
     - Subtitle: `"Plausible explanations to test — never proven root causes"`.
     - Empty copy if 0 items.
     - Per hypothesis: title (or `'Candidate hypothesis'`), badge (`Unverified hypothesis` danger if `unverified` / `invalid_citation` / 0 supporting citations, else `AI hypothesis` warning), `<ConfidenceBars>`, explanation text, `Supporting:` citation chips, optional `Contradicting:` amber citation chips, optional `To confirm or rule out:` box (`hyp.verificationNote`).
  6. **Supporting Evidence (`#evidence-heading`)**:
     - Header with count badge, `Expand all` / `Collapse all` button (when `evidence.length > 1`), `Share evidence` / `Share evidence (N)` button (disabled when `evidence.length === 0`).
     - Category filter strip (`role="group" aria-label="Filter evidence by category"`) shown when `availableCategories.length > 1`: `All (N)` + one chip per present `EvidenceCategory` (`aria-pressed`).
     - Per evidence card (`id="evidence-card-{ev.id}"`):
       - Checkbox (`aria-label="Select evidence {ev.id} for sharing"`), `ev.id`, sanitized basename `cleanName`, line range badge (`L{start}` or `L{start}–L{end}`), category badge, verification badge (`Validated` accent / `Invalid range` danger / `Pending` warning).
       - Per-card `Share` button (`aria-label="Share excerpt {ev.id}"`), collapse toggle (`aria-expanded`, `aria-label="Expand/Collapse {ev.id}"`).
       - Body when expanded: optional red `verificationMessage` (if `invalid`), optional `normalizationNote`, `<LogViewer content={ev.excerpt} startLineNumber={ev.lineStart} maxHeightClass="max-h-[260px]" wrapLines />`.
  7. **Recommended Actions (`#actions-heading`)**:
     - Empty copy if 0 items.
     - Numbered `<ol>`: index badge, title (or `Debugging step N`), priority badge (`immediate` danger, `high` warning, `medium`/`low` neutral), text, optional citation chips.
  8. **AI Code Agent Remediation Prompt Card (`#ai-fix-prompt-heading`)**:
     - Title `Fix with an AI code agent` + `Sanitized` badge, description, `Copy AI fix prompt` (quick copy via `copyPreparedShareToClipboard`, falls back to opening preview modal if clipboard fails) and `Preview & share` button.
  9. **Missing Context & Caveats + Redaction & Privacy Summary** (2-col grid on `lg`):
     - Left (`#missing-context-heading`): empty text OR list with `omittedMaterialNote` (amber), `missingContext`, `caveats` (muted).
     - Right (`#security-findings-heading`): 0-findings check OR `{totalRedacted} of {totalDetected} potential exposure(s) masked locally` + per-category `{redactedCount}/{count} redacted` list.
  10. **Expandable Investigation Activity (Trace) & Verification Details**:
      - Trace accordion (`aria-expanded={traceExpanded}`): step count badge, `<ol>` with `#stepNumber`, `shortReason`, `action`, and returned evidence citation chips.
      - Verification details accordion (`aria-expanded={verificationExpanded}`): `<VerificationStatusPill>`, explanatory note (*"Passing checks validate the evidence—not that an AI hypothesis is mathematically proven."*), list of `VerificationCheck` items (`CheckStatusIcon` for `passed`/`warning`/`failed`/`not_applicable`, label, status, message, optional `affectedClaimIds`), 5-field inference metadata `<dl>` (Provider, Actual source, Mode, Elapsed, Model / Runtime), optional SDK token usage line (`total`, `prompt`, `output`, optional `thinking`).
  11. **Mobile Sticky Bottom Action Bar (`md:hidden fixed bottom-0`)**: `Save` / `Saved` (primary if unsaved, secondary & disabled if saved), `AI fix`, `Share`.
- **Modals / Drawers**:
  - `<SharePreviewModal>` (handles `result`, `evidence`, `fix_prompt`; silently closes on `'cancelled'` without false toast).
  - `<Drawer open={actionsDrawerOpen} title="Report & export actions">` with 8 actions: Share AI code agent fix prompt, Share investigation result, Share supporting evidence, Copy report (Markdown), Export full sanitized report (.md), Export structured JSON (.json), Investigate another log, and conditional `Delete saved investigation` (when `onDelete`).
  - `<ConfirmDialog open={confirmDeleteOpen} title="Delete saved investigation?" destructive>`.

### 2.10 `SharePreviewModal` (`src/components/share/SharePreviewModal.tsx`)
- **Props & Callbacks**:
  - `open: boolean`
  - `preview: SharePreviewPayload | null`
  - `evidenceFormat?: EvidenceExportFormat` (default `'txt'`)
  - `onChangeEvidenceFormat?: (format: EvidenceExportFormat) => void`
  - `includeFixPromptExcerpts?: boolean` (default `true`)
  - `onChangeIncludeFixPromptExcerpts?: (include: boolean) => void`
  - `onConfirmShare: () => Promise<void> | void`
  - `onDownload: () => void`
  - `onCopy: () => Promise<void> | void`
  - `onClose: () => void`
- **Local State**: `isSharing: boolean`, `copiedJustNow: boolean` (2000ms reset timer).
- **Conditional Render Branches**:
  - Returns `null` if `!preview`.
  - Renders inside `<Drawer>` with title/summary tailored to `kind`: `'evidence'`, `'fix_prompt'`, `'result'`.
  - Metadata card: filename mono badge, `Evidence entries` (`included of total`), `Secret redaction` (`totalRedactions` masked or `0 exposures detected`), conditional amber warning when `additionalShareRedactions > 0`, conditional omitted/truncated note when `omittedEvidenceCount > 0 || wasTruncated`, privacy shield note.
  - If `isFixPrompt && onChangeIncludeFixPromptExcerpts`: toggle group (`aria-label="Prompt evidence inclusion"`) `With sanitized excerpts` / `Diagnosis only`.
  - If `isEvidence && onChangeEvidenceFormat`: format group (`aria-label="Evidence file format"`) `.txt` / `.md`.
  - Exact outbound `<pre>` preview with character count (`preview.content.length.toLocaleString() chars`).
  - Action buttons:
    - For `fix_prompt`: Primary `Copy prompt for AI code agent` (`Fix prompt copied to clipboard` when copied), secondary grid `Share prompt` (disabled when `isSharing || empty`) + `Download (.md)`.
    - For `result` / `evidence`: Primary `Share investigation result` / `Share sanitized evidence` (`Opening share sheet...`, disabled when `isSharing || empty`), secondary grid `Download (.md / .{evidenceFormat})` + `Copy text` (`Copied`).
- **Platform Handling (in `shareService.ts`)**: `Capacitor.isNativePlatform()` writes temp file via `loganAI.writeTempShareFile` for `'evidence'` and calls `Share.share`, or text `Share.share` for `'result'` / `'fix_prompt'`. Browser tries `navigator.share` (with `navigator.canShare({ files })` for evidence) and falls back to `triggerFileDownload`.

### 2.11 `HistoryScreen` (`src/features/history/HistoryScreen.tsx`)
- **Props & Callbacks**:
  - `analyses: SavedAnalysis[]`
  - `onSelectAnalysis: (analysis: SavedAnalysis) => void`
  - `onDeleteAnalysis: (id: string) => void`
  - `onStartNewAnalysis: () => void`
- **Local State**:
  - `search: string`
  - `severityFilter: SeverityLevel | 'all'`
  - `categoryFilter: ErrorCategory | 'all'`
  - `sortOrder: 'newest' | 'oldest'`
  - `pendingDeleteId: string | null`
- **Conditional Render Branches**:
  - Sort toggle (`Newest first` / `Oldest first`) and filter controls rendered only when `analyses.length > 0`.
  - Search `<Input id="history-search" type="search">` with clear `X` button (`aria-label="Clear search"`) when `search` non-empty.
  - Category `<Select id="history-category-filter">` (`All categories` + all `ErrorCategory` values).
  - Severity chip strip (`role="group" aria-label="Filter by severity"`, `aria-pressed`): `All`, `Critical`, `High`, `Medium`, `Low`, `Info`.
  - Body branches:
    1. `analyses.length === 0`: `<EmptyState title="No analyses saved" actionLabel="Analyze logs" onAction={onStartNewAnalysis} />`.
    2. `filtered.length === 0`: `<EmptyState title="No matching analyses" actionLabel="Reset filters" />` (resets search, severity, category).
    3. Populated list: each row has clickable summary button (`title`, timestamp, `<SeverityBadge>`, `category`, `formatInferenceSource`) + delete icon button (`aria-label="Delete analysis {item.title}"`).
- **Dialogs**: `<ConfirmDialog open={Boolean(pendingDeleteId)} title="Delete analysis?" destructive />`.

### 2.12 `AiSetupScreen` (`src/features/ai-setup/AiSetupScreen.tsx`, 1163 lines)
- **Props & Callbacks**:
  - `settings: AppSettings`
  - `runtimeStatus: RuntimeStatus | null`
  - `firebaseStatus: FirebaseEcosystemStatus`
  - `downloadProgress: number | null`
  - `localModelProgress: LocalModelDownloadProgress | null`
  - `onRefreshRuntime: () => Promise<void> | void`
  - `onConnectFirebaseWeb: (payload: { firebaseWebConfigJson: string; appCheckSiteKey: string; appCheckDebugToken: string }) => Promise<void>`
  - `onDownloadModel: () => Promise<void> | void`
  - `onDownloadLocalModel: (hfToken?: string) => Promise<void> | void`
  - `onImportLocalModel: () => Promise<void> | void`
  - `onDeleteLocalModel: () => Promise<void> | void`
  - `onWarmUpModel: () => Promise<void> | void`
  - `onOpenAiCorePlayStore: () => Promise<void> | void`
  - `onOpenExternalUrl: (url: string) => Promise<void> | void`
  - `onUpdateSettings: (next: AppSettings) => Promise<void> | void`
  - `onContinueToAnalysis: () => void`
  - `onBackToDashboard: () => void`
- **Local State**:
  - `isRefreshing`, `isDownloading`, `isDownloadingLocal`, `isImportingLocal`, `isWarmingUp`
  - `hfTokenInput`, `showHfToken`, `gemmaGuideOpen`, `gemmaError`
  - `fbConfigInput`, `siteKeyInput`, `debugTokenInput`, `isConnectingFirebase`, `fbError`, `fbSuccess`
  - `apiKeyInput`, `showKey`, `isVerifyingKey`, `keyError`, `keySuccess`
  - `judgeGuideOpen`
- **Sections, Platform Branches & Conditional States**:
  1. **Header**: Eyebrow `AI Runtime Connected` vs `AI Setup Required`; heading `AI runtime configuration` vs `Set up AI before analyzing logs`.
  2. **Collapsible Evaluator Quickstart Guide**: toggle button (`aria-expanded={judgeGuideOpen}`).
  3. **Cloud Investigator Model Selector (`#setup-cloud-tier-heading`)**: radio group (`aria-label="Default cloud investigator model"`) for `CLOUD_INVESTIGATOR_MODELS`, persists to `settings.preferredCloudModel`.
  4. **Option 1 — On-Device Gemini Nano (`#setup-nano-heading`)**:
     - Platform copy: `isAndroid` → Android AICore vs Chrome Built-in AI.
     - Badge from `getNanoBadge(runtimeStatus?.availability)` reacting to all 8 `RuntimeAvailabilityStatus` values.
     - `showAiCoreTroubleshooting` alert (when `isAndroid && !nanoAvailable` and `aiCoreDiagnostic` is `'STUB_OR_UNINITIALIZED' | 'DOWNLOADABLE'` OR `availability === TEMPORARILY_UNAVAILABLE`) with `Update Android AICore on Play Store` button.
     - Progress bar (`aria-live="polite"`) when `nanoDownloading`.
     - Actions: `Download Gemini Nano` (when `nanoDownloadable`, disabled while `nanoDownloading`), `Warm up Gemini Nano` (when `nanoAvailable`, disabled while `isWarmingUp`), `Check device` (disabled while `isRefreshing`).
  5. **Non-AICore Fallback — Google Gemma 3 1B IT (`#setup-gemma-heading`)**:
     - Rendered ONLY when `isAndroid && !nanoAvailable`.
     - Badge: `Gemma 3 ready (GPU/CPU)` vs `License required`.
     - `gemmaError` warning alert with `Open Gemma license page` and `Read full setup steps` (opens `gemmaGuideOpen`).
     - Download progress bar (`downloadedMb / totalMb MB` + `%`) when `localDownloading`.
     - When `!gemmaReady`: license explanation box with buttons `1. Accept Gemma license on Hugging Face`, `2. Get Read token (hf_...)`, `#hf-token-input` with `Show/Hide token` toggle; action buttons `Accept License & Download Gemma 3` / `Download Gemma 3 1B (~530 MB)` (opens guide drawer if token empty) and `Import .task / .litertlm file`.
     - When `gemmaReady`: `Warm up Gemma 3` and `Remove Gemma 3 model` buttons.
  6. **Option 2 — Firebase AI Logic Hybrid & App Check (`#setup-firebase-heading`)**:
     - Badge: `App Check Ready` (`option2AppCheckReady`) / `Configured (App Check needed)` (`firebaseHybridReady`) / `Not configured`.
     - Platform branch:
       - `isAndroid`: read-only status summary (if `firebaseHybridReady`) + instructions for `google-services.json` and `APP_CHECK_DEBUG_TOKEN`.
       - Browser: configured summary bar (if `firebaseStatus.configured`: projectId, App Check mode Debug/reCAPTCHA/Unconfigured, Remote Config model), `#firebase-web-config-input` textarea, `#appcheck-sitekey-input`, `#appcheck-debug-input` (`type="password"`), `Connect Firebase AI Logic` button (disabled while `isConnectingFirebase`), `fbError` (`role="alert"`), `fbSuccess` (`role="status"`).
  7. **Option 3 — Standalone Gemini API Key (`#setup-apikey-heading`)**:
     - `Connected` badge when `hasSavedKey`.
     - `#gemini-api-key-input` with `Show/Hide API key` button, `Verify & Save` button (disabled while `isVerifyingKey`, calls `verifyGeminiApiKey(trimmed, activeCloudModel)`), external link button `aistudio.google.com/apikey`, `keyError` (`role="alert"`), `keySuccess` (`role="status"`).
     - `Remove saved API key` button when `hasSavedKey` (resets `geminiApiKey: ''`, `defaultInferenceMode: LOCAL_ONLY`).
  8. **Footer**: privacy shield note, `Back to dashboard`, `Continue to log analysis` / `Complete AI setup to continue` (disabled when `!aiReady`).
- **Drawers**: `<Drawer open={gemmaGuideOpen} title="Accept Gemma 3 License & Download">` with `gemmaError` alert, Step 1 HF repo button, Step 2 HF token button + `#drawer-hf-token-input` + `Show/Hide token` + `Download Gemma 3 1B (~530 MB)` (disabled when `!hfTokenInput.trim() || localDownloading`), Alternative `Import .task / .litertlm file` button.

### 2.13 `SettingsScreen` (`src/features/settings/SettingsScreen.tsx`, 819 lines)
- **Props & Callbacks**:
  - `settings: AppSettings`
  - `runtimeStatus: RuntimeStatus | null`
  - `firebaseStatus: FirebaseEcosystemStatus`
  - `downloadProgress: number | null`
  - `storageStats: StorageStats | null`
  - `onUpdateSettings: (next: AppSettings) => void`
  - `onRefreshRuntime`, `onRefreshRemoteConfig`, `onSignInAnonymous`, `onSignInGoogle`, `onSignOutFirebase`, `onPullCloudHistory`, `onDownloadModel`, `onWarmUpModel`: `() => Promise<void> | void`
  - `onOpenAiSetup`, `onExportAllData`, `onClearHistory`, `onDeleteAllLocalData`: `() => void`
- **Local State**:
  - `confirmClearOpen`, `confirmWipeOpen`
  - `newPatternLabel`, `newPatternRegex`, `patternError`
  - `isRefreshingRuntime`, `isRefreshingRemote`, `isDownloadingModel`, `isWarmingUpModel`, `isSyncingCloud`, `isAuthBusy`
- **Sections & Controls**:
  1. **General (`#settings-general`)**:
     - Theme `<SegmentedControl>` (`ariaLabel="Theme preference"`): `System`, `Dark`, `Light`.
     - About logan + `v1.1.0`.
  2. **AI and model (`#settings-ai`)**:
     - Gemini Nano availability badge (`formatNanoAvailability`), `statusMessage`, optional active engine/model/version line.
     - Action row: `AI runtime options` (primary), `Retry model initialization` (disabled while `isRefreshingRuntime`), `Download model` (disabled when `!canDownloadModel || isDownloadingModel`), `Warm up model` (disabled when `!canWarmUp || isWarmingUpModel`).
     - Default cloud investigator model: free-text `<Input id="preferred-cloud-model-input">` + conditional `Reset` button (when non-empty and not Hydrogen) + 2 preset cards (`CLOUD_INVESTIGATOR_MODELS`).
     - Firebase Remote Config status (`activeCloudModel`, `temperature`, `source`) + `Fetch Remote Config` button (disabled while `isRefreshingRemote`).
     - Optional Firebase Sync Session (rendered ONLY when `firebaseStatus.configured`): shows anonymous UID / email / not signed in; buttons `Anonymous Auth` (when `!authUser`), `Google Sign-In` (when `platform !== 'android-capacitor'` AND `(!authUser || authUser.isAnonymous)`), `Sign out` (when `authUser`), all disabled while `isAuthBusy`.
  3. **Privacy (`#settings-privacy`)**:
     - Default inference mode `<SegmentedControl>` (`ariaLabel="Default inference mode"`): `Local only`, `Deep cloud`, plus conditional `Hybrid` option only if `settings.defaultInferenceMode === InferenceMode.HYBRID_ALLOWED`.
     - Checkbox (`aria-label="Allow cloud fallback permission"`): `Deep cloud investigation permission`.
     - Checkbox (`aria-label="Store original unredacted log locally"`): `Store original unredacted log locally when saving`.
     - Checkbox (`aria-label="Sync sanitized reports to Cloud Firestore"`): `Optional sanitized report sync (Cloud Firestore)` + conditional `Pull sanitized reports from Firestore` button (when `firebaseStatus.configured && settings.cloudSyncEnabled`, disabled while `isSyncingCloud`).
     - Custom local redaction patterns: existing pattern list with per-pattern remove button (`aria-label="Remove pattern {pat.label}"`), inputs `Custom pattern label` + `Custom pattern regex` (`Enter` adds, validates non-empty & valid `new RegExp(pattern)`), `Add` button, `patternError` (`role="alert"`).
     - Privacy boundary summary: `"What stays local vs. what may leave this device"`.
  4. **Storage (`#settings-storage`)**:
     - 4-cell stats grid: `Local database` (`engine`), `Saved reports` (`analysisCount`), `Redaction records` (`redactionCount`), `Storage usage` (`(estimatedBytes / 1024).toFixed(1) KB`).
     - Retention `<Select id="retention-select">`: `7 days`, `30 days`, `90 days`, `Keep indefinitely` (`0`).
     - Storage actions: `Export data` (disabled when `!hasSavedAnalyses`), `Clear analysis history` (disabled when `!hasSavedAnalyses`, opens `confirmClearOpen`), `Delete all local data` (danger, opens `confirmWipeOpen`).
- **Dialogs**:
  - `<ConfirmDialog open={confirmClearOpen} title="Clear analysis history?" confirmLabel="Clear history" destructive />`
  - `<ConfirmDialog open={confirmWipeOpen} title="Delete all local data?" confirmLabel="Delete everything" destructive />`

---

## 3. Enum / Union Values Reacted To by the UI

| Type | Values & Where UI Reacts |
| :--- | :--- |
| **`RuntimeAvailabilityStatus`** (8) | `AVAILABLE`, `DOWNLOAD_REQUIRED`, `DOWNLOADING`, `FALLBACK_MODEL_READY`, `FALLBACK_MODEL_DOWNLOADING`, `UNSUPPORTED_DEVICE`, `TEMPORARILY_UNAVAILABLE`, `DETERMINISTIC_ONLY` — handled in `StatusIndicator.describeLocalRuntime`, `OnboardingScreen`, `DiagnosisConfigScreen`, `AiSetupScreen.getNanoBadge`, `SettingsScreen.formatNanoAvailability`, `isAiConfigured`. |
| **`AiCoreDiagnostic`** (6) | `'READY'`, `'DOWNLOADABLE'`, `'DOWNLOADING'`, `'STUB_OR_UNINITIALIZED'`, `'BOOTLOADER_OR_ATTESTATION'`, `'UNSUPPORTED_SOC'` — `AiSetupScreen` checks `'STUB_OR_UNINITIALIZED'` and `'DOWNLOADABLE'` for `showAiCoreTroubleshooting`. |
| **`AIErrorCode`** (11) | `'MODEL_UNAVAILABLE'`, `'MODEL_DOWNLOADING'`, `'MODEL_BUSY'`, `'QUOTA_EXCEEDED'`, `'REQUEST_TIMEOUT'`, `'OFFLINE_STATE'`, `'INVALID_RESPONSE'`, `'NATIVE_PLUGIN_UNAVAILABLE'`, `'CLOUD_CONSENT_REQUIRED'`, `'APP_CHECK_REJECTED'`, `'ABORTED'` — `'ABORTED'` returns to `diagnosis-config` in `App.tsx`; the other 10 map to specific title/hint copy in `ErrorState.getErrorGuidance`. |
| **`InferenceMode`** (3) | `LOCAL_ONLY`, `HYBRID_ALLOWED`, `CLOUD_ONLY` — `DiagnosisConfigScreen` (`LOCAL_ONLY` vs cloud modes), `AnalysisProgressScreen`, `SettingsScreen` (default mode segmented control includes `HYBRID_ALLOWED` conditionally if active), `AiSetupScreen` (sets `HYBRID_ALLOWED` on API key verify when Nano unavailable). |
| **`InferenceSource`** (3) | `ON_DEVICE`, `IN_CLOUD`, `LOCAL_RULES` — `SeverityLabel.formatInferenceSource` & `InferenceSourceBadge`, `AnalysisProgressScreen`, `DiagnosisReportScreen`, `DashboardScreen`, `HistoryScreen`, `exportService.ts`. |
| **`LocalAiEngine`** (4) | `'AICORE_GEMINI_NANO'`, `'CHROME_GEMINI_NANO'`, `'MEDIAPIPE_GEMMA'`, `'DETERMINISTIC_RULES'` — `formatInferenceSource` (must never conflate `MEDIAPIPE_GEMMA` with Gemini Nano), `SettingsScreen` engine metadata line, `shareService.ts`. |
| **`SecretCategory`** (13) | `BEARER_TOKEN`, `JWT`, `API_KEY`, `PASSWORD`, `AWS_CREDENTIAL`, `CLOUD_KEY`, `DATABASE_URL`, `CONNECTION_STRING`, `PRIVATE_KEY`, `EMAIL`, `PRIVATE_IP`, `INTERNAL_URL`, `CUSTOM_PATTERN` — rendered in `SecurityScanScreen`, `RedactionReviewScreen` (or `'Manual Redaction'` if `isManual`), `DiagnosisReportScreen` security summary. |
| **`EvidenceCategory`** (7) | `'error'`, `'exception'`, `'warning'`, `'event'`, `'stacktrace'`, `'correlation'`, `'other'` — category filter chips and per-card badges in `DiagnosisReportScreen`. |
| **Claim `verificationStatus`** (4) | `'verified_evidence'`, `'hypothesis_supported'`, `'unverified'`, `'invalid_citation'` — `DiagnosisReportScreen` badges (`Evidence validated` vs `Unverified citation` on observed facts; `AI hypothesis` vs `Unverified hypothesis` on hypotheses) and red `verificationNote` display. |
| **Evidence `verificationStatus`** (3) | `'pending'`, `'valid'`, `'invalid'` — `DiagnosisReportScreen` evidence card badges (`Validated`, `Invalid range`, `Pending`) & rejected citation chips. |
| **VerificationReport / Check status** | Report: `'passed' | 'partial' | 'failed'` (`VerificationStatusPill` + failed alert). Check: `'passed' | 'failed' | 'warning' | 'not_applicable'` (`CheckStatusIcon`). |
| **`InvestigationStatus`** (4) | `'complete'`, `'partial'`, `'insufficient_evidence'`, `'failed'` — `insufficient_evidence` triggers warning alert in `DiagnosisReportScreen`. |
| **`SeverityLevel` / `StepPriority`** | Severity: `critical`, `high`, `medium`, `low`, `info` (+ `'unknown'` fallback). Priority: `immediate` (danger), `high` (warning), `medium`/`low` (neutral). |
| **Platform branches** | `runtimeStatus?.platform === 'android-capacitor'` vs `'browser-preview'` (`StatusIndicator`, `DiagnosisConfigScreen`, `AiSetupScreen`, `SettingsScreen`, `App.tsx`); `Capacitor.isNativePlatform()` (`shareService.ts`). |

---

## 4. Shared Component Inventory

### 4.1 `src/components/ui/*`
| Component | Props / Variants | Key Accessibility & Behaviour | Used In |
| :--- | :--- | :--- | :--- |
| `Button` | `variant`: `'primary' \| 'secondary' \| 'ghost' \| 'danger'`; `size`: `'sm' \| 'md' \| 'lg'`; `fullWidth`; ref-forwarded `<button>` | Default `type="button"`, `44–48px` mobile min-height, `focus-visible` ring, `active:translate-y` | All screens, `ConfirmDialog`, `EmptyState`, `ErrorState`, `SharePreviewModal` |
| `Badge` | `tone`: `'neutral' \| 'accent' \| 'warning' \| 'danger'`; `mono?: boolean` | Inline non-wrapping pill | `RedactionReviewScreen`, `DiagnosisConfigScreen`, `AnalysisProgressScreen`, `DiagnosisReportScreen`, `AiSetupScreen`, `SettingsScreen`, `SharePreviewModal` |
| `SeverityLabel` (`SeverityText`, `SeverityBadge`, `InferenceSourceBadge`, `formatInferenceSource`, `formatRelativeOrDate`) | `severity: SeverityLevel`; `source: InferenceSource`, `localEngine?`, `modelName?` | Icon + label + color (never color alone); `formatInferenceSource` tested by unit suite | `DashboardScreen`, `HistoryScreen`, `AnalysisProgressScreen`, `DiagnosisReportScreen`, `exportService.ts`, `capacitorBridge.test.ts` |
| `StatusIndicator` (`StatusIndicator`, `describeLocalRuntime`) | `status: RuntimeStatus \| null` | Maps all 8 `RuntimeAvailabilityStatus` values; dot + icon + label + detail; `describeLocalRuntime` tested by unit suite | `OnboardingScreen`, `DashboardScreen`, `capacitorBridge.test.ts` |
| `SegmentedControl<T>` | `options`, `value`, `onChange`, `ariaLabel`, `fullWidthOnMobile` | `role="radiogroup"`, `role="radio"`, roving `tabIndex`, Left/Right/Up/Down/Home/End keyboard nav | `SettingsScreen` (Theme, Default inference mode) |
| `Tabs<T>` | `options` (with optional `count`), `value`, `onChange`, `ariaLabel`, `idPrefix` | `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, Left/Right/Home/End keyboard nav | `RedactionReviewScreen` (mobile `< lg` switcher) |
| `Input` | `leadingIcon?`, `trailingAction?`, `mono?`, ref-forwarded `<input>` | `44px` mobile / `38px` desktop height | `LogInputScreen`, `RedactionReviewScreen`, `HistoryScreen`, `AiSetupScreen`, `SettingsScreen` |
| `Textarea` | `mono?`, `bare?`, ref-forwarded `<textarea>` | `bare` omits border/bg for embedded log editor | `LogInputScreen`, `AiSetupScreen` |
| `Select` | `options?`, `children`, ref-forwarded `<select>` | `44px` mobile / `36px` desktop height | `HistoryScreen`, `SettingsScreen` |
| `LogViewer` | `content`, `startLineNumber=1`, `highlightTokens?: Set<string>`, `maxInitialLines=400`, `maxHeightClass`, `wrapLines=false` | Uses `tokenizeEvidenceLine` (`plain`/`redacted`/`error`/`warn`), sticky line-number gutter (`#log-line-{n}`), chunked pagination (+600 lines) | `RedactionReviewScreen`, `DiagnosisReportScreen` |
| `CodeBlock` | `code`, `label?`, `copyable=false`, `className?` | Copy button (`aria-label="Copy snippet"`) with 1800ms copied feedback | Exported primitive (currently unused by screens; keep API intact) |
| `Tooltip` | `content`, `children` | Hover + focus reveal, `Escape` dismiss, `role="tooltip"` + `aria-describedby` | Exported primitive (currently unused by screens; keep API intact) |
| `Drawer` | `open`, `title`, `onClose`, `children` | Bottom sheet on mobile (`rounded-t-xl max-h-[82dvh]`), centered modal on `sm:`; body scroll lock, focus restoration, `Escape` & backdrop dismiss, `role="dialog" aria-modal="true"` | `LogInputScreen` (Samples), `DiagnosisReportScreen` (Actions), `AiSetupScreen` (Gemma guide), `SharePreviewModal` |
| `ConfirmDialog` | `open`, `title`, `description`, `confirmLabel='Confirm'`, `cancelLabel='Cancel'`, `destructive=false`, `onConfirm`, `onCancel` | Focuses Cancel button on open, restores focus on close, body scroll lock, `Escape` & backdrop dismiss, `role="dialog" aria-modal="true"` | `DiagnosisReportScreen`, `HistoryScreen`, `SettingsScreen` (2 instances) |
| `ui/EmptyState.tsx`, `ui/Toast.tsx` | Barrel re-exports of `feedback/EmptyState` and `feedback/Toast` | Maintain backward-compatible import paths | Compatibility exports |

### 4.2 `src/components/feedback/*` & `src/components/share/*`
| Component | Props / Variants | Key Accessibility & Behaviour | Used In |
| :--- | :--- | :--- | :--- |
| `Alert` | `tone`: `'info' \| 'success' \| 'warning' \| 'error'`; `title?`, `children`, `action?` | `role="alert"` for error/warning, `role="status"` for info/success | `RedactionReviewScreen`, `DiagnosisConfigScreen`, `DiagnosisReportScreen`, `AiSetupScreen` |
| `EmptyState` | `icon`, `title`, `description`, `actionLabel?`, `onAction?` | Dashed container with optional secondary CTA button | `DashboardScreen`, `HistoryScreen` (empty & no-match) |
| `ErrorState` | `code: AIErrorCode`, `message`, `onRetry`, `onFallbackLocal`, `onBack` | `role="alert"`, tailored guidance per error code, 3 action buttons | `AnalysisProgressScreen` |
| `LoadingState` | `title`, `subtitle?` | `role="status" aria-live="polite"`, spinning `Loader2` | `App.tsx` (boot + Suspense fallback) |
| `ToastBanner` | `toast: ToastMessage \| null`, `onDismiss` | `role="status" aria-live="polite"`, fixed above mobile bottom nav + safe area, dismiss button (`aria-label="Dismiss notification"`) | `App.tsx` |
| `SharePreviewModal` | See §2.10 | Wraps `Drawer`; final-scrubbed preview + copy/download/share | `DiagnosisReportScreen` |

---

## 5. Test Suite Inventory (`src/tests/*` — 53 tests, all passing)

| Test File | Tests | What It Protects | Touches UI-Adjacent Code? |
| :--- | :---: | :--- | :--- |
| `capacitorBridge.test.ts` | 10 | Native cloud consent enforcement, `cloudSafeLog` re-masking, strict Gemma 3 vs Gemini Nano separation, native evidence grounding, deterministic fallback on `MODEL_UNAVAILABLE`, abort/cancel, SQLCipher repo hydration, `isAiConfigured`, `parseFirebaseConfigInput`, `LoganAIService` consent | **YES** — directly imports `formatInferenceSource` from `src/components/ui/SeverityLabel.tsx` and `describeLocalRuntime` from `src/components/ui/StatusIndicator.tsx` and asserts exact return strings (`'On-device · Gemma 3'`, `'On-device · Gemini Nano'`, `'Device not supported for Gemini Nano'`, `'Gemma 3 fallback ready'`). **Must preserve these exact strings and exports.** |
| `deterministicAnalyzer.test.ts` | 5 | Deterministic diagnosis schema validity, all 8 `SAMPLE_LOG_FIXTURES` line preservation & findings, schema rejection, `undeterminedRootCause`, `BrowserPlatformAdapter` honesty | Indirectly tests `src/data/sampleLogs.ts` (8 fixtures). |
| `evidenceAndTools.test.ts` | 5 | `sanitizeSourceName`, 1-based line normalization across formats, empty/encoding issues, workspace extraction/comparison/truncation, all 6 `InvestigatorToolRuntime` tools & security guardrails | No UI imports. |
| `investigatorAndVerification.test.ts` | 10 | Model-independent verification engine (provenance, bounds, deltas, stack lines, secret scrubbing), multi-step cloud loop, step cap synthesis, Carbon 10-step budget, strict local mode, repo persistence of `InvestigationResult`, Remote Config & cloud history merge | No UI imports. |
| `logProcessor.test.ts` | 7 | Log parsing (Node/Python/JVM/K8s), fingerprinting, HTTP 401 classification, DEBUG non-promotion, `tokenizeEvidenceLine` | **YES (LogViewer dependency)** — tests `tokenizeEvidenceLine` in `src/processing/parser/evidenceHighlighter.ts` (`plain`, `redacted`, `error`, `warn` token contract). Do not alter `evidenceHighlighter.ts`. |
| `repository.test.ts` | 2 | `MemoryRepository` and `IndexedDbRepository` full CRUD, search/filter/sort, cascade redaction delete, retention | No UI imports (`HistoryScreen` calls `filterAndSortAnalyses` from `indexedDbRepository.ts`). |
| `secretRedaction.test.ts` | 9 | Secret detection (JWT, DB URL, API key, email, IP, multiline PEM, capture group, App Check debug UUID), auto-remasking vs false positive, manual redaction, referential placeholders, custom regex safety, log windowing & grounding | No UI imports. |
| `sharing.test.ts` | 4 | `prepareInvestigationResultShare` (facts vs hypotheses separation, secret scrubbing), `prepareEvidenceShare` (`.txt`/`.md`, basename only, line numbers), `isShareCancellationError` / `executePreparedShare`, `prepareAiFixPromptShare` (pointers, toggle excerpts) | Exercises payloads rendered by `SharePreviewModal` and `DiagnosisReportScreen`. |

---

## 6. Baseline Verification & Screenshots

### 6.1 Command Results (on `redesign/ui-v2` before any UI changes)
- `npm run lint` (`tsc --noEmit`): **PASS** (exit code 0, zero errors).
- `npm test` (`node --import tsx --test src/tests/*.test.ts`): **PASS** (53/53 passing, 0 failed, ~1.96s).
- `npm run build` (`vite build`): **PASS** (exit code 0, built in 1.05s; existing Vite 8 `__dirname` config notice & chunk-size notice only).

### 6.2 Baseline Screenshots (`docs/redesign/baseline/`)
Captured via Playwright (headless Chrome against production `dist/` in `browser-preview` runtime using sample logs) across 3 viewports × 2 themes (`360x800-dark`, `360x800-light`, `412x915-dark`, `412x915-light`, `1440x900-dark`, `1440x900-light`):
- `01-onboarding.png`
- `02-ai-setup.png`
- `03-dashboard-empty.png`
- `04-history-empty.png`
- `05-log-input-empty.png`
- `06-log-input-samples-drawer.png`
- `07-log-input-filled.png`
- `08-security-scan-complete.png`
- `09-redaction-review-findings.png`
- `10-redaction-review-preview-mobile.png` *(mobile viewports `360x800` and `412x915` only)*
- `11-diagnosis-config-local.png`
- `12-diagnosis-config-cloud-blocked.png`
- `13-diagnosis-report-unsaved.png`
- `14-diagnosis-report-expanded.png`
- `15-share-preview-result.png`
- `16-share-preview-fix-prompt.png`
- `17-report-actions-drawer.png`
- `18-dashboard-populated.png`
- `19-history-populated.png`
- `20-history-no-match.png`
- `21-confirm-dialog-delete.png`
- `22-settings.png`
- `23-diagnosis-config-cloud-unconfigured.png`
