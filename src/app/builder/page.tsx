"use client";

import { useState } from "react";
import { RecordPanel } from "@/components/RecordPanel";
import { SamplePeek } from "@/components/SampleReading";
import { Button, Card, Chip, LinkButton, Notice, PageShell } from "@/components/ui";
import { isUnlocked, logSession, saveNote, STAGE2_GOAL, updateState, useAppState } from "@/lib/progress";
import { findQuestion, questionsFor, type Question } from "@/lib/questions";
import { speak } from "@/lib/tts";
import type { StarResult } from "@/app/api/star/route";
import type { PolishResult } from "@/app/api/polish/route";

type SpeakMode = "look" | "hide";

export default function BuilderPage() {
  const s = useAppState();
  const extra = s.profile?.questions ?? [];
  const questions = questionsFor(s.job, extra);
  // 저장된 직무를 읽기 전에 첫 질문이 고정되지 않도록, 고르기 전엔 목록의 첫 질문을 쓴다
  const [picked, setQid] = useState<string | null>(null);
  const qid = picked ?? questions[0].id;
  const question = findQuestion(qid, extra) ?? questions[0];
  const [keywords, setKeywords] = useState(["", "", ""]);
  const [star, setStar] = useState<StarResult | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState<"star" | "polish" | null>(null);
  const [polish, setPolish] = useState<PolishResult | null>(null);
  const [mode, setMode] = useState<SpeakMode>("look");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadQuestion = (q: Question) => {
    const note = s.notes.find((n) => n.questionId === q.id);
    setQid(q.id);
    setKeywords(note ? [...note.keywords, "", "", ""].slice(0, 3) : ["", "", ""]);
    setAnswer(note?.answer ?? "");
    setStar(null);
    setPolish(null);
    setSaved(false);
    setError(null);
  };

  const filled = keywords.map((k) => k.trim()).filter(Boolean);

  const build = async () => {
    setBusy("star");
    setError(null);
    try {
      const res = await fetch("/api/star", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: question.text, keywords: filled }),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as StarResult;
      setStar(data);
      setAnswer(data.answer);
      setPolish(null);
    } catch {
      setError("답변 뼈대를 만들지 못했어요. 잠시 뒤 다시 눌러주세요.");
    } finally {
      setBusy(null);
    }
  };

  const doPolish = async () => {
    setBusy("polish");
    setError(null);
    try {
      const res = await fetch("/api/polish", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: answer }),
      });
      if (!res.ok) throw new Error();
      setPolish((await res.json()) as PolishResult);
    } catch {
      setError("표현을 다듬지 못했어요. 잠시 뒤 다시 눌러주세요.");
    } finally {
      setBusy(null);
    }
  };

  const save = () => {
    saveNote({ questionId: question.id, question: question.text, answer: answer.trim(), keywords: filled });
    logSession({ stage: 2, kind: "note", summary: `답변 노트 저장: ${question.text}` });
    setSaved(true);
  };

  const stage3Open = isUnlocked(s, 3);

  return (
    <PageShell title="2단계 · 답변 빌더" subtitle="키워드 3개면 충분해요. 쓰고, 보며 말하고, 가리고 말해요.">
      <div className="space-y-4">
        <Card>
          <label className="block">
            <span className="text-sm font-semibold text-muted">① 연습할 질문</span>
            <select
              value={qid}
              onChange={(e) => {
                const q = findQuestion(e.target.value, extra);
                if (q) loadQuestion(q);
              }}
              className="mt-2 block w-full rounded-xl border border-line bg-white px-3 py-3 text-lg font-semibold"
            >
              {questions.map((q) => (
                <option key={q.id} value={q.id}>
                  {s.notes.some((n) => n.questionId === q.id) ? "✓ " : ""}
                  {q.basis ? "[이력서] " : ""}
                  {q.text}
                </option>
              ))}
            </select>
          </label>
          <Button variant="ghost" className="mt-2" onClick={() => speak(question.text, s.settings.ttsRate)}>
            질문 듣기
          </Button>
        </Card>

        <SamplePeek
          key={question.id}
          name={s.profile?.name}
          id={question.id}
          question={question.text}
          rate={s.settings.ttsRate}
          onUse={(text) => {
            setAnswer(text);
            setStar(null);
            setPolish(null);
            setSaved(false);
          }}
        />

        <Card>
          <p className="text-sm font-semibold text-muted">② 떠오르는 키워드 3개</p>
          <p className="mt-1 text-sm text-muted">문장이 아니어도 돼요. 예: &quot;동아리 회장&quot;, &quot;축제 준비&quot;, &quot;역할 분담&quot;</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {keywords.map((k, i) => (
              <input
                key={i}
                value={k}
                maxLength={60}
                placeholder={question.hints[i] ?? `키워드 ${i + 1}`}
                aria-label={`키워드 ${i + 1}`}
                onChange={(e) => setKeywords(keywords.map((x, j) => (j === i ? e.target.value : x)))}
                className="rounded-xl border border-line bg-white px-3 py-3"
              />
            ))}
          </div>
          <Button className="mt-3" onClick={build} disabled={filled.length === 0 || busy !== null}>
            {busy === "star" ? "뼈대 만드는 중…" : "답변 뼈대 만들기"}
          </Button>
        </Card>

        {error && <Notice tone="warn">{error}</Notice>}

        {(star || answer) && (
          <Card>
            <p className="text-sm font-semibold text-muted">③ 내 답변 다듬기</p>
            {star?.source === "local" && (
              <div className="mt-2">
                <Notice tone="warn">AI가 아직 연결되지 않아 빈칸 템플릿을 드렸어요. 괄호 부분을 내 경험으로 채워주세요.</Notice>
              </div>
            )}
            {star && (
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {(
                  [
                    ["상황", star.situation],
                    ["과제", star.task],
                    ["행동", star.action],
                    ["결과", star.result],
                  ] as const
                ).map(([label, text]) => (
                  <div key={label} className="rounded-2xl bg-paper p-3">
                    <dt className="font-bold text-brand">{label}</dt>
                    <dd className="mt-1 leading-relaxed">{text}</dd>
                  </div>
                ))}
              </dl>
            )}
            <textarea
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                setSaved(false);
              }}
              rows={7}
              aria-label="내 답변"
              className="mt-3 w-full rounded-2xl border border-line bg-white p-4 leading-relaxed"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="soft" onClick={doPolish} disabled={!answer.trim() || busy !== null}>
                {busy === "polish" ? "다듬는 중…" : "면접 표현으로 다듬기"}
              </Button>
              <Button onClick={save} disabled={!answer.trim()}>
                {saved ? "노트에 저장됨" : "답변 노트에 저장"}
              </Button>
            </div>
            {polish && (
              <div className="mt-4 rounded-2xl bg-paper p-4">
                {polish.changes.length === 0 ? (
                  <p>고칠 표현이 없어요. 이대로 좋아요.</p>
                ) : (
                  <>
                    <ul className="space-y-2">
                      {polish.changes.map((c, i) => (
                        <li key={i} className="leading-relaxed">
                          <span className="text-rose line-through">{c.before}</span> →{" "}
                          <span className="font-semibold text-brand-deep">{c.after}</span>
                          <span className="block text-sm text-muted">{c.reason}</span>
                        </li>
                      ))}
                    </ul>
                    <Button
                      className="mt-3"
                      variant="soft"
                      onClick={() => {
                        setAnswer(polish.text);
                        setPolish(null);
                        setSaved(false);
                      }}
                    >
                      이대로 바꾸기
                    </Button>
                  </>
                )}
              </div>
            )}
          </Card>
        )}

        {answer.trim() && (
          <Card>
            <p className="text-sm font-semibold text-muted">④ 소리 내어 말하기</p>
            <div className="mt-3 flex gap-2" role="tablist">
              {(
                [
                  ["look", "보며 말하기"],
                  ["hide", "가리고 말하기"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`rounded-full px-4 py-2 font-semibold ${mode === m ? "bg-brand text-white" : "bg-black/5 text-muted"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-4 rounded-2xl bg-paper p-4 leading-relaxed">
              {mode === "look" ? (
                answer
              ) : (
                <div className="flex flex-wrap gap-2">
                  <span className="text-muted">키워드만 보고 말해요:</span>
                  {filled.map((k) => (
                    <Chip key={k} tone="good">
                      {k}
                    </Chip>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-4">
              <RecordPanel
                key={mode + qid}
                slowMode={s.settings.slowMode}
                hideLiveText={mode === "look"}
                onDone={() =>
                  logSession({ stage: 2, kind: mode, summary: `${mode === "look" ? "보며" : "가리고"} 말하기: ${question.text}` })
                }
                renderExtra={(r) => {
                  if (mode !== "hide" || !r.transcript) return null;
                  const said = filled.filter((k) => r.transcript.replace(/\s/g, "").includes(k.replace(/\s/g, "")));
                  return (
                    <p className="font-semibold">
                      키워드 {filled.length}개 중 {said.length}개를 말했어요.
                      {said.length < filled.length &&
                        ` 다음엔 "${filled.find((k) => !said.includes(k))}"도 넣어볼까요?`}
                    </p>
                  );
                }}
              />
            </div>
          </Card>
        )}

        <section id="notes" className="pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">내 답변 노트</h2>
            <Chip tone={s.notes.length >= STAGE2_GOAL ? "good" : "neutral"}>
              {s.notes.length >= STAGE2_GOAL ? "3단계가 열렸어요" : `${s.notes.length}/${STAGE2_GOAL}`}
            </Chip>
          </div>
          {s.notes.length === 0 ? (
            <p className="text-muted">아직 저장한 답변이 없어요. 위에서 첫 답변을 만들어봐요.</p>
          ) : (
            <ul className="space-y-2">
              {s.notes.map((n) => (
                <li key={n.id}>
                  <Card className="p-4">
                    <p className="font-bold">{n.question}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {n.keywords.map((k) => (
                        <Chip key={k} tone="good">
                          {k}
                        </Chip>
                      ))}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Button
                        variant="soft"
                        onClick={() => {
                          const q = findQuestion(n.questionId, extra);
                          if (q) loadQuestion(q);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        다시 연습
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => updateState((st) => ({ ...st, notes: st.notes.filter((x) => x.id !== n.id) }))}
                      >
                        지우기
                      </Button>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
          {stage3Open && (
            <LinkButton href="/interview" className="mt-4">
              3단계 모의면접 검사로
            </LinkButton>
          )}
        </section>
      </div>
    </PageShell>
  );
}
