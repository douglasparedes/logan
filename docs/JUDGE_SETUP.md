# Judge & Evaluator Setup Guide (`logan`)

**logan** (*Debug smarter. Leak less.*) is local-first by design: **cloning and running the app requires zero Firebase credentials or API keys** to evaluate local log parsing, line-preserving secret redaction, synthetic sample logs, and deterministic triage.

To evaluate **live AI investigations**—including **Gemini 4 Hydrogen** (fast 6-step cloud investigator), **Gemini 4 Carbon** (advanced 10-step deep reasoning), **On-Device Gemini Nano**, and **AI Code Agent Fix Prompt sharing**—choose whichever setup path fits your environment best.

---

## Path A · Full Firebase AI Logic + App Check + Ecosystem Setup (~3 Minutes)

Recommended primary evaluation path covering **Firebase AI Logic** (`ONLY_ON_DEVICE` Gemini Nano 4 + `PREFER_ON_DEVICE` Hybrid + `ONLY_IN_CLOUD` Gemini 4 Hydrogen & Carbon), **Firebase App Check** (with debug tokens), **Firebase Remote Config** (`remote_config.json`), **Firebase Authentication**, and **Cloud Firestore** (`firestore.rules`):

### 1. Provision Firebase AI Logic & Firebase Services
```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use <your-firebase-project-id>
npx -y firebase-tools@latest init ailogic
npx -y firebase-tools@latest deploy --only firestore:rules,remoteconfig,auth
```

### 2. Web (Chrome) Configuration — App Check Debug Token + Chrome Gemini Nano
1. Copy `.env.example` to `.env.local` and fill in `VITE_FIREBASE_*` from **Firebase Console → Project Settings → Your apps (Web)** (or paste the `firebaseConfig` snippet directly into **AI Setup → Option 2** in the UI).
2. **App Check Debug Token:**
   - Generate a debug token UUID in **Firebase Console → App Check → Apps → Manage debug tokens**.
   - Set `VITE_APPCHECK_DEBUG_TOKEN="<your-debug-uuid>"` in `.env.local` (or paste it into **AI Setup → Option 2**). All `firebase/ai` calls initialize `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })`.
3. **Chrome On-Device Gemini Nano (`ONLY_ON_DEVICE` via Firebase AI Logic):**
   - In Chrome 138+, enable `chrome://flags/#optimization-guide-on-device-model` (**Enabled BypassPerfRequirement**) and `chrome://flags/#prompt-api-for-gemini-nano` (**Enabled**), then relaunch Chrome.
   - Open **AI Setup → Option 1** to download/warm up Gemini Nano via `model.initializeDeviceModel()`, then select **Private local investigation**.

### 3. Android Native Build (`dev.logan.assistant`) — App Check Debug Token + Android Gemini Nano
1. Register Android package `dev.logan.assistant` in Firebase Console (include your debug keystore SHA-1 / SHA-256 from `./gradlew signingReport`) and place the downloaded config at `android/app/google-services.json` (gitignored).
2. Copy `android/local.properties.example` to `android/local.properties` and set your registered App Check debug token:
   ```properties
   APP_CHECK_DEBUG_TOKEN=your-registered-debug-token-uuid
   ```
   *(Note: `./gradlew assembleDebug` also builds cleanly without `google-services.json` for offline or Path B testing.)*
3. Build, sync, and install:
   ```bash
   npm run build
   npx cap sync android
   cd android && ./gradlew assembleDebug
   ```

---

## Path B · Private On-Device AI Details (Android Gemini Nano & Gemma 3 1B)

- **Supported Flagship Android Devices (Pixel 9+, Galaxy S24/S25+, Snapdragon 8 Gen 3+):**
  - Ensure **Android AICore** is updated via Google Play and **Developer options → AICore Settings → AICore Persistent** is enabled.
  - Select **Private local investigation** (`ONLY_ON_DEVICE` via `com.google.firebase:firebase-ai-ondevice`)—runs 100% offline even in Airplane Mode.
- **Phones Without AICore Support:**
  - `logan` honestly reports hardware unavailability (never fakes Gemini Nano) and offers an optional **Google Gemma 3 1B IT (`int4`, GPU/CPU, 1280 KV window)** local MediaPipe runtime in **AI Setup** or instant offline deterministic triage.

---

## Path C · 30-Second Zero-Provisioning Cloud Shortcut (Optional)

If you want to test **`gemini-4-hydrogen`** (free default) or **`gemini-4-carbon`** (requires an own/paid API key) without setting up a Firebase project first:

1. Install dependencies and start the app (`npm install && npm run dev`).
2. Generate an API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) (`gemini-4-hydrogen` works on the free tier; `gemini-4-carbon` requires a paid-tier API key).
3. Paste the key in **Model & privacy (AI Setup) → Option 3 (Gemini API Key)** and click **Verify & Save** (or set `VITE_GEMINI_API_KEY="AIza..."` in `.env.local`).

---

## 2-Minute Feature Walkthrough for Judges

1. **1-Click Adversarial Demo (5 Seconds):** From the Dashboard, click **Try instant demo** to watch `logan` locally intercept leaked `Cookie`, `x-api-key`, and OAuth tokens while neutralizing an untrusted `User-Agent` prompt-injection attack.
2. **Import, Compare Baseline & Redact Locally:** Click **New analysis → Sample logs → PostgreSQL Connection Refused (+ Baseline Diff)** → **Scan for sensitive data** → **Review redactions**. Inspect masked JWTs, DB URLs, and private IPs; highlight any token in the preview to mask it in one tap, or click **Restore locally** on one item to verify `logan` automatically re-masks it before any hybrid/cloud call.
3. **Test All 3 Firebase AI Logic Modes (`ONLY_ON_DEVICE`, `PREFER_ON_DEVICE`, `ONLY_IN_CLOUD`):** Click **Continue to diagnosis** and test:
   - **Private local investigation (`ONLY_ON_DEVICE`):** Runs Gemini Nano strictly on-device in Chrome or Android AICore.
   - **Firebase AI Logic hybrid inference (`PREFER_ON_DEVICE`):** Automatically uses on-device Gemini Nano when available and falls back to App Check–protected cloud Gemini on sanitized logs, reporting exact `response.inferenceSource`.
   - **Deep cloud investigation (`ONLY_IN_CLOUD`):** Multi-step read-only tool loop—toggle between **Gemini 4 Hydrogen (`Standard · 6 steps`)** and **Gemini 4 Carbon (`Advanced · 10 steps`)**, preview the outbound sanitized bundle, check consent, and run.
4. **Inspect Epistemic Separation, Baseline Diff & Grounded Q&A:** On the **Diagnosis report**, inspect the **Baseline comparison diff**, observe how **Observed facts** (backed by clickable `ev_001` line citations) are separated from **Root-cause hypotheses**, ask a question in **Ask a follow-up question**, and inspect **Prevent future secret leaks** logger-hardening code.
5. **Share Safely & Generate an AI Code Agent Fix Prompt:** Click **AI fix prompt** (or **Copy AI fix prompt**) to preview/copy a secret-scrubbed remediation brief (with codebase pointers + logger leak-fix guidance) ready for Antigravity, Claude Code, Cursor, Copilot, or Codex.
