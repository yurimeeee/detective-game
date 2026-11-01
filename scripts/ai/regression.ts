// 사건의 회귀 질문을 판정기로 돌린다. 기본은 mock(비용 없음).
// --real을 붙여야 실제 Claude API를 호출한다(비용 발생 — 사용자 승인 후에만 실행).
// --grader를 붙이면 판정 대신 채점기 회귀(지시만 담은 답안, 진상 답안)를 돌린다.
//   pnpm ai:regression <caseId> [--real] [--grader]
import { readFileSync } from "node:fs";
import path from "node:path";

import { createAnthropicGrader } from "@/server/ai/anthropic-grader";
import { createAnthropicJudge } from "@/server/ai/anthropic-judge";
import { mockGrader } from "@/server/ai/mock-grader";
import { mockJudge } from "@/server/ai/mock-judge";
import { runGraderRegression, runRegression } from "@/server/ai/regression";
import {
  CaseFileSchema,
  RegressionFileSchema,
  toStoredDocuments,
} from "@/server/content/case-file";
import { DEFAULT_GRADER_MODEL, DEFAULT_JUDGE_MODEL } from "@/server/env";

async function main() {
  const args = process.argv.slice(2);
  const real = args.includes("--real");
  const caseId = args.find((a) => !a.startsWith("--"));
  if (!caseId || !/^[a-z0-9-]+$/.test(caseId)) {
    console.error("사용법: pnpm ai:regression <caseId> [--real] [--grader]");
    process.exit(2);
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (real && !apiKey) {
    console.error("--real에는 ANTHROPIC_API_KEY가 필요합니다.");
    process.exit(2);
  }
  const readJson = (dir: string) =>
    JSON.parse(readFileSync(path.resolve("content", dir, `${caseId}.json`), "utf8"));

  const file = CaseFileSchema.parse(readJson("cases"));
  const { caseDoc, secret } = toStoredDocuments(file);

  if (args.includes("--grader")) {
    const grader = real
      ? createAnthropicGrader({
          apiKey: apiKey!,
          model: process.env.AI_GRADER_MODEL || DEFAULT_GRADER_MODEL,
        })
      : mockGrader;
    console.log(`채점기: ${grader.model}${real ? " (실제 API 호출)" : " (의미 해석 없음)"}`);
    const report = await runGraderRegression(grader, secret, { checkSolution: real });
    for (const f of report.failures) {
      console.log(`실패 기대 ${f.expected} / 실제 ${f.actual}: ${f.answer}`);
    }
    console.log(`결과: ${report.total - report.failures.length}/${report.total} 통과`);
    console.log(`토큰: ${JSON.stringify(report.usage)}`);
    if (report.failures.length > 0) process.exit(1);
    return;
  }

  const regression = RegressionFileSchema.parse(readJson("regression"));

  const judge = real
    ? createAnthropicJudge({
        apiKey: apiKey!,
        model: process.env.AI_JUDGE_MODEL || DEFAULT_JUDGE_MODEL,
      })
    : mockJudge;

  console.log(`판정기: ${judge.model}${real ? " (실제 API 호출)" : " (의미 해석 없음)"}`);
  const report = await runRegression(judge, caseDoc.intro, secret, regression);
  for (const f of report.failures) {
    console.log(
      `실패 [${f.group}] 기대 ${f.expected} / 실제 ${f.actual}: ${f.question}` +
        (f.statement ? ` (모델이 읽은 문장: ${f.statement})` : ""),
    );
  }
  console.log(`평서문 표시: ${report.statements.shown}/${report.statements.total}`);
  for (const dropped of report.statements.dropped) console.log(`버려진 문장 ${dropped}`);
  console.log(`결과: ${report.total - report.failures.length}/${report.total} 통과`);
  console.log(`토큰: ${JSON.stringify(report.usage)}`);
  if (report.failures.length > 0) process.exit(1);
}

void main();
