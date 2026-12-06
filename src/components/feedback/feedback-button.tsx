"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { submitFeedback } from "@/features/session/session-api";
import { apiErrorMessage, newRequestId } from "@/lib/api-client";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_MAX_LENGTH,
  type FeedbackCategory,
} from "@/shared/game";

/** 베타 피드백 입력. 실패 후 같은 내용을 다시 보내면 같은 requestId를 써서 한 건만 저장된다. */
export function FeedbackButton({
  sessionId,
  className,
}: {
  sessionId: string;
  className?: string;
}) {
  const { authFetch } = useAuth();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("JUDGMENT");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const unsent = useRef<{ key: string; requestId: string } | null>(null);
  const messageId = useId();
  const trimmed = message.trim();

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!trimmed || pending) return;
    const key = `${category}:${trimmed}`;
    const requestId = unsent.current?.key === key ? unsent.current.requestId : newRequestId();
    unsent.current = { key, requestId };
    setPending(true);
    try {
      await submitFeedback(authFetch, sessionId, { category, message: trimmed, requestId });
      unsent.current = null;
      setMessage("");
      setOpen(false);
      toast.success("보내 주셔서 감사합니다.");
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="ghost" size="sm" className={className} onClick={() => setOpen(true)}>
        의견 보내기
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="sm:mx-auto sm:max-w-lg">
          <SheetTitle>의견 보내기</SheetTitle>
          <form onSubmit={send} className="flex flex-col gap-3">
            <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
              <legend className="mb-2 text-sm font-medium">어떤 내용인가요?</legend>
              {FEEDBACK_CATEGORIES.map((value) => (
                <label key={value} className="flex min-h-6 items-center gap-1.5 text-sm">
                  <input
                    type="radio"
                    name="feedback-category"
                    value={value}
                    checked={category === value}
                    onChange={() => setCategory(value)}
                  />
                  {FEEDBACK_CATEGORY_LABELS[value]}
                </label>
              ))}
            </fieldset>
            <label htmlFor={messageId} className="text-sm font-medium">
              내용
            </label>
            <Textarea
              id={messageId}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={FEEDBACK_MAX_LENGTH}
              rows={4}
              placeholder="어떤 질문이나 화면에서 그랬는지 적어 주세요. 개인정보는 쓰지 마세요."
            />
            <div className="flex justify-end">
              <Button type="submit" size="lg" disabled={!trimmed || pending}>
                {pending ? "보내는 중…" : "보내기"}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}
