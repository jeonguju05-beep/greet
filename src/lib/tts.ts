"use client";

/**
 * AI 면접관 목소리.
 * 1순위: 서버의 AI 음성(/api/tts). 2순위: 브라우저 기본 음성(speechSynthesis).
 * AI 음성이 안 되면 5분 동안은 바로 기본 음성을 써서 질문이 늦게 나오지 않게 한다.
 */

const cache = new Map<string, Promise<string | null>>();
let aiDownUntil = 0;
let current: HTMLAudioElement | null = null;

const key = (text: string, rate: number) => `${rate.toFixed(2)}|${text}`;

function fetchVoice(text: string, rate: number): Promise<string | null> {
  const k = key(text, rate);
  const hit = cache.get(k);
  if (hit) return hit;
  if (Date.now() < aiDownUntil) return Promise.resolve(null);
  const p = (async () => {
    try {
      const qs = new URLSearchParams({ text, rate: rate.toFixed(2) });
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`/api/tts?${qs}`, { signal: ctrl.signal });
      window.clearTimeout(timer);
      if (!res.ok) throw new Error(String(res.status));
      return URL.createObjectURL(await res.blob());
    } catch {
      aiDownUntil = Date.now() + 5 * 60 * 1000;
      cache.delete(k);
      return null;
    }
  })();
  cache.set(k, p);
  return p;
}

/** 다음 질문 음성을 미리 받아둔다 */
export function preloadSpeech(text: string, rate = 0.95) {
  if (typeof window === "undefined" || !text) return;
  void fetchVoice(text, rate);
}

function koreanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "ko-KR" && /google|natural|online/i.test(v.name)) ??
    voices.find((v) => v.lang.startsWith("ko"))
  );
}

function browserSpeak(text: string, rate: number): Promise<void> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) {
      setTimeout(resolve, Math.min(8000, text.length * 120));
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR";
    u.rate = rate;
    const voice = koreanVoice();
    if (voice) u.voice = voice;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    u.onend = finish;
    u.onerror = finish;
    // 일부 브라우저는 onend를 놓친다: 넉넉한 안전 타이머
    window.setTimeout(finish, 2000 + (text.length * 200) / rate);
    synth.speak(u);
  });
}

function playUrl(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const audio = new Audio(url);
    current = audio;
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (current === audio) current = null;
      resolve(ok);
    };
    audio.onended = () => done(true);
    audio.onerror = () => done(false);
    audio.onpause = () => {
      // stopSpeaking()으로 멈춘 경우도 끝난 것으로 본다
      if (!audio.ended) done(true);
    };
    audio.play().catch(() => done(false)); // 자동 재생 차단 등
  });
}

/** 질문을 읽는다. 끝나면 resolve */
export async function speak(text: string, rate = 0.95): Promise<void> {
  if (typeof window === "undefined") return;
  stopSpeaking();
  const url = await fetchVoice(text, rate);
  if (url && (await playUrl(url))) return;
  await browserSpeak(text, rate);
}

export function stopSpeaking() {
  if (typeof window === "undefined") return;
  if (current) {
    current.pause();
    current = null;
  }
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}
