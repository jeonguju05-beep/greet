"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InterviewReport } from "@/components/InterviewReport";
import { Button, Card, Chip, LevelMeter, LinkButton, Notice, PageShell } from "@/components/ui";
import { analyzeAttitude, computeBaseline, type AnswerWindow, type Baseline } from "@/lib/attitude";
import { ATTITUDE_LABEL, GRADE_LABEL, type AttitudeReport } from "@/lib/attitude-types";
import { VoiceActivity } from "@/lib/audio";
import { computeSpeechMetrics, type SpeechMetrics } from "@/lib/metrics";
import { isUnlocked, logSession, updateState, useAppState, useHydrated } from "@/lib/progress";
import { pickInterviewSet, type Question } from "@/lib/questions";
import { Recognizer } from "@/lib/speech";
import { preloadSpeech, speak, stopSpeaking } from "@/lib/tts";
import { loadLandmarkers, measureBrightness, VisionTracker, type FrameSample } from "@/lib/vision";
import type { FeedbackResult } from "@/app/api/feedback/route";
import type { FollowUpResult } from "@/app/api/followup/route";

type Phase = "intro" | "adapt" | "session" | "analyzing" | "report";
type Step = "asking" | "thinking" | "answering" | "waiting";

type Checks = {
  light: "ok" | "dark" | "bright" | "unknown";
  face: "ok" | "none" | "off" | "far" | "near" | "unknown";
  shoulders: boolean;
};

type Answer = { question: string; transcript: string } & AnswerWindow;

const ADAPT_SEC = 20;
const SOFT_LIMIT_SEC = 90;

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export default function InterviewPage() {
  const s = useAppState();
  const hydrated = useHydrated();
  const settingsRef = useRef(s.settings);
  useEffect(() => {
    settingsRef.current = s.settings;
  }, [s.settings]);

  const [phase, setPhase] = useState<Phase>("intro");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visionState, setVisionState] = useState<"loading" | "ready" | "failed">("loading");
  const [checks, setChecks] = useState<Checks>({ light: "unknown", face: "unknown", shoulders: false });
  const [adaptLeft, setAdaptLeft] = useState(ADAPT_SEC);
  const [hidePreview, setHidePreview] = useState(false);

  // 세션 진행 상태
  const [step, setStep] = useState<Step>("asking");
  const [current, setCurrent] = useState<{ q: Question | { text: string; hints: string[] }; index: number; total: number } | null>(null);
  const [thinkLeft, setThinkLeft] = useState(0);
  const [answerSec, setAnswerSec] = useState(0);
  const [silentMs, setSilentMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [showHints, setShowHints] = useState(false);
  const [liveText, setLiveText] = useState("");
  const [showCaption, setShowCaption] = useState(false);

  // 결과
  const [report, setReport] = useState<AttitudeReport | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackResult | null>(null);
  const [feedbackError, setFeedbackError] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<VisionTracker | null>(null);
  const vadRef = useRef<VoiceActivity | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const baselineRef = useRef<Baseline | null>(null);
  const cancelledRef = useRef(false);
  const waitersRef = useRef(new Map<string, () => void>());
  const timerRef = useRef<number | null>(null);

  /* ---------- 공용: 사용자 동작 기다리기 ---------- */
  const waitFor = (...names: string[]) =>
    new Promise<string>((resolve) => {
      for (const n of names) {
        waitersRef.current.set(n, () => {
          names.forEach((x) => waitersRef.current.delete(x));
          resolve(n);
        });
      }
    });
  const fire = (name: string) => waitersRef.current.get(name)?.();

  /* ---------- 정리 ---------- */
  const teardown = useCallback(() => {
    cancelledRef.current = true;
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    stopSpeaking();
    trackerRef.current?.stop();
    trackerRef.current = null;
    vadRef.current?.detach();
    vadRef.current = null;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    waitersRef.current.clear();
  }, []);

  useEffect(() => teardown, [teardown]);
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  /* ---------- 1. 카메라 적응 ---------- */
  const startAdapt = async () => {
    setError(null);
    cancelledRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
    } catch {
      setError("카메라나 마이크를 쓸 수 없어요. 주소창 옆 권한 설정에서 카메라와 마이크를 허용해주세요.");
      return;
    }
    setPhase("adapt");
    setAdaptLeft(ADAPT_SEC);
    // 비디오 요소가 그려진 다음 연결
    for (let i = 0; i < 40 && !videoRef.current; i++) await sleep(25);
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    await video.play().catch(() => {});

    const vad = new VoiceActivity();
    await vad.attach(stream);
    vadRef.current = vad;

    setVisionState("loading");
    try {
      const lm = await loadLandmarkers();
      if (cancelledRef.current) return;
      const tracker = new VisionTracker(video, lm);
      tracker.start();
      tracker.begin();
      trackerRef.current = tracker;
      setVisionState("ready");
    } catch {
      setVisionState("failed");
    }

    const started = Date.now();
    let lastBright = 0;
    let light: Checks["light"] = "unknown";
    timerRef.current = window.setInterval(() => {
      const left = Math.max(0, ADAPT_SEC - Math.floor((Date.now() - started) / 1000));
      setAdaptLeft(left);
      setLevel(vad.level);
      if (Date.now() - lastBright > 1000) {
        lastBright = Date.now();
        const b = measureBrightness(video);
        light = b === 0 ? "unknown" : b < 60 ? "dark" : b > 225 ? "bright" : "ok";
      }
      const f = trackerRef.current?.latest;
      let face: Checks["face"] = "unknown";
      if (f) {
        if (!f.face) face = "none";
        else if (f.faceW < 0.12) face = "far";
        else if (f.faceW > 0.55) face = "near";
        else if (f.faceX < 0.3 || f.faceX > 0.7 || f.faceY < 0.2 || f.faceY > 0.65) face = "off";
        else face = "ok";
      }
      setChecks({ light, face, shoulders: Boolean(f?.pose) });
    }, 250);
  };

  /* ---------- 2. 면접 세션 ---------- */
  const runSession = async () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    const tracker = trackerRef.current;
    const vad = vadRef.current;
    const stream = streamRef.current;
    if (!vad || !stream) return;

    // 적응 단계의 마지막 15초로 "내 평소 모습" 기준을 만든다
    if (tracker) {
      const adaptSamples = tracker.end();
      baselineRef.current = computeBaseline(adaptSamples.filter((x) => x.t >= (adaptSamples.at(-1)?.t ?? 0) - 15000));
    }

    setPhase("session");
    cancelledRef.current = false;
    const t0 = performance.now();
    tracker?.begin(t0);
    vad.begin(t0);
    chunksRef.current = [];
    const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find(
      (m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m),
    );
    try {
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 1_000_000 } : undefined);
      rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      rec.start(1000);
      recorderRef.current = rec;
    } catch {
      recorderRef.current = null; // 녹화가 안 돼도 검사는 계속
    }

    const set = pickInterviewSet(s.job, Date.now(), s.profile?.questions ?? []);
    // 질문 음성을 미리 받아 질문 사이 대기를 없앤다
    set.forEach((q) => preloadSpeech(q.text, settingsRef.current.ttsRate));
    const collected: Answer[] = [];
    const queue: { q: Question | { text: string; hints: string[] }; followOf?: number }[] = [
      { q: set[0] },
      { q: set[1] },
      { q: { text: "", hints: [] }, followOf: 1 },
      { q: set[2] },
    ];

    for (let i = 0; i < queue.length; i++) {
      if (cancelledRef.current) return;
      let item = queue[i].q;

      // 꼬리질문: 바로 앞 답변을 듣고 만든다
      if (queue[i].followOf !== undefined) {
        setStep("waiting");
        const prev = collected.at(-1);
        try {
          const res = await fetch("/api/followup", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ question: prev?.question ?? "", transcript: prev?.transcript ?? "" }),
          });
          const data = (await res.json()) as FollowUpResult;
          item = { text: data.followup, hints: data.hints };
        } catch {
          item = { text: "방금 말씀하신 경험에서 가장 어려웠던 점은 무엇이었나요?", hints: ["어려웠던 순간", "내가 한 행동"] };
        }
      }
      if (cancelledRef.current) return;
      setCurrent({ q: item, index: i, total: queue.length });
      setShowHints(false);
      setLiveText("");

      // 질문 읽기
      setStep("asking");
      await speak(item.text, settingsRef.current.ttsRate);
      if (cancelledRef.current) return;

      // 생각할 시간
      setStep("thinking");
      const think = settingsRef.current.thinkSeconds;
      const thinkStart = Date.now();
      setThinkLeft(think);
      const tick = window.setInterval(
        () => setThinkLeft(Math.max(0, think - Math.floor((Date.now() - thinkStart) / 1000))),
        250,
      );
      await Promise.race([sleep(think * 1000), waitFor("skipThink")]);
      window.clearInterval(tick);
      waitersRef.current.delete("skipThink");
      if (cancelledRef.current) return;

      // 답변 (다시 하기를 누르면 같은 질문을 다시 받는다)
      for (;;) {
        setStep("answering");
        setShowHints(false);
        const recog = new Recognizer();
        recog.onUpdate = setLiveText;
        recog.start();
        const start = performance.now() - t0;
        let lastVoice = performance.now();
        const ui = window.setInterval(() => {
          const now = performance.now();
          if (vad.speaking) lastVoice = now;
          setLevel(vad.level);
          setSilentMs(now - lastVoice);
          setAnswerSec(Math.floor((now - t0 - start) / 1000));
        }, 100);
        const action = await waitFor("done", "retry");
        window.clearInterval(ui);
        if (action === "retry") {
          recog.abort();
          setLiveText("");
          continue;
        }
        const transcript = await recog.stop();
        collected.push({ question: item.text, transcript, start, end: performance.now() - t0 });
        break;
      }
    }

    await finish(collected);
  };

  /* ---------- 3. 분석 ---------- */
  const finish = async (collected: Answer[]) => {
    setPhase("analyzing");
    const tracker = trackerRef.current;
    const vad = vadRef.current;
    const samples: FrameSample[] = tracker ? tracker.end() : [];
    const vadSamples = vad ? vad.end() : [];

    const recorder = recorderRef.current;
    if (recorder && recorder.state === "recording") {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
      });
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" });
      setVideoUrl(URL.createObjectURL(blob));
    }
    teardown();

    // 답변별 말 습관을 합친다
    const per = collected.map((a) => computeSpeechMetrics(a.transcript, vadSamples, { from: a.start, to: a.end }));
    const speakingSec = per.reduce((x, m) => x + m.speakingSec, 0);
    const syllables = per.reduce((x, m) => x + m.syllables, 0);
    const fillers = per.reduce((x, m) => x + m.fillers, 0);
    const minutes = Math.max(speakingSec, 1) / 60;
    const speech: SpeechMetrics = {
      speakingSec,
      totalSec: per.reduce((x, m) => x + m.totalSec, 0),
      syllables,
      spm: speakingSec > 3 ? Math.round(syllables / minutes) : 0,
      fillers,
      fillerWords: per.flatMap((m) => m.fillerWords),
      fillersPerMin: Math.round((fillers / minutes) * 10) / 10,
      longPauses: per.reduce((x, m) => x + m.longPauses, 0),
    };

    const baseline =
      baselineRef.current ??
      computeBaseline(samples.slice(0, 100)) ?? { yaw: 0, pitch: 0, eyeH: 0.1, eyeV: 0.2, smile: 0.05, tension: 0.1, tilt: 0 };
    const settings = settingsRef.current;
    const rep = analyzeAttitude({
      samples,
      vad: vadSamples,
      answers: collected,
      speech,
      baseline,
      excluded: settings.excluded,
      slowMode: settings.slowMode,
    });
    setAnswers(collected);
    setReport(rep);
    setPhase("report");
    updateState((st) => ({ ...st, mockCount: st.mockCount + 1 }));
    logSession({
      stage: 3,
      kind: "mock",
      summary: `모의면접 검사 ${collected.length}문항`,
      judgments: Object.fromEntries(rep.items.map((i) => [i.key, i.grade])),
    });

    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          answers: collected.map((a) => ({ question: a.question, transcript: a.transcript })),
          attitude: rep.items.map((i) => `${ATTITUDE_LABEL[i.key]}: ${GRADE_LABEL[i.grade]} (${i.value})`),
          speech: settings.slowMode
            ? `군말 분당 ${speech.fillersPerMin}회`
            : `군말 분당 ${speech.fillersPerMin}회, 속도 분당 ${speech.spm}음절, 긴 침묵 ${speech.longPauses}번`,
        }),
      });
      if (!res.ok) throw new Error();
      setFeedback((await res.json()) as FeedbackResult);
    } catch {
      setFeedbackError(true);
    }
  };

  const stopEarly = () => {
    if (!window.confirm("검사를 그만할까요? 지금까지 내용은 저장되지 않아요.")) return;
    teardown();
    setPhase("intro");
  };

  const retry = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(null);
    setReport(null);
    setFeedback(null);
    setFeedbackError(false);
    setAnswers([]);
    setPhase("intro");
  };

  /* ---------- 화면 ---------- */
  if (hydrated && !isUnlocked(s, 3)) {
    return (
      <PageShell title="3단계 · 모의면접 검사">
        <Card>
          <p className="text-lg font-bold">답변 노트 3개를 만들면 열려요</p>
          <p className="mt-2 text-muted">미리 정리해둔 답변이 있으면 카메라 앞에서도 훨씬 덜 막혀요.</p>
          <LinkButton href="/builder" className="mt-4">
            답변 빌더로 가기
          </LinkButton>
        </Card>
      </PageShell>
    );
  }

  const settings = s.settings;
  const allGood = checks.light === "ok" && checks.face === "ok";
  const canStart = (visionState === "failed" || allGood) && adaptLeft <= ADAPT_SEC - 10;

  return (
    <PageShell
      title="3단계 · 모의면접 검사"
      subtitle="카메라로 시선·표정·자세·제스처를 보고, 말 습관과 함께 면접 태도를 판정해요."
      back={phase === "session" ? null : "/"}
    >
      {phase === "intro" && (
        <Card className="space-y-4">
          <ol className="list-inside list-decimal space-y-1 leading-relaxed">
            <li>20초 동안 카메라 앞에서 편하게 말하며 화면에 익숙해져요.</li>
            <li>AI 면접관이 질문 3개와 꼬리질문 1개를 해요. 질문마다 {settings.thinkSeconds}초 생각할 시간이 있어요.</li>
            <li>끝나면 태도 판정, 짚어볼 장면, 답변 피드백을 보여드려요.</li>
          </ol>
          <Notice>
            카메라 영상은 이 기기 안에서만 분석하고 서버로 보내지 않아요. 다시보기 영상도 이 화면을 닫으면 사라져요. 답변 피드백을
            만들 때는 말한 내용(글자)만 AI에 보내요. 음성을 글자로 바꾸는 데는 브라우저의 음성 인식 서비스를 써요.
          </Notice>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1 h-5 w-5 accent-[var(--color-brand)]"
            />
            <span>위 내용을 확인했고, 검사하는 동안 카메라와 마이크를 쓰는 데 동의해요.</span>
          </label>
          {error && <Notice tone="warn">{error}</Notice>}
          <Button size="lg" disabled={!consent} onClick={startAdapt}>
            카메라 켜기
          </Button>
          <p className="text-sm text-muted">처음에는 얼굴 인식 모델(약 15MB)을 내려받느라 잠깐 걸릴 수 있어요.</p>
        </Card>
      )}

      {(phase === "adapt" || phase === "session") && (
        <div className="space-y-4">
          <div className={`relative overflow-hidden rounded-3xl bg-black ${hidePreview && phase === "session" ? "h-0" : ""}`}>
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full -scale-x-100 ${phase === "session" ? "max-h-64 object-cover" : "aspect-video object-cover"}`}
            />
            {phase === "adapt" && (
              <div className="pointer-events-none absolute inset-[18%_30%] rounded-[45%] border-2 border-dashed border-white/60" aria-hidden />
            )}
          </div>
          {phase === "session" && (
            <Button variant="ghost" onClick={() => setHidePreview(!hidePreview)}>
              {hidePreview ? "내 화면 보기" : "내 화면 숨기기"}
            </Button>
          )}
        </div>
      )}

      {phase === "adapt" && (
        <Card className="mt-4 space-y-4">
          <div>
            <p className="text-lg font-bold">내 모습에 먼저 익숙해져요</p>
            <p className="mt-1 leading-relaxed text-muted">
              점선 안에 얼굴을 맞추고, 오늘 기분이나 아침에 한 일을 편하게 말해보세요. 이 시간 동안 내 평소 표정과 자세를 기준으로
              기억해요.
            </p>
          </div>
          <ul className="flex flex-wrap gap-2" aria-live="polite">
            <Chip tone={visionState === "ready" ? "good" : visionState === "failed" ? "practice" : "neutral"}>
              {visionState === "ready" ? "얼굴 인식 준비됨" : visionState === "failed" ? "얼굴 인식을 못 불러왔어요" : "얼굴 인식 준비 중…"}
            </Chip>
            <Chip tone={checks.light === "ok" ? "good" : checks.light === "unknown" ? "neutral" : "ok"}>
              {checks.light === "ok" ? "조명 좋아요" : checks.light === "dark" ? "조금 어두워요" : checks.light === "bright" ? "너무 밝아요" : "조명 확인 중"}
            </Chip>
            <Chip tone={checks.face === "ok" ? "good" : checks.face === "unknown" ? "neutral" : "ok"}>
              {
                {
                  ok: "얼굴 위치 좋아요",
                  none: "얼굴이 안 보여요",
                  off: "얼굴을 가운데로",
                  far: "조금 더 가까이",
                  near: "조금 더 멀리",
                  unknown: "얼굴 확인 중",
                }[checks.face]
              }
            </Chip>
            <Chip tone={checks.shoulders ? "good" : "neutral"}>{checks.shoulders ? "어깨까지 보여요" : "어깨가 보이면 자세도 봐요"}</Chip>
          </ul>
          {visionState === "failed" && (
            <Notice tone="warn">
              이 기기에서는 얼굴 인식을 불러오지 못했어요. 이번엔 말 습관만 검사하고, 시선·표정·자세·제스처는 판정 보류로 보여드려요.
            </Notice>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <LevelMeter level={level} active />
            <span className="text-muted tabular-nums">{adaptLeft > 0 ? `${adaptLeft}초` : "준비 완료"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" disabled={!canStart} onClick={runSession}>
              면접 시작하기
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                teardown();
                setPhase("intro");
              }}
            >
              나중에 할게요
            </Button>
          </div>
          {!canStart && adaptLeft <= ADAPT_SEC - 10 && (
            <p className="text-sm text-muted">조명과 얼굴 위치가 맞으면 시작할 수 있어요.</p>
          )}
        </Card>
      )}

      {phase === "session" && current && (
        <Card className="mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <Chip>
              질문 {current.index + 1} / {current.total}
              {current.index === 2 ? " · 꼬리질문" : ""}
            </Chip>
            <Button variant="ghost" onClick={stopEarly}>
              그만하기
            </Button>
          </div>

          {step === "waiting" ? (
            <p className="text-lg text-muted">면접관이 답변을 듣고 다음 질문을 고르고 있어요…</p>
          ) : (
            <p className="text-2xl font-bold leading-relaxed" aria-live="polite">
              {current.q.text}
            </p>
          )}

          {step === "asking" && <p className="text-muted">면접관이 질문을 읽고 있어요. 자막으로도 볼 수 있어요.</p>}

          {step === "thinking" && (
            <div className="space-y-3">
              <p className="text-lg">
                생각할 시간 <span className="font-bold text-brand tabular-nums">{thinkLeft}초</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {current.q.hints.map((h) => (
                  <Chip key={h} tone="info">
                    {h}
                  </Chip>
                ))}
              </div>
              <Button onClick={() => fire("skipThink")}>바로 답할게요</Button>
            </div>
          )}

          {step === "answering" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-2 font-semibold text-rose">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose" aria-hidden />
                  답변 중
                </span>
                <LevelMeter level={level} active />
                {!settings.slowMode && <span className="text-muted tabular-nums">{answerSec}초</span>}
              </div>
              {(showHints || silentMs > 5000) && current.q.hints.length > 0 && (
                <div className="rounded-2xl bg-sun-soft p-4" aria-live="polite">
                  <p className="font-semibold text-[#6b4700]">괜찮아요, 이 단어부터 시작해볼까요?</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {current.q.hints.map((h) => (
                      <Chip key={h} tone="ok">
                        {h}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
              {!settings.slowMode && answerSec >= SOFT_LIMIT_SEC && (
                <Notice>충분히 말했어요. 한 문장으로 마무리해볼까요?</Notice>
              )}
              {showCaption && liveText && <p className="rounded-2xl bg-paper p-4 text-muted">{liveText}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="lg" onClick={() => fire("done")}>
                  다 말했어요
                </Button>
                <Button variant="soft" onClick={() => fire("retry")}>
                  다시 해볼게요
                </Button>
                <Button variant="ghost" onClick={() => setShowHints(true)}>
                  힌트 보기
                </Button>
                <Button variant="ghost" onClick={() => setShowCaption(!showCaption)}>
                  {showCaption ? "자막 끄기" : "내 말 자막 보기"}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {phase === "analyzing" && (
        <Card className="text-center">
          <p className="text-lg font-bold">수고했어요! 태도를 분석하고 있어요…</p>
          <p className="mt-1 text-muted">몇 초면 끝나요.</p>
        </Card>
      )}

      {phase === "report" && report && (
        <InterviewReport
          report={report}
          videoUrl={videoUrl}
          feedback={feedback}
          feedbackError={feedbackError}
          answers={answers}
          onRetry={retry}
        />
      )}
    </PageShell>
  );
}
