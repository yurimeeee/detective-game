"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  connectAuthEmulator,
  initializeAuth,
  type Auth,
} from "firebase/auth";

import { readClientEnv } from "@/lib/firebase/client-env";

// Firestore 클라이언트 SDK는 사용하지 않는다(ADR-003: 모든 데이터 접근은 서버 API 경유).
let authInstance: Auth | undefined;

export function getClientApp(): FirebaseApp {
  if (getApps().length > 0) return getApp();
  const env = readClientEnv();
  return initializeApp({
    apiKey: env.apiKey,
    authDomain: env.authDomain,
    projectId: env.projectId,
    appId: env.appId,
  });
}

export function getClientAuth(): Auth {
  if (authInstance) return authInstance;
  const env = readClientEnv();
  // 기본 IndexedDB 영속화는 비동기 쓰기라 로그아웃 직후 새로고침하면 이전 사용자가 복원되는 경쟁이 있었다.
  // localStorage 영속화는 동기적으로 기록되어 로그인 유지·로그아웃이 결정적이다(ADR-015).
  const auth = initializeAuth(getClientApp(), { persistence: browserLocalPersistence });
  if (env.useEmulator) {
    connectAuthEmulator(auth, `http://${env.authEmulatorHost}`, { disableWarnings: true });
  }
  authInstance = auth;
  return auth;
}
