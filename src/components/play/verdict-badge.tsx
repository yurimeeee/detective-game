import { cn } from "@/lib/utils";
import { VERDICT_LABELS, type Verdict } from "@/shared/game";

const VERDICT_STYLES: Record<Verdict, string> = {
  YES: "bg-primary text-primary-foreground",
  NO: "bg-destructive text-destructive-foreground",
  IRRELEVANT: "border border-border text-muted-foreground",
  CLARIFY: "bg-accent text-accent-foreground",
  UNKNOWN: "border border-border text-muted-foreground",
};

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold",
        VERDICT_STYLES[verdict],
      )}
    >
      {VERDICT_LABELS[verdict]}
    </span>
  );
}
