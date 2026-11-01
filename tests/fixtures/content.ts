import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../../content");

export const readJson = (rel: string): unknown =>
  JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));

export const caseFileNames = () =>
  readdirSync(path.join(ROOT, "cases"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => path.basename(f, ".json"));

type Json = Record<string, unknown> & { validation: Record<string, unknown> };

/** 실제 사건 파일을 복제하고 메모리에서만 초안 v1로 돌린다(테스트에서만 변형). */
export function loadCase(id = "snoring-passenger"): { file: Json; regression: Json } {
  return {
    file: {
      ...(structuredClone(readJson(`cases/${id}.json`)) as Json),
      contentVersion: 1,
      validation: { status: "DRAFT", issues: ["테스트용 초안"] },
    },
    regression: structuredClone(readJson(`regression/${id}.json`)) as Json,
  };
}

/** 테스트 전용: 메모리에서만 사람 승인 상태로 바꾼다. */
export function asApproved(file: Json): Json {
  return {
    ...file,
    validation: {
      status: "APPROVED",
      issues: [],
      reviewedAt: "2026-10-30T00:00:00.000Z",
      reviewedBy: "test-reviewer",
    },
  };
}
