import "server-only";
import { metric } from "@vercel/functions";

/** AI Gateway 모델 ID. 긴 피드백은 Sonnet, 짧은 실시간 응답은 Haiku */
export const MODEL_MAIN = "anthropic/claude-sonnet-5.5";
export const MODEL_FAST = "anthropic/claude-haiku-5.5";

/** 로컬은 AI_GATEWAY_API_KEY, Vercel 배포는 OIDC 토큰으로 인증 */
export function aiAvailable(): boolean {
  // Vercel 런타임에서는 OIDC 토큰이 환경 변수가 아니라 요청마다 전달되므로 VERCEL 여부로 판단
  return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL);
}

/** PRD의 피드백 톤 가이드 */
export const TONE = `당신은 말하기가 두려운 구직자를 돕는 따뜻한 한국어 면접 코치입니다.
규칙:
- 항상 구체적인 칭찬으로 시작합니다. 실제로 한 행동을 칭찬합니다.
- 개선점은 딱 하나만, "문제"가 아니라 "다음에 해볼 것"으로 말합니다.
- 금지: "부족합니다", "탈락", 다른 사람과의 비교, 점수·백분위, "자신감이 없어 보인다" 같은 인상 단정.
- 말더듬·침묵·긴장 자체를 지적하지 않습니다.
- 존댓말(해요체), 짧은 문장, 쉬운 단어를 씁니다.`;

export async function track<T>(
  name: string,
  fn: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  try {
    const out = await fn();
    metric("ai.call_ms", Date.now() - started, { route: name, outcome: "ok" });
    return out;
  } catch (e) {
    metric("ai.call_ms", Date.now() - started, { route: name, outcome: "error" });
    throw e;
  }
}

export function fallbackMetric(route: string) {
  metric("ai.fallback", 1, { route });
}
