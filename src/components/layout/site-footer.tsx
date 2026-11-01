"use client";

import { usePathname } from "next/navigation";

/** 숨겨진 reCAPTCHA 배지를 대신하는 필수 고지(ADR-030). 플레이 화면은 뷰포트를 꽉 채우므로 넣지 않는다. */
export function SiteFooter() {
  const pathname = usePathname();
  if (pathname.startsWith("/play/")) return null;
  return (
    <footer className="px-4 py-4 pb-[max(1rem,var(--safe-bottom))] text-center text-xs text-muted-foreground">
      <p lang="en">This site is protected by reCAPTCHA.</p>
    </footer>
  );
}
