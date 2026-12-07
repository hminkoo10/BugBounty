import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { Brand } from "./brand";
import { AccountLink } from "./account-link";
import { PublicNav } from "./public-nav";

const repositoryUrl = "https://github.com/hminkoo10/BugBounty";
const revision = process.env.NEXT_PUBLIC_SOURCE_REVISION ?? "";
const sourceUrl = /^[a-f0-9]{40}$/.test(revision) ? `${repositoryUrl}/tree/${revision}` : repositoryUrl;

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
          <a href={sourceUrl}>
            소스 코드 <ArrowUpRight aria-hidden="true" size={15} />
          </a>
        </div>
      </footer>
    </div>
  );
}
