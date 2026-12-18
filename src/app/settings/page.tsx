"use client";

import { useRouter } from "next/navigation";
import { Button, Card, PageShell } from "@/components/ui";
import { ATTITUDE_LABEL, type AttitudeKey } from "@/lib/attitude-types";
import { resetState, updateState, useAppState, type Settings } from "@/lib/progress";
import { JOB_LABEL, type Job } from "@/lib/questions";
import { speak } from "@/lib/tts";

export default function SettingsPage() {
  const s = useAppState();
  const router = useRouter();
  const set = (patch: Partial<Settings>) =>
    updateState((st) => ({ ...st, settings: { ...st.settings, ...patch } }));

  return (
    <PageShell title="편안함 설정" subtitle="내가 편한 방식으로 연습해요. 바꾼 내용은 바로 저장돼요.">
      <div className="space-y-4">
        <Card>
          <label className="block">
            <span className="text-lg font-bold">생각할 시간</span>
            <span className="ml-2 font-semibold text-brand">{s.settings.thinkSeconds}초</span>
            <p className="text-sm text-muted">질문을 들은 뒤 답변을 시작하기 전까지 기다리는 시간이에요.</p>
            <input
              type="range"
              min={10}
              max={60}
              step={5}
              value={s.settings.thinkSeconds}
              onChange={(e) => set({ thinkSeconds: Number(e.target.value) })}
              className="mt-3 w-full accent-[var(--color-brand)]"
            />
          </label>
        </Card>

        <Card>
          <label className="block">
            <span className="text-lg font-bold">AI 면접관 말 속도</span>
            <span className="ml-2 font-semibold text-brand">{s.settings.ttsRate.toFixed(2)}배</span>
            <input
              type="range"
              min={0.7}
              max={1.2}
              step={0.05}
              value={s.settings.ttsRate}
              onChange={(e) => set({ ttsRate: Number(e.target.value) })}
              className="mt-3 w-full accent-[var(--color-brand)]"
            />
          </label>
          <Button variant="soft" className="mt-3" onClick={() => speak("안녕하세요. 편하게 답변해주세요.", s.settings.ttsRate)}>
            들어보기
          </Button>
        </Card>

        <Card>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={s.settings.slowMode}
              onChange={(e) => set({ slowMode: e.target.checked })}
              className="mt-1.5 h-5 w-5 accent-[var(--color-brand)]"
            />
            <span>
              <span className="text-lg font-bold">느린 모드</span>
              <p className="text-sm text-muted">
                말 속도와 침묵은 재지도, 보여주지도 않아요. 시간 제한도 없어요. 말이 자주 막히거나 더듬는다면 켜두세요.
              </p>
            </span>
          </label>
        </Card>

        <Card>
          <p className="text-lg font-bold">태도 판정에서 뺄 항목</p>
          <p className="text-sm text-muted">
            틱, 안면 비대칭, 시각장애처럼 내가 바꿀 수 없는 특성 때문에 정확하지 않은 항목은 빼주세요.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(Object.keys(ATTITUDE_LABEL) as AttitudeKey[]).map((k) => {
              const off = s.settings.excluded.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={off}
                  onClick={() =>
                    set({ excluded: off ? s.settings.excluded.filter((x) => x !== k) : [...s.settings.excluded, k] })
                  }
                  className={`rounded-full px-4 py-2 font-semibold ${off ? "bg-rose-soft text-rose line-through" : "bg-brand-soft text-brand-deep"}`}
                >
                  {ATTITUDE_LABEL[k]}
                </button>
              );
            })}
          </div>
        </Card>

        <Card>
          <label className="block">
            <span className="text-lg font-bold">준비하는 직무</span>
            <select
              value={s.job}
              onChange={(e) => updateState((st) => ({ ...st, job: e.target.value as Job }))}
              className="mt-2 block w-full rounded-xl border border-line bg-white px-3 py-2.5"
            >
              {(Object.keys(JOB_LABEL) as Job[]).map((j) => (
                <option key={j} value={j}>
                  {JOB_LABEL[j]}
                </option>
              ))}
            </select>
          </label>
        </Card>

        <Card>
          <p className="text-lg font-bold">내 데이터</p>
          <p className="text-sm text-muted">
            연습 기록과 답변 노트는 이 브라우저에만 저장돼요. 지우면 되돌릴 수 없어요.
          </p>
          <Button
            variant="danger"
            className="mt-3"
            onClick={() => {
              if (window.confirm("연습 기록과 답변 노트를 모두 지울까요?")) {
                resetState();
                router.push("/");
              }
            }}
          >
            모든 기록 지우기
          </Button>
        </Card>
      </div>
    </PageShell>
  );
}
