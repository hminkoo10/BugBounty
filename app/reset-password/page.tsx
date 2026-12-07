import type { Metadata } from "next";
import { AuthForm } from "@/components/public/auth-form";
import { AuthShell } from "@/components/public/auth-shell";
import { linkToken } from "@/lib/link-token";

export const metadata: Metadata = { title: "새 비밀번호 설정", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <AuthShell><AuthForm mode="reset" token={linkToken(token)} /></AuthShell>;
}
