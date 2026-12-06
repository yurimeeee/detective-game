"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "홈" },
  { href: "/cases", label: "사건 목록" },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** 현재 경로를 모르는 정적 셸(프리렌더)에서는 activePath 없이 렌더한다. */
export function MainNavLinks({ activePath }: { activePath?: string }) {
  return (
    <nav aria-label="주요 메뉴">
      <ul className="flex items-center gap-1">
        {NAV_ITEMS.map((item) => {
          const active = activePath !== undefined && isActive(activePath, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center rounded-md px-2 text-sm font-medium whitespace-nowrap transition-colors hover:bg-accent sm:px-3",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** usePathname()은 런타임 URL 데이터이므로 <Suspense> 안에서 렌더해야 한다(Cache Components). */
export function MainNav() {
  return <MainNavLinks activePath={usePathname()} />;
}
