"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpRight, ChevronRight, CircleHelp, ClipboardList, Crosshair, FilePlus2, Layers3, LogOut, Users, Wallet } from "lucide-react";

import { SiteShell } from "@/components/public/site-shell";
import { describeError, send, useResource } from "./api";
import { canPay, roleLabels, type WorkspaceUser } from "./models";
import { EmptyState, ErrorBanner, LoadingState } from "./ui";

const identity = createContext<WorkspaceUser | null>(null);

export function useWorkspaceUser() {
  const user = useContext(identity);
  if (!user) throw new Error("Workspace identity is unavailable.");
  return user;
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const session = useResource<{ user: WorkspaceUser | null }>("/api/auth/me");
  const [logOutError, setLogOutError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const user = session.data?.user;

  async function signOut() {
    setSigningOut(true);
    setLogOutError("");
    try {
      await send("/api/auth/logout", "POST");
      router.replace("/");
    } catch (error) {
      setLogOutError(describeError(error));
      setSigningOut(false);
    }
  }

  function signInHref() {
    return `/sign-in?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }

  if (session.loading) {
    return (
      <main className="ws ws-standalone">
        <Link className="ws-wordmark ws-public-wordmark" href="/">
          <span className="ws-brand-icon"><Crosshair size={20} aria-hidden /></span>
          BugBounty
        </Link>
        <LoadingState />
      </main>
    );
  }

  if (session.error || !user) {
    // Signed-out visitors get the same header and footer as the public pages.
    return (
      <SiteShell>
        <div className="ws ws-standalone ws-signed-out">
          <div className="ws-panel">
            {session.error ? <ErrorBanner message={session.error} retry={session.reload} /> : <EmptyState
              title="로그인하고 작업 공간을 열어 주세요"
              detail="제보 내역과 운영진의 답변을 확인할 수 있습니다."
              action={<button type="button" className="ws-button ws-button-primary"
                onClick={() => router.push(signInHref())}>로그인</button>}
            />}
          </div>
        </div>
      </SiteShell>
    );
  }

  const isFinance = user.role === "finance";
  const roleName = isFinance ? "지급 관리" : user.role === "researcher" ? "연구자 작업 공간" : "운영 작업 공간";
  const sectionName = pathname.startsWith("/workspace/payouts") ? "보상 지급"
    : pathname.startsWith("/workspace/programs") ? "프로그램 관리"
      : pathname.startsWith("/workspace/users") ? "사용자 관리"
      : pathname.startsWith("/workspace/new") ? "새 제보"
        : pathname.startsWith("/workspace/reports/") ? "제보 상세" : "제보 목록";

  return (
    <identity.Provider value={user}>
      <div className="ws ws-layout">
        <a className="ws-skip" href="#ws-content">본문으로 건너뛰기</a>
        <aside className="ws-sidebar" aria-label="작업 공간 메뉴">
          <Link className="ws-wordmark" href="/">
            <span className="ws-brand-icon"><Crosshair size={19} aria-hidden /></span>
            BugBounty
          </Link>
          <nav className="ws-nav" aria-label={roleName}>
            {!isFinance && <Link
              href="/workspace"
              aria-current={pathname === "/workspace" || pathname.startsWith("/workspace/reports/") ? "page" : undefined}>
              <ClipboardList size={18} aria-hidden /> 제보 목록
            </Link>}
            {user.role === "researcher" && <Link
              href="/workspace/new"
              aria-current={pathname === "/workspace/new" ? "page" : undefined}>
              <FilePlus2 size={18} aria-hidden /> 새 제보
            </Link>}
            {user.role === "admin" && <Link
              href="/workspace/programs"
              aria-current={pathname.startsWith("/workspace/programs") ? "page" : undefined}>
              <Layers3 size={18} aria-hidden /> 프로그램 관리
            </Link>}
            {user.role === "admin" && <Link
              href="/workspace/users"
              aria-current={pathname.startsWith("/workspace/users") ? "page" : undefined}>
              <Users size={18} aria-hidden /> 사용자 관리
            </Link>}
            {canPay(user.role) && <Link
              href="/workspace/payouts"
              aria-current={pathname.startsWith("/workspace/payouts") ? "page" : undefined}>
              <Wallet size={18} aria-hidden /> 보상 지급
            </Link>}
            <Link href="/programs"><CircleHelp size={18} aria-hidden /> 공개 프로그램</Link>
          </nav>
          <button className="ws-signout" type="button" onClick={signOut} disabled={signingOut}>
            <LogOut size={17} aria-hidden />
            {signingOut ? "로그아웃 중…" : "로그아웃"}
          </button>
        </aside>
        <div className="ws-workarea">
          <header className="ws-topbar">
            <div className="ws-breadcrumb">
              <span>{roleName}</span>
              {(!isFinance || pathname !== "/workspace") && <>
                <ChevronRight size={14} aria-hidden />
                <span>{sectionName}</span>
              </>}
            </div>
            <div className="ws-account">
              <span className="ws-avatar" aria-hidden>{user.displayName.trim().slice(0, 1) || "B"}</span>
              <div><strong>{user.displayName}</strong><span>{roleLabels[user.role]}</span></div>
            </div>
          </header>
          <main id="ws-content" className="ws-main">
            {logOutError && <ErrorBanner message={logOutError} />}
            {user.emailVerified
              ? children
              : <div className="ws-panel">
                <EmptyState
                  title="이메일을 확인해 주세요"
                  detail={`${user.email}로 보낸 인증 링크를 열어 주세요.`}
                  action={<Link href="/verify-email" className="ws-button">
                    이메일 인증 안내 <ArrowUpRight size={15} aria-hidden />
                  </Link>}
                />
              </div>}
          </main>
        </div>
      </div>
    </identity.Provider>
  );
}
