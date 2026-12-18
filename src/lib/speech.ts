"use client";

/* 브라우저 음성 인식(Web Speech API) 최소 타입 */
type SRAlternative = { transcript: string };
type SRResult = { isFinal: boolean; 0: SRAlternative; length: number };
type SREvent = { resultIndex: number; results: { length: number; [i: number]: SRResult } };
type SRInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SREvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SRCtor = new () => SRInstance;

function getCtor(): SRCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return getCtor() !== null;
}

/**
 * 연속 음성 인식. 브라우저가 침묵 뒤 스스로 멈춰도 stop() 전까지 다시 시작한다.
 * 주의: Chrome의 음성 인식은 오디오를 브라우저 제조사 서버로 보낸다 (PRD의 전용 STT로 교체 예정).
 */
export class Recognizer {
  private rec: SRInstance | null = null;
  private wanted = false;
  private finals: string[] = [];
  private interim = "";
  private ended: (() => void) | null = null;
  onUpdate: ((text: string) => void) | null = null;
  error: string | null = null;

  start(lang = "ko-KR") {
    const Ctor = getCtor();
    if (!Ctor) {
      this.error = "unsupported";
      return;
    }
    this.finals = [];
    this.interim = "";
    this.error = null;
    this.wanted = true;
    this.spawn(Ctor, lang);
  }

  private spawn(Ctor: SRCtor, lang: string) {
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) this.finals.push(r[0].transcript.trim());
        else interim += r[0].transcript;
      }
      this.interim = interim.trim();
      this.onUpdate?.(this.text);
    };
    rec.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") this.error = e.error;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") this.wanted = false;
    };
    rec.onend = () => {
      if (this.wanted) {
        // 브라우저가 침묵 뒤 끊은 경우: 이어서 다시 듣는다
        if (this.interim) {
          this.finals.push(this.interim);
          this.interim = "";
        }
        try {
          this.spawn(Ctor, lang);
        } catch {
          this.wanted = false;
        }
        return;
      }
      this.ended?.();
    };
    this.rec = rec;
    rec.start();
  }

  get text(): string {
    return [...this.finals, this.interim].filter(Boolean).join(" ").trim();
  }

  /** 멈추고 최종 텍스트를 돌려준다 */
  stop(): Promise<string> {
    this.wanted = false;
    const rec = this.rec;
    if (!rec) return Promise.resolve(this.text);
    return new Promise((resolve) => {
      const done = () => {
        this.ended = null;
        resolve(this.text);
      };
      this.ended = done;
      try {
        rec.stop();
      } catch {
        done();
      }
      window.setTimeout(done, 1500);
    });
  }

  abort() {
    this.wanted = false;
    try {
      this.rec?.abort();
    } catch {
      // 이미 멈춤
    }
  }
}
