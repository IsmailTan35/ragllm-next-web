import type { IconName } from "@/components/ui/Icon";

/**
 * Items in the left navigation bar. To add a new page, add a line here
 * and create the `app/<path>/page.tsx` file; the shell handles the rest.
 * Do not reorder or reformat the other lines.
 */
export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  /** "exact": active only when the full path matches; "prefix" (default): sub-paths count as active too. */
  match?: "exact" | "prefix";
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Sohbet", icon: "chat", match: "exact" },
  { href: "/documents", label: "Belgeler", icon: "file" },
  { href: "/collections", label: "Koleksiyonlar", icon: "folder" },
  { href: "/search", label: "Arama", icon: "search" },
  { href: "/evaluation", label: "Değerlendirme", icon: "check" },
  { href: "/traces", label: "İzler", icon: "activity" },
  { href: "/models", label: "Modeller", icon: "cpu" },
  { href: "/stats", label: "İstatistikler", icon: "chart" },
  { href: "/settings", label: "Ayarlar", icon: "settings" },
];

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.match === "exact" || item.href === "/") return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
