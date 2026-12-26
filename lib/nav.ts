import type { IconName } from "@/components/ui/Icon";

/**
 * Sol gezinme çubuğundaki öğeler. Yeni sayfa eklemek için buraya bir satır
 * ekleyin ve `app/<yol>/page.tsx` dosyasını oluşturun; kabuk gerisini halleder.
 * Başka satırları yeniden sıralamayın ya da biçimlendirmeyin.
 */
export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  /** "exact": yalnızca tam yol eşleşince etkin; "prefix" (varsayılan): alt yollar da etkin sayılır. */
  match?: "exact" | "prefix";
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Sohbet", icon: "chat", match: "exact" },
  { href: "/documents", label: "Belgeler", icon: "file" },
  { href: "/search", label: "Arama", icon: "search" },
];

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.match === "exact" || item.href === "/") return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
