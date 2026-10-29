# 사건 콘텐츠

| 경로 | 내용 |
|---|---|
| `cases/{id}.json` | 사건 원본(공개 + 비공개). 시드가 `cases` / `caseSecrets/{id}/versions/{v}`로 분리 저장 |
| `regression/{id}.json` | 동의어·부정형 회귀 데이터(group마다 base 1개 + same/negated 변형) |
| `reviews/{id}.md` | 적대적 검토 보고서(CASE-REVIEWER 형식) |
| `templates/` | `pnpm cases:new <id>` 템플릿 |
| `examples/` | 형식 참고용 미검수 예시. **시드 대상 아님** |

## 승인 절차
1. `pnpm cases:new <id>` → 작성 (status `DRAFT`)
2. `pnpm cases:validate` — 구조·일관성 오류 0
3. 적대적 검토(`prompts/CASE-REVIEWER.md`) → `reviews/{id}.md`, 결함 있으면 `REVISE` → 수정 → `DRAFT`
4. **사람 최종 승인**: `validation.status = "APPROVED"`, `reviewedAt`(ISO), `reviewedBy`, `issues: []`
5. `pnpm cases:seed` (에뮬레이터) — APPROVED + 오류 0만 공개. 공개 후 내용 수정은 `contentVersion`을 올린다.

Claude(작성자)는 APPROVED로 바꾸지 않는다.
