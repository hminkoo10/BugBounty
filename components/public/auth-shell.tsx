import type { ReactNode } from "react";
import { Fingerprint } from "lucide-react";
import { SiteShell } from "./site-shell";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <SiteShell>
      <div className="bb-auth-page">
        <div className="bb-auth-main">
          <div className="bb-auth-form-wrap">
            <div className="bb-auth-icon"><Fingerprint aria-hidden="true" size={27} strokeWidth={1.6} /></div>
            {children}
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
