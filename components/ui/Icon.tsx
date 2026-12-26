import type { SVGProps } from "react";

/** 24x24 çizgi simgeler. Yeni simge için buraya bir satır ekleyin. */
const PATHS = {
  chat: "M4 5h16v11H9l-5 4V5z",
  file: "M6 3h8l4 4v14H6V3zm8 0v4h4M9 12h6M9 16h6",
  search: "M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zm5-1.5L20 20",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16M9 7V4h6v3m-8 0l1 13h8l1-13M10 11v6M14 11v6",
  upload: "M12 16V4m0 0L7 9m5-5l5 5M4 20h16",
  sun: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0-5v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10l1.4 1.4M5.6 18.4L7 17m10-10l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  monitor: "M3 5h18v11H3V5zm6 15h6m-3-4v4",
  chevronUp: "M6 15l6-6 6 6",
  chevronDown: "M6 9l6 6 6-6",
  chevronRight: "M9 6l6 6-6 6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 4l9 16H3L12 4zm0 6v4m0 3v.5",
  info: "M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zm0-10v6m0-9v.5",
  clock: "M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zm0-14v5l3 2",
  chart: "M4 20V4m0 16h16M8 16v-5m4 5V8m4 8v-3",
  settings:
    "M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm0-6l1.5 3 3.2-.8.8 3.2 3 1.6-1.5 3 1.5 3-3 1.6-.8 3.2-3.2-.8L12 21l-1.5-3-3.2.8-.8-3.2-3-1.6 1.5-3-1.5-3 3-1.6.8-3.2 3.2.8L12 3z",
  layers: "M12 3l9 5-9 5-9-5 9-5zm-9 9l9 5 9-5M3 16l9 5 9-5",
  activity: "M3 12h4l3-8 4 16 3-8h4",
  folder: "M3 6h7l2 2h9v11H3V6z",
  copy: "M9 9h11v11H9V9zM5 15H4V4h11v1",
  stop: "M7 7h10v10H7z",
  send: "M4 12l16-8-6 16-3-7-7-1z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 18,
  className,
  ...rest
}: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
