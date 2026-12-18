import { generateText, Output } from "ai";
import { z } from "zod";
import { aiAvailable, fallbackMetric, MODEL_MAIN, TONE, track } from "@/lib/ai";

const Body = z.object({
  answers: z
    .array(z.object({ question: z.string().max(300), transcript: z.string().max(4000) }))
    .min(1)
    .max(6),
  /** 태도 판정 요약 ("시선: 보통 (말하는 동안 카메라 응시 52%)") */
  attitude: z.array(z.string().max(200)).max(8).default([]),
  speech: z.string().max(300).default(""),
});

const Feedback = z.object({
  praise: z.string().describe("구체적인 칭찬 1~2문장"),
  improve: z.string().describe("다음에 해볼 것 딱 하나, 1~2문장"),
  nextPractice: z.string().describe("바로 해볼 수 있는 연습 하나, 예시 문장 포함"),
  perAnswer: z
    .array(
      z.object({
        question: z.string(),
        structure: z.string().describe("결론이 먼저 나왔는지, 경험-행동-결과가 있는지 한 문장"),
        better: z.string().describe("첫 문장을 이렇게 시작해보세요: 형식의 예시 한 문장"),
      }),
    )
    .max(6),
});

export type FeedbackResult = z.infer<typeof Feedback> & { source: "ai" | "local" };

function localFeedback(body: z.infer<typeof Body>): FeedbackResult {
  return {
    praise: "모든 질문에 끝까지 답변했어요. 카메라 앞에서 끝까지 말한 것 자체가 큰 연습이에요.",
    improve: "다음엔 첫 문장에서 결론을 먼저 말해볼까요? 듣는 사람이 따라오기 쉬워져요.",
    nextPractice: "'제 답은 ~입니다. 그 이유는 ~입니다.' 형식으로 같은 질문에 30초만 다시 답해보세요.",
    perAnswer: body.answers.map((a) => ({
      question: a.question,
      structure: a.transcript.length < 40 ? "답변이 짧았어요. 경험 하나를 붙여보면 좋아요." : "끝까지 답변을 이어갔어요.",
      better: "첫 문장을 '제 생각은 ~입니다'로 시작해보세요.",
    })),
    source: "local",
  };
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const body = parsed.data;
  if (!aiAvailable()) {
    fallbackMetric("feedback");
    return Response.json(localFeedback(body));
  }
  try {
    const { output } = await track("feedback", () =>
      generateText({
        model: MODEL_MAIN,
        system: `${TONE}
모의면접 한 세션을 마친 사용자에게 피드백을 줍니다.
음성 인식 결과라서 띄어쓰기·오탈자가 있을 수 있으니 그건 지적하지 않습니다.
태도 판정은 참고만 하고, 이미 화면에 보여주므로 반복하지 않습니다. 답변 내용과 구조에 집중합니다.`,
        prompt: [
          ...body.answers.map((a, i) => `질문 ${i + 1}: ${a.question}\n답변: ${a.transcript || "(인식된 말 없음)"}`),
          body.speech && `말 습관 측정: ${body.speech}`,
          body.attitude.length ? `태도 판정: ${body.attitude.join(" / ")}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
        output: Output.object({ schema: Feedback }),
      }),
    );
    return Response.json({ ...output, source: "ai" } satisfies FeedbackResult);
  } catch {
    fallbackMetric("feedback");
    return Response.json(localFeedback(body));
  }
}
