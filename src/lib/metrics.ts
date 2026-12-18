import { longPauses, speakingMs, type VadSample } from "./audio";

export type SpeechMetrics = {
  /** 말한 시간(초) */
  speakingSec: number;
  /** 전체 답변 시간(초) */
  totalSec: number;
  syllables: number;
  /** 음절/분 (말한 시간 기준) */
  spm: number;
  fillers: number;
  fillerWords: string[];
  fillersPerMin: number;
  longPauses: number;
};

const FILLERS = new Set([
  "어", "어어", "어어어", "음", "음음", "으음", "흠", "아", "그", "그그", "저", "저기", "뭐",
  "약간", "막", "이제", "그러니까", "뭐지", "뭐랄까", "그니까", "그냥",
]);

export function countSyllables(text: string): number {
  const hangul = text.match(/[가-힣]/g)?.length ?? 0;
  // 영어·숫자는 단어 하나를 2음절로 근사
  const latin = text.match(/[A-Za-z0-9]+/g)?.length ?? 0;
  return hangul + latin * 2;
}

export function findFillers(text: string): string[] {
  return text
    .split(/\s+/)
    .map((w) => w.replace(/[.,!?~…"'()]/g, ""))
    .filter((w) => FILLERS.has(w));
}

export function computeSpeechMetrics(
  transcript: string,
  vad: VadSample[],
  range?: { from: number; to: number },
): SpeechMetrics {
  const from = range?.from ?? vad[0]?.t ?? 0;
  const to = range?.to ?? vad.at(-1)?.t ?? 0;
  const inWindow = vad.filter((s) => s.t >= from && s.t <= to);
  const talkMs = speakingMs(inWindow);
  const totalSec = Math.max(0, (to - from) / 1000);
  const syllables = countSyllables(transcript);
  const speakingSec = talkMs / 1000;
  const minutes = Math.max(speakingSec, 1) / 60;
  const fillerWords = findFillers(transcript);
  return {
    speakingSec,
    totalSec,
    syllables,
    spm: speakingSec > 3 ? Math.round(syllables / minutes) : 0,
    fillers: fillerWords.length,
    fillerWords,
    fillersPerMin: Math.round((fillerWords.length / minutes) * 10) / 10,
    longPauses: longPauses(inWindow).length,
  };
}

export type SpeedBand = "slow" | "good" | "fast" | "none";

/** 면접 답변 기준 대략적인 범위 (베타 데이터로 조정) */
export function speedBand(spm: number): SpeedBand {
  if (!spm) return "none";
  if (spm < 200) return "slow";
  if (spm > 360) return "fast";
  return "good";
}

/** 목표 문장과 말한 문장의 글자 일치율 (공백·문장부호 무시) */
export function readAccuracy(target: string, said: string): number {
  const norm = (s: string) => s.replace(/[^가-힣A-Za-z0-9]/g, "");
  const a = norm(target);
  const b = norm(said);
  if (!a.length) return 0;
  // 최장 공통 부분수열 길이
  const dp = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return Math.round((dp[b.length] / a.length) * 100);
}

/** 1단계용 즉시 피드백: 칭찬 1 + 개선 1 + 다음 연습 1 (AI 없이 계산) */
export function quickCoach(
  m: SpeechMetrics,
  opts: { slowMode: boolean; goalSec?: number },
): { praise: string; improve: string; next: string } {
  const band = speedBand(m.spm);
  let praise = "끝까지 소리 내어 말해봤어요. 그게 제일 어려운 첫걸음이에요.";
  if (opts.goalSec && m.speakingSec >= opts.goalSec) {
    praise = `${Math.round(m.speakingSec)}초 동안 이어서 말했어요. 목표 시간을 채웠어요.`;
  } else if (m.fillers === 0 && m.speakingSec > 3) {
    praise = "군말 없이 깔끔하게 말했어요.";
  } else if (!opts.slowMode && band === "good") {
    praise = "듣기 편한 속도로 말했어요.";
  }

  let improve = "이번엔 첫 문장을 조금 더 크게 시작해볼까요?";
  if (m.fillers >= 3) {
    improve = `"${m.fillerWords[0]}" 대신 잠깐 숨을 쉬고 말해보면 더 또렷하게 들려요.`;
  } else if (!opts.slowMode && band === "fast") {
    improve = "조금만 천천히, 문장 끝에서 한 박자 쉬어볼까요?";
  } else if (!opts.slowMode && band === "slow" && m.speakingSec > 5) {
    improve = "문장 하나를 한 호흡에 말해보면 더 자신 있게 들려요.";
  } else if (opts.goalSec && m.speakingSec < opts.goalSec) {
    improve = "생각난 이유를 한 문장만 더 붙여보면 목표 시간을 채울 수 있어요.";
  }
  const next = opts.goalSec
    ? "같은 질문으로 한 번 더 해보면 훨씬 수월해져요."
    : "다음 문장도 소리 내어 해볼까요?";
  return { praise, improve, next };
}
