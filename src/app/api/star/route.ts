import { generateText, Output } from "ai";
import { z } from "zod";
import { aiAvailable, fallbackMetric, MODEL_MAIN, TONE, track } from "@/lib/ai";

const Body = z.object({
  question: z.string().min(1).max(300),
  keywords: z.array(z.string().max(60)).min(1).max(5),
});

const Star = z.object({
  situation: z.string().describe("상황: 언제, 어디서, 어떤 일이었는지 1~2문장"),
  task: z.string().describe("과제: 내가 맡은 역할이나 목표 1문장"),
  action: z.string().describe("행동: 내가 실제로 한 일 2문장"),
  result: z.string().describe("결과: 결과와 배운 점 1~2문장"),
  answer: z.string().describe("위 네 부분을 이어 붙인, 소리 내어 말하기 좋은 40~60초 분량의 답변"),
});

export type StarResult = z.infer<typeof Star> & { source: "ai" | "local" };

/** 받침 유무로 조사를 고른다: josa("회장", "과", "와") → "회장과" */
function josa(word: string, withFinal: string, withoutFinal: string): string {
  const last = word.trim().at(-1) ?? "";
  const code = last.charCodeAt(0) - 0xac00;
  const hasFinal = code >= 0 && code <= 11171 ? code % 28 !== 0 : false;
  return `${word}${hasFinal ? withFinal : withoutFinal}`;
}

function localStar(question: string, keywords: string[]): StarResult {
  const [a, b, c] = keywords;
  const situation = `${josa(a, "과", "와")} 관련된 경험이 있습니다.`;
  const task = b ? `그때 저는 ${josa(b, "을", "를")} 맡았습니다.` : "그때 저는 (맡은 역할)을 맡았습니다.";
  const action = c
    ? `문제를 해결하기 위해 ${josa(c, "을", "를")} 직접 시도했습니다. (내가 한 행동을 한 문장 더 적어보세요.)`
    : "문제를 해결하기 위해 (내가 한 행동)을 했습니다.";
  const result = "그 결과 (결과를 적어보세요). 이 경험으로 (배운 점)을 배웠습니다.";
  return {
    situation,
    task,
    action,
    result,
    answer: `${situation} ${task} ${action} ${result}`,
    source: "local",
  };
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { question, keywords } = parsed.data;

  if (!aiAvailable()) {
    fallbackMetric("star");
    return Response.json(localStar(question, keywords));
  }
  try {
    const { output } = await track("star", () =>
      generateText({
        model: MODEL_MAIN,
        system: `${TONE}
사용자가 준 키워드만으로 STAR 구조(상황-과제-행동-결과)의 면접 답변 뼈대를 만듭니다.
키워드에 없는 구체적 사실(회사명, 숫자, 수상 등)은 지어내지 말고 "(○○)"처럼 빈칸으로 남겨 사용자가 채우게 합니다.
1인칭, 면접 말투(~했습니다)로 씁니다.`,
        prompt: `질문: ${question}\n키워드: ${keywords.join(", ")}`,
        output: Output.object({ schema: Star }),
      }),
    );
    return Response.json({ ...output, source: "ai" } satisfies StarResult);
  } catch {
    fallbackMetric("star");
    return Response.json(localStar(question, keywords));
  }
}
