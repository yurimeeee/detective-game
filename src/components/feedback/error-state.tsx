import { cn } from "@/lib/utils";

type ErrorStateProps = {
  title?: string;
  /** 사용자에게 보여 줄 안전한 문구만 전달한다. 서버 오류 원문·스택을 넣지 않는다. */
  description?: string;
  action?: React.ReactNode;
  className?: string;
};

export function ErrorState({
  title = "문제가 발생했습니다",
  description = "잠시 후 다시 시도해 주세요.",
  action,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border border-destructive/60 bg-destructive/15 px-6 py-12 text-center",
        className,
      )}
    >
      <p className="text-base font-semibold text-destructive-text">{title}</p>
      <p className="max-w-md text-sm text-foreground">{description}</p>
      {action}
    </div>
  );
}
