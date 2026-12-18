"use client";

export type VadSample = { t: number; level: number; speaking: boolean };

/**
 * 마이크 음량으로 "말하는 중"을 판정한다 (음성 활동 감지).
 * 음성 인식기가 군말·침묵을 지워도, 침묵 길이와 말한 시간은 여기서 정확히 잰다.
 */
export class VoiceActivity {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Float32Array<ArrayBuffer> | null = null;
  private timer: number | null = null;
  private noise = 0.008;
  private lastVoice = -Infinity;
  private t0 = 0;
  private recording = false;
  samples: VadSample[] = [];
  level = 0;
  speaking = false;

  async attach(stream: MediaStream) {
    this.detach();
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    this.ctx = ctx;
    this.analyser = analyser;
    this.buf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    this.timer = window.setInterval(() => this.tick(), 50);
  }

  /** t0: 시각 기준점 (performance.now()). 세션 전체와 맞추려면 같은 값을 넘긴다 */
  begin(t0 = performance.now()) {
    this.t0 = t0;
    this.samples = [];
    this.recording = true;
  }

  end(): VadSample[] {
    this.recording = false;
    return this.samples;
  }

  detach() {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.analyser = null;
  }

  private tick() {
    if (!this.analyser || !this.buf) return;
    this.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(sum / this.buf.length);
    const now = performance.now();
    const threshold = Math.max(0.012, this.noise * 2.6);
    if (rms > threshold) this.lastVoice = now;
    // 말끝이 잠깐 끊겨도 0.35초는 말하는 중으로 본다
    const speaking = now - this.lastVoice < 350;
    if (!speaking) this.noise = this.noise * 0.98 + rms * 0.02;
    this.level = Math.min(1, rms / 0.12);
    this.speaking = speaking;
    if (this.recording) this.samples.push({ t: now - this.t0, level: this.level, speaking });
  }
}

/** 말한 시간(ms) */
export function speakingMs(samples: VadSample[], from = -Infinity, to = Infinity): number {
  let ms = 0;
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    if (s.t < from || s.t > to) continue;
    if (s.speaking) ms += s.t - samples[i - 1].t;
  }
  return ms;
}

/** 말을 시작한 뒤 생긴 긴 침묵 구간들 */
export function longPauses(
  samples: VadSample[],
  minMs = 3000,
): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let started = false;
  let silenceStart: number | null = null;
  for (const s of samples) {
    if (s.speaking) {
      if (started && silenceStart !== null && s.t - silenceStart >= minMs) {
        out.push({ start: silenceStart, end: s.t });
      }
      started = true;
      silenceStart = null;
    } else if (started && silenceStart === null) {
      silenceStart = s.t;
    }
  }
  return out;
}

export function isSpeakingAt(samples: VadSample[], t: number): boolean {
  // samples는 시간순: 이진 탐색
  let lo = 0;
  let hi = samples.length - 1;
  if (hi < 0) return false;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return samples[lo].speaking;
}
