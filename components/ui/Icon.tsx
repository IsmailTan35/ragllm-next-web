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
  thumbUp:
    "M7 11v9H4v-9h3zm0 0l4-7a2 2 0 0 1 2 2v4h5.5a1.5 1.5 0 0 1 1.5 1.8l-1.2 6a1.5 1.5 0 0 1-1.5 1.2H7",
  thumbDown:
    "M7 13V4H4v9h3zm0 0l4 7a2 2 0 0 0 2-2v-4h5.5a1.5 1.5 0 0 0 1.5-1.8l-1.2-6A1.5 1.5 0 0 0 17.3 4H7",
  refresh: "M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4",
  edit: "M4 20h4L19 9l-4-4L4 16v4zm9-13l4 4",
  pin: "M9 4h6l-1 6 3 3H7l3-3-1-6zm3 9v7",
  archive: "M3 5h18v4H3V5zm2 4v10h14V9M10 13h4",
  download: "M12 4v12m0 0l-5-5m5 5l5-5M4 20h16",
  more: "M5.5 12h1M11.5 12h1M17.5 12h1",
  sparkles: "M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8L12 4zM19 3v3m-1.5-1.5h3",
  sliders: "M4 7h10m4 0h2M4 17h4m4 0h8M14 5v4M8 15v4",
  cpu: "M7 7h10v10H7V7zm3 3h4v4h-4v-4zM10 3v4m4-4v4m-4 10v4m4-4v4M3 10h4m-4 4h4m10-4h4m-4 4h4",
  external: "M14 4h6v6m0-6l-9 9M10 6H5v13h13v-5",
  undo: "M8 6L4 10l4 4M4 10h10a5 5 0 0 1 0 10h-3",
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
