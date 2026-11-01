import "server-only";

import { z } from "zod";

import type { AiUsage } from "@/server/ai/ai-error";
import type { CaseSecret } from "@/server/schemas/case-docs";
import { QUESTION_MAX_LENGTH, VerdictSchema, type Verdict } from "@/shared/game";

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

/**
 * 판정기 출력. statement는 모델이 질문을 평서문으로 바꾼 문장이며 검증 전 값이다.
 * 화면에 보여 주기 전에 반드시 safeStatement를 거친다(ADR-029).
 */
export const JudgeOutputSchema = z.object({
  verdict: VerdictSchema,
  clueId: z.string().nullable(),
  statement: z.string().optional(),
});
export type JudgeOutput = z.infer<typeof JudgeOutputSchema>;

/**
 * 모델에 요청하는 형식. 질문을 평서문으로 먼저 쓰게 해 부정 의문문의 참·거짓이 뒤집히는 오판을 줄인다.
 */
export const JudgeModelOutputSchema = z.object({
  proposition: z.string(),
  verdict: VerdictSchema,
  clueId: z.string().nullable(),
});

/** 평서문으로 바꿀 때 질문에 없어도 되는 어미·조사·부정 표현의 글자. */
const STATEMENT_GRAMMAR = new Set(
  "다았었였겠했하한되된됐졌줬켰렸웠봤갔왔썼냈샀났랐뒀쳤겼섰이가은는을를의에서로으와과도만요나까니고며면지않없있아못안것수건게",
);

/**
 * 모델이 쓴 평서문을 화면에 보여도 되는지 검사한다(불변조건 9). 플레이어 질문에 있던 글자와 어미·조사만 허용하므로
 * 이름이나 사실 같은 새 내용이 섞이면 버린다. 버리면 고정 문구로 답하므로 판정에는 영향이 없다.
 */
export function safeStatement(question: string, statement: string | undefined): string | undefined {
  const text = statement?.trim().replace(/[.。!]+$/, "");
  if (!text || text.length > QUESTION_MAX_LENGTH) return undefined;
  const allowed = new Set(question);
  for (const char of text) {
    if (char !== " " && !allowed.has(char) && !STATEMENT_GRAMMAR.has(char)) return undefined;
  }
  return text;
}

export type JudgeResponse = { output: JudgeOutput; usage: AiUsage };

export interface QuestionJudge {
  readonly model: string;
  judge(input: JudgeInput): Promise<JudgeResponse>;
}

/** 허용된 단서만 남긴다. 단서는 YES/NO로 사실이 밝혀질 때만 해당하고, 그 외 판정이나 모르는 ID는 버린다. */
export function resolveClueId(output: JudgeOutput, keyClues: { id: string }[]): string | undefined {
  if (output.verdict !== "YES" && output.verdict !== "NO") return undefined;
  const { clueId } = output;
  return clueId && keyClues.some((c) => c.id === clueId) ? clueId : undefined;
}
