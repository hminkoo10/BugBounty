import { randomUUID } from "node:crypto";
import { lstat, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { appUrl } from "./auth";

function devMailbox(): string | null {
  const dir = process.env.AUTH_DEV_EMAIL_DIR;
  if (!dir) return null;

  if (
    process.env.NODE_ENV === "production" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(appUrl().hostname) ||
    !path.isAbsolute(dir)
  ) {
    throw new Error("AUTH_DEV_EMAIL_DIR requires an absolute path and a local development origin.");
  }
  return dir;
}

function smtpConfig() {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535 || !!user !== !!pass) {
    throw new Error("SMTP settings are incomplete.");
  }

  const secure = port === 465;
  return {
    from,
    options: {
      host,
      port,
      secure,
      requireTLS:
        !secure &&
        (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1"].includes(host)),
      auth: user && pass ? { user, pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    },
  };
}

export function authMailConfigured(): boolean {
  try {
    if (!devMailbox()) smtpConfig();
    return true;
  } catch {
    return false;
  }
}

export async function sendAuthLink(
  email: string,
  purpose: "verify" | "reset",
  token: string,
) {
  const verify = purpose === "verify";
  const url = new URL(verify ? "/verify-email" : "/reset-password", appUrl());
  url.searchParams.set("token", token);

  const subject = verify ? "[BugBounty] 이메일 주소 인증" : "[BugBounty] 비밀번호 재설정";
  const text = [
    verify ? "가입한 브라우저에서 아래 링크를 열어 이메일 주소를 인증하세요." :
      "아래 링크를 열어 새 비밀번호를 설정하세요.",
    url.toString(),
    verify ? "링크는 24시간 동안 유효합니다." : "링크는 30분 동안 유효합니다.",
    "이 요청을 보내지 않았다면 메일을 무시해도 됩니다.",
  ].join("\n\n");

  const mailbox = devMailbox();
  if (mailbox) {
    await mkdir(mailbox, { mode: 0o700, recursive: true });
    const info = await lstat(mailbox);
    if (!info.isDirectory() || (info.mode & 0o077) !== 0 || info.uid !== process.getuid?.()) {
      throw new Error("The local auth mailbox must be an owned directory with mode 0700.");
    }
    await writeFile(
      path.join(mailbox, `${randomUUID()}.json`),
      JSON.stringify({ to: email, subject, text, url: url.toString() }),
      { mode: 0o600, flag: "wx" },
    );
    return;
  }

  const { from, options } = smtpConfig();
  const transport = nodemailer.createTransport(options);
  try {
    await transport.sendMail({ from, to: email, subject, text });
  } finally {
    transport.close();
  }
}
