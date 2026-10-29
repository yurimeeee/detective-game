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

let db: Firestore | undefined;

export function getAdminDb(): Firestore {
  if (db) return db;
  const instance = getFirestore(getAdminApp());
  // 옵셔널 필드(undefined)는 저장하지 않는다. settings()는 첫 사용 전에 한 번만 호출할 수 있다.
  instance.settings({ ignoreUndefinedProperties: true });
  db = instance;
  return db;
}
