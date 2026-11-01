"use client";

import type { AppCheck } from "firebase/app-check";

import { getClientApp } from "@/lib/firebase/client";

let instance: Promise<AppCheck> | undefined;

/** reCAPTCHA 키가 설정된 경우에만 App Check를 불러온다(ADR-024, ADR-030). 없으면 번들·요청에 영향이 없다. */
export async function getAppCheckToken(): Promise<string | null> {
  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  if (!siteKey) return null;
  instance ??= import("firebase/app-check").then(
    ({ initializeAppCheck, ReCaptchaEnterpriseProvider }) =>
      initializeAppCheck(getClientApp(), {
        provider: new ReCaptchaEnterpriseProvider(siteKey),
        isTokenAutoRefreshEnabled: true,
      }),
  );
  try {
    const { getToken } = await import("firebase/app-check");
    return (await getToken(await instance)).token;
  } catch {
    // 토큰 없이 보내면 서버가 강제 여부에 따라 판단한다.
    return null;
  }
}
