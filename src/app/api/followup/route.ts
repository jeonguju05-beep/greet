import { generateText, Output } from "ai";
import { z } from "zod";
import { aiAvailable, fallbackMetric, MODEL_FAST, TONE, track } from "@/lib/ai";

const Body = z.object({
  question: z.string().min(1).max(300),
  transcript: z.string().max(4000),
});

const FollowUp = z.object({
  followup: z.string().describe("답변 내용에서 이어지는 짧고 부드러운 꼬리질문 한 문장"),
  hints: z.array(z.string()).max(3).describe("막혔을 때 보여줄 힌트 키워드 2~3개"),
});

export type FollowUpResult = z.infer<typeof FollowUp> & { source: "ai" | "local" };

const LOCAL: FollowUpResult = {
  followup: "방금 말씀하신 경험에서 가장 어려웠던 점은 무엇이었나요?",
  hints: ["어려웠던 순간", "내가 한 행동", "배운 점"],
  source: "local",
};

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { question, transcript } = parsed.data;
  if (!aiAvailable() || transcript.trim().length < 10) {
    fallbackMetric("followup");
    return Response.json(LOCAL);
  }
  try {
    const { output } = await track("followup", () =>
      generateText({
        model: MODEL_FAST,
        system: `${TONE}
당신은 친절한 면접관입니다. 지원자의 답변을 듣고, 답변에 나온 내용 하나를 골라 조금 더 깊이 묻는 꼬리질문을 합니다.
압박하거나 반박하지 않습니다. "~에 대해 조금 더 들려주시겠어요?" 같은 부드러운 말투를 씁니다.`,
        prompt: `질문: ${question}\n답변: ${transcript}`,
        output: Output.object({ schema: FollowUp }),
      }),
    );
    return Response.json({ ...output, source: "ai" } satisfies FollowUpResult);
  } catch {
    fallbackMetric("followup");
    return Response.json(LOCAL);
  }
}
