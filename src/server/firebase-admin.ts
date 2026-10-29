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

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}
