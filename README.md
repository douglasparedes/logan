# logan — Privacy-First AI Log Investigator

**logan** (*Debug smarter. Leak less.*) is a privacy-first, offline-capable AI debugging investigator built with **React 19**, **TypeScript**, **Vite**, **Capacitor 8 (Android + Kotlin)**, **Firebase AI Logic** (On-Device Gemini Nano + Cloud Hydrogen/Carbon), **Firebase App Check**, **Firebase Remote Config**, **Cloud Firestore**, **Firebase Authentication**, **MediaPipe (Gemma 3 1B)**, and **SQLCipher / IndexedDB**.

**Core Product Principle:** `logan` strictly separates **what the logs directly show** (*Observed facts*, deterministically verified against line ranges) from **what the AI believes may have caused the failure** (*Root-cause hypotheses*, never presented as proven facts).

---

## Key Capabilities

- **Local Deterministic Evidence Engine:** Normalizes logs while preserving 1-based line numbers, extracts stack traces and request/correlation IDs, detects exposed secrets (JWTs, Bearer tokens, DB URLs, cloud keys, multiline PEM keys, internal IPs/URLs, custom regexes) in a Web Worker, and enforces automatic re-masking before any cloud call.
- **Two-Tier Cloud Investigator (`ONLY_IN_CLOUD`):**
  - **`gemini-4-hydrogen` (Standard · 6 tool steps):** Fast, cost-efficient multi-step investigation using controlled read-only evidence tools (`search_logs`, `read_log_range`, `inspect_stacktrace`, `correlate_events`, `extract_event_facts`).
  - **`gemini-4-carbon` (Advanced · 10 tool steps):** User-selectable deep multi-hypothesis reasoning for complex stack traces, race conditions, and distributed cascades (never auto-escalates billing).
- **Private On-Device Investigation (`ONLY_ON_DEVICE`):** Runs strictly on-device via **Firebase AI Logic (`firebase-ai-ondevice` / `firebase/ai`)** using **Android Gemini Nano** and **Chrome Built-in Gemini Nano** (with offline ML Kit GenAI and optional **Google Gemma 3 1B IT `int4` GPU** MediaPipe fallback on non-AICore hardware)—with zero silent cloud fallback.
- **Model-Independent Deterministic Verification:** TypeScript verification layer checks citation IDs, line bounds, verbatim sanitized excerpts, mechanical error tokens, and residual secret scrubbing without relying on a second LLM.
- **Safe Sharing & AI Code Agent Fix Prompts:**
  - Share **Investigation Results** separately from **Sanitized Supporting Evidence** (`.txt` / `.md`).
  - Generate a one-tap **AI Code Agent Fix Prompt** (`Copy AI fix prompt` / `Preview & share`) structured with codebase entry points, verified log facts, hypotheses to confirm in code, and sanitized excerpts for Claude Code, Cursor, Antigravity, GitHub Copilot, or Codex.

---

## Quickstart for Judges & Evaluators

See **[docs/JUDGE_SETUP.md](docs/JUDGE_SETUP.md)** for full step-by-step instructions across Web and Android.

### Fastest Setup (30 Seconds — Web or Android)
1. Install and start:
   ```bash
   npm install
   npm run dev
   ```
2. **Offline features work immediately** (built-in sample logs, secret redaction, deterministic triage).
3. To unlock **`gemini-4-hydrogen`** and **`gemini-4-carbon`** cloud investigations in 30 seconds without creating a Firebase project:
   - Paste a free key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey) into **AI Setup → Option 3 (Gemini API Key)** in the app (or set `VITE_GEMINI_API_KEY` in `.env.local`).

### Full Firebase AI Logic + App Check Setup (Option 2)
```bash
npx -y firebase-tools@latest init ailogic
npx -y firebase-tools@latest deploy --only firestore:rules,remoteconfig
```
- **Web:** Copy `.env.example` → `.env.local` (`VITE_FIREBASE_*` + `VITE_APPCHECK_DEBUG_TOKEN`) or paste your Firebase Web config directly in **AI Setup → Option 2**.
- **Android:** Place `google-services.json` in `android/app/` and optional `APP_CHECK_DEBUG_TOKEN` in `android/local.properties` (see `android/local.properties.example`). Note: `./gradlew assembleDebug` succeeds cleanly even when `google-services.json` is omitted!

---

## Verification Commands

```bash
npm run lint     # Strict TypeScript check (tsc --noEmit)
npm test         # Deterministic unit tests (evidence, tools, investigator, verifier, sharing & AI fix prompts)
npm run build    # Production web bundle
```

For Android native architecture details, see [docs/ANDROID_FIREBASE_AI_INTEGRATION.md](docs/ANDROID_FIREBASE_AI_INTEGRATION.md).
