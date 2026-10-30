"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { giveUp, type AuthFetch } from "@/features/session/session-api";
import { apiErrorMessage, newRequestId } from "@/lib/api-client";

/** 되돌릴 수 없으므로 확인을 받는다. 실패 후 재시도는 같은 requestId를 쓴다. */
export function GiveUpButton({
  authFetch,
  sessionId,
  onGaveUp,
  onConflict,
}: {
  authFetch: AuthFetch;
  sessionId: string;
  onGaveUp: () => void;
  onConflict: (error: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const requestId = useRef<string | null>(null);

  async function confirm() {
    requestId.current ??= newRequestId();
    setPending(true);
    try {
      await giveUp(authFetch, sessionId, requestId.current);
      setOpen(false);
      onGaveUp();
    } catch (error) {
      toast.error(apiErrorMessage(error));
      onConflict(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button variant="outline" size="lg">
            포기
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>이 사건을 포기할까요?</AlertDialogTitle>
          <AlertDialogDescription>
            진상이 공개되고 이 세션은 끝납니다. 되돌릴 수 없습니다.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>계속 풀기</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={confirm} disabled={pending}>
            {pending ? "처리 중…" : "포기하고 진상 보기"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
