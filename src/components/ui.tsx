import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "soft" | "ghost" | "danger";

const VARIANT: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-deep disabled:bg-line disabled:text-muted",
  soft: "bg-brand-soft text-brand-deep hover:bg-[#d5e9e2] disabled:opacity-50",
  ghost: "bg-transparent text-muted hover:bg-black/5 disabled:opacity-50",
  danger: "bg-rose-soft text-rose hover:bg-[#f3d6d1] disabled:opacity-50",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: "md" | "lg" }) {
  const sz = size === "lg" ? "px-6 py-4 text-lg" : "px-4 py-2.5 text-base";
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-colors disabled:cursor-not-allowed ${sz} ${VARIANT[variant]} ${className}`}
      {...props}
    />
  );
}

export function LinkButton({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return (
    <Link
      className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 font-semibold transition-colors ${VARIANT[variant]} ${className}`}
      {...props}
    />
  );
}

export function Card({ className = "", ...props }: ComponentProps<"div">) {
  // 배경·테두리 색을 넘기면 기본값 대신 그 색을 쓴다 (Tailwind 클래스 충돌 방지)
  const bg = /(^|\s)bg-/.test(className) ? "" : "bg-card";
  const border = /(^|\s)border-(?!t\b|b\b)[a-z]/.test(className) ? "" : "border-line";
  return <div className={`rounded-3xl border p-5 sm:p-6 ${bg} ${border} ${className}`} {...props} />;
}

export function Chip({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "good" | "ok" | "practice" | "info";
  children: ReactNode;
}) {
  const t = {
    neutral: "bg-black/5 text-muted",
    good: "bg-brand-soft text-brand-deep",
    ok: "bg-sun-soft text-[#8a5a00]",
    practice: "bg-rose-soft text-rose",
    info: "bg-[#e7eefb] text-[#2b4f8f]",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-sm font-semibold ${t}`}>{children}</span>;
}

export function PageShell({
  title,
  subtitle,
  back = "/",
  children,
}: {
  title: string;
  subtitle?: string;
  back?: string | null;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-6 sm:px-6">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          {back && (
            <Link href={back} className="mb-2 inline-block text-sm font-semibold text-muted hover:text-ink">
              ← 돌아가기
            </Link>
          )}
          <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
        </div>
        <Link
          href="/settings"
          aria-label="편안함 설정"
          className="mt-1 shrink-0 rounded-full bg-black/5 px-3 py-2 text-sm font-semibold text-muted hover:bg-black/10"
        >
          편안함 설정
        </Link>
      </header>
      {children}
    </main>
  );
}

/** 마이크 음량 막대 */
export function LevelMeter({ level, active }: { level: number; active: boolean }) {
  const bars = 12;
  return (
    <div className="flex h-8 items-end gap-1" aria-hidden>
      {Array.from({ length: bars }, (_, i) => {
        const on = active && level * bars > i;
        return (
          <span
            key={i}
            className={`w-1.5 rounded-full transition-all ${on ? "bg-brand" : "bg-line"}`}
            style={{ height: `${30 + (i / bars) * 70}%` }}
          />
        );
      })}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  const t = tone === "warn" ? "bg-sun-soft text-[#6b4700]" : "bg-brand-soft text-brand-deep";
  return <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${t}`}>{children}</div>;
}
