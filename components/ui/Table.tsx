import type {
  HTMLAttributes,
  ReactNode,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./Icon";

export type SortDirection = "asc" | "desc";

/** Horizontally scrollable table container. `caption` is for screen readers. */
export function Table({
  caption,
  className,
  children,
}: {
  caption?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("relative overflow-x-auto rounded-lg border border-line", className)}>
      <table className="w-full border-collapse text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export function THead(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className="bg-panel text-xs text-muted" {...props} />;
}

export function TBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className="divide-y divide-line" {...props} />;
}

export function Tr({
  selected,
  interactive,
  className,
  ...rest
}: { selected?: boolean; interactive?: boolean } & HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      aria-selected={selected}
      className={cn(
        selected && "bg-bubble/60",
        interactive && !selected && "hover:bg-panel",
        interactive && "cursor-pointer",
        className,
      )}
      {...rest}
    />
  );
}

/**
 * Column header. If `onSort` is given the header becomes a button and the `sort`
 * direction is announced with aria-sort.
 */
export function Th({
  sort,
  onSort,
  align = "left",
  className,
  children,
  ...rest
}: {
  sort?: SortDirection | null;
  onSort?: () => void;
  align?: "left" | "right" | "center";
} & ThHTMLAttributes<HTMLTableCellElement>) {
  const alignClass =
    align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";
  return (
    <th
      scope="col"
      aria-sort={onSort ? (sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none") : undefined}
      className={cn("px-3 py-2 font-medium whitespace-nowrap", alignClass, className)}
      {...rest}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            "inline-flex items-center gap-1 rounded-sm hover:text-fg",
            sort && "text-fg",
          )}
        >
          {children}
          <Icon
            name={sort === "asc" ? "chevronUp" : "chevronDown"}
            size={13}
            className={sort ? "opacity-100" : "opacity-30"}
          />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function Td({
  align = "left",
  className,
  ...rest
}: { align?: "left" | "right" | "center" } & TdHTMLAttributes<HTMLTableCellElement>) {
  const alignClass =
    align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";
  return <td className={cn("px-3 py-2 align-middle", alignClass, className)} {...rest} />;
}
