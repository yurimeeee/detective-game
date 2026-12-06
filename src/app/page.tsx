import Link from "next/link";

import { PageContainer } from "@/components/layout/page-container";
import { buttonVariants } from "@/components/ui/button";
import { HINT_EVERY, PASS_SCORE, QUESTION_LIMIT, SUBMIT_ATTEMPT_LIMIT } from "@/shared/game";

const STEPS = [
  { title: "사건 선택", body: "사건 목록에서 하나를 고릅니다." },
  {
    title: "질문으로 조사",
    body: `예/아니오로 답할 수 있는 질문을 최대 ${QUESTION_LIMIT}번 던집니다. 질문 ${HINT_EVERY}개마다 힌트가 열립니다.`,
  },
  {
    title: "추리 제출",
    body: `핵심 키워드를 모두 짚어 진상을 서술하고 ${PASS_SCORE}점 이상이면 정답입니다. 최대 ${SUBMIT_ATTEMPT_LIMIT}번 제출할 수 있고, 끝나면 진상이 공개됩니다.`,
  },
];

export default function Home() {
  return (
    <PageContainer className="flex flex-col gap-12">
      <section className="flex flex-col items-start gap-5 py-6 md:py-12">
        <p className="text-sm font-medium tracking-[0.3em] text-primary">MIGUNG</p>
        <h1 className="font-heading text-3xl leading-tight font-bold break-keep md:text-5xl">
          질문으로 진상에 다가가는 추리 게임
        </h1>
        <p className="max-w-xl text-base break-keep text-muted-foreground">
          짧은 사건 도입부만 주어집니다. 질문하면 예·아니오·관계없음 같은 판정이 돌아오고, 이 판정을
          단서 삼아 숨은 이야기를 밝혀냅니다.
        </p>
        <Link
          href="/cases"
          className={buttonVariants({ size: "lg", className: "h-11 px-5 text-base" })}
        >
          사건 둘러보기
        </Link>
      </section>

      <section aria-labelledby="how-to-play" className="flex flex-col gap-4">
        <h2 id="how-to-play" className="text-xl font-semibold">
          진행 방법
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-xl bg-card p-5">
              <p className="text-sm font-semibold text-primary">{i + 1}단계</p>
              <p className="mt-1 font-semibold">{step.title}</p>
              <p className="mt-2 text-sm break-keep text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>
    </PageContainer>
  );
}
