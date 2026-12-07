import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/noto-sans-kr";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "BugBounty | 취약점 제보", template: "%s | BugBounty" },
  description: "공개 프로그램에서 허용된 테스트 범위를 확인하고, 취약점을 제보할 수 있습니다.",
  other: { "page-type": "software", "site-kind": "software" },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ko" data-type="software">
      <body>{children}</body>
    </html>
  );
}
