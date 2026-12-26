"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/ui";
import { cn } from "@/lib/cn";
import { isNavItemActive, NAV_ITEMS } from "@/lib/nav";

type NavLinksProps = { onNavigate?: () => void };

/** Link list. If `pathname` is null (static shell) no item is marked active. */
function NavList({ pathname, onNavigate }: NavLinksProps & { pathname: string | null }) {
  return (
    <ul className="space-y-0.5">
      {NAV_ITEMS.map((item) => {
        const active = pathname != null && isNavItemActive(item, pathname);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                active ? "bg-raised text-fg" : "text-muted hover:bg-raised/60 hover:text-fg",
              )}
            >
              <Icon name={item.icon} size={17} />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ActiveNavList({ onNavigate }: NavLinksProps) {
  return <NavList pathname={usePathname()} onNavigate={onNavigate} />;
}

/**
 * Lists the items in lib/nav.ts; marks the active page with aria-current.
 *
 * On dynamic routes (like `/traces/[id]`) `usePathname` is only known at request time;
 * with `cacheComponents` on, reading it outside Suspense prevents the page from being prerendered.
 * So the static shell gets the list without an active mark, and the active item is marked afterwards.
 */
export function NavLinks({ onNavigate }: NavLinksProps) {
  return (
    <Suspense fallback={<NavList pathname={null} onNavigate={onNavigate} />}>
      <ActiveNavList onNavigate={onNavigate} />
    </Suspense>
  );
}
