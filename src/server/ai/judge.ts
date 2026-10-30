import "server-only";

import { z } from "zod";

import type { CaseSecret } from "@/server/schemas/case-docs";
import { VerdictSchema, type Verdict } from "@/shared/game";

/**
 * 판정기에 넘기는 사건 정보. 진상·힌트·루브릭은 판정에 필요 없으므로 아예 포함하지 않는다.
 * 모델이 모르는 비밀은 유출될 수 없다(불변조건 9).
 */
export type JudgeCase = {
  intro: string;
  facts: CaseSecret["facts"];
  characters: CaseSecret["characters"];
  timeline: CaseSecret["timeline"];
  keyClues: CaseSecret["keyClues"];
  qaExamples: CaseSecret["qaExamples"];
};

export function toJudgeCase(intro: string, secret: CaseSecret): JudgeCase {
  return {
    intro,
    facts: secret.facts,
    characters: secret.characters,
    timeline: secret.timeline,
    keyClues: secret.keyClues,
    qaExamples: secret.qaExamples,
  };
}

export type JudgeInput = {
  caseData: JudgeCase;
  /** 일관성 확인용 이전 질문(오래된 것 → 최신) */
  history: { question: string; verdict: Verdict }[];
  question: string;
};

/** 모델 출력 형식. 공개 문구는 서버 고정 문구를 쓰므로 받지 않는다(ADR-020). */
export const JudgeOutputSchema = z.object({
  verdict: VerdictSchema,
  clueId: z.string().nullable(),
});
export type JudgeOutput = z.infer<typeof JudgeOutputSchema>;

export type JudgeUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export type JudgeResponse = { output: JudgeOutput; usage: JudgeUsage };

export interface QuestionJudge {
  readonly model: string;
  judge(input: JudgeInput): Promise<JudgeResponse>;
}

export type JudgeFailure = "timeout" | "upstream" | "refused" | "invalid-output" | "config";

/** 판정 실패. message에는 질문·사건 내용을 넣지 않는다(로그에 남는다). */
export class JudgeError extends Error {
  constructor(
    readonly failure: JudgeFailure,
    message: string = failure,
  ) {
    super(message);
    this.name = "JudgeError";
  }
}

/** 허용된 단서만 남긴다. 단서는 YES/NO로 사실이 밝혀질 때만 해당하고, 그 외 판정이나 모르는 ID는 버린다. */
export function resolveClueId(output: JudgeOutput, keyClues: { id: string }[]): string | undefined {
  if (output.verdict !== "YES" && output.verdict !== "NO") return undefined;
  const { clueId } = output;
  return clueId && keyClues.some((c) => c.id === clueId) ? clueId : undefined;
}
