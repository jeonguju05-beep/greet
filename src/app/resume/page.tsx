"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ResumeUpload } from "@/components/ResumeUpload";
import { Button, Card, Chip, LinkButton, PageShell } from "@/components/ui";
import { updateState, useAppState, useHydrated } from "@/lib/progress";
import { JOB_LABEL } from "@/lib/questions";
import type { ResumeProfile } from "@/lib/resume";

export default function ResumePage() {
  const s = useAppState();
  const hydrated = useHydrated();
  const router = useRouter();
  const [replacing, setReplacing] = useState(false);

  const save = (profile: ResumeProfile) => {
    updateState((st) => ({ ...st, profile, job: profile.job }));
    router.push("/");
  };

  const p = hydrated ? s.profile : null;

  return (
    <PageShell title="이력서 맞춤 질문" subtitle="이력서를 올리면 내 경험과 직무에 맞는 면접 질문을 만들어요.">
      {p && !replacing ? (
        <Card>
          <p className="text-sm font-semibold text-muted">지금 쓰고 있는 이력서</p>
          <h2 className="mt-1 text-2xl font-bold text-brand">{p.jobTitle}</h2>
          <p className="mt-2 leading-relaxed">{p.summary}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Chip>직무 · {JOB_LABEL[p.job]}</Chip>
            {p.name && <Chip>이름 · {p.name}</Chip>}
            <Chip>{new Date(p.updatedAt).toLocaleDateString("ko-KR")} 분석</Chip>
          </div>
          <p className="mt-5 text-sm font-semibold text-muted">맞춤 질문 {p.questions.length}개</p>
          <ol className="mt-2 space-y-2">
            {p.questions.map((q, i) => (
              <li key={q.id} className="rounded-2xl bg-paper p-3">
                <p className="font-semibold">
                  {i + 1}. {q.text}
                </p>
                {q.basis && <p className="mt-0.5 text-sm text-muted">{q.basis}</p>}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-muted">
            이 질문들은 예상 답안 읽기, 답변 빌더, 모의면접에 함께 나와요.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <LinkButton href="/coach?tab=sample">예상 답안 읽기로 연습</LinkButton>
            <Button variant="soft" onClick={() => setReplacing(true)}>
              다른 이력서 올리기
            </Button>
            <Button
              variant="ghost"
              onClick={() => updateState((st) => ({ ...st, profile: null }))}
            >
              이력서 질문 지우기
            </Button>
          </div>
        </Card>
      ) : (
        <ResumeUpload onDone={save} />
      )}
    </PageShell>
  );
}
