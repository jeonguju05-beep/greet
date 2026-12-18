import { JOB_LABEL, type Job, type Question } from "./questions";

/** 이력서에서 뽑은 프로필. 이 브라우저에만 저장한다 (연락처·주소 등은 받지 않는다) */
export type ResumeProfile = {
  name?: string;
  job: Job;
  /** 구체적인 직무명 ("프론트엔드 개발자") */
  jobTitle: string;
  summary: string;
  /** 이력서의 핵심 경험 3~5개 */
  highlights: string[];
  /** 이 사람에게 맞춘 질문 */
  questions: Question[];
  source: "ai" | "local";
  updatedAt: number;
};

export type ResumeAnalysis = Omit<ResumeProfile, "updatedAt" | "questions"> & {
  questions: { text: string; hints: string[]; basis: string }[];
};

const JOB_KEYWORDS: Record<Exclude<Job, "common">, string[]> = {
  dev: ["개발", "프로그래밍", "코딩", "javascript", "typescript", "react", "java", "python", "spring", "node", "sql", "git", "api", "서버", "프론트엔드", "백엔드", "앱", "알고리즘", "aws", "데이터베이스"],
  marketing: ["마케팅", "광고", "브랜드", "sns", "콘텐츠", "캠페인", "인스타그램", "유튜브", "홍보", "퍼포먼스", "ga4", "seo", "카피", "기획전", "crm"],
  sales: ["영업", "세일즈", "고객 관리", "판매", "매출", "거래처", "상담", "b2b", "실적", "계약", "제안", "수주"],
  office: ["사무", "경영지원", "회계", "인사", "총무", "재무", "엑셀", "문서", "행정", "세무", "급여", "erp", "컴활", "전산회계"],
};

/** 키워드 빈도로 직무 분류 (AI가 없을 때) */
export function classifyJob(text: string): Job {
  const t = text.toLowerCase();
  let best: Job = "common";
  let bestScore = 1; // 2번 이상 나와야 인정
  for (const [job, words] of Object.entries(JOB_KEYWORDS) as [Exclude<Job, "common">, string[]][]) {
    const score = words.reduce((n, w) => n + (t.split(w).length - 1), 0);
    if (score > bestScore) {
      best = job;
      bestScore = score;
    }
  }
  return best;
}

const EXPERIENCE = /(프로젝트|인턴|동아리|아르바이트|알바|봉사|대외활동|공모전|수상|담당|운영|개발|기획|관리|팀장|회장|근무|교육|연구)/;
/** 연락처·주소·생년 등이 들어간 줄은 질문에 쓰지 않는다 */
const PERSONAL = /(@|\d{2,3}-\d{3,4}-\d{4}|주소|생년|연락처|전화|휴대폰|성별|나이|가족|종교|키\s*\d|몸무게)/;
/** 항목 제목 줄: "[프로젝트]", "■ 경력사항", "지원 직무: …" */
const HEADING = /^(\[.*\]|【.*】|■.*|[가-힣\s]{2,10}(사항|내역|경험|활동)$|(이름|성명|지원\s*직무|희망\s*직무|지원\s*분야|학력|전공|학교|연락처|자격증|어학|병역)\s*[:：].*)$/;

/** AI 없이 만드는 프로필: 직무 분류 + 경험 줄을 골라 질문 틀에 넣는다 */
export function localAnalysis(text: string): ResumeAnalysis {
  const job = classifyJob(text);
  // "이름: 홍길동", "지원 직무: 프론트엔드 개발자" 같은 항목
  const field = (re: RegExp) => text.match(re)?.[1]?.trim();
  const name = field(/(?:이름|성명)\s*[:：]\s*([가-힣]{2,4})(?![가-힣])/);
  const title = field(/(?:지원|희망)\s*(?:직무|분야|포지션)\s*[:：]\s*([^\n,\[【■]{2,30}?)(?=\s*(?:$|\n|,|\[|【|■|\s-\s))/m);
  const lines = text
    // PDF는 줄바꿈이 사라지기도 해서, 글머리표로도 나눈다
    .split(/\n+|\s(?=[•·▪●○◦]\s)|\s-\s(?=\S)/)
    .map((l) => l.replace(/\[[^\]]*\]|【[^】]*】/g, " "))
    .map((l) => l.replace(/^[\s\-•·*▪●○◦\d.)]+/, "").replace(/\s+/g, " ").trim())
    .filter(
      (l) =>
        l.length >= 6 &&
        l.length <= 80 &&
        EXPERIENCE.test(l) &&
        !PERSONAL.test(l) &&
        !HEADING.test(l),
    );
  const highlights = [...new Set(lines)].slice(0, 5);
  const short = (s: string) => (s.length > 40 ? `${s.slice(0, 40)}…` : s);
  const questions = [
    ...highlights.slice(0, 3).map((h) => ({
      text: `이력서에 적은 "${short(h)}" 경험에서 맡은 역할과 결과를 말씀해 주세요.`,
      hints: ["맡은 역할", "내가 한 행동", "결과와 배운 점"],
      basis: "이력서에 적힌 경험",
    })),
    ...(highlights[0]
      ? [
          {
            text: `"${short(highlights[0])}" 경험에서 가장 어려웠던 점은 무엇이었나요?`,
            hints: ["어려웠던 순간", "해결 방법"],
            basis: "이력서에 적힌 경험",
          },
        ]
      : []),
    // 직무 기본 질문은 질문 목록에 이미 들어가므로, 여기서는 이력서와 직무를 잇는 질문만
    ...(job !== "common" && highlights.length > 0
      ? [
          {
            text: `${JOB_LABEL[job]} 직무에 지원한 이유와, 이력서의 경험 중 이 일에 가장 도움이 될 경험을 말씀해 주세요.`,
            hints: ["지원 이유", "도움이 될 경험", "입사 후 하고 싶은 일"],
            basis: "지원 직무와 이력서 경험",
          },
        ]
      : []),
  ];
  return {
    job,
    name,
    jobTitle: title ?? (job === "common" ? "직무 미정" : `${JOB_LABEL[job]} 직무`),
    summary:
      highlights.length > 0
        ? `이력서에서 경험 ${highlights.length}개를 찾았어요.`
        : "이력서에서 경험을 잘 찾지 못했어요. 항목마다 줄을 나눠 적으면 더 잘 찾아요.",
    highlights,
    questions: questions.slice(0, 8),
    source: "local",
  };
}

/** 분석 결과를 앱에서 쓰는 질문 형식으로 바꾼다 */
export function toProfile(a: ResumeAnalysis, now = Date.now()): ResumeProfile {
  const stamp = now.toString(36);
  return {
    ...a,
    name: a.name?.trim() || undefined,
    questions: a.questions.map((q, i) => ({
      id: `r${stamp}-${i}`,
      job: a.job,
      text: q.text,
      hints: q.hints.slice(0, 3),
      basis: q.basis,
    })),
    updatedAt: now,
  };
}

/** 예시 답안의 OOO를 이름으로 바꾼다. speech=true면 이름이 없을 때 읽기 자연스러운 말로 */
export function withName(text: string, name?: string, speech = false): string {
  if (name) return text.replaceAll("OOO", name);
  return speech ? text.replaceAll("OOO", "아무개") : text;
}
