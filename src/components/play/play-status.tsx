import { HINT_LEVELS, QUESTION_LIMIT, SUBMIT_ATTEMPT_LIMIT, TARGET_QUESTIONS } from "@/shared/game";

type PlayStatusProps = {
  questionCount: number;
  hintLevel: number;
  attemptCount: number;
};

export function PlayStatus({ questionCount, hintLevel, attemptCount }: PlayStatusProps) {
  const items = [
    { label: "질문", value: `${questionCount}/${QUESTION_LIMIT}` },
    { label: "권장", value: `${TARGET_QUESTIONS}개` },
    { label: "힌트", value: `${hintLevel}/${HINT_LEVELS}` },
    { label: "제출", value: `${attemptCount}/${SUBMIT_ATTEMPT_LIMIT}` },
  ];

  return (
    <dl className="flex items-center gap-4 text-xs" aria-label="진행 상황">
      {items.map((item) => (
        <div key={item.label} className="flex gap-1">
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="font-semibold tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
