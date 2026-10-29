// 사용법: pnpm cases:new <case-id>   — 템플릿으로 DRAFT 사건 파일과 회귀 파일을 만든다(덮어쓰지 않음).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { CaseIdSchema } from "@/shared/ids";

import { CASES_DIR, CONTENT_DIR, REGRESSION_DIR } from "./load";

const id = process.argv[2];
if (!id || !CaseIdSchema.safeParse(id).success) {
  console.error("usage: pnpm cases:new <case-id>  (kebab-case: 소문자·숫자·하이픈)");
  process.exit(2);
}

const targets = [
  { from: "case-template.json", to: path.join(CASES_DIR, `${id}.json`) },
  { from: "regression-template.json", to: path.join(REGRESSION_DIR, `${id}.json`) },
];
for (const t of targets) {
  if (existsSync(t.to)) {
    console.error(`이미 존재합니다: ${path.relative(process.cwd(), t.to)}`);
    process.exit(1);
  }
}
for (const t of targets) {
  const template = readFileSync(path.join(CONTENT_DIR, "templates", t.from), "utf8");
  writeFileSync(t.to, template.replaceAll("__CASE_ID__", id), { flag: "wx" });
  console.log(`created ${path.relative(process.cwd(), t.to)}`);
}
