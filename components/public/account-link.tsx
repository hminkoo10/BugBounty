"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function AccountLink() {
  const pathname = usePathname();
  const [authenticated, setAuthenticated] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth/me", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.ok) {
          const result = await response.json();
          if (!controller.signal.aborted) setAuthenticated(Boolean(result.user));
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // On the sign-in page a "로그인" button would point at the page itself.
  const [href, label] = authenticated ? ["/workspace", "작업 공간"]
    : pathname === "/sign-in" ? ["/sign-up", "계정 만들기"]
      : ["/sign-in", "로그인"];

  return (
    <Link className="bb-button bb-button-outline bb-nav-account" href={href}>
      {label} <ArrowUpRight aria-hidden="true" size={16} />
    </Link>
  );
}
