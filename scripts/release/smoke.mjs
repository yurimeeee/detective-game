#!/usr/bin/env node
// 배포 후 스모크. 공개 경로만 읽고 인증 없는 요청이 거부되는지 본다. 계정·데이터를 만들지 않고 AI를 호출하지 않는다.
//   pnpm smoke:deploy <baseUrl> [--min-cases=6]
const SECRET_FIELDS = ["solution", "facts", "hints", "scoringRubric", "qaExamples", "keyClues"];
const REQUIRED_HEADERS = {
  "content-security-policy": "frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "strict-transport-security": "max-age=",
};

const [baseUrl, ...flags] = process.argv.slice(2);
if (!baseUrl) {
  console.error("사용법: pnpm smoke:deploy <baseUrl> [--min-cases=6]");
  process.exit(2);
}
const minCases = Number(flags.find((f) => f.startsWith("--min-cases="))?.split("=")[1] ?? 1);
const failures = [];
const check = (ok, label) => {
  console.log(`${ok ? "통과" : "실패"} ${label}`);
  if (!ok) failures.push(label);
};
const get = (path, init) => fetch(new URL(path, baseUrl), { redirect: "manual", ...init });

const url = new URL(baseUrl);
const local = ["localhost", "127.0.0.1"].includes(url.hostname);
check(local || url.protocol === "https:", "HTTPS 사용");

for (const path of ["/", "/cases"]) {
  const res = await get(path);
  check(res.status === 200, `${path} 200`);
  for (const [name, expected] of Object.entries(REQUIRED_HEADERS)) {
    check((res.headers.get(name) ?? "").includes(expected), `${path} 헤더 ${name}`);
  }
  check(!res.headers.has("x-powered-by"), `${path} x-powered-by 없음`);
}

const list = await get("/api/cases");
check(list.status === 200, "/api/cases 200");
check((list.headers.get("cache-control") ?? "").includes("no-store"), "/api/cases 캐시 금지");
const text = await list.text();
const cases = list.ok ? JSON.parse(text).cases : [];
check(Array.isArray(cases) && cases.length >= minCases, `공개 사건 ${minCases}개 이상`);
for (const field of SECRET_FIELDS) {
  check(!text.includes(`"${field}"`), `/api/cases에 ${field} 없음`);
}

for (const [method, path] of [
  ["POST", "/api/sessions"],
  ["GET", "/api/me"],
  ["GET", "/api/me/sessions"],
  ["POST", "/api/sessions/smoke-session/questions"],
  ["GET", "/api/sessions/smoke-session/result"],
]) {
  const res = await get(path, { method, ...(method === "POST" ? { body: "{}" } : {}) });
  check(res.status === 401, `토큰 없는 ${method} ${path} 401`);
}

const missing = await get("/this-page-does-not-exist");
check(missing.status === 404, "없는 경로 404");

console.log(failures.length > 0 ? `결과: 실패 ${failures.length}건` : "결과: 통과");
process.exit(failures.length > 0 ? 1 : 0);
