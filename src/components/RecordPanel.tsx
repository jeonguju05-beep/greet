"use client";

import { useState, type ReactNode } from "react";
import { useAnswerCapture, type CaptureResult } from "@/hooks/useAnswerCapture";
import { computeSpeechMetrics, quickCoach, speedBand, type SpeechMetrics } from "@/lib/metrics";
import { Button, Chip, LevelMeter, Notice } from "./ui";

export type RecordOutcome = CaptureResult & { metrics: SpeechMetrics };

/**
 * 말하기 연습 한 번: 녹음 → 즉시 피드백(칭찬 1, 해볼 것 1, 다음 연습 1).
 * renderExtra로 연습 종류별 추가 피드백을 붙인다.
 */
export function RecordPanel({
  goalSec,
  slowMode,
  hideLiveText = false,
  onDone,
  renderExtra,
  startLabel = "말하기 시작",
}: {
  goalSec?: number;
  slowMode: boolean;
  hideLiveText?: boolean;
  onDone?: (r: RecordOutcome) => void;
  renderExtra?: (r: RecordOutcome) => ReactNode;
  startLabel?: string;
}) {
  const cap = useAnswerCapture();
  const [result, setResult] = useState<RecordOutcome | null>(null);

  const stop = async () => {
    const r = await cap.stop();
    const metrics = computeSpeechMetrics(r.transcript, r.vad);
    const out = { ...r, metrics };
    setResult(out);
    onDone?.(out);
  };

  if (result) {
    const fb = quickCoach(result.metrics, { slowMode, goalSec });
    const band = speedBand(result.metrics.spm);
    return (
      <div className="space-y-4" aria-live="polite">
        {result.transcript && (
          <div className="rounded-2xl bg-paper p-4">
            <p className="text-sm font-semibold text-muted">내가 한 말</p>
            <p className="mt-1 leading-relaxed">{result.transcript}</p>
          </div>
        )}
        {renderExtra?.(result)}
        <div className="space-y-2">
          <p className="leading-relaxed">
            <span className="mr-2 font-bold text-brand">잘한 점</span>
            {fb.praise}
          </p>
          <p className="leading-relaxed">
            <span className="mr-2 font-bold text-[#8a5a00]">해볼 것</span>
            {fb.improve}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Chip>말한 시간 {Math.round(result.metrics.speakingSec)}초</Chip>
          <Chip>군말 {result.metrics.fillers}번</Chip>
          {!slowMode && band !== "none" && (
            <Chip tone={band === "good" ? "good" : "ok"}>
              속도 {band === "good" ? "듣기 편해요" : band === "fast" ? "조금 빨라요" : "조금 느려요"}
            </Chip>
          )}
        </div>
        <Button variant="soft" onClick={() => setResult(null)}>
          다시 해볼게요
        </Button>
      </div>
    );
  }

  const recording = cap.status === "recording";
  const sec = Math.floor(cap.elapsed / 1000);
  return (
    <div className="space-y-4">
      {!cap.supported && (
        <Notice tone="warn">
          이 브라우저는 음성 인식을 지원하지 않아요. Chrome이나 Edge에서 열면 내가 한 말을 글자로 볼 수 있어요. 지금은 말한
          시간과 침묵만 재요.
        </Notice>
      )}
      {cap.error && <Notice tone="warn">{cap.error}</Notice>}
      <div className="flex flex-wrap items-center gap-4">
        {recording ? (
          <Button size="lg" variant="danger" onClick={stop}>
            다 말했어요
          </Button>
        ) : (
          <Button size="lg" onClick={cap.start} disabled={cap.status === "starting"}>
            {cap.status === "starting" ? "마이크 켜는 중…" : startLabel}
          </Button>
        )}
        <LevelMeter level={cap.level} active={recording} />
        {recording && (
          <span className="font-semibold tabular-nums text-muted">
            {sec}초{goalSec ? ` / 목표 ${goalSec}초` : ""}
          </span>
        )}
      </div>
      {recording && goalSec && (
        <div className="h-2 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-brand transition-all" style={{ width: `${Math.min(100, (sec / goalSec) * 100)}%` }} />
        </div>
      )}
      {recording && !hideLiveText && cap.text && (
        <p className="rounded-2xl bg-paper p-4 leading-relaxed text-muted" aria-live="polite">
          {cap.text}
        </p>
      )}
      {recording && cap.silentMs > 6000 && (
        <Notice>천천히 해도 괜찮아요. 생각나는 단어 하나부터 말해보세요.</Notice>
      )}
    </div>
  );
}
