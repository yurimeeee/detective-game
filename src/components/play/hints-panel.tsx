"use client";

import { Button } from "@/components/ui/button";
import { EARLY_HINT_COST, HINT_EVERY, HINT_LEVELS, type PublicHint } from "@/shared/game";

type HintsPanelProps = {
  hints: PublicHint[];
  hintLevel: number;
  questionCount: number;
  loadFailed: boolean;
  revealing: boolean;
  ended: boolean;
  reveal: () => void;
  reload: () => void;
};

/** 공개된 힌트와 다음 단계를 먼저 여는 버튼. 힌트 원문은 공개된 뒤에만 이 화면으로 전달된다. */
export function HintsPanel({
  hints,
  hintLevel,
  questionCount,
  loadFailed,
  revealing,
  ended,
  reveal,
  reload,
}: HintsPanelProps) {
  const loading = hints.length < hintLevel && !loadFailed;
  const canReveal = !ended && !loadFailed && !loading && hintLevel < HINT_LEVELS;
  const questionsLeft = (hintLevel + 1) * HINT_EVERY - questionCount;

  return (
    <div className="flex flex-col gap-3 text-sm">
      {loadFailed ? (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p>공개한 힌트를 불러오지 못했습니다.</p>
          <Button variant="outline" size="sm" onClick={reload}>
            다시 불러오기
          </Button>
        </div>
      ) : null}
      {loading ? <p className="text-muted-foreground">불러오는 중…</p> : null}

      <ol aria-label="공개한 힌트" aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {hints.map((hint) => (
          <li key={hint.level} className="rounded-md bg-accent px-3 py-2 break-words">
            <span className="block text-xs font-semibold text-muted-foreground">
              힌트 {hint.level}
            </span>
            {hint.text}
          </li>
        ))}
      </ol>

      {canReveal ? (
        <div className="flex flex-col items-start gap-1.5">
          <Button variant="outline" size="lg" onClick={reveal} disabled={revealing}>
            {revealing ? "공개하는 중…" : `힌트 ${hintLevel + 1} 공개 (-${EARLY_HINT_COST}점)`}
          </Button>
          <p className="text-xs text-muted-foreground">
            질문 {questionsLeft}개를 더 하면 무료로 열립니다. 먼저 보면 최종 점수에서{" "}
            {EARLY_HINT_COST}점이 깎입니다.
          </p>
        </div>
      ) : null}
      {hintLevel >= HINT_LEVELS ? (
        <p className="text-xs text-muted-foreground">힌트를 모두 공개했습니다.</p>
      ) : null}
      {ended && hintLevel === 0 ? (
        <p className="text-xs text-muted-foreground">공개한 힌트가 없습니다.</p>
      ) : null}
    </div>
  );
}
