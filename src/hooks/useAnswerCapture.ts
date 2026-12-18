"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { VoiceActivity, type VadSample } from "@/lib/audio";
import { Recognizer, speechSupported } from "@/lib/speech";

export type CaptureResult = {
  transcript: string;
  vad: VadSample[];
  durationMs: number;
};

export type CaptureStatus = "idle" | "starting" | "recording";

/** 마이크로 답변 하나를 받는다: 음성 인식 텍스트 + 음성 활동(침묵·말한 시간) */
export function useAnswerCapture() {
  const [status, setStatus] = useState<CaptureStatus>("idle");
  const [text, setText] = useState("");
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [silentMs, setSilentMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const vadRef = useRef<VoiceActivity | null>(null);
  const recRef = useRef<Recognizer | null>(null);
  const timerRef = useRef<number | null>(null);
  const t0Ref = useRef(0);

  const release = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    recRef.current?.abort();
    vadRef.current?.detach();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => release, [release]);

  const start = useCallback(async () => {
    setError(null);
    setText("");
    setElapsed(0);
    setSilentMs(0);
    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      const vad = new VoiceActivity();
      await vad.attach(stream);
      vadRef.current = vad;
      const t0 = performance.now();
      t0Ref.current = t0;
      vad.begin(t0);
      if (speechSupported()) {
        const rec = new Recognizer();
        rec.onUpdate = setText;
        rec.start();
        recRef.current = rec;
      }
      let lastVoice = t0;
      timerRef.current = window.setInterval(() => {
        const now = performance.now();
        if (vad.speaking) lastVoice = now;
        setLevel(vad.level);
        setElapsed(now - t0);
        setSilentMs(now - lastVoice);
      }, 100);
      setStatus("recording");
    } catch {
      setError("마이크를 쓸 수 없어요. 브라우저 주소창의 권한 설정에서 마이크를 허용해주세요.");
      setStatus("idle");
      release();
    }
  }, [release]);

  const stop = useCallback(async (): Promise<CaptureResult> => {
    const vad = vadRef.current;
    const transcript = recRef.current ? await recRef.current.stop() : "";
    const samples = vad ? vad.end() : [];
    const durationMs = performance.now() - t0Ref.current;
    if (recRef.current?.error && recRef.current.error !== "unsupported") {
      setError("음성 인식이 잠시 끊겼어요. 인식된 부분까지만 분석했어요.");
    }
    recRef.current = null;
    release();
    setStatus("idle");
    setLevel(0);
    return { transcript, vad: samples, durationMs };
  }, [release]);

  // 서버 렌더에서는 지원한다고 가정해 안내문이 깜빡이지 않게 한다
  const supported = useSyncExternalStore(noop, speechSupported, () => true);
  return { status, text, level, elapsed, silentMs, error, start, stop, supported };
}

const noop = () => () => {};
