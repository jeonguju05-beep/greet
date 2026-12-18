"use client";

import { useRef } from "react";
import { ATTITUDE_LABEL, GRADE_LABEL, type AttitudeReport, type Grade } from "@/lib/attitude-types";
import type { FeedbackResult } from "@/app/api/feedback/route";
import { Button, Card, Chip, LinkButton, Notice } from "./ui";

const TONE: Record<Grade, "good" | "ok" | "practice" | "neutral"> = {
  good: "good",
  ok: "ok",
  practice: "practice",
  unknown: "neutral",
};

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function InterviewReport({
  report,
  videoUrl,
  feedback,
  feedbackError,
  answers,
  onRetry,
}: {
  report: AttitudeReport;
  videoUrl: string | null;
  feedback: FeedbackResult | null;
  feedbackError: boolean;
  answers: { question: string; transcript: string }[];
  onRetry: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  const seek = (ms: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, ms / 1000 - 1);
    v.play().catch(() => {});
    v.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const good = report.items.filter((i) => i.grade === "good");
  const practice = report.items.filter((i) => i.grade === "practice" || i.grade === "ok");

  return (
    <div className="space-y-5">
      <Card className="border-transparent bg-brand-soft">
        <p className="text-sm font-semibold text-brand-deep">모의면접 검사 결과</p>
        <p className="mt-1 text-xl font-bold leading-snug">
          {good.length > 0
            ? `${good.map((i) => ATTITUDE_LABEL[i.key]).join(", ")}이(가) 좋았어요.`
            : "끝까지 카메라 앞에서 답변했어요. 그것만으로도 큰 연습이에요."}
        </p>
        {practice[0] && (
          <p className="mt-2 leading-relaxed text-brand-deep">
            다음엔 <b>{ATTITUDE_LABEL[practice[0].key]}</b> 하나만 신경 써볼까요? {practice[0].tip}
          </p>
        )}
      </Card>

      <section>
        <h2 className="mb-3 text-lg font-bold">면접 태도 판정</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {report.items.map((i) => (
            <li key={i.key}>
              <Card className="h-full p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-lg font-bold">{ATTITUDE_LABEL[i.key]}</p>
                  <Chip tone={TONE[i.grade]}>{GRADE_LABEL[i.grade]}</Chip>
                </div>
                <p className="mt-1 text-sm text-muted">{i.value}</p>
                <p className="mt-2 leading-relaxed">{i.tip}</p>
              </Card>
            </li>
          ))}
        </ul>
        {report.nods > 0 && (
          <p className="mt-2 text-sm text-muted">참고: 고개를 {report.nods}번 끄덕였어요. 적당한 끄덕임은 경청하는 인상을 줘요.</p>
        )}
        <p className="mt-2 text-sm text-muted">
          판정이 틀렸다고 느껴지면 설정에서 해당 항목을 판정에서 뺄 수 있어요. 판정 기준은 계속 다듬고 있어요.
        </p>
      </section>

      {videoUrl && (
        <section>
          <h2 className="mb-3 text-lg font-bold">장면 다시보기</h2>
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            playsInline
            className="w-full rounded-3xl bg-black"
            onLoadedMetadata={(e) => {
              // MediaRecorder 영상은 길이 정보가 없어 탐색이 안 될 수 있다: 끝으로 한 번 보내 길이를 계산시킨다
              const v = e.currentTarget;
              if (v.duration === Infinity) {
                v.currentTime = 1e9;
                v.addEventListener("timeupdate", () => (v.currentTime = 0), { once: true });
              }
            }}
          />
          <p className="mt-2 text-sm text-muted">이 영상은 이 화면에만 있어요. 페이지를 닫으면 사라지고, 어디에도 올라가지 않아요.</p>
          {report.moments.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {report.moments.map((m, idx) => (
                <li key={idx}>
                  <Card className="flex items-start gap-3 p-4">
                    <Button variant="soft" className="shrink-0 tabular-nums" onClick={() => seek(m.t)} aria-label={`${clock(m.t)} 장면 보기`}>
                      ▶ {clock(m.t)}
                    </Button>
                    <div>
                      <p className="font-semibold">
                        <span className="mr-2 text-sm text-muted">{ATTITUDE_LABEL[m.key]}</span>
                        {m.message}
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-muted">{m.suggestion}</p>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-muted">따로 짚어볼 장면이 없었어요.</p>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-bold">답변 피드백</h2>
        {!feedback && !feedbackError && <p className="text-muted">AI 코치가 답변을 읽고 있어요…</p>}
        {feedbackError && <Notice tone="warn">답변 피드백을 불러오지 못했어요. 태도 판정은 위 결과 그대로예요.</Notice>}
        {feedback && (
          <Card className="space-y-3">
            {feedback.source === "local" && (
              <Notice tone="warn">AI가 아직 연결되지 않아 기본 피드백을 보여드려요.</Notice>
            )}
            <p className="leading-relaxed">
              <span className="mr-2 font-bold text-brand">잘한 점</span>
              {feedback.praise}
            </p>
            <p className="leading-relaxed">
              <span className="mr-2 font-bold text-[#8a5a00]">해볼 것</span>
              {feedback.improve}
            </p>
            <p className="leading-relaxed">
              <span className="mr-2 font-bold text-muted">바로 연습</span>
              {feedback.nextPractice}
            </p>
          </Card>
        )}
        <details className="mt-3 rounded-2xl border border-line bg-card p-4">
          <summary className="cursor-pointer font-semibold">질문별로 보기</summary>
          <ol className="mt-3 space-y-4">
            {answers.map((a, i) => {
              const per = feedback?.perAnswer.find((p) => p.question === a.question) ?? feedback?.perAnswer[i];
              return (
                <li key={i}>
                  <p className="font-bold">{a.question}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{a.transcript || "(인식된 말이 없어요)"}</p>
                  {per && (
                    <p className="mt-1 text-sm leading-relaxed">
                      {per.structure} <span className="text-brand-deep">{per.better}</span>
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </details>
      </section>

      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={onRetry}>
          한 번 더 검사하기
        </Button>
        <LinkButton href="/builder" variant="soft">
          답변 다시 다듬기
        </LinkButton>
        <LinkButton href="/" variant="ghost">
          홈으로
        </LinkButton>
      </div>
    </div>
  );
}
