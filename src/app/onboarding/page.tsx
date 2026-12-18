"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ResumeUpload } from "@/components/ResumeUpload";
import { Button, Card, PageShell } from "@/components/ui";
import { updateState, type Stage } from "@/lib/progress";
import { JOB_LABEL, type Job } from "@/lib/questions";
import type { ResumeProfile } from "@/lib/resume";

const SCALE = ["전혀 아니에요", "조금 그래요", "꽤 그래요", "아주 그래요"];

const QUESTIONS = [
  "사람들 앞에서 말할 때 머리가 하얘진 적이 있나요?",
  "질문을 받으면 무슨 말부터 해야 할지 막막한가요?",
  "내 목소리나 모습을 녹화해서 보는 게 불편한가요?",
];

const EXPERIENCE = ["아직 없어요", "1~2번 있어요", "3번 이상 있어요"];

const STAGE_TEXT: Record<Stage, { name: string; why: string }> = {
  1: { name: "1단계 스피킹 코치", why: "편하게 소리 내어 말하는 것부터 시작하면 다음 단계가 훨씬 쉬워져요." },
  2: { name: "2단계 답변 빌더", why: "말은 할 수 있으니, 생각을 정리해서 답변으로 만드는 연습부터 해요." },
  3: { name: "3단계 모의면접 검사", why: "실전처럼 카메라 앞에서 답하고 태도를 점검해봐요." },
};

export default function Onboarding() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [experience, setExperience] = useState<number | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  // 1) 이력서 먼저 (건너뛸 수 있음) → 2) 1분 진단. 이력서가 있으면 직무 질문은 묻지 않는다
  const [resumeStep, setResumeStep] = useState(true);
  const [profile, setProfile] = useState<ResumeProfile | null>(null);

  const total = QUESTIONS.length + (profile ? 1 : 2);
  const anxiety = Math.round((answers.reduce((a, b) => a + b, 0) / (QUESTIONS.length * 3)) * 100);
  const stage: Stage =
    anxiety >= 55 ? 1 : (experience ?? 0) >= 2 && (answers[1] ?? 3) <= 1 ? 3 : anxiety >= 30 ? 1 : 2;

  const finish = () => {
    updateState((s) => ({
      ...s,
      onboarded: true,
      anxiety,
      job: profile?.job ?? job ?? "common",
      profile: profile ?? s.profile,
      startStage: stage,
      settings: { ...s.settings, slowMode: s.settings.slowMode || anxiety >= 80 },
    }));
    router.push("/");
  };

  if (resumeStep) {
    return (
      <PageShell title="이력서부터 올려볼까요?" subtitle="내 경험과 직무에 맞춘 면접 질문으로 연습할 수 있어요." back="/">
        <ResumeUpload
          doneLabel="좋아요, 다음으로"
          onDone={(p) => {
            setProfile(p);
            setResumeStep(false);
          }}
        />
        <Button variant="ghost" className="mt-3" onClick={() => setResumeStep(false)}>
          이력서 없이 시작할게요
        </Button>
        <p className="mt-1 px-4 text-sm text-muted">나중에 홈 화면에서 언제든 올릴 수 있어요.</p>
      </PageShell>
    );
  }

  return (
    <PageShell title="1분 진단" subtitle="정답은 없어요. 지금 내 마음에 가까운 걸 골라주세요." back="/">
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={step} aria-valuemax={total}>
        <div className="h-full bg-brand transition-all" style={{ width: `${(step / total) * 100}%` }} />
      </div>

      {step < QUESTIONS.length && (
        <Card>
          <p className="text-sm font-semibold text-muted">
            {step + 1} / {total}
          </p>
          <h2 className="mt-2 text-xl font-bold">{QUESTIONS[step]}</h2>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {SCALE.map((label, i) => (
              <Button
                key={label}
                variant="soft"
                className="justify-start py-4"
                onClick={() => {
                  setAnswers((a) => [...a.slice(0, step), i]);
                  setStep(step + 1);
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </Card>
      )}

      {step === QUESTIONS.length && (
        <Card>
          <p className="text-sm font-semibold text-muted">
            {step + 1} / {total}
          </p>
          <h2 className="mt-2 text-xl font-bold">면접을 본 경험이 있나요?</h2>
          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            {EXPERIENCE.map((label, i) => (
              <Button
                key={label}
                variant="soft"
                className="py-4"
                onClick={() => {
                  setExperience(i);
                  setStep(step + 1);
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </Card>
      )}

      {step === QUESTIONS.length + 1 && !profile && (
        <Card>
          <p className="text-sm font-semibold text-muted">
            {step + 1} / {total}
          </p>
          <h2 className="mt-2 text-xl font-bold">어떤 직무를 준비하고 있나요?</h2>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {(Object.keys(JOB_LABEL) as Job[]).map((j) => (
              <Button
                key={j}
                variant="soft"
                className="justify-start py-4"
                onClick={() => {
                  setJob(j);
                  setStep(step + 1);
                }}
              >
                {JOB_LABEL[j]}
              </Button>
            ))}
          </div>
        </Card>
      )}

      {step === total && (
        <Card>
          <h2 className="text-xl font-bold">
            <span className="text-brand">{STAGE_TEXT[stage].name}</span>부터 시작해요
          </h2>
          {profile && (
            <p className="mt-2 font-semibold text-brand-deep">
              {profile.jobTitle} 맞춤 질문 {profile.questions.length}개를 준비했어요.
            </p>
          )}
          <p className="mt-2 leading-relaxed text-muted">{STAGE_TEXT[stage].why}</p>
          {(answers[2] ?? 0) >= 2 && (
            <p className="mt-3 leading-relaxed text-muted">
              카메라가 불편하다고 하셨죠. 1~2단계는 카메라 없이 연습하고, 모의면접 전에는 내 모습에 익숙해지는 시간을 먼저
              가져요.
            </p>
          )}
          {anxiety >= 80 && (
            <p className="mt-3 leading-relaxed text-muted">
              느린 모드를 켜뒀어요. 속도와 침묵은 재지 않고, 시간 제한도 없어요. 설정에서 언제든 바꿀 수 있어요.
            </p>
          )}
          <div className="mt-6 flex gap-2">
            <Button size="lg" onClick={finish}>
              좋아요, 시작할게요
            </Button>
            <Button variant="ghost" onClick={() => setStep(0)}>
              다시 하기
            </Button>
          </div>
        </Card>
      )}

      {step > 0 && step < total && (
        <Button variant="ghost" className="mt-3" onClick={() => setStep(step - 1)}>
          이전 질문
        </Button>
      )}
    </PageShell>
  );
}
