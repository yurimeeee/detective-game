#!/usr/bin/env node
// `next build` 후 브라우저로 전송되는 정적 산출물(.next/static)에 서버 전용 코드나 비밀이 섞였는지 검사한다.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(".next/static");
const FORBIDDEN = [
  {
    label: "firebase-admin",
    pattern: /firebase-admin|google-auth-library|@google-cloud\/firestore/,
  },
  { label: "private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    label: "server env name",
    pattern: /FIREBASE_PRIVATE_KEY|FIREBASE_CLIENT_EMAIL|ANTHROPIC_API_KEY/,
  },
  { label: "anthropic key", pattern: /sk-ant-[A-Za-z0-9_-]{10,}/ },
  { label: "server module", pattern: /src\/server\// },
  // 서버 전용 모듈에만 있는 고유 문자열(압축 후에도 남는 리터럴). 클라이언트로 섞이면 탐지된다.
  { label: "server schema (case-docs)", pattern: /rubric points must sum to 100/ },
  { label: "server env (env.ts)", pattern: /required outside the emulator/ },
  { label: "server repo (sessions)", pattern: /session owned by another user/ },
  { label: "server repo (rate limit)", pattern: /global_ai-/ },
  { label: "anthropic sdk", pattern: /@anthropic-ai\/sdk|api\.anthropic\.com/ },
  { label: "judge prompt", pattern: /MIGUNG_JUDGE_PROMPT/ },
  { label: "grader prompt", pattern: /MIGUNG_GRADER_PROMPT/ },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(js|css|json|txt|html)$/.test(name)) yield full;
  }
}

let files = 0;
const hits = [];
try {
  for (const file of walk(ROOT)) {
    files++;
    const text = readFileSync(file, "utf8");
    for (const { label, pattern } of FORBIDDEN) {
      if (pattern.test(text)) hits.push(`${path.relative(process.cwd(), file)}: ${label}`);
    }
  }
} catch (error) {
  console.error(
    `[check-client-bundle] ${ROOT} 를 읽을 수 없습니다. 먼저 pnpm build 를 실행하세요.`,
    error.message,
  );
  process.exit(1);
}

if (files === 0) {
  console.error("[check-client-bundle] 검사할 파일이 없습니다.");
  process.exit(1);
}
if (hits.length > 0) {
  console.error(`[check-client-bundle] 금지 항목 발견:\n${hits.join("\n")}`);
  process.exit(1);
}
console.log(`[check-client-bundle] OK — ${files}개 파일에서 금지 항목 없음`);
