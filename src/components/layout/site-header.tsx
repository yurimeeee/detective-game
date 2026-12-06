import Link from "next/link";
import { Suspense } from "react";

import { AuthMenu } from "@/components/auth/auth-menu";
import { MainNav, MainNavLinks } from "@/components/layout/main-nav";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 h-(--header-height) border-b border-border bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-2 px-4">
        <Link
          href="/"
          className="flex items-baseline gap-2 rounded-md font-heading text-lg font-bold tracking-[0.12em] text-primary sm:tracking-[0.2em]"
        >
          MIGUNG
          <span className="hidden text-xs font-normal tracking-normal text-muted-foreground sm:inline">
            미궁
          </span>
        </Link>
        <div className="flex items-center gap-1">
          <Suspense fallback={<MainNavLinks />}>
            <MainNav />
          </Suspense>
          <AuthMenu />
        </div>
      </div>
    </header>
  );
}
