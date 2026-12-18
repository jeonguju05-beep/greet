import { generateText, Output } from "ai";
import { z } from "zod";
import { aiAvailable, fallbackMetric, MODEL_MAIN, TONE, track } from "@/lib/ai";

const Body = z.object({ text: z.string().min(1).max(3000) });

const Polished = z.object({
  text: z.string().describe("다듬은 전체 답변"),
  changes: z
    .array(
      z.object({
        before: z.string(),
        after: z.string(),
        reason: z.string().describe("바꾼 이유 한 문장, 해요체"),
      }),
    )
    .max(6),
});

export type PolishResult = z.infer<typeof Polished> & { source: "ai" | "local" };

/** AI 없이도 할 수 있는 최소한의 교정: 반말 어미·흔한 구어 표현 */
const RULES: [RegExp, string, string][] = [
  [/했어(?=[.\s]|$)/g, "했습니다", "면접에서는 '~했습니다'처럼 격식 있는 말투가 좋아요."],
  [/했음(?=[.\s]|$)/g, "했습니다", "명사형 어미 대신 문장으로 끝내면 더 자연스러워요."],
  [/거든요/g, "습니다", "'~거든요'보다 '~습니다'가 또렷하게 들려요."],
  [/엄청/g, "매우", "구어체 강조어는 '매우'로 바꾸면 차분하게 들려요."],
  [/되게/g, "매우", "구어체 강조어는 '매우'로 바꾸면 차분하게 들려요."],
  [/별거 아니지만/g, "", "지나친 겸손 표현은 빼도 충분히 겸손하게 들려요."],
  [/부족하지만/g, "", "지나친 겸손 표현은 빼도 충분히 겸손하게 들려요."],
];

function localPolish(text: string): PolishResult {
  let out = text;
  const changes: PolishResult["changes"] = [];
  for (const [re, to, reason] of RULES) {
    const m = out.match(re);
    if (m) {
      changes.push({ before: m[0], after: to || "(삭제)", reason });
      out = out.replace(re, to);
    }
  }
  return { text: out.replace(/\s{2,}/g, " ").trim(), changes, source: "local" };
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { text } = parsed.data;
  if (!aiAvailable()) {
    fallbackMetric("polish");
    return Response.json(localPolish(text));
  }
  try {
    const { output } = await track("polish", () =>
      generateText({
        model: MODEL_MAIN,
        system: `${TONE}
사용자의 면접 답변에서 어색한 표현, 반말, 지나친 겸손·부정 표현만 면접에 맞게 고칩니다.
내용과 경험은 바꾸거나 더하지 않습니다. 바꾼 곳은 최대 6개까지 changes에 적습니다.`,
        prompt: text,
        output: Output.object({ schema: Polished }),
      }),
    );
    return Response.json({ ...output, source: "ai" } satisfies PolishResult);
  } catch {
    fallbackMetric("polish");
    return Response.json(localPolish(text));
  }
}
