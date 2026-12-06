"use client";

import { UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-provider";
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

/** 로그인된 경우에만 표시. 익명 계정은 로그아웃하면 기록에 다시 접근할 수 없음을 경고한다. */
export function AuthMenu() {
  const { status, signOut } = useAuth();
  const [open, setOpen] = useState(false);

  if (status !== "signed-in") return null;

  async function handleSignOut() {
    try {
      await signOut();
      setOpen(false);
      toast.success("로그아웃했습니다.");
    } catch {
      toast.error("로그아웃하지 못했습니다. 다시 시도해 주세요.");
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button variant="ghost" size="lg" className="h-10 text-muted-foreground">
            <UserRound aria-hidden="true" className="sm:hidden" />
            <span className="sr-only sm:not-sr-only">익명 플레이어</span>
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>로그아웃할까요?</AlertDialogTitle>
          <AlertDialogDescription>
            익명 계정은 로그아웃하면 지금까지의 진행 기록에 다시 접근할 수 없습니다.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>취소</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={handleSignOut}>
            로그아웃
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
