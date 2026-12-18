"use client";

import { useRef, useState } from "react";
import { Button, Card, Chip, Notice } from "./ui";
import { JOB_LABEL, type Job } from "@/lib/questions";
import { toProfile, type ResumeAnalysis, type ResumeProfile } from "@/lib/resume";

const MAX_BYTES = 4 * 1024 * 1024;
const ACCEPT = ".pdf,.docx,.txt,.md,image/png,image/jpeg,image/webp";

/**
 * 이력서 올리기 → 분석 → 확인.
 * 파일은 분석에만 쓰고 저장하지 않는다. 결과(직무, 경험 요약, 맞춤 질문)만 이 브라우저에 저장한다.
 */
export function ResumeUpload({
  onDone,
  doneLabel = "이 질문들로 연습할게요",
}: {
  onDone: (profile: ResumeProfile) => void;
  doneLabel?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResumeAnalysis | null>(null);
  const [dragging, setDragging] = useState(false);

  const analyze = async (file?: File) => {
    setError(null);
    if (file && file.size > MAX_BYTES) {
      setError("파일이 4MB를 넘어요. 더 작은 파일로 올리거나 내용을 붙여넣어 주세요.");
      return;
    }
    const body = new FormData();
    if (file) body.append("file", file);
    else body.append("text", text);
    setBusy(true);
    try {
      const r = await fetch("/api/resume", { method: "POST", body });
      const data = await r.json();
      if (!r.ok) {
        setError(data.message ?? "이력서를 읽지 못했어요. 다시 시도해주세요.");
        if (data.error === "need_ai") setPaste(true);
        return;
      }
      setResult(data as ResumeAnalysis);
    } catch {
      setError("연결이 잠시 끊겼어요. 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  };

  if (busy) {
    return (
      <Card>
        <p className="text-lg font-bold">이력서를 읽고 있어요…</p>
        <p className="mt-1 text-muted">경험을 찾아서 나에게 맞는 면접 질문을 만들고 있어요. 30초 정도 걸려요.</p>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-line">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-brand" />
        </div>
      </Card>
    );
  }

  if (result) {
    return <ResumeResult result={result} onChange={setResult} onDone={() => onDone(toProfile(result))} onRetry={() => setResult(null)} doneLabel={doneLabel} />;
  }

  return (
    <Card>
      {!paste ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files[0];
            if (f) analyze(f);
          }}
          className={`rounded-2xl border-2 border-dashed p-8 text-center transition ${
            dragging ? "border-brand bg-brand-soft" : "border-line bg-paper"
          }`}
        >
          <p className="text-lg font-bold">이력서 파일을 올려주세요</p>
          <p className="mt-1 text-sm text-muted">PDF, Word(.docx), 텍스트, 이미지 · 4MB까지</p>
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            aria-label="이력서 파일"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) analyze(f);
            }}
          />
          <Button className="mt-4" onClick={() => fileRef.current?.click()}>
            파일 고르기
          </Button>
        </div>
      ) : (
        <label className="block">
          <span className="font-semibold">이력서 내용을 붙여넣어 주세요</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            placeholder={"예)\n지원 직무: 웹 프론트엔드 개발\n- 동아리 출석 관리 웹 서비스 개발 (React)\n- 카페 아르바이트 1년"}
            className="mt-2 block w-full rounded-xl border border-line bg-white p-3 leading-relaxed"
          />
          <Button className="mt-3" disabled={text.trim().length < 30} onClick={() => analyze()}>
            이력서 분석하기
          </Button>
        </label>
      )}

      <button className="mt-3 text-sm font-semibold text-brand underline underline-offset-4" onClick={() => setPaste(!paste)}>
        {paste ? "파일로 올릴게요" : "파일 대신 내용을 붙여넣을게요"}
      </button>

      {error && (
        <div className="mt-4">
          <Notice tone="warn">{error}</Notice>
        </div>
      )}

      <p className="mt-4 text-sm leading-relaxed text-muted">
        이력서 파일은 질문을 만드는 데에만 쓰고 저장하지 않아요. 만들어진 질문과 경험 요약만 이 브라우저에 남아요. 연락처나
        주소는 지우고 올려도 괜찮아요.
      </p>
    </Card>
  );
}

function ResumeResult({
  result,
  onChange,
  onDone,
  onRetry,
  doneLabel,
}: {
  result: ResumeAnalysis;
  onChange: (r: ResumeAnalysis) => void;
  onDone: () => void;
  onRetry: () => void;
  doneLabel: string;
}) {
  return (
    <Card>
      <p className="text-sm font-semibold text-muted">이력서로 본 나</p>
      <h2 className="mt-1 text-2xl font-bold text-brand">{result.jobTitle}</h2>
      <p className="mt-2 leading-relaxed">{result.summary}</p>

      {result.source === "local" && (
        <div className="mt-3">
          <Notice tone="warn">AI가 아직 연결되지 않아 간단히 분석했어요. 직무가 다르면 아래에서 바꿔주세요.</Notice>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold text-muted">직무</span>
          <select
            value={result.job}
            onChange={(e) => onChange({ ...result, job: e.target.value as Job })}
            className="mt-1 block w-full rounded-xl border border-line bg-white px-3 py-2.5 font-semibold"
          >
            {(Object.keys(JOB_LABEL) as Job[]).map((j) => (
              <option key={j} value={j}>
                {JOB_LABEL[j]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-muted">예시 답안에 넣을 이름 (선택)</span>
          <input
            value={result.name ?? ""}
            onChange={(e) => onChange({ ...result, name: e.target.value.slice(0, 20) })}
            placeholder="비우면 OOO으로 보여요"
            className="mt-1 block w-full rounded-xl border border-line bg-white px-3 py-2.5"
          />
        </label>
      </div>

      {result.highlights.length > 0 && (
        <div className="mt-5">
          <p className="text-sm font-semibold text-muted">면접에서 꺼낼 만한 경험</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {result.highlights.map((h, i) => (
              <Chip key={i} tone="info">
                {h}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5">
        <p className="text-sm font-semibold text-muted">나에게 맞춘 면접 질문 {result.questions.length}개</p>
        {result.questions.length === 0 ? (
          <p className="mt-2 text-muted">
            이력서에서 경험을 찾지 못해 맞춤 질문을 만들지 못했어요. 직무 질문으로 연습하거나, 경험을 줄마다 나눠 붙여넣어 다시
            해보세요.
          </p>
        ) : (
          <ol className="mt-2 space-y-2">
            {result.questions.map((q, i) => (
              <li key={i} className="flex items-start gap-2 rounded-2xl bg-paper p-3">
                <span className="mt-0.5 font-bold text-brand">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-relaxed">{q.text}</p>
                  <p className="mt-0.5 text-sm text-muted">{q.basis}</p>
                </div>
                <button
                  aria-label={`${i + 1}번 질문 빼기`}
                  className="rounded-full px-2 text-muted hover:bg-black/5"
                  onClick={() => onChange({ ...result, questions: result.questions.filter((_, k) => k !== i) })}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <Button size="lg" onClick={onDone}>
          {doneLabel}
        </Button>
        <Button variant="ghost" onClick={onRetry}>
          다른 이력서 올리기
        </Button>
      </div>
    </Card>
  );
}
