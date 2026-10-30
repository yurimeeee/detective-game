import "server-only";

import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

import { getServerEnv } from "@/server/env";

const APP_NAME = "migung-admin";

export function getAdminApp(): App {
  const existing = getApps().find((app) => app.name === APP_NAME);
  if (existing) return existing;

  const env = getServerEnv();
  // 에뮬레이터 모드에서는 SDK가 FIREBASE_*_EMULATOR_HOST를 읽어 자동 연결하며 자격 증명이 필요 없다.
  const credential =
    env.useEmulator || !env.clientEmail || !env.privateKey
      ? undefined
      : cert({
          projectId: env.projectId,
          clientEmail: env.clientEmail,
          privateKey: env.privateKey,
        });

  return initializeApp(
    { projectId: env.projectId, ...(credential ? { credential } : {}) },
    APP_NAME,
  );
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

// Next는 라우트 핸들러와 페이지를 별도 번들로 묶어 이 모듈이 여러 번 평가될 수 있다. 모듈 변수 대신
// 인스턴스 자체에 전역 심볼로 표시해, settings()(첫 사용 전 한 번만 허용)를 중복 호출하지 않는다.
const CONFIGURED = Symbol.for("migung.firestore.configured");

export function getAdminDb(): Firestore {
  const db = getFirestore(getAdminApp()) as Firestore & { [CONFIGURED]?: true };
  if (!db[CONFIGURED]) {
    // 옵셔널 필드(undefined)는 저장하지 않는다.
    db.settings({ ignoreUndefinedProperties: true });
    db[CONFIGURED] = true;
  }
  return db;
}
