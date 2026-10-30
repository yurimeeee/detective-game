"use client";

import {
  onIdTokenChanged,
  signInAnonymously,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isRetryableAuthError } from "@/lib/auth-errors";
import { getAppCheckToken } from "@/lib/firebase/app-check";
import { getClientAuth } from "@/lib/firebase/client";
import { readClientEnv } from "@/lib/firebase/client-env";
import { retry } from "@/lib/retry";

export type AuthStatus = "loading" | "signed-out" | "signed-in" | "error";

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  error: unknown;
  /** 로그인되어 있지 않으면 익명 로그인한다(네트워크 오류는 최대 3회 재시도). */
  ensureSignedIn: () => Promise<User>;
  signOut: () => Promise<void>;
  /** Bearer 토큰을 붙여 요청한다. 401이면 토큰을 강제 갱신해 한 번 재시도한다. */
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// 공개 설정은 빌드 시 인라인되므로 서버·클라이언트에서 동일하게 판정된다(하이드레이션 불일치 없음).
const configError: unknown = (() => {
  try {
    readClientEnv();
    return null;
  } catch (e) {
    return e;
  }
})();

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(configError ? "error" : "loading");
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<unknown>(configError);
  const pendingSignIn = useRef<Promise<User> | null>(null);

  useEffect(() => {
    if (configError) {
      // 설정 누락 등. 원인은 콘솔에만 남긴다.
      console.error(configError);
      return;
    }
    // onIdTokenChanged: 로그인/로그아웃과 토큰 갱신을 모두 받는다. 새로고침 후 저장된 세션도 복원된다.
    return onIdTokenChanged(getClientAuth(), (next) => {
      setUser(next);
      setStatus(next ? "signed-in" : "signed-out");
    });
  }, []);

  const ensureSignedIn = useCallback(async () => {
    const auth = getClientAuth();
    if (auth.currentUser) return auth.currentUser;
    // 동시에 여러 번 호출돼도 익명 계정을 하나만 만든다.
    pendingSignIn.current ??= retry(() => signInAnonymously(auth).then((c) => c.user), {
      attempts: 3,
      baseDelayMs: 500,
      shouldRetry: isRetryableAuthError,
    })
      .then((signedIn) => {
        setError(null);
        return signedIn;
      })
      .catch((e: unknown) => {
        setError(e);
        throw e;
      })
      .finally(() => {
        pendingSignIn.current = null;
      });
    return pendingSignIn.current;
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(getClientAuth());
  }, []);

  const authFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const current = await ensureSignedIn();
      const send = async (forceRefresh: boolean) => {
        const headers = new Headers(init.headers);
        headers.set("authorization", `Bearer ${await current.getIdToken(forceRefresh)}`);
        const appCheckToken = await getAppCheckToken();
        if (appCheckToken) headers.set("x-firebase-appcheck", appCheckToken);
        return fetch(input, { ...init, headers });
      };
      const response = await send(false);
      return response.status === 401 ? send(true) : response;
    },
    [ensureSignedIn],
  );

  const value = useMemo(
    () => ({ status, user, error, ensureSignedIn, signOut, authFetch }),
    [status, user, error, ensureSignedIn, signOut, authFetch],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}
