import {
  ConfidenceLevel,
  ErrorCategory,
  SeverityLevel,
  StepPriority,
  type StructuredDiagnosis,
} from '../../core/domain/types';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  value?: StructuredDiagnosis;
}

const VALID_SEVERITIES = new Set<string>(Object.values(SeverityLevel));
const VALID_CATEGORIES = new Set<string>(Object.values(ErrorCategory));
const VALID_CONFIDENCE = new Set<string>(Object.values(ConfidenceLevel));
const VALID_PRIORITIES = new Set<string>(Object.values(StepPriority));

export function validateStructuredDiagnosis(raw: unknown): ValidationResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['Diagnosis payload must be a JSON object.'] };
  }

  const obj = raw as Record<string, unknown>;

  if (typeof obj.title !== 'string' || obj.title.trim().length === 0) {
    errors.push('Missing or empty "title" field.');
  }
  if (typeof obj.summary !== 'string' || obj.summary.trim().length === 0) {
    errors.push('Missing or empty "summary" field.');
  }
  if (typeof obj.severity !== 'string' || !VALID_SEVERITIES.has(obj.severity)) {
    errors.push(`Invalid "severity" value: ${String(obj.severity)}`);
  }
  if (typeof obj.category !== 'string' || !VALID_CATEGORIES.has(obj.category)) {
    errors.push(`Invalid "category" value: ${String(obj.category)}`);
  }
  if (!Array.isArray(obj.probableCauses)) {
    errors.push('"probableCauses" must be an array.');
  } else {
    obj.probableCauses.forEach((cause, idx) => {
      if (!cause || typeof cause !== 'object') {
        errors.push(`probableCauses[${idx}] must be an object.`);
        return;
      }
      const c = cause as Record<string, unknown>;
      if (typeof c.title !== 'string' || !c.title.trim()) {
        errors.push(`probableCauses[${idx}].title must be a non-empty string.`);
      }
      if (typeof c.explanation !== 'string' || !c.explanation.trim()) {
        errors.push(`probableCauses[${idx}].explanation must be a non-empty string.`);
      }
      if (typeof c.confidence !== 'string' || !VALID_CONFIDENCE.has(c.confidence)) {
        errors.push(`probableCauses[${idx}].confidence is invalid.`);
      }
      if (
        c.evidenceLines !== undefined &&
        (!Array.isArray(c.evidenceLines) ||
          !c.evidenceLines.every((ln) => typeof ln === 'number' && Number.isInteger(ln) && ln >= 1))
      ) {
        errors.push(`probableCauses[${idx}].evidenceLines must be an array of positive integers.`);
      }
    });
  }

  if (!Array.isArray(obj.evidence)) {
    errors.push('"evidence" must be an array.');
  } else {
    obj.evidence.forEach((ev, idx) => {
      if (!ev || typeof ev !== 'object') {
        errors.push(`evidence[${idx}] must be an object.`);
        return;
      }
      const e = ev as Record<string, unknown>;
      if (typeof e.startLine !== 'number' || e.startLine < 1) {
        errors.push(`evidence[${idx}].startLine must be >= 1.`);
      }
      if (typeof e.endLine !== 'number' || e.endLine < (e.startLine as number)) {
        errors.push(`evidence[${idx}].endLine must be >= startLine.`);
      }
      if (typeof e.explanation !== 'string' || !e.explanation.trim()) {
        errors.push(`evidence[${idx}].explanation must be a non-empty string.`);
      }
      if (typeof e.excerpt !== 'string') {
        errors.push(`evidence[${idx}].excerpt must be a string.`);
      }
    });
  }

  if (!Array.isArray(obj.recommendedSteps)) {
    errors.push('"recommendedSteps" must be an array.');
  } else {
    obj.recommendedSteps.forEach((step, idx) => {
      if (!step || typeof step !== 'object') {
        errors.push(`recommendedSteps[${idx}] must be an object.`);
        return;
      }
      const s = step as Record<string, unknown>;
      if (typeof s.title !== 'string' || !s.title.trim()) {
        errors.push(`recommendedSteps[${idx}].title must be a non-empty string.`);
      }
      if (typeof s.explanation !== 'string' || !s.explanation.trim()) {
        errors.push(`recommendedSteps[${idx}].explanation must be a non-empty string.`);
      }
      if (typeof s.priority !== 'string' || !VALID_PRIORITIES.has(s.priority)) {
        errors.push(`recommendedSteps[${idx}].priority is invalid.`);
      }
    });
  }

  if (
    !Array.isArray(obj.missingContext) ||
    !obj.missingContext.every((item) => typeof item === 'string')
  ) {
    errors.push('"missingContext" must be an array of strings.');
  }
  if (!Array.isArray(obj.securityFindings)) {
    errors.push('"securityFindings" must be an array.');
  }
  if (
    !Array.isArray(obj.caveats) ||
    !obj.caveats.every((item) => typeof item === 'string')
  ) {
    errors.push('"caveats" must be an array of strings.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    value: obj as unknown as StructuredDiagnosis,
  };
}
