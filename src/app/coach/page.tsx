"use client";

import { Suspense, use, useEffect, useState } from "react";
import { RecordPanel } from "@/components/RecordPanel";
import { SampleReading } from "@/components/SampleReading";
import { Button, Card, Chip, LinkButton, PageShell } from "@/components/ui";
import { readAccuracy } from "@/lib/metrics";
import { logSession, STAGE1_GOAL, updateState, useAppState } from "@/lib/progress";
import { ONE_SENTENCE, READ_ALOUD, THIRTY_SECONDS } from "@/lib/questions";
import { speak } from "@/lib/tts";

type Tab = "breath" | "read" | "sample" | "one" | "thirty";

const TABS: { id: Tab; label: string }[] = [
  { id: "breath", label: "1분 호흡" },
  { id: "read", label: "소리 내어 읽기" },
  { id: "sample", label: "예상 답안 읽기" },
  { id: "one", label: "한 문장 말하기" },
  { id: "thirty", label: "30초 답변" },
];

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

/** /coach?tab=sample 처럼 특정 연습으로 바로 들어올 수 있다. 주소는 요청 때만 알 수 있어 Suspense 안에서 읽는다 */
export default function CoachPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Coach initial="breath" />}>
      <CoachFromUrl searchParams={searchParams} />
    </Suspense>
  );
}

function CoachFromUrl({ searchParams }: { searchParams: SearchParams }) {
  const t = use(searchParams).tab;
  return <Coach initial={TABS.some((x) => x.id === t) ? (t as Tab) : "breath"} />;
}

function Coach({ initial }: { initial: Tab }) {
  const s = useAppState();
  const [tab, setTab] = useState<Tab>(initial);

  return (
    <PageShell title="1단계 · 스피킹 코치" subtitle="몸을 풀고, 소리 내고, 한 문장씩 늘려가요.">
      <div role="tablist" aria-label="연습 종류" className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`shrink-0 rounded-full px-4 py-2 font-semibold ${
              tab === t.id ? "bg-brand text-white" : "bg-black/5 text-muted hover:bg-black/10"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "breath" && <Breathing onNext={() => setTab("read")} />}
      {tab === "read" && <ReadAloud slowMode={s.settings.slowMode} rate={s.settings.ttsRate} />}
      {tab === "sample" && <SampleReading
          job={s.job}
          slowMode={s.settings.slowMode}
          rate={s.settings.ttsRate}
          extra={s.profile?.questions}
          name={s.profile?.name}
        />}
      {tab === "one" && <OneSentence slowMode={s.settings.slowMode} rate={s.settings.ttsRate} />}
      {tab === "thirty" && <Thirty slowMode={s.settings.slowMode} wins={s.stage1Wins} rate={s.settings.ttsRate} />}
    </PageShell>
  );
}

/** 4초 들이쉬고, 3초 멈추고, 5초 내쉬기 */
const CYCLE = [
  { label: "코로 천천히 들이쉬어요", sec: 4 },
  { label: "잠깐 멈춰요", sec: 3 },
  { label: "입으로 길게 내쉬어요", sec: 5 },
];

function Breathing({ onNext }: { onNext: () => void }) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const total = 60;

  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const id = window.setInterval(() => {
      const e = (Date.now() - started) / 1000;
      setElapsed(e);
      if (e >= total) {
        window.clearInterval(id);
        setRunning(false);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [running]);

  const inCycle = elapsed % 12;
  const phase = inCycle < 4 ? 0 : inCycle < 7 ? 1 : 2;
  const done = elapsed >= total;

  return (
    <Card className="text-center">
      <p className="text-muted">긴장되면 목소리가 떨리고 말이 빨라져요. 1분만 숨을 고르고 시작해요.</p>
      <div className="my-8 flex h-56 items-center justify-center">
        <div
          className="h-48 w-48 rounded-full bg-brand-soft ring-8 ring-brand/20"
          style={{ animation: running ? "breathe 12s ease-in-out infinite" : "none", transform: running ? undefined : "scale(0.6)" }}
          aria-hidden
        />
      </div>
      <p className="text-xl font-bold" aria-live="polite">
        {running ? CYCLE[phase].label : done ? "잘했어요. 이제 목소리를 내볼까요?" : "준비되면 시작을 눌러요"}
      </p>
      {running && <p className="mt-1 text-muted tabular-nums">{Math.max(0, Math.ceil(total - elapsed))}초 남음</p>}
      <div className="mt-6 flex justify-center gap-2">
        {!running && !done && (
          <Button size="lg" onClick={() => { setElapsed(0); setRunning(true); }}>
            시작
          </Button>
        )}
        {running && (
          <Button variant="ghost" onClick={() => setRunning(false)}>
            그만하기
          </Button>
        )}
        {(done || !running) && (
          <Button variant={done ? "primary" : "soft"} size={done ? "lg" : "md"} onClick={onNext}>
            {done ? "소리 내어 읽기로" : "건너뛰기"}
          </Button>
        )}
      </div>
    </Card>
  );
}

function ReadAloud({ slowMode, rate }: { slowMode: boolean; rate: number }) {
  const [i, setI] = useState(0);
  const sentence = READ_ALOUD[i % READ_ALOUD.length];
  return (
    <Card>
      <p className="text-sm font-semibold text-muted">
        문장 {(i % READ_ALOUD.length) + 1} / {READ_ALOUD.length}
      </p>
      <p className="mt-3 text-2xl font-bold leading-relaxed">{sentence}</p>
      <div className="mt-2 flex gap-2">
        <Button variant="ghost" onClick={() => speak(sentence, rate)}>
          먼저 들어보기
        </Button>
      </div>
      <div className="mt-5">
        <RecordPanel
          key={i}
          slowMode={slowMode}
          startLabel="따라 읽기"
          onDone={() => logSession({ stage: 1, kind: "read", summary: "소리 내어 읽기 1문장" })}
          renderExtra={(r) => {
            if (!r.transcript) return null;
            const acc = readAccuracy(sentence, r.transcript);
            return (
              <p className="font-semibold">
                {acc >= 85
                  ? "문장이 또박또박 잘 전달됐어요."
                  : acc >= 60
                    ? "대부분 잘 들렸어요. 끝부분을 조금 더 또렷하게 읽어볼까요?"
                    : "한 단어씩 천천히, 입을 크게 벌려 다시 읽어볼까요?"}
              </p>
            );
          }}
        />
      </div>
      <Button variant="soft" className="mt-4" onClick={() => setI(i + 1)}>
        다음 문장
      </Button>
    </Card>
  );
}

function OneSentence({ slowMode, rate }: { slowMode: boolean; rate: number }) {
  const [i, setI] = useState(0);
  const q = ONE_SENTENCE[i % ONE_SENTENCE.length];
  return (
    <Card>
      <p className="text-sm font-semibold text-muted">쉬운 질문에 한 문장으로만 답해요</p>
      <p className="mt-3 text-2xl font-bold leading-relaxed">{q}</p>
      <Button variant="ghost" className="mt-2" onClick={() => speak(q, rate)}>
        질문 듣기
      </Button>
      <p className="mt-3 text-sm text-muted">예: &quot;저는 오늘 아침에 산책을 했습니다.&quot;</p>
      <div className="mt-5">
        <RecordPanel
          key={i}
          slowMode={slowMode}
          onDone={() => logSession({ stage: 1, kind: "one", summary: "한 문장 말하기" })}
        />
      </div>
      <Button variant="soft" className="mt-4" onClick={() => setI(i + 1)}>
        다른 질문
      </Button>
    </Card>
  );
}

function Thirty({ slowMode, wins, rate }: { slowMode: boolean; wins: number; rate: number }) {
  const [i, setI] = useState(0);
  const q = THIRTY_SECONDS[i % THIRTY_SECONDS.length];
  const need = slowMode ? 8 : 15;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-muted">30초 동안 이어서 말해요</p>
        <Chip tone={wins >= STAGE1_GOAL ? "good" : "neutral"}>
          {wins >= STAGE1_GOAL ? "2단계가 열렸어요" : `성공 ${wins}/${STAGE1_GOAL}`}
        </Chip>
      </div>
      <p className="mt-3 text-2xl font-bold leading-relaxed">{q}</p>
      <Button variant="ghost" className="mt-2" onClick={() => speak(q, rate)}>
        질문 듣기
      </Button>
      <p className="mt-3 text-sm text-muted">팁: 결론 한 문장 → 이유 한 문장 → 예시 한 문장이면 30초가 금방 지나가요.</p>
      <div className="mt-5">
        <RecordPanel
          key={i}
          goalSec={30}
          slowMode={slowMode}
          onDone={(r) => {
            const win = r.durationMs >= 30000 && r.metrics.speakingSec >= need;
            if (win) updateState((st) => ({ ...st, stage1Wins: st.stage1Wins + 1 }));
            logSession({
              stage: 1,
              kind: "thirty",
              summary: win ? "30초 답변 성공" : `30초 답변 연습 (${Math.round(r.durationMs / 1000)}초)`,
            });
          }}
          renderExtra={(r) =>
            r.durationMs >= 30000 && r.metrics.speakingSec >= need ? (
              <p className="rounded-2xl bg-brand-soft p-4 font-semibold text-brand-deep">30초 답변 성공! 한 계단 올라갔어요.</p>
            ) : null
          }
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="soft" onClick={() => setI(i + 1)}>
          다른 질문
        </Button>
        {wins >= STAGE1_GOAL && <LinkButton href="/builder">2단계 답변 빌더로</LinkButton>}
      </div>
    </Card>
  );
}
