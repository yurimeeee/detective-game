// 운영 배포 전 점검. 현재 셸의 환경 변수와 content/ 사건을 검사한다. 네트워크 호출·쓰기는 없다.
//   vercel env pull 등으로 받은 값을 셸에 올린 뒤: pnpm release:check
import { checkReleaseContent, checkReleaseEnv } from "@/server/release-check";

import { loadBundles } from "../cases/load";

const env = checkReleaseEnv(process.env);
const content = checkReleaseContent(loadBundles());
const errors = [...env.errors, ...content.errors];

for (const warning of [...env.warnings, ...content.warnings]) console.log(`경고: ${warning}`);
for (const error of errors) console.log(`오류: ${error}`);
console.log(`공개 가능 사건: ${content.approved.length}개`);
console.log(errors.length > 0 ? "결과: 배포 불가" : "결과: 통과");
process.exit(errors.length > 0 ? 1 : 0);
