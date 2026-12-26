"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/ui";
import { cn } from "@/lib/cn";
import { isNavItemActive, NAV_ITEMS } from "@/lib/nav";

type NavLinksProps = { onNavigate?: () => void };

/** Bağlantı listesi. `pathname` null ise (statik kabuk) hiçbir öğe etkin işaretlenmez. */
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
 * lib/nav.ts içindeki öğeleri listeler; etkin sayfayı aria-current ile işaretler.
 *
 * `usePathname` dinamik yollarda (`/traces/[id]` gibi) ancak istek anında bilinir;
 * `cacheComponents` açıkken Suspense dışında okunursa sayfa önceden üretilemez.
 * Bu yüzden statik kabuğa etkin işareti olmayan liste girer, etkin öğe sonradan işaretlenir.
 */
export function NavLinks({ onNavigate }: NavLinksProps) {
  return (
    <Suspense fallback={<NavList pathname={null} onNavigate={onNavigate} />}>
      <ActiveNavList onNavigate={onNavigate} />
    </Suspense>
  );
}
