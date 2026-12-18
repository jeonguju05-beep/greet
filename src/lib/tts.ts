"use client";

function koreanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "ko-KR" && /google|natural|online/i.test(v.name)) ??
    voices.find((v) => v.lang.startsWith("ko"))
  );
}

/** AI 면접관 목소리. 끝나면 resolve. 지원하지 않으면 읽는 시간만큼 기다린다 */
export function speak(text: string, rate = 0.95): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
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

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
