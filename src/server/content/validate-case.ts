import "server-only";

import type { z } from "zod";

import {
  CaseFileSchema,
  RegressionFileSchema,
  toStoredDocuments,
  type CaseFile,
  type RegressionFile,
} from "@/server/content/case-file";
import type { Verdict } from "@/shared/game";

export const MIN_QA_EXAMPLES = 25;
export const MIN_REGRESSION_VARIANTS = 10;
const KEY_CLUE_RANGE = [4, 6] as const;

export type ValidationReport = {
  caseId: string;
  status: CaseFile["validation"]["status"] | "INVALID";
  errors: string[];
  warnings: string[];
  /** 시드(공개) 가능: 오류 0 + APPROVED + 사람 검토 기록 */
  seedable: boolean;
};

/** 판정 비교용 정규화: 공백·문장부호 제거, 소문자. */
export function normalizeQuestion(q: string): string {
  return q.toLowerCase().replace(/[\s?？!.,~·'"“”‘’]/g, "");
}

const FACT_REF = /\bF\d{1,3}\b/g;
const flip = (v: Verdict): Verdict | null => (v === "YES" ? "NO" : v === "NO" ? "YES" : null);

function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
}

/**
 * 사건 파일(+회귀 데이터)을 검사한다. 오류는 공개를 막고, 경고는 검토자가 판단한다.
 * 이 검사는 구조·일관성만 본다. 논리적 타당성은 적대적 검토와 사람 승인이 담당한다.
 */
export function validateCaseBundle(
  rawCase: unknown,
  rawRegression?: unknown,
  options: { expectedId?: string } = {},
): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const parsed = CaseFileSchema.safeParse(rawCase);
  if (!parsed.success) {
    const id = (rawCase as { id?: unknown } | null)?.id;
    return {
      caseId: typeof id === "string" ? id : "(unknown)",
      status: "INVALID",
      errors: formatIssues(parsed.error),
      warnings,
      seedable: false,
    };
  }
  const file = parsed.data;

  if (options.expectedId && options.expectedId !== file.id) {
    errors.push(`id "${file.id}" does not match file name "${options.expectedId}"`);
  }

  // 저장 스키마(힌트 3개, 루브릭 100점, 필수 항목, ID 중복, clueId 참조)
  try {
    toStoredDocuments(file);
  } catch (error) {
    errors.push(...formatIssues(error as z.ZodError).map((m) => `stored schema — ${m}`));
  }

  // 저장 스키마의 superRefine은 기본 필드가 통과해야 실행되므로, 핵심 규칙은 여기서도 독립 검사해
  // 작성자가 모든 문제를 한 번에 보게 한다.
  if (file.hints.length !== 3) errors.push(`hints: expected exactly 3 (got ${file.hints.length})`);
  const rubricTotal = file.scoringRubric.reduce((sum, c) => sum + c.points, 0);
  if (rubricTotal !== 100) errors.push(`scoringRubric: points must sum to 100 (got ${rubricTotal})`);
  if (!file.scoringRubric.some((c) => c.required)) {
    errors.push("scoringRubric: at least one required criterion");
  }

  const factIds = new Set(file.facts.map((f) => f.id));

  // 질문 예제
  if (file.qaExamples.length < MIN_QA_EXAMPLES) {
    errors.push(`qaExamples: ${file.qaExamples.length} < ${MIN_QA_EXAMPLES}`);
  }
  const seen = new Map<string, Verdict>();
  file.qaExamples.forEach((qa, i) => {
    const refs = qa.rationale.match(FACT_REF) ?? [];
    for (const ref of refs) {
      if (!factIds.has(ref)) errors.push(`qaExamples[${i}]: rationale references unknown fact ${ref}`);
    }
    if ((qa.verdict === "YES" || qa.verdict === "NO") && refs.length === 0) {
      errors.push(`qaExamples[${i}]: ${qa.verdict} needs a fact reference (F#) in rationale`);
    }
    const key = normalizeQuestion(qa.question);
    const prev = seen.get(key);
    if (prev && prev !== qa.verdict) {
      errors.push(`qaExamples[${i}]: conflicting verdicts for "${qa.question}" (${prev} vs ${qa.verdict})`);
    } else if (prev) {
      warnings.push(`qaExamples[${i}]: duplicate question "${qa.question}"`);
    }
    seen.set(key, qa.verdict);
  });
  const verdicts = new Set(file.qaExamples.map((q) => q.verdict));
  for (const v of ["YES", "NO", "IRRELEVANT", "CLARIFY", "UNKNOWN"] as const) {
    if (!verdicts.has(v)) warnings.push(`qaExamples: no ${v} example`);
  }

  // 단서·힌트·도입문
  const [minClues, maxClues] = KEY_CLUE_RANGE;
  if (file.keyClues.length < minClues || file.keyClues.length > maxClues) {
    warnings.push(`keyClues: ${file.keyClues.length} (recommended ${minClues}–${maxClues})`);
  }
  const usedClues = new Set(file.qaExamples.map((q) => q.clueId).filter(Boolean));
  for (const clue of file.keyClues) {
    if (!usedClues.has(clue.id)) warnings.push(`keyClues.${clue.id}: no qaExample leads to this clue`);
  }
  file.hints.forEach((hint, i) => {
    if (normalizeQuestion(hint) === normalizeQuestion(file.solution)) {
      errors.push(`hints[${i}]: hint equals the solution`);
    }
  });
  if (normalizeQuestion(file.intro).includes(normalizeQuestion(file.solution))) {
    errors.push("intro: contains the solution text");
  }

  // 회귀 데이터
  if (rawRegression === undefined) {
    errors.push("regression: missing regression file");
  } else {
    const reg = RegressionFileSchema.safeParse(rawRegression);
    if (!reg.success) {
      errors.push(...formatIssues(reg.error).map((m) => `regression — ${m}`));
    } else {
      errors.push(...checkRegression(file, reg.data, factIds, seen));
      const variants = reg.data.items.filter((i) => i.polarity !== "base").length;
      if (variants < MIN_REGRESSION_VARIANTS) {
        errors.push(`regression: ${variants} paraphrase/negation variants < ${MIN_REGRESSION_VARIANTS}`);
      }
    }
  }

  // 승인 게이트
  const { status, reviewedAt, reviewedBy } = file.validation;
  if (status === "APPROVED" && (!reviewedAt || !reviewedBy)) {
    errors.push("validation: APPROVED requires reviewedAt and reviewedBy (human approval)");
  }
  if (status === "APPROVED" && file.validation.issues.length > 0) {
    errors.push("validation: APPROVED case still lists open issues");
  }

  return {
    caseId: file.id,
    status,
    errors,
    warnings,
    seedable: errors.length === 0 && status === "APPROVED",
  };
}

function checkRegression(
  file: CaseFile,
  reg: RegressionFile,
  factIds: Set<string>,
  qaVerdicts: Map<string, Verdict>,
): string[] {
  const errors: string[] = [];
  if (reg.caseId !== file.id) errors.push(`regression: caseId "${reg.caseId}" ≠ "${file.id}"`);

  const groups = new Map<string, RegressionFile["items"]>();
  reg.items.forEach((item, i) => {
    for (const ref of item.factIds) {
      if (!factIds.has(ref)) errors.push(`regression.items[${i}]: unknown fact ${ref}`);
    }
    const qa = qaVerdicts.get(normalizeQuestion(item.question));
    if (qa && qa !== item.expected) {
      errors.push(`regression.items[${i}]: "${item.question}" expects ${item.expected} but qaExamples say ${qa}`);
    }
    groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
  });

  for (const [group, items] of groups) {
    const bases = items.filter((i) => i.polarity === "base");
    if (bases.length !== 1) {
      errors.push(`regression group "${group}": needs exactly one base (got ${bases.length})`);
      continue;
    }
    const base = bases[0];
    for (const item of items) {
      if (item.polarity === "same" && item.expected !== base.expected) {
        errors.push(`regression group "${group}": "${item.question}" should be ${base.expected}`);
      }
      if (item.polarity === "negated") {
        const expected = flip(base.expected);
        if (!expected) errors.push(`regression group "${group}": negation only applies to YES/NO bases`);
        else if (item.expected !== expected) {
          errors.push(`regression group "${group}": negated "${item.question}" should be ${expected}`);
        }
      }
    }
  }
  return errors;
}
