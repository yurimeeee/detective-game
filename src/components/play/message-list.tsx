import { VerdictBadge } from "@/components/play/verdict-badge";
import type { Verdict } from "@/shared/game";

export type QuestionMessage = {
  id: string;
  question: string;
  verdict: Verdict;
  message: string;
};

export function MessageList({ messages }: { messages: QuestionMessage[] }) {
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
            <span className="sr-only">질문 {index + 1}: </span>
            {m.question}
          </div>
          <div className="flex max-w-[85%] flex-col items-start gap-1.5 self-start rounded-2xl rounded-bl-sm bg-card px-4 py-2 text-sm">
            <span className="sr-only">판정: </span>
            <VerdictBadge verdict={m.verdict} />
            <p className="break-words">{m.message}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
