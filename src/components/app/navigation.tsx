"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const links = [["/", "Home"], ["/transfers", "Transfer drafts"], ["/transfers/new", "New transfer"], ["/coordination", "Coordination dashboard"]];
export function Navigation() {
  const pathname = usePathname();
  return <header className="border-b border-[#d8e1d9] bg-[#f6f7f0]">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:block focus:p-4">Skip to content</a>
    <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5 px-5 py-5 sm:px-10">
      <Link href="/" className="text-2xl font-bold tracking-tight"><span aria-hidden="true" className="mr-2 text-[#276452]">↗</span>Relay</Link>
      <nav aria-label="Main navigation" className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
        {links.map(([href, label]) => {
          const active = href === "/" ? pathname === "/" : href === "/transfers" ? pathname.startsWith(href) && pathname !== "/transfers/new" : pathname.startsWith(href);
          return <Link key={href} href={href} prefetch={false} aria-current={active ? "page" : undefined} className={active ? "font-semibold underline underline-offset-8" : "text-[#4b6256] hover:underline"}>{label}</Link>;
        })}
      </nav>
    </div>
  </header>;
}
