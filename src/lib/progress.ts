"use client";

import { useSyncExternalStore } from "react";
import type { AttitudeKey, Grade } from "./attitude-types";
import type { Job } from "./questions";
import type { ResumeProfile } from "./resume";

export type Stage = 1 | 2 | 3;

export type Settings = {
  /** 질문을 들은 뒤 답변 전 생각할 시간(초) */
  thinkSeconds: number;
  /** AI 면접관 말 속도 (0.7 ~ 1.2) */
  ttsRate: number;
  /** 느린 모드: 속도·침묵 지표를 숨기고 시간 제한을 없앤다 */
  slowMode: boolean;
  /** 태도 판정에서 뺄 항목 (본인이 바꿀 수 없는 특성 등) */
  excluded: AttitudeKey[];
};

export type AnswerNote = {
  id: string;
  questionId: string;
  question: string;
  answer: string;
  keywords: string[];
  updatedAt: number;
};

export type SessionLog = {
  id: string;
  stage: Stage;
  kind: string;
  at: number;
  summary: string;
  judgments?: Partial<Record<AttitudeKey, Grade>>;
};

export type AppState = {
  onboarded: boolean;
  /** 0~100, 높을수록 말하기 부담이 큼 */
  anxiety: number;
  job: Job;
  startStage: Stage;
  /** 1단계 30초 답변 성공 횟수 */
  stage1Wins: number;
  mockCount: number;
  notes: AnswerNote[];
  sessions: SessionLog[];
  /** 연습한 날짜 (YYYY-MM-DD, 로컬) */
  practiceDays: string[];
  settings: Settings;
  /** 이력서 분석 결과 (없으면 null) */
  profile: ResumeProfile | null;
};

export const DEFAULT_SETTINGS: Settings = {
  thinkSeconds: 20,
  ttsRate: 0.95,
  slowMode: false,
  excluded: [],
};

const DEFAULT_STATE: AppState = {
  onboarded: false,
  anxiety: 50,
  job: "common",
  startStage: 1,
  stage1Wins: 0,
  mockCount: 0,
  notes: [],
  sessions: [],
  practiceDays: [],
  settings: DEFAULT_SETTINGS,
  profile: null,
};

export const STAGE1_GOAL = 3;
export const STAGE2_GOAL = 3;
export const STAGE3_GOAL = 3;

const KEY = "greet.state.v1";
let cache: AppState | null = null;
const listeners = new Set<() => void>();

function load(): AppState {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<AppState>) : {};
    cache = {
      ...DEFAULT_STATE,
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    };
  } catch {
    cache = DEFAULT_STATE;
  }
  return cache;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, load, () => DEFAULT_STATE);
}

/** 클라이언트에서 저장소를 다 읽었는지 (서버 렌더 기본값과 구분) */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export function updateState(fn: (s: AppState) => AppState) {
  const next = fn(load());
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 저장 공간이 없거나 비공개 모드: 메모리에만 유지
  }
  listeners.forEach((l) => l());
}

export function resetState() {
  updateState(() => DEFAULT_STATE);
}

export function todayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function logSession(log: Omit<SessionLog, "id" | "at">) {
  updateState((s) => {
    const today = todayKey();
    return {
      ...s,
      sessions: [
        { ...log, id: crypto.randomUUID(), at: Date.now() },
        ...s.sessions,
      ].slice(0, 100),
      practiceDays: s.practiceDays.includes(today)
        ? s.practiceDays
        : [...s.practiceDays, today].slice(-365),
    };
  });
}

export function streak(days: string[]): number {
  const set = new Set(days);
  let n = 0;
  const d = new Date();
  // 오늘 아직 안 했으면 어제부터 센다
  if (!set.has(todayKey(d))) d.setDate(d.getDate() - 1);
  while (set.has(todayKey(d))) {
    n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function isUnlocked(s: AppState, stage: Stage | 4): boolean {
  if (stage === 1) return true;
  if (stage === 2) return s.startStage >= 2 || s.stage1Wins >= STAGE1_GOAL;
  if (stage === 3) return s.startStage >= 3 || s.notes.length >= STAGE2_GOAL;
  return false; // 4단계(실전 압박 모드)는 v2
}

export function saveNote(note: Omit<AnswerNote, "id" | "updatedAt"> & { id?: string }) {
  updateState((s) => {
    const id = note.id ?? crypto.randomUUID();
    const rest = s.notes.filter((n) => n.id !== id && n.questionId !== note.questionId);
    return {
      ...s,
      notes: [{ ...note, id, updatedAt: Date.now() }, ...rest],
    };
  });
}
