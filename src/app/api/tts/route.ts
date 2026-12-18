import { generateSpeech } from "ai";
import { z } from "zod";
import { aiAvailable, fallbackMetric, track } from "@/lib/ai";

/**
 * AI 면접관 목소리. AI Gateway의 음성 합성 모델로 질문을 읽는다.
 * GET이라 같은 질문·속도는 CDN에 캐시되어 다시 합성하지 않는다 (비용 절약).
 * 실패하면 503을 돌려주고, 브라우저는 기본 음성으로 읽는다.
 */

/** 한국어가 자연스러운 다국어 모델. 환경 변수로 바꿀 수 있다 */
const MODEL = process.env.TTS_MODEL || "elevenlabs/eleven-multilingual-v2";
/** 특정 목소리를 쓰려면 TTS_VOICE에 모델 제공사의 voice ID를 넣는다 (비우면 기본 목소리) */
const VOICE = process.env.TTS_VOICE || undefined;

const Query = z.object({
  // 질문·꼬리질문 한 문장 길이만 받는다: 범용 음성 합성 창구로 쓰이지 않게
  text: z.string().trim().min(1).max(300),
  rate: z.coerce.number().min(0.7).max(1.2).default(1),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = Query.safeParse({
    text: url.searchParams.get("text") ?? "",
    rate: url.searchParams.get("rate") ?? undefined,
  });
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { text, rate } = parsed.data;

  if (!aiAvailable()) {
    fallbackMetric("tts");
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
  try {
    const { audio } = await track("tts", () =>
      generateSpeech({
        model: MODEL,
        text,
        voice: VOICE,
        speed: Math.round(rate * 100) / 100,
        language: "ko",
        maxRetries: 0,
      }),
    );
    return new Response(new Uint8Array(audio.uint8Array), {
      headers: {
        "content-type": audio.mediaType || "audio/mpeg",
        // 질문 문장은 바뀌지 않으므로 CDN에 오래 캐시
        "cache-control": "public, max-age=86400, s-maxage=31536000, immutable",
      },
    });
  } catch {
    fallbackMetric("tts");
    return Response.json(
      { error: "unavailable" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
