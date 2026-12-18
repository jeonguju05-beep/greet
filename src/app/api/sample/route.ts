import { generateText, Output } from "ai";
import { z } from "zod";
import { aiAvailable, fallbackMetric, MODEL_MAIN, track } from "@/lib/ai";
import { SAMPLE_ANSWERS } from "@/lib/samples";

/**
 * 예상 답안.
 * variant=0: 미리 써둔 답안 (빠르고 무료). 없으면 AI.
 * variant>=1: AI가 새로 쓴 다른 예시. GET이라 같은 질문·번호는 CDN에 캐시된다.
 */

const Query = z.object({
  id: z.string().max(40).default(""),
  q: z.string().trim().min(1).max(300),
  variant: z.coerce.number().int().min(0).max(5).default(0),
});

const Sample = z.object({
  answer: z.string().describe("소리 내어 읽기 좋은 면접 답변 3~4문장, 30~45초 분량"),
});

export type SampleResult = { answer: string; source: "preset" | "ai" | "local" };

const GENERIC =
  "제 생각을 먼저 말씀드리겠습니다. 저는 비슷한 상황에서 먼저 문제를 정확히 파악하고, 할 수 있는 일부터 차근차근 실천했습니다. 그 결과 좋은 결과를 얻었고, 그 경험에서 꾸준함의 중요성을 배웠습니다.";

/** AI 없이: 질문에 이력서 경험("…")이 들어 있으면 그 경험으로 틀을 채운다 */
function localSample(q: string): string {
  const exp = q.match(/"([^"]{2,60})"/)?.[1];
  if (!exp) return GENERIC;
  return `제가 말씀드릴 경험은 ${exp}입니다. 저는 이 경험에서 맡은 역할을 끝까지 책임지고, 문제가 생기면 먼저 원인을 찾아 해결하려고 했습니다. 그 결과 함께한 사람들과 목표를 이룰 수 있었습니다. 이 경험으로 꾸준히 소통하며 일하는 것의 중요성을 배웠고, 입사 후에도 그렇게 일하겠습니다.`;
}

const cacheHeaders = { "cache-control": "public, max-age=3600, s-maxage=2592000" };

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = Query.safeParse({
    id: url.searchParams.get("id") ?? undefined,
    q: url.searchParams.get("q") ?? "",
    variant: url.searchParams.get("variant") ?? undefined,
  });
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { id, q, variant } = parsed.data;
  const preset = SAMPLE_ANSWERS[id];

  if (variant === 0 && preset) {
    return Response.json({ answer: preset, source: "preset" } satisfies SampleResult, { headers: cacheHeaders });
  }
  if (!aiAvailable()) {
    fallbackMetric("sample");
    return Response.json(
      { answer: preset ?? localSample(q), source: "local" } satisfies SampleResult,
      { headers: { "cache-control": "no-store" } },
    );
  }
  try {
    const { output } = await track("sample", () =>
      generateText({
        model: MODEL_MAIN,
        system: `당신은 한국어 면접 코치입니다. 면접 질문에 대한 모범 예시 답변을 씁니다.
- 신입 지원자가 실제로 겪었을 법한 평범하고 구체적인 경험(동아리, 아르바이트, 팀 과제 등)을 씁니다.
- 결론을 첫 문장에 말하고, 상황-행동-결과 순서로 3~4문장, 소리 내어 읽으면 30~45초 분량입니다.
- 면접 말투(~습니다), 짧은 문장, 쉬운 단어. 과장이나 화려한 수상 경력은 쓰지 않습니다.
- 회사명·실명은 쓰지 않습니다.`,
        prompt: `질문: ${q}\n${variant > 0 ? `다른 경험으로 쓴 ${variant + 1}번째 예시를 써주세요.` : ""}`,
        output: Output.object({ schema: Sample }),
      }),
    );
    return Response.json({ answer: output.answer, source: "ai" } satisfies SampleResult, { headers: cacheHeaders });
  } catch {
    fallbackMetric("sample");
    return Response.json(
      { answer: preset ?? localSample(q), source: "local" } satisfies SampleResult,
      { headers: { "cache-control": "no-store" } },
    );
  }
}
