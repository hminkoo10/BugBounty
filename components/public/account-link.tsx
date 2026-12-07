"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

export function AccountLink() {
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

  return (
    <Link className="bb-button bb-button-outline bb-nav-account" href={authenticated ? "/workspace" : "/sign-in"}>
      {authenticated ? "작업 공간" : "로그인"} <ArrowUpRight aria-hidden="true" size={16} />
    </Link>
  );
}
