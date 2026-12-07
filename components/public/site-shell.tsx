import type { ReactNode } from "react";
import { Brand } from "./brand";
import { AccountLink } from "./account-link";
import { PublicNav } from "./public-nav";

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="bb-public">
      <a className="bb-skip" href="#bb-main">본문으로 건너뛰기</a>
      <header className="bb-site-nav">
        <div className="bb-wrap bb-site-nav-inner">
          <Brand />
          <PublicNav />
          <AccountLink />
        </div>
      </header>
      <main id="bb-main">{children}</main>
      <footer className="bb-site-footer">
        <div className="bb-wrap bb-site-footer-inner">
          <Brand />
          <p>취약점 제보와 보상</p>
        </div>
      </footer>
    </div>
  );
}
