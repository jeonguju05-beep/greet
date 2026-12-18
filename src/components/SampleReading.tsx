"use client";

import { useEffect, useState } from "react";
import { RecordPanel } from "./RecordPanel";
import { Button, Card, Chip, LinkButton, Notice } from "./ui";
import { logSession } from "@/lib/progress";
import { findQuestion, questionsFor, type Job, type Question } from "@/lib/questions";
import { withName } from "@/lib/resume";
import { missedWords, splitSentences } from "@/lib/samples";
import { speak, stopSpeaking } from "@/lib/tts";
import type { SampleResult } from "@/app/api/sample/route";

type Mode = "sentence" | "whole" | "hidden";

export function fetchSample(id: string, q: string, variant = 0, name?: string): Promise<SampleResult> {
  // v: 예시 답안을 고치면 올려서 브라우저·CDN 캐시를 비운다
  const qs = new URLSearchParams({ id, q, variant: String(variant), v: "2" });
  return fetch(`/api/sample?${qs}`).then(async (r) => {
    if (!r.ok) throw new Error(String(r.status));
    const s = (await r.json()) as SampleResult;
    // 이름 자리(OOO)를 이력서에서 읽은 이름으로 바꾼다
    return { ...s, answer: withName(s.answer, name) };
  });
}

/** 말한 내용에서 놓친 낱말을 보여준다 */
function MissedFeedback({ target, said, name }: { target: string; said: string; name?: string }) {
  if (!said) return null;
  const missed = missedWords(target, said, name);
  const total = target.split(/\s+/).filter(Boolean).length;
  if (missed.length === 0) {
    return <p className="rounded-2xl bg-brand-soft p-4 font-semibold text-brand-deep">빠진 낱말 없이 끝까지 읽었어요.</p>;
  }
  return (
    <div className="rounded-2xl bg-sun-soft p-4">
      <p className="font-semibold text-[#6b4700]">
        {missed.length <= Math.ceil(total / 4)
          ? "거의 다 읽었어요. 이 낱말만 또렷하게 해볼까요?"
          : "천천히 해도 괜찮아요. 이 낱말들을 또박또박 읽어볼까요?"}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {missed.slice(0, 8).map((w, i) => (
          <Chip key={i} tone="ok">
            {w}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function SampleReading({
  job,
  slowMode,
  rate,
  extra = [],
  name,
}: {
  job: Job;
  slowMode: boolean;
  rate: number;
  /** 이력서 맞춤 질문 */
  extra?: Question[];
  name?: string;
}) {
  const questions = questionsFor(job, extra);
  // 저장된 직무를 읽기 전에 첫 질문이 고정되지 않도록, 고르기 전엔 목록의 첫 질문을 쓴다
  const [picked, setQid] = useState<string | null>(null);
  const qid = picked ?? questions[0].id;
  const question = findQuestion(qid, extra) ?? questions[0];
  const [variant, setVariant] = useState(0);

  return (
    <Card>
      <label className="block">
        <span className="text-sm font-semibold text-muted">면접 질문</span>
        <select
          value={qid}
          onChange={(e) => {
            stopSpeaking();
            setQid(e.target.value);
            setVariant(0);
          }}
          className="mt-2 block w-full rounded-xl border border-line bg-white px-3 py-3 text-lg font-semibold"
        >
          {questions.map((q) => (
            <option key={q.id} value={q.id}>
              {`${q.basis ? "[이력서] " : ""}${q.text}`}
            </option>
          ))}
        </select>
      </label>
      <Button variant="ghost" className="mt-2" onClick={() => speak(question.text, rate)}>
        질문 듣기
      </Button>
      {question.basis && <p className="mt-1 text-sm text-muted">이력서 맞춤 질문 · {question.basis}</p>}
      <SampleBody
        key={`${qid}-${variant}`}
        name={name}
        id={question.id}
        question={question.text}
        variant={variant}
        onNextVariant={() => setVariant((v) => Math.min(5, v + 1))}
        slowMode={slowMode}
        rate={rate}
      />
    </Card>
  );
}

function SampleBody({
  id,
  question,
  variant,
  onNextVariant,
  slowMode,
  rate,
  name,
}: {
  id: string;
  question: string;
  variant: number;
  onNextVariant: () => void;
  slowMode: boolean;
  rate: number;
  name?: string;
}) {
  // 읽어줄 때는 OOO 대신 자연스러운 말로
  const say = (t: string) => speak(withName(t, name, true), rate);
  const [sample, setSample] = useState<SampleResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<Mode>("sentence");
  const [idx, setIdx] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());

  useEffect(() => {
    let alive = true;
    fetchSample(id, question, variant, name)
      .then((s) => alive && setSample(s))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id, question, variant, name]);

  if (failed) return <Notice tone="warn">예상 답안을 불러오지 못했어요. 잠시 뒤 다시 시도해주세요.</Notice>;
  if (!sample) return <p className="mt-4 text-muted">예상 답안을 준비하고 있어요…</p>;

  const sentences = splitSentences(sample.answer);
  const current = sentences[Math.min(idx, sentences.length - 1)];
  const allDone = done.size === sentences.length;

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-muted">
          예상 답안 {variant > 0 ? `· 다른 예시 ${variant}` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => say(sample.answer)}>
            전체 듣기
          </Button>
          {variant < 5 && (
            <Button variant="ghost" onClick={onNextVariant}>
              다른 예시 보기
            </Button>
          )}
        </div>
      </div>

      {variant > 0 && sample.source === "local" && (
        <Notice tone="warn">AI가 아직 연결되지 않아 새 예시를 만들지 못했어요. 기본 예시를 보여드려요.</Notice>
      )}

      {/* 답안 본문: 문장별로 표시 */}
      <div className="rounded-2xl bg-paper p-4 text-lg leading-loose">
        {sentences.map((s, i) => {
          const isCurrent = mode === "sentence" && i === idx;
          const text =
            mode === "hidden" ? `${s.split(/\s+/).slice(0, 2).join(" ")} …` : s;
          return (
            <span
              key={i}
              className={`mr-1 rounded-md px-0.5 ${
                isCurrent ? "bg-brand-soft font-semibold text-brand-deep" : done.has(i) && mode === "sentence" ? "text-muted" : ""
              }`}
            >
              {mode === "sentence" && done.has(i) ? "✓ " : ""}
              {text}{" "}
            </span>
          );
        })}
      </div>
      <p className="text-sm text-muted">
        예시 답안이에요. 흐름을 입에 익힌 다음, 내 경험으로 바꿔 말할수록 실전에서 덜 막혀요.
      </p>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="읽기 방식">
        {(
          [
            ["sentence", "한 문장씩"],
            ["whole", "전체 읽기"],
            ["hidden", "가리고 말하기"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              stopSpeaking();
              setMode(m);
            }}
            className={`rounded-full px-4 py-2 font-semibold ${mode === m ? "bg-brand text-white" : "bg-black/5 text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "sentence" && (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-muted">
            문장 {idx + 1} / {sentences.length}
          </p>
          <p className="text-2xl font-bold leading-relaxed">{current}</p>
          <Button variant="ghost" onClick={() => say(current)}>
            이 문장 듣기
          </Button>
          <RecordPanel
            key={`s-${idx}`}
            slowMode={slowMode}
            startLabel="따라 읽기"
            hideLiveText
            onDone={(r) => {
              if (r.transcript && missedWords(current, r.transcript, name).length <= 1) {
                setDone((d) => new Set(d).add(idx));
              }
              logSession({ stage: 1, kind: "sample-sentence", summary: `예상 답안 한 문장 읽기: ${question}` });
            }}
            renderExtra={(r) => <MissedFeedback target={current} said={r.transcript} name={name} />}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>
              이전 문장
            </Button>
            {idx < sentences.length - 1 ? (
              <Button variant="soft" onClick={() => setIdx(idx + 1)}>
                다음 문장
              </Button>
            ) : (
              <Button variant="soft" onClick={() => setMode("whole")}>
                전체 읽기로
              </Button>
            )}
          </div>
          {allDone && (
            <p className="rounded-2xl bg-brand-soft p-4 font-semibold text-brand-deep">
              모든 문장을 읽었어요. 이제 전체를 한 번에 읽어볼까요?
            </p>
          )}
        </div>
      )}

      {(mode === "whole" || mode === "hidden") && (
        <div className="space-y-3">
          <p className="text-muted">
            {mode === "whole"
              ? "답안 전체를 처음부터 끝까지 이어서 읽어보세요."
              : "각 문장의 첫 낱말만 보고 답안을 떠올려 말해보세요. 똑같지 않아도 괜찮아요."}
          </p>
          <RecordPanel
            key={mode}
            slowMode={slowMode}
            goalSec={mode === "hidden" ? 30 : undefined}
            startLabel={mode === "whole" ? "전체 읽기" : "말하기 시작"}
            hideLiveText
            onDone={() =>
              logSession({
                stage: 1,
                kind: `sample-${mode}`,
                summary: `예상 답안 ${mode === "whole" ? "전체 읽기" : "가리고 말하기"}: ${question}`,
              })
            }
            renderExtra={(r) =>
              mode === "whole" ? <MissedFeedback target={sample.answer} said={r.transcript} name={name} /> : null
            }
          />
          {mode === "hidden" && (
            <LinkButton href="/builder" variant="soft">
              내 경험으로 답변 만들기
            </LinkButton>
          )}
        </div>
      )}
    </div>
  );
}

/** 답변 빌더용: 예상 답안을 펼쳐 보고, 가져와서 내 경험으로 고친다 */
export function SamplePeek({
  id,
  question,
  rate,
  onUse,
  name,
}: {
  id: string;
  question: string;
  rate: number;
  onUse: (text: string) => void;
  name?: string;
}) {
  const [sample, setSample] = useState<SampleResult | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    if (sample || failed) return;
    fetchSample(id, question, 0, name)
      .then(setSample)
      .catch(() => setFailed(true));
  };
  return (
    <details className="rounded-3xl border border-line bg-card p-5" onToggle={(e) => e.currentTarget.open && load()}>
      <summary className="cursor-pointer font-semibold">예상 답안 참고하기</summary>
      <div className="mt-3 space-y-3">
        {failed && <Notice tone="warn">예상 답안을 불러오지 못했어요.</Notice>}
        {!sample && !failed && <p className="text-muted">불러오는 중…</p>}
        {sample && (
          <>
            <p className="rounded-2xl bg-paper p-4 leading-relaxed">{sample.answer}</p>
            <p className="text-sm text-muted">예시 답안이에요. 가져온 뒤 내 경험과 숫자로 바꿔주세요.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => speak(withName(sample.answer, name, true), rate)}>
                들어보기
              </Button>
              <Button variant="soft" onClick={() => onUse(sample.answer)}>
                가져와서 내 답변으로 고치기
              </Button>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
