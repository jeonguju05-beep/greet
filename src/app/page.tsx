"use client";

import Link from "next/link";
import { Card, Chip, LinkButton } from "@/components/ui";
import {
  isUnlocked,
  STAGE1_GOAL,
  STAGE2_GOAL,
  STAGE3_GOAL,
  streak,
  useAppState,
  useHydrated,
  type AppState,
} from "@/lib/progress";
import { ATTITUDE_LABEL, GRADE_LABEL } from "@/lib/attitude-types";

type StageInfo = {
  n: 1 | 2 | 3 | 4;
  name: string;
  desc: string;
  href: string;
  progress: (s: AppState) => string;
};

const STAGES: StageInfo[] = [
  {
    n: 1,
    name: "스피킹 코치",
    desc: "호흡하고, 문장을 소리 내어 읽고, 한 문장부터 30초 답변까지",
    href: "/coach",
    progress: (s) => `30초 답변 ${Math.min(s.stage1Wins, STAGE1_GOAL)}/${STAGE1_GOAL}`,
  },
  {
    n: 2,
    name: "답변 빌더",
    desc: "키워드 3개로 답변 뼈대를 만들고, 보며 말하기 → 가리고 말하기",
    href: "/builder",
    progress: (s) => `답변 노트 ${Math.min(s.notes.length, STAGE2_GOAL)}/${STAGE2_GOAL}`,
  },
  {
    n: 3,
    name: "모의면접 검사",
    desc: "카메라로 시선·표정·자세·제스처를 인식해 면접 태도를 판정해요",
    href: "/interview",
    progress: (s) => `모의면접 ${Math.min(s.mockCount, STAGE3_GOAL)}/${STAGE3_GOAL}`,
  },
  {
    n: 4,
    name: "실전 AI 면접",
    desc: "시간 제한, 힌트 없음, 압박 꼬리질문 (다음 버전에서 열려요)",
    href: "#",
    progress: () => "준비 중",
  },
];

export default function Home() {
  const s = useAppState();
  const hydrated = useHydrated();

  if (hydrated && !s.onboarded) return <Welcome />;

  const days = hydrated ? streak(s.practiceDays) : 0;
  const current = ([3, 2, 1] as const).find((n) => isUnlocked(s, n)) ?? 1;
  const last = s.sessions[0];

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8 sm:px-6">
      <header className="mb-6 flex items-center justify-between">
        <p className="text-xl font-bold text-brand">greet</p>
        <Link href="/settings" className="rounded-full bg-black/5 px-3 py-2 text-sm font-semibold text-muted hover:bg-black/10">
          편안함 설정
        </Link>
      </header>

      <section className="mb-6">
        <h1 className="text-2xl font-bold sm:text-3xl">오늘도 한 계단만 올라가요</h1>
        <p className="mt-1 text-muted">
          {days > 0 ? `${days}일째 이어서 연습하고 있어요.` : "오늘 첫 연습을 시작해볼까요? 5분이면 충분해요."}
        </p>
      </section>

      <Card className="mb-6 bg-brand-soft border-transparent">
        <p className="text-sm font-semibold text-brand-deep">다음에 하면 좋은 연습</p>
        <p className="mt-1 text-lg font-bold">
          {current === 1 && "스피킹 코치에서 30초 답변 하나"}
          {current === 2 && "답변 빌더에서 내 답변 노트 하나 만들기"}
          {current === 3 && "모의면접 검사 한 번 (약 5분)"}
        </p>
        <LinkButton href={STAGES[current - 1].href} className="mt-4">
          시작하기
        </LinkButton>
      </Card>

      {hydrated && (
        <Link href="/resume" className="mb-6 block rounded-3xl">
          <Card className="flex items-center gap-4 hover:border-brand">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sun-soft text-xl" aria-hidden>
              📄
            </span>
            <div className="min-w-0 flex-1">
              {s.profile ? (
                <>
                  <p className="font-bold">{s.profile.jobTitle} 맞춤 질문 {s.profile.questions.length}개</p>
                  <p className="text-sm text-muted">이력서로 만든 질문이 연습과 모의면접에 나와요</p>
                </>
              ) : (
                <>
                  <p className="font-bold">이력서 올리고 맞춤 질문 받기</p>
                  <p className="text-sm text-muted">내 경험과 직무에 맞춘 면접 질문으로 연습해요</p>
                </>
              )}
            </div>
            <span className="shrink-0 text-sm font-semibold text-brand">{s.profile ? "보기" : "올리기"}</span>
          </Card>
        </Link>
      )}

      <ol className="space-y-3" aria-label="연습 단계">
        {STAGES.map((st) => {
          const open = isUnlocked(s, st.n);
          const inner = (
            <Card className={`flex items-center gap-4 ${open ? "hover:border-brand" : "opacity-60"}`}>
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold ${
                  open ? "bg-brand text-white" : "bg-line text-muted"
                }`}
              >
                {st.n}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-lg font-bold">{st.name}</p>
                  {!open && st.n !== 4 && <Chip>이전 단계를 마치면 열려요</Chip>}
                  {st.n === 4 && <Chip tone="info">v2</Chip>}
                </div>
                <p className="text-sm text-muted">{st.desc}</p>
              </div>
              <span className="hidden shrink-0 text-sm font-semibold text-muted sm:block">{st.progress(s)}</span>
            </Card>
          );
          return (
            <li key={st.n}>
              {open && st.n !== 4 ? <Link href={st.href} className="block rounded-3xl">{inner}</Link> : inner}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm text-muted">언제든 아래 단계로 내려가 다시 연습할 수 있어요.</p>

      {last && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold">최근 연습</h2>
          <Card>
            <p className="text-sm text-muted">{new Date(last.at).toLocaleString("ko-KR")}</p>
            <p className="mt-1 font-semibold">{last.summary}</p>
            {last.judgments && (
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(last.judgments).map(([k, g]) => (
                  <Chip key={k} tone={g === "good" ? "good" : g === "ok" ? "ok" : g === "practice" ? "practice" : "neutral"}>
                    {ATTITUDE_LABEL[k as keyof typeof ATTITUDE_LABEL]} {GRADE_LABEL[g]}
                  </Chip>
                ))}
              </div>
            )}
          </Card>
        </section>
      )}

      {s.notes.length > 0 && (
        <p className="mt-6">
          <Link href="/builder#notes" className="font-semibold text-brand underline underline-offset-4">
            내 답변 노트 {s.notes.length}개 보기
          </Link>
        </p>
      )}
    </main>
  );
}

function Welcome() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-16">
      <p className="text-xl font-bold text-brand">greet</p>
      <h1 className="mt-4 text-3xl font-bold leading-snug sm:text-4xl">
        말하기가 두려워도 괜찮아요.
        <br />한 문장부터 같이 시작해요.
      </h1>
      <p className="mt-4 text-lg leading-relaxed text-muted">
        greet은 점수로 평가하지 않는 면접 코치예요. 소리 내어 한 문장 말하기부터 시작해서, 준비가 되면 카메라 모의면접까지
        내 속도로 올라가요.
      </p>
      <ul className="mt-6 space-y-2 text-muted">
        <li>· 아무도 보지 않아요. 카메라 영상은 내 기기 안에서만 분석하고 저장하지 않아요.</li>
        <li>· 피드백은 칭찬 하나, 다음에 해볼 것 하나만 드려요.</li>
        <li>· 언제든 쉬운 단계로 돌아갈 수 있어요.</li>
      </ul>
      <LinkButton href="/onboarding" className="mt-8 self-start px-6 py-4 text-lg">
        1분 진단으로 시작하기
      </LinkButton>
    </main>
  );
}
