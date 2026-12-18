export type AttitudeKey = "gaze" | "expression" | "posture" | "gesture" | "speech";

/** good = 좋음, ok = 보통, practice = 연습 필요, unknown = 판정 보류 */
export type Grade = "good" | "ok" | "practice" | "unknown";

export const ATTITUDE_LABEL: Record<AttitudeKey, string> = {
  gaze: "시선",
  expression: "표정",
  posture: "자세",
  gesture: "제스처",
  speech: "말 습관",
};

export const GRADE_LABEL: Record<Grade, string> = {
  good: "좋음",
  ok: "보통",
  practice: "연습 필요",
  unknown: "판정 보류",
};

export type AttitudeItem = {
  key: AttitudeKey;
  grade: Grade;
  /** 측정값 요약 ("카메라 응시 72%") */
  value: string;
  /** 다음에 해볼 것 한 가지 */
  tip: string;
};

export type Moment = {
  /** 세션 녹화 기준 시각(ms) */
  t: number;
  key: AttitudeKey;
  message: string;
  suggestion: string;
};

export type AttitudeReport = {
  items: AttitudeItem[];
  moments: Moment[];
  /** 얼굴이 잡힌 비율 0~1 */
  faceCoverage: number;
  nods: number;
};
