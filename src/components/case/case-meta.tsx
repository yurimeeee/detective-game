import { Badge } from "@/components/ui/badge";
import { DIFFICULTY_LABELS, GENRE_LABELS, type PublicCaseSummary } from "@/shared/case";

export function CaseMeta({ caseSummary }: { caseSummary: PublicCaseSummary }) {
  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label="사건 정보">
      <li>
        <Badge variant="secondary" className="bg-primary/15 text-primary">
          {GENRE_LABELS[caseSummary.genre]}
        </Badge>
      </li>
      <li>
        <Badge variant="outline">난이도 {DIFFICULTY_LABELS[caseSummary.difficulty]}</Badge>
      </li>
      <li className="text-xs text-muted-foreground">약 {caseSummary.estimatedMinutes}분</li>
      <li className="text-xs text-muted-foreground">키워드 {caseSummary.keywordCount}개</li>
    </ul>
  );
}
