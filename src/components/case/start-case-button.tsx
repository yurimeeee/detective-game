"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { authErrorMessage } from "@/lib/auth-errors";

type StartCaseButtonProps = {
  /** 로그인 후 이동할 경로. 세션 생성 API는 STEP 07에서 연결한다. */
  href: string;
};

export function StartCaseButton({ href }: StartCaseButtonProps) {
  const { ensureSignedIn, status } = useAuth();
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function start() {
    setPending(true);
    try {
      await ensureSignedIn();
      router.push(href);
    } catch (error) {
      toast.error(authErrorMessage(error), {
        action: { label: "다시 시도", onClick: () => void start() },
      });
      setPending(false);
    }
  }

  return (
    <Button
      size="lg"
      className="h-11 px-5 text-base"
      onClick={start}
      disabled={pending || status === "loading" || status === "error"}
    >
      {pending ? "준비 중…" : "사건 시작하기"}
    </Button>
  );
}
