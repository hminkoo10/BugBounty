import type { ReactNode } from "react";
import { ArrowLeft, Fingerprint } from "lucide-react";
import Link from "next/link";
import { Brand } from "./brand";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="bb-auth-page">
      <header className="bb-auth-header bb-wrap">
        <Brand />
        <Link href="/" className="bb-back-link"><ArrowLeft aria-hidden="true" size={17} /> 홈으로</Link>
      </header>
      <main className="bb-auth-main">
        <div className="bb-auth-form-wrap">
          <div className="bb-auth-icon"><Fingerprint aria-hidden="true" size={27} strokeWidth={1.6} /></div>
          {children}
        </div>
      </main>
    </div>
  );
}
