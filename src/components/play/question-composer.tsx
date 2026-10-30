"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { QUESTION_MAX_LENGTH } from "@/shared/game";

type QuestionComposerProps = {
  /** false를 반환하면 전송하지 않은 것으로 보고 입력을 유지한다. */
  onSubmit: (question: string) => boolean | void;
  disabled?: boolean;
  /** 비활성 사유(질문 소진 등). 스크린리더에도 전달된다. */
  disabledReason?: string;
};

export function QuestionComposer({ onSubmit, disabled, disabledReason }: QuestionComposerProps) {
  const [value, setValue] = useState("");
  const inputId = useId();
  const counterId = useId();
  const reasonId = useId();

  const trimmed = value.trim();
  const canSubmit = !disabled && trimmed.length > 0;

  function submit() {
    if (!canSubmit) return;
    if (onSubmit(trimmed) !== false) setValue("");
  }

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <label htmlFor={inputId} className="sr-only">
          질문 입력
        </label>
        <Textarea
          id={inputId}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          maxLength={QUESTION_MAX_LENGTH}
          rows={1}
          disabled={disabled}
          placeholder={disabled ? disabledReason : "예/아니오로 답할 수 있게 질문하세요"}
          aria-describedby={disabled && disabledReason ? `${counterId} ${reasonId}` : counterId}
          className="max-h-32 min-h-11 resize-none text-base"
        />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span id={reasonId}>{disabled ? disabledReason : "Enter 전송 · Shift+Enter 줄바꿈"}</span>
          <span id={counterId} aria-live="polite">
            {value.length}/{QUESTION_MAX_LENGTH}
          </span>
        </div>
      </div>
      <Button type="submit" size="lg" className="mb-5 h-11 px-4" disabled={!canSubmit}>
        질문하기
      </Button>
    </form>
  );
}
