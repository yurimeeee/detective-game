import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";

import { parseAiEnv } from "@/server/env";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { describeError } from "@/server/http/redact";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import { RateLimitDocSchema } from "@/server/schemas/session-docs";

export const MINUTE_MS = 60_000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

/** 사용자별 분당 요청 수. 사람이 정상적으로 쓸 때 닿지 않는 값이고, 자동 저장(노트)은 여유를 더 둔다. */
export const REQUEST_LIMITS = {
  session: 10,
  question: 30,
  hint: 20,
  note: 60,
  submit: 10,
  giveUp: 10,
  feedback: 5,
} as const;

export type RequestScope = keyof typeof REQUEST_LIMITS;

/** 사용자별 하루 실제 AI 호출 수. 전역 상한을 한 사용자가 다 쓰지 못하게 한다. */
export const USER_DAILY_AI_LIMITS = { judge: 300, grade: 30 } as const;

export type AiCallKind = keyof typeof USER_DAILY_AI_LIMITS;

/** 전역 상한의 이 비율에 처음 닿을 때 경고 로그를 남긴다(비용 알림의 기준). */
const BUDGET_WARNING_RATIO = 0.8;

type Quota = { key: string; limit: number; windowMs: number };

export type QuotaResult =
  { ok: true; counts: number[] } | { ok: false; blocked: Quota; retryAfterSeconds: number };

/** 고정 윈도우 문서 ID: 시각을 윈도우 길이로 나눈 몫이 같으면 같은 카운터를 쓴다. */
export function quotaDocId(key: string, windowMs: number, now: Date): string {
  return `${key}_${Math.floor(now.getTime() / windowMs)}`;
}

/**
 * 여러 한도를 하나의 트랜잭션으로 함께 소비한다. 하나라도 넘으면 아무것도 늘리지 않는다.
 * 저장소 오류는 그대로 던져 요청을 실패시킨다: 한도를 확인할 수 없으면 AI를 호출하지 않는다.
 */
export async function consumeQuotas(
  quotas: Quota[],
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<QuotaResult> {
  const refs = quotas.map((q) =>
    db.collection(COLLECTIONS.rateLimits).doc(quotaDocId(q.key, q.windowMs, now)),
  );
  return db.runTransaction(async (tx): Promise<QuotaResult> => {
    const snaps = await tx.getAll(...refs);
    const counts = snaps.map((snap) =>
      snap.exists ? parseSnapshot(RateLimitDocSchema, snap).count : 0,
    );

    const blockedIndex = quotas.findIndex((q, i) => counts[i] >= q.limit);
    if (blockedIndex >= 0) {
      const blocked = quotas[blockedIndex];
      const elapsed = now.getTime() % blocked.windowMs;
      return {
        ok: false,
        blocked,
        retryAfterSeconds: Math.ceil((blocked.windowMs - elapsed) / 1000),
      };
    }

    quotas.forEach((q, i) => {
      const windowEnd = Math.ceil((now.getTime() + 1) / q.windowMs) * q.windowMs;
      tx.set(
        refs[i],
        RateLimitDocSchema.parse({
          count: counts[i] + 1,
          // TTL 정책으로 지워진다. 윈도우가 끝난 뒤의 문서는 다시 읽히지 않는다.
          expiresAt: new Date(windowEnd + q.windowMs),
        }),
      );
    });
    return { ok: true, counts: counts.map((c) => c + 1) };
  });
}

/** 변경 API 공통 레이트 리밋. 인증 직후, 본문 처리 전에 부른다(잘못된 요청도 횟수에 포함). */
export async function enforceRateLimit(
  uid: string,
  scope: RequestScope,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<void> {
  const result = await consumeQuotas(
    [{ key: `${uid}_${scope}`, limit: REQUEST_LIMITS[scope], windowMs: MINUTE_MS }],
    now,
    db,
  );
  if (!result.ok) {
    throw new ApiError("RATE_LIMITED", undefined, `request limit: ${scope}`, {
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
}

// 하루 윈도우는 UTC 기준이라 한국 시간 오전 9시에 초기화된다.
const USER_BUDGET_MESSAGE =
  "오늘 사용할 수 있는 횟수를 모두 썼습니다. 매일 오전 9시(한국 시간)에 다시 채워집니다.";
const GLOBAL_BUDGET_MESSAGE =
  "오늘 준비된 판정 용량이 모두 소진되었습니다. 횟수는 차감되지 않았고, 매일 오전 9시(한국 시간)에 다시 채워집니다.";
const BUDGET_BUSY_MESSAGE =
  "요청이 몰려 처리하지 못했습니다. 횟수는 차감되지 않았으니 다시 시도해 주세요.";

function globalLimit(kind: AiCallKind): number {
  const env = parseAiEnv(process.env);
  return kind === "judge" ? env.dailyJudgeLimit : env.dailyGradeLimit;
}

/**
 * 실제 AI 호출 한 번의 예산을 쓴다(ADR-023). 예약 후, 호출 직전에 부른다:
 * 저장된 응답을 돌려주는 재시도와 예약에 실패한 요청은 호출이 없으므로 세지 않는다.
 * 과금되지 않은 실패는 refundAiBudget으로 되돌린다. 전역 문서 경합으로 재시도까지 실패하면 503이다.
 */
export async function consumeAiBudget(
  uid: string,
  kind: AiCallKind,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
  limit: number = globalLimit(kind),
): Promise<void> {
  const userKey = `${uid}_ai-${kind}`;
  const globalKey = `global_ai-${kind}`;
  const result = await consumeQuotas(
    [
      { key: userKey, limit: USER_DAILY_AI_LIMITS[kind], windowMs: DAY_MS },
      { key: globalKey, limit, windowMs: DAY_MS },
    ],
    now,
    db,
  ).catch((error: unknown) => {
    if (error instanceof ApiError) throw error;
    throw new ApiError("UNAVAILABLE", BUDGET_BUSY_MESSAGE, `budget check: ${describeError(error)}`);
  });
  if (!result.ok) {
    const options = { retryAfterSeconds: result.retryAfterSeconds };
    if (result.blocked.key === userKey) {
      throw new ApiError("RATE_LIMITED", USER_BUDGET_MESSAGE, `user ai budget: ${kind}`, options);
    }
    throw new ApiError("UNAVAILABLE", GLOBAL_BUDGET_MESSAGE, `global ai budget: ${kind}`, options);
  }
  const used = result.counts[1];
  if (used === Math.ceil(limit * BUDGET_WARNING_RATIO)) {
    console.warn(`[budget] global ai budget warning kind=${kind} used=${used} limit=${limit}`);
  }
}

/**
 * 과금되지 않은 호출의 예산을 되돌린다. `now`는 consumeAiBudget에 준 값이어야 같은 윈도우를 고친다.
 * 인증 오류나 API 장애가 그날 예산을 모두 태우지 않게 하기 위해서다. 실패해도 안전한 쪽(덜 쓰게 됨)이라 요청을 막지 않는다.
 */
export async function refundAiBudget(
  uid: string,
  kind: AiCallKind,
  now: Date,
  db: Firestore = getAdminDb(),
): Promise<void> {
  const batch = db.batch();
  for (const key of [`${uid}_ai-${kind}`, `global_ai-${kind}`]) {
    batch.update(db.collection(COLLECTIONS.rateLimits).doc(quotaDocId(key, DAY_MS, now)), {
      count: FieldValue.increment(-1),
    });
  }
  await batch.commit().catch((error: unknown) => {
    console.error(`[budget] refund failed kind=${kind}`, describeError(error));
  });
}
