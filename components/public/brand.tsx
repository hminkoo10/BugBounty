import Link from "next/link";
import { Crosshair } from "lucide-react";

export function Brand({ className = "" }: { className?: string }) {
  return (
    <Link className={`bb-brand ${className}`} href="/" aria-label="BugBounty 홈">
      <span className="bb-brand-icon"><Crosshair aria-hidden="true" size={19} strokeWidth={1.8} /></span>
      <span>BugBounty<span className="bb-brand-period" aria-hidden="true">.</span></span>
    </Link>
  );
}
