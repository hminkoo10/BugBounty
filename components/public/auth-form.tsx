"use client";

import { AlertCircle, ArrowRight, Check, Eye, EyeOff, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

type Mode = "signup" | "login" | "verify" | "request-reset" | "reset";

const copy: Record<Mode, { title: string; description: string; submit: string }> = {
  signup: { title: "계정 만들기", description: "이메일을 인증하면 공개 프로그램에 제보할 수 있습니다.", submit: "계정 만들기" },
  login: { title: "로그인", description: "제보 내역과 검토 결과를 확인하세요.", submit: "로그인" },
  verify: { title: "이메일 인증", description: "가입한 브라우저에서 이메일 인증을 완료하세요.", submit: "인증하기" },
  "request-reset": { title: "비밀번호 재설정", description: "가입한 이메일로 비밀번호를 바꿀 수 있는 링크를 보내드립니다.", submit: "재설정 링크 보내기" },
  reset: { title: "새 비밀번호 설정", description: "12자 이상의 비밀번호를 입력하세요.", submit: "비밀번호 바꾸기" },
};

const successCopy: Partial<Record<Mode, { title: string; description: string }>> = {
  signup: { title: "메일함을 확인하세요.", description: "가입한 브라우저에서 이메일의 인증 링크를 열어 주세요." },
  verify: { title: "이메일 인증이 끝났습니다.", description: "로그인하면 제보를 시작할 수 있습니다." },
  "request-reset": { title: "메일함을 확인하세요.", description: "가입된 주소라면 재설정 링크가 도착합니다. 메일이 보이지 않으면 스팸함도 확인해 주세요." },
  reset: { title: "비밀번호를 바꿨습니다.", description: "새 비밀번호로 로그인하세요." },
};

function toWorkspace(next: string | undefined) {
  if (!next || !next.startsWith("/workspace") || /[\s\\]/.test(next)) return "/workspace";
  const destination = new URL(next, "https://bugbounty.invalid");
  if (destination.pathname === "/workspace" || destination.pathname.startsWith("/workspace/")) {
    return destination.pathname + destination.search;
  }
  return "/workspace";
}

export function AuthForm({ mode, token, next }: { mode: Mode; token?: string; next?: string }) {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [passwordLength, setPasswordLength] = useState(0);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const strings = copy[mode];
  const emailRequired = mode === "signup" || mode === "login" || mode === "request-reset";
  const passwordRequired = mode === "signup" || mode === "login" || mode === "reset";
  const tokenMissing = (mode === "verify" || mode === "reset") && !token;
  const returnTo = toWorkspace(next);
  const query = returnTo === "/workspace" ? "" : `?next=${encodeURIComponent(returnTo)}`;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || tokenMissing) return;
    const data = new FormData(event.currentTarget);
    const payload = Object.fromEntries(data);
    if (token) payload.token = token;
    setError("");
    setLoading(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const failure: { error?: string } = await response.json().catch(() => ({}));
        setError(failure.error ?? "요청을 처리하지 못했습니다. 다시 시도해 주세요.");
        return;
      }
      if (mode === "login") {
        router.replace(returnTo);
        return;
      }
      setSuccess(true);
      if (mode === "verify" || mode === "reset") {
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch {
      setError("서버에 연결하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  if (success && successCopy[mode]) {
    return (
      <div className="bb-auth-success" aria-live="polite">
        <span className="bb-auth-success-icon"><Check size={18} aria-hidden="true" /></span>
        <h1>{successCopy[mode].title}</h1>
        <p>{successCopy[mode].description}</p>
        {mode === "signup" && <p>인증 링크를 열 수 없다면 <Link href="/forgot-password">비밀번호 재설정</Link>을 이용해 주세요.</p>}
        <Link href={`/sign-in${query}`} className="bb-button bb-button-primary bb-auth-submit">로그인 <ArrowRight size={18} aria-hidden="true" /></Link>
      </div>
    );
  }

  return (
    <>
      <h1>{strings.title}</h1>
      <p className="bb-auth-description">{strings.description}</p>
      {tokenMissing ? (
        <div className="bb-auth-message" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>링크가 올바르지 않습니다. <Link href="/forgot-password">새 링크 받기</Link></span>
        </div>
      ) : (
        <form className="bb-auth-form" onSubmit={onSubmit}>
          {mode === "signup" && (
            <div className="bb-auth-field">
              <label htmlFor="auth-display-name">표시 이름</label>
              <input id="auth-display-name" name="displayName" type="text" minLength={2} maxLength={50} autoComplete="nickname" required />
            </div>
          )}
          {emailRequired && (
            <div className="bb-auth-field">
              <label htmlFor="auth-email">이메일</label>
              <input id="auth-email" name="email" type="email" inputMode="email" maxLength={254} autoComplete={mode === "login" ? "username" : "email"} required />
            </div>
          )}
          {passwordRequired && (
            <div className="bb-auth-field">
              <div className="bb-auth-label-row">
                <label htmlFor="auth-password">비밀번호</label>
                {mode === "login" && <Link href="/forgot-password">비밀번호를 잊으셨나요?</Link>}
              </div>
              <div className="bb-password-row">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  minLength={mode !== "login" ? 12 : undefined}
                  maxLength={128}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  aria-describedby={mode === "signup" || mode === "reset" ? "auth-password-hint" : undefined}
                  onChange={(event) => setPasswordLength(event.target.value.length)}
                  required
                />
                <button className="bb-password-toggle" aria-label="비밀번호 표시" aria-pressed={showPassword} type="button" onClick={() => setShowPassword((current) => !current)}>
                  {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                </button>
              </div>
              {(mode === "signup" || mode === "reset") && (
                <span className={`bb-auth-hint bb-password-requirement${passwordLength >= 12 ? " bb-password-requirement-met" : ""}`} id="auth-password-hint">
                  <Check size={15} aria-hidden="true" /> 12자 이상
                  <span className="bb-sr" aria-live="polite">{passwordLength >= 12 ? "조건 충족" : ""}</span>
                </span>
              )}
            </div>
          )}
          {error && <div className="bb-auth-message" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{error}{mode === "verify" && <> <Link href="/forgot-password">새 링크 받기</Link></>}</span></div>}
          <button className="bb-button bb-button-primary bb-auth-submit" type="submit" disabled={loading}>
            {loading ? <><LoaderCircle className="bb-spinner" aria-hidden="true" size={18} /> 처리 중…</> : <>{strings.submit} <ArrowRight aria-hidden="true" size={18} /></>}
          </button>
        </form>
      )}
      {mode === "login" && <p className="bb-auth-follow">처음 오셨나요? <Link href={`/sign-up${query}`}>계정 만들기</Link></p>}
      {mode === "signup" && <p className="bb-auth-follow">이미 계정이 있나요? <Link href={`/sign-in${query}`}>로그인</Link></p>}
      {mode !== "login" && mode !== "signup" && <p className="bb-auth-follow"><Link href="/sign-in">로그인으로 돌아가기</Link></p>}
    </>
  );
}
