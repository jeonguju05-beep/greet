import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "greet — 말하기가 두려운 사람을 위한 AI 면접 코치",
  description: "한 문장 말하기부터 카메라 모의면접 검사까지, 내 속도로 올라가는 면접 연습",
};

export const viewport: Viewport = {
  themeColor: "#2f7d6d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
