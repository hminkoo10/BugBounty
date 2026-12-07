import type { Metadata } from "next";
import { AuthForm } from "@/components/public/auth-form";
import { AuthShell } from "@/components/public/auth-shell";
import { linkToken } from "@/lib/link-token";

export const metadata: Metadata = { title: "이메일 인증", robots: { index: false } };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <AuthShell><AuthForm mode="verify" token={linkToken(token)} /></AuthShell>;
}
