import { generateText, Output, type FilePart, type TextPart } from "ai";
import { z } from "zod";
import { aiAvailable, fallbackMetric, MODEL_MAIN, track } from "@/lib/ai";
import { localAnalysis, type ResumeAnalysis } from "@/lib/resume";

/**
 * 이력서 분석 → 직무 판단 + 맞춤 면접 질문.
 * 이력서 파일과 내용은 서버에 저장하지 않는다. 분석 결과만 돌려주고, 브라우저가 저장한다.
 */

export const maxDuration = 120;

/** Vercel 함수 요청 본문 한도(4.5MB) 안쪽 */
const MAX_BYTES = 4 * 1024 * 1024;

const Analysis = z.object({
  name: z.string().describe("이력서에 적힌 지원자 이름. 없으면 빈 문자열"),
  job: z
    .enum(["dev", "marketing", "sales", "office", "common"])
    .describe("가장 가까운 직무군: 개발, 마케팅, 영업, 사무·경영지원, 판단 어려움"),
  jobTitle: z.string().describe("이력서로 보아 지원할 구체적인 직무명, 예: 프론트엔드 개발자, 퍼포먼스 마케터"),
  summary: z.string().describe("지원자의 강점을 따뜻하게 요약한 1~2문장, 해요체"),
  highlights: z.array(z.string()).min(1).max(5).describe("면접에서 물어볼 만한 핵심 경험, 각 30자 이내"),
  questions: z
    .array(
      z.object({
        text: z.string().describe("면접 질문 한 문장, 존댓말"),
        hints: z.array(z.string()).min(2).max(3).describe("막혔을 때 볼 힌트 키워드"),
        basis: z.string().describe("이 질문을 하는 이유: 이력서의 어떤 부분인지 한 구절"),
      }),
    )
    .min(6)
    .max(10),
});

type Kind = "pdf" | "docx" | "text" | "image";

function kindOf(file: File): Kind | null {
  const n = file.name.toLowerCase();
  if (file.type === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (n.endsWith(".docx")) return "docx";
  if (file.type.startsWith("text/") || n.endsWith(".txt") || n.endsWith(".md")) return "text";
  if (["image/png", "image/jpeg", "image/webp"].includes(file.type)) return "image";
  return null;
}

async function extractText(kind: Kind, bytes: Uint8Array): Promise<string> {
  if (kind === "text") return new TextDecoder().decode(bytes);
  if (kind === "pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text } = await pdfText(pdf, { mergePages: true });
    return text;
  }
  if (kind === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return value;
  }
  return "";
}

const SYSTEM = `당신은 말하기가 두려운 신입·주니어 구직자를 돕는 친절한 한국어 면접관입니다.
이력서를 읽고 이 사람에게 맞는 직무를 판단한 뒤, 실제 면접에서 나올 맞춤 질문을 만듭니다.
질문 구성 (총 8개 내외):
- 이력서에 적힌 경험·프로젝트를 구체적으로 묻는 질문 4개 (경험 이름을 질문에 넣는다)
- 지원 직무 역량을 확인하는 질문 3개
- 지원 동기 또는 성장 계획 질문 1개
규칙:
- 이력서에 없는 사실을 지어내지 않는다.
- 공정채용 원칙: 나이, 성별, 가족, 출신 지역, 혼인, 신체, 재산, 종교 등 직무와 무관한 개인 정보는 절대 묻지 않는다.
- 압박하거나 깎아내리는 말투를 쓰지 않는다. 부드럽고 분명한 존댓말로 묻는다.
- 연락처, 주소, 생년월일 같은 개인 정보는 결과에 옮겨 적지 않는다.`;

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  const file = form.get("file");
  const pasted = String(form.get("text") ?? "").slice(0, 30000);

  let kind: Kind | null = null;
  let bytes: Uint8Array | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) {
      return Response.json({ error: "too_large", message: "파일이 4MB를 넘어요. 더 작은 파일로 올려주세요." }, { status: 413 });
    }
    kind = kindOf(file);
    if (!kind) {
      return Response.json(
        { error: "unsupported", message: "PDF, Word(.docx), 텍스트, 이미지(PNG·JPG) 파일만 올릴 수 있어요." },
        { status: 415 },
      );
    }
    bytes = new Uint8Array(await file.arrayBuffer());
  } else if (pasted.trim().length < 30) {
    return Response.json({ error: "empty", message: "이력서 파일을 올리거나 내용을 30자 이상 붙여넣어 주세요." }, { status: 400 });
  }

  let text = pasted;
  if (kind && bytes) {
    try {
      text = (await extractText(kind, bytes)).slice(0, 30000);
    } catch {
      text = "";
    }
  }

  if (aiAvailable()) {
    try {
      // PDF·이미지는 원본을 그대로 보내 표·레이아웃까지 읽게 한다
      const content: (TextPart | FilePart)[] = [{ type: "text", text: "이 이력서를 분석해 주세요." }];
      if (bytes && kind === "pdf") content.push({ type: "file", data: bytes, mediaType: "application/pdf" });
      else if (bytes && kind === "image") content.push({ type: "file", data: bytes, mediaType: (file as File).type });
      else content.push({ type: "text", text: `이력서 내용:\n${text}` });

      const { output } = await track("resume", () =>
        generateText({
          model: MODEL_MAIN,
          system: SYSTEM,
          messages: [{ role: "user", content }],
          output: Output.object({ schema: Analysis }),
        }),
      );
      return Response.json({ ...output, source: "ai" } satisfies ResumeAnalysis);
    } catch {
      fallbackMetric("resume");
    }
  } else {
    fallbackMetric("resume");
  }

  // AI를 쓸 수 없을 때: 글자를 읽을 수 있으면 키워드로 분석
  if (text.trim().length < 30) {
    return Response.json(
      {
        error: "need_ai",
        message:
          kind === "image"
            ? "이미지 이력서는 AI 분석이 필요해요. 지금은 PDF·Word 파일이나 붙여넣기로 올려주세요."
            : "이력서에서 글자를 읽지 못했어요. 내용을 복사해서 붙여넣어 주세요.",
      },
      { status: 422 },
    );
  }
  return Response.json(localAnalysis(text) satisfies ResumeAnalysis);
}
