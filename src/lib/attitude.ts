import { isSpeakingAt, type VadSample } from "./audio";
import type { SpeechMetrics } from "./metrics";
import type { FrameSample } from "./vision";
import type { AttitudeItem, AttitudeKey, AttitudeReport, Grade, Moment } from "./attitude-types";

/**
 * 면접 태도 판정.
 * 원칙: 인상을 단정하지 않는다. 측정값 → 3단계 판정 → 장면 + 대안 동작만 말한다.
 * 기준값은 카메라 적응 단계에서 잰 "내 평소 모습"과 비교한다 (사람마다 얼굴·자세가 다르므로).
 * 임계값은 초기 가설이며 베타 데이터로 조정한다.
 */

export type Baseline = {
  yaw: number;
  pitch: number;
  eyeH: number;
  eyeV: number;
  smile: number;
  tension: number;
  tilt: number;
};

export type AnswerWindow = { start: number; end: number };

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const std = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
};

export function computeBaseline(samples: FrameSample[]): Baseline | null {
  const f = samples.filter((s) => s.face);
  if (f.length < 10) return null;
  const p = samples.filter((s) => s.pose);
  return {
    yaw: median(f.map((s) => s.yaw)),
    pitch: median(f.map((s) => s.pitch)),
    eyeH: median(f.map((s) => s.eyeH)),
    eyeV: median(f.map((s) => s.eyeV)),
    smile: median(f.map((s) => s.smile)),
    tension: median(f.map((s) => s.tension)),
    tilt: median(p.map((s) => s.tilt)),
  };
}

export function gazeOn(s: FrameSample, b: Baseline): boolean {
  return (
    s.face &&
    Math.abs(s.yaw - b.yaw) < 15 &&
    Math.abs(s.pitch - b.pitch) < 14 &&
    s.eyeH < b.eyeH + 0.3 &&
    s.eyeV < b.eyeV + 0.35
  );
}

/** 조건이 이어진 구간들 (minMs 이상) */
function runs(
  samples: FrameSample[],
  pred: (s: FrameSample) => boolean,
  minMs: number,
): AnswerWindow[] {
  const out: AnswerWindow[] = [];
  let start: number | null = null;
  let last = 0;
  for (const s of samples) {
    if (pred(s)) {
      if (start === null) start = s.t;
      last = s.t;
    } else if (start !== null) {
      // 짧은 끊김(0.4초 미만)은 같은 구간으로 본다
      if (s.t - last > 400) {
        if (last - start >= minMs) out.push({ start, end: last });
        start = null;
      }
    }
  }
  if (start !== null && last - start >= minMs) out.push({ start, end: last });
  return out;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function analyzeAttitude(input: {
  samples: FrameSample[];
  vad: VadSample[];
  answers: AnswerWindow[];
  speech: SpeechMetrics;
  baseline: Baseline;
  excluded: AttitudeKey[];
  slowMode: boolean;
}): AttitudeReport {
  const { vad, answers, speech, baseline: b, excluded, slowMode } = input;
  const inAnswer = (t: number) => answers.some((a) => t >= a.start && t <= a.end);
  const samples = input.samples.filter((s) => inAnswer(s.t));
  const faceSamples = samples.filter((s) => s.face);
  const faceCoverage = samples.length ? faceSamples.length / samples.length : 0;
  const items: AttitudeItem[] = [];
  const moments: Moment[] = [];

  /* 시선 */
  {
    const speaking = samples.filter((s) => isSpeakingAt(vad, s.t) && (s.face || s.pose));
    const on = speaking.filter((s) => gazeOn(s, b)).length;
    const ratio = speaking.length ? on / speaking.length : 0;
    let grade: Grade = "unknown";
    let tip = "얼굴이 화면 가운데에 오도록 카메라를 맞추면 다음엔 판정할 수 있어요.";
    if (speaking.length >= 20 && faceCoverage >= 0.5) {
      grade = ratio >= 0.65 ? "good" : ratio >= 0.45 ? "ok" : "practice";
      tip =
        grade === "good"
          ? "지금처럼 문장을 끝낼 때 카메라를 보면 돼요."
          : "문장을 시작할 때와 끝낼 때만이라도 카메라 렌즈를 봐볼까요?";
    }
    items.push({
      key: "gaze",
      grade,
      value: grade === "unknown" ? "얼굴이 충분히 잡히지 않았어요" : `말하는 동안 카메라 응시 ${pct(ratio)}`,
      tip,
    });
    const offRuns = runs(
      samples,
      (s) => isSpeakingAt(vad, s.t) && (s.face ? !gazeOn(s, b) : s.pose),
      1500,
    );
    for (const r of offRuns.slice(0, 4)) {
      moments.push({
        t: r.start,
        key: "gaze",
        message: `말하는 동안 ${((r.end - r.start) / 1000).toFixed(1)}초간 시선이 화면 밖으로 갔어요.`,
        suggestion: "생각할 땐 잠깐 멈추고, 말을 다시 시작할 때 카메라를 봐보세요.",
      });
    }
  }

  /* 표정 */
  {
    const tense = (s: FrameSample) => s.tension > b.tension + 0.15;
    const smiling = (s: FrameSample) => s.smile > Math.max(0.25, b.smile + 0.15);
    const tensionRatio = faceSamples.length ? faceSamples.filter(tense).length / faceSamples.length : 0;
    const smileRatio = faceSamples.length ? faceSamples.filter(smiling).length / faceSamples.length : 0;
    let grade: Grade = "unknown";
    let tip = "조명을 얼굴 앞쪽에 두면 표정을 더 정확히 볼 수 있어요.";
    if (faceSamples.length >= 20 && faceCoverage >= 0.5) {
      grade =
        tensionRatio >= 0.5 ? "practice" : tensionRatio >= 0.25 || smileRatio < 0.03 ? "ok" : "good";
      tip =
        grade === "good"
          ? "편안한 표정이 잘 유지됐어요. 인사할 때 미소를 한 번 더해도 좋아요."
          : tensionRatio >= 0.25
            ? "답변 전에 숨을 한 번 내쉬고, 입꼬리를 살짝 올린 채 시작해볼까요?"
            : "첫인사와 마지막 문장에서 살짝 미소를 지어보세요.";
    }
    items.push({
      key: "expression",
      grade,
      value:
        grade === "unknown"
          ? "얼굴이 충분히 잡히지 않았어요"
          : `미소 ${pct(smileRatio)} · 긴장된 표정 ${pct(tensionRatio)}`,
      tip,
    });
    // 말-표정 동기화: 답변 첫 4초 표정
    for (const a of answers) {
      const onset = vad.find((v) => v.t >= a.start && v.t <= a.end && v.speaking)?.t;
      if (onset === undefined) continue;
      const first = faceSamples.filter((s) => s.t >= onset && s.t <= onset + 4000);
      if (first.length < 8) continue;
      const tenseFirst = first.filter(tense).length / first.length;
      if (tenseFirst >= 0.6 && !first.some(smiling)) {
        moments.push({
          t: onset,
          key: "expression",
          message: "답변 첫 문장에서 표정이 굳었어요.",
          suggestion: "첫 문장을 말하기 직전에 입꼬리를 살짝 올려보세요.",
        });
      }
    }
  }

  /* 자세 */
  {
    const p = samples.filter((s) => s.pose && s.shoulderW > 0.05);
    let grade: Grade = "unknown";
    let value = "어깨가 화면에 충분히 보이지 않았어요";
    let tip = "카메라를 조금 멀리 두고 어깨까지 보이게 해볼까요?";
    if (p.length >= 15) {
      const w = median(p.map((s) => s.shoulderW));
      const tiltDev = median(p.map((s) => Math.abs(s.tilt - b.tilt)));
      const sway = std(p.map((s) => s.shoulderX)) / w;
      const tiltBad = tiltDev > 12 ? 2 : tiltDev > 7 ? 1 : 0;
      const swayBad = sway > 0.12 ? 2 : sway > 0.07 ? 1 : 0;
      const worst = Math.max(tiltBad, swayBad);
      grade = worst === 2 ? "practice" : worst === 1 ? "ok" : "good";
      value = `어깨 기울기 ${tiltDev.toFixed(0)}° · 몸 흔들림 ${sway < 0.07 ? "적음" : sway < 0.12 ? "조금" : "많음"}`;
      tip =
        grade === "good"
          ? "바른 자세가 잘 유지됐어요."
          : swayBad >= tiltBad
            ? "등을 의자에 붙이고 두 발을 바닥에 대면 몸이 덜 흔들려요."
            : "양 어깨 높이를 맞추고 고개를 똑바로 세워볼까요?";
      // 크게 흔들린 2초 구간
      for (let i = 0, last = -Infinity; i < p.length; i++) {
        const win = p.filter((s) => s.t >= p[i].t && s.t <= p[i].t + 2000);
        if (win.length < 6 || p[i].t - last < 5000) continue;
        const xs = win.map((s) => s.shoulderX);
        if ((Math.max(...xs) - Math.min(...xs)) / w > 0.3) {
          last = p[i].t;
          moments.push({
            t: p[i].t,
            key: "posture",
            message: "몸이 좌우로 크게 움직였어요.",
            suggestion: "말하는 동안 등을 의자에 붙여보세요.",
          });
        }
      }
    }
    items.push({ key: "posture", grade, value, tip });
  }

  /* 제스처 */
  {
    const touches = runs(samples, (s) => s.faceTouch, 400);
    const active = samples.length
      ? samples.filter((s) => s.hands > 0 && s.handMove > 0.012).length / samples.length
      : 0;
    let grade: Grade = samples.length >= 20 ? "good" : "unknown";
    let tip = "자연스러운 손동작은 설명을 돕는 좋은 습관이에요.";
    if (grade !== "unknown") {
      if (touches.length >= 3) {
        grade = "practice";
        tip = "긴장될 때 얼굴 대신 두 손을 무릎이나 책상 위에 모아보세요.";
      } else if (touches.length >= 1 || active > 0.6) {
        grade = "ok";
        tip =
          touches.length >= 1
            ? "얼굴을 만지는 순간이 있었어요. 손을 모으는 자리를 정해두면 좋아요."
            : "손이 계속 움직였어요. 강조할 때만 손을 써볼까요?";
      }
    }
    items.push({
      key: "gesture",
      grade,
      value: grade === "unknown" ? "판정할 만큼 기록되지 않았어요" : `얼굴 만지기 ${touches.length}회 · 손동작 ${pct(active)}`,
      tip,
    });
    for (const r of touches.slice(0, 3)) {
      moments.push({
        t: r.start,
        key: "gesture",
        message: "손으로 얼굴을 만졌어요.",
        suggestion: "두 손을 무릎 위에 편하게 모아보세요.",
      });
    }
  }

  /* 말 습관 */
  {
    let grade: Grade = speech.speakingSec >= 5 ? "good" : "unknown";
    const parts = [`군말 분당 ${speech.fillersPerMin}회`];
    if (!slowMode && speech.spm) parts.push(`속도 분당 ${speech.spm}음절`);
    if (!slowMode) parts.push(`3초 넘는 침묵 ${speech.longPauses}번`);
    let tip = "또박또박 잘 전달됐어요.";
    if (grade !== "unknown") {
      const fast = !slowMode && speech.spm > 380;
      const slow = !slowMode && speech.spm > 0 && speech.spm < 170;
      if (speech.fillersPerMin > 6 || fast || slow) {
        grade = "practice";
      } else if (speech.fillersPerMin > 3 || (!slowMode && speech.longPauses >= 2)) {
        grade = "ok";
      }
      if (speech.fillersPerMin > 3) tip = "군말이 나오려 할 때 말 대신 잠깐 숨을 쉬어보세요.";
      else if (fast) tip = "문장 끝마다 한 박자 쉬면 속도가 자연스럽게 줄어요.";
      else if (slow) tip = "한 문장을 한 호흡에 이어서 말해볼까요?";
      else if (grade === "ok") tip = "막힐 땐 \"잠시 생각해보겠습니다\"라고 말하고 정리해도 괜찮아요.";
    }
    items.push({
      key: "speech",
      grade,
      value: grade === "unknown" ? "말한 시간이 짧아 판정을 보류했어요" : parts.join(" · "),
      tip,
    });
  }

  /* 고개 끄덕임 (참고용) */
  // 고개 각도의 꼭짓점(4° 이상 방향 전환)을 찾고, 1초 안에 내려갔다 올라오면 한 번으로 센다
  let nods = 0;
  {
    const turns: number[] = [];
    let dir = 0;
    let hi = faceSamples[0]?.pitch ?? 0;
    let lo = hi;
    let hiT = 0;
    let loT = 0;
    for (const s of faceSamples) {
      if (s.pitch > hi) [hi, hiT] = [s.pitch, s.t];
      if (s.pitch < lo) [lo, loT] = [s.pitch, s.t];
      if (dir >= 0 && hi - s.pitch >= 4) {
        if (dir > 0) turns.push(hiT);
        dir = -1;
        [lo, loT] = [s.pitch, s.t];
      } else if (dir <= 0 && s.pitch - lo >= 4) {
        if (dir < 0) turns.push(loT);
        dir = 1;
        [hi, hiT] = [s.pitch, s.t];
      }
    }
    for (let i = 1; i < turns.length; i++) {
      if (turns[i] - turns[i - 1] <= 1000) {
        nods += 1;
        i += 1; // 한 번 센 꼭짓점 쌍은 건너뛴다
      }
    }
  }

  // 한 항목이 장면 목록을 다 차지하지 않도록 항목별 최대 2개
  const keep = (k: AttitudeKey) => !excluded.includes(k);
  const perKey = new Map<AttitudeKey, number>();
  return {
    items: items.filter((i) => keep(i.key)),
    moments: moments
      .filter((m) => keep(m.key))
      .filter((m) => {
        const n = perKey.get(m.key) ?? 0;
        perKey.set(m.key, n + 1);
        return n < 2;
      })
      .sort((a, c) => a.t - c.t),
    faceCoverage,
    nods,
  };
}
