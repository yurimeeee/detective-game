"use client";

import { useId } from "react";

import type { NoteSaveStatus } from "@/components/play/use-note";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NOTE_MAX_LENGTH } from "@/shared/game";

type NotePanelProps = {
  body: string;
  loaded: boolean;
  loadFailed: boolean;
  status: NoteSaveStatus;
  change: (text: string) => void;
  flush: () => void;
  reload: () => void;
};

const STATUS_LABEL: Record<NoteSaveStatus, string> = {
  idle: "입력하면 자동으로 저장됩니다",
  saving: "저장 중…",
  saved: "저장됨",
  error: "저장하지 못했습니다",
};

/** 개인 노트. 판정 AI에는 전달되지 않는다. */
export function NotePanel({
  body,
  loaded,
  loadFailed,
  status,
  change,
  flush,
  reload,
}: NotePanelProps) {
  const inputId = useId();
  const statusId = useId();

  if (loadFailed) {
    return (
      <div className="flex flex-col items-start gap-2 text-sm" role="alert">
        <p>노트를 불러오지 못했습니다.</p>
        <Button variant="outline" size="sm" onClick={reload}>
          다시 불러오기
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="sr-only">
        추리 노트 입력
      </label>
      <Textarea
        id={inputId}
        value={body}
        onChange={(e) => change(e.target.value)}
        onBlur={flush}
        maxLength={NOTE_MAX_LENGTH}
        rows={6}
        disabled={!loaded}
        placeholder={
          loaded ? "나만 볼 수 있는 메모입니다. 판정 AI에는 전달되지 않습니다." : "불러오는 중…"
        }
        aria-describedby={statusId}
        className="min-h-32 resize-y text-base"
      />
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span id={statusId} role="status">
          {STATUS_LABEL[status]}
        </span>
        {status === "error" ? (
          <Button variant="outline" size="sm" onClick={flush}>
            다시 저장
          </Button>
        ) : (
          <span>
            {body.length}/{NOTE_MAX_LENGTH}
          </span>
        )}
      </div>
    </div>
  );
}
