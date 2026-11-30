import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOUD_INVESTIGATOR_MODELS,
  CLOUD_MODEL_CARBON,
  CLOUD_MODEL_HYDROGEN,
  DEFAULT_APP_SETTINGS,
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  SecretCategory,
} from '../core/domain/types';
import { LoganAIError } from '../core/interfaces/ai';
import { LoganAIService } from '../ai/orchestration/loganAIService';
import {
  getAllowedJudgeEmail,
  isAuthorizedJudgeSession,
  isJudgeGateRequiredOnWeb,
  mapFirebaseAuthErrorMessage,
  resolveAppCheckMode,
} from '../firebase/firebaseClient';
import { parseLogContent } from '../processing';

test('resolveAppCheckMode disables debug tokens completely in production and requires siteKey', () => {
  // Production without reCAPTCHA site key -> disabled, never enables debug mode even if debugToken passed
  const prodNoSiteKey = resolveAppCheckMode({
    siteKey: '',
    explicitDebugToken: 'leaked-debug-uuid-1234',
    isDev: false,
  });
  assert.equal(prodNoSiteKey.enabled, false);
  assert.equal(prodNoSiteKey.debugMode, false);
  assert.equal(prodNoSiteKey.debugTokenValue, null);
  assert.equal(prodNoSiteKey.providerSiteKey, null);

  // Production with reCAPTCHA Enterprise site key -> enabled, non-debug
  const prodWithSiteKey = resolveAppCheckMode({
    siteKey: '6LcProductionRecaptchaKey',
    explicitDebugToken: 'leaked-debug-uuid-1234',
    isDev: false,
  });
  assert.equal(prodWithSiteKey.enabled, true);
  assert.equal(prodWithSiteKey.debugMode, false);
  assert.equal(prodWithSiteKey.debugTokenValue, null);
  assert.equal(prodWithSiteKey.providerSiteKey, '6LcProductionRecaptchaKey');

  // Local development -> debug token allowed
  const localDev = resolveAppCheckMode({
    siteKey: '',
    explicitDebugToken: 'local-dev-uuid-5678',
    isDev: true,
  });
  assert.equal(localDev.enabled, true);
  assert.equal(localDev.debugMode, true);
  assert.equal(localDev.debugTokenValue, 'local-dev-uuid-5678');
});

test('Judge login gate enforces Web-only activation, rejects anonymous users, and validates allowedJudgeEmail', () => {
  // Never activates on native Android even if env flag is true
  assert.equal(
    isJudgeGateRequiredOnWeb({ isNativePlatform: true, requireJudgeAuthEnv: 'true' }),
    false
  );
  // Activates on Web when flag is true
  assert.equal(
    isJudgeGateRequiredOnWeb({ isNativePlatform: false, requireJudgeAuthEnv: 'true' }),
    true
  );
  assert.equal(
    isJudgeGateRequiredOnWeb({ isNativePlatform: false, requireJudgeAuthEnv: 'false' }),
    false
  );

  // Rejects null and anonymous users
  assert.equal(isAuthorizedJudgeSession(null, 'judges@logan-eval.app'), false);
  assert.equal(
    isAuthorizedJudgeSession(
      { uid: 'anon_1', isAnonymous: true, email: null, displayName: null },
      'judges@logan-eval.app'
    ),
    false
  );

  // Rejects non-matching email when allowlist is set
  assert.equal(
    isAuthorizedJudgeSession(
      { uid: 'u_other', isAnonymous: false, email: 'intruder@example.com', displayName: null },
      'judges@logan-eval.app'
    ),
    false
  );

  // Accepts matching judge email (case-insensitive)
  assert.equal(
    isAuthorizedJudgeSession(
      { uid: 'u_judge', isAnonymous: false, email: 'Judges@logan-eval.app', displayName: 'Judge' },
      'judges@logan-eval.app'
    ),
    true
  );

  // Friendly error mapping
  assert.ok(
    mapFirebaseAuthErrorMessage({ code: 'auth/invalid-credential' }).includes(
      'Invalid judge email or password'
    )
  );
  assert.equal(getAllowedJudgeEmail('  Judges@Logan-Eval.app '), 'judges@logan-eval.app');
});

test('Hydrogen is default cloud route and Carbon requires an own/paid Gemini API key on Web', async () => {
  assert.equal(DEFAULT_APP_SETTINGS.preferredCloudModel, CLOUD_MODEL_HYDROGEN);
  assert.equal(DEFAULT_REMOTE_AI_CONFIG.cloudModelName, CLOUD_MODEL_HYDROGEN);

  const hydrogenOpt = CLOUD_INVESTIGATOR_MODELS.find((m) => m.id === CLOUD_MODEL_HYDROGEN);
  const carbonOpt = CLOUD_INVESTIGATOR_MODELS.find((m) => m.id === CLOUD_MODEL_CARBON);
  assert.ok(hydrogenOpt);
  assert.ok(carbonOpt);
  assert.equal(hydrogenOpt.requiresPaidApiKey, false);
  assert.equal(carbonOpt.requiresPaidApiKey, true);

  const service = new LoganAIService();
  const sample = '2026-11-30T10:00:00Z ERROR Upstream connection reset';
  const parsed = parseLogContent(sample);

  // Cloud-only with Carbon on Web WITHOUT own API key -> rejected with clear guidance
  await assert.rejects(
    () =>
      service.analyze({
        sanitizedLog: sample,
        cloudSafeLog: sample,
        mode: InferenceMode.CLOUD_ONLY,
        preferredModelId: CLOUD_MODEL_CARBON,
        geminiApiKey: '',
        preprocessing: parsed.metadata,
        securitySummary: [{ category: SecretCategory.INTERNAL_URL, count: 0, redactedCount: 0 }],
        explicitCloudConsent: true,
      }),
    (err: unknown) =>
      err instanceof LoganAIError &&
      err.code === 'MODEL_UNAVAILABLE' &&
      err.message.includes('own paid Gemini API key')
  );

  // Hybrid with Carbon on Web WITHOUT own API key -> rejected with clear guidance
  await assert.rejects(
    () =>
      service.analyze({
        sanitizedLog: sample,
        cloudSafeLog: sample,
        mode: InferenceMode.HYBRID_ALLOWED,
        preferredModelId: CLOUD_MODEL_CARBON,
        geminiApiKey: '',
        preprocessing: parsed.metadata,
        securitySummary: [],
        explicitCloudConsent: true,
      }),
    (err: unknown) =>
      err instanceof LoganAIError &&
      err.code === 'MODEL_UNAVAILABLE' &&
      err.message.includes('own paid Gemini API key')
  );
});
