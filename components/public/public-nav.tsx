"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function PublicNav() {
  const pathname = usePathname();
  const onPrograms = pathname === "/programs" || pathname.startsWith("/programs/");
  return (
    <nav aria-label="주 메뉴">
      <Link href="/programs" aria-current={onPrograms ? "page" : undefined}>프로그램</Link>
      <Link className="bb-nav-guide" href="/#how">제보 절차</Link>
    </nav>
  );
}
