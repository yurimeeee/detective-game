import { Badge } from "@/components/ui/badge";
import { VerdictBadge } from "@/components/play/verdict-badge";
import type { PublicQuestion } from "@/shared/game";

type MessageListProps = {
  messages: PublicQuestion[];
  /** 첫 메시지의 질문 번호. 이전 기록을 아직 불러오지 않았으면 1보다 크다. */
  startNumber?: number;
};

export function MessageList({ messages, startNumber = 1 }: MessageListProps) {
  if (messages.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        예/아니오로 답할 수 있는 질문으로 시작해 보세요.
      </p>
    );
  }

  return (
    <ol className="flex flex-col gap-4">
      {messages.map((m, index) => (
        <li key={m.id} className="flex flex-col gap-2">
          <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-accent px-4 py-2 text-sm break-words">
            <span className="sr-only">질문 {startNumber + index}: </span>
            {m.text}
          </div>
          <div className="flex max-w-[85%] flex-col items-start gap-1.5 self-start rounded-2xl rounded-bl-sm bg-card px-4 py-2 text-sm">
            <span className="sr-only">판정: </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <VerdictBadge verdict={m.verdict} />
              {m.isKeyClue ? <Badge variant="outline">핵심 단서</Badge> : null}
            </div>
            <p className="break-words">{m.message}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
