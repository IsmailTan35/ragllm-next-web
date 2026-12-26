import { Button, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatNumber } from "./labels";

/** "21–40 / 137" indicator, previous/next buttons and an optional page size selector. */
export function Pagination({
  total,
  limit,
  offset,
  onOffsetChange,
  pageSizes,
  onLimitChange,
  label,
  className,
}: {
  total: number;
  limit: number;
  offset: number;
  onOffsetChange: (offset: number) => void;
  pageSizes?: number[];
  onLimitChange?: (limit: number) => void;
  /** Accessible name of the navigation region, e.g. "Belge sayfaları". */
  label: string;
  className?: string;
}) {
  const first = total === 0 ? 0 : offset + 1;
  const last = Math.min(offset + limit, total);
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));

  return (
    <nav aria-label={label} className={cn("flex flex-wrap items-center gap-2 text-sm", className)}>
      <p className="text-muted tabular-nums" aria-live="polite">
        {formatNumber(first)}–{formatNumber(last)} / {formatNumber(total)}
      </p>
      <div className="ml-auto flex items-center gap-2">
        {pageSizes && onLimitChange && (
          <Select
            value={limit}
            onChange={(e) => onLimitChange(Number(e.target.value))}
            aria-label="Sayfa başına satır"
            className="h-8 w-auto"
          >
            {pageSizes.map((size) => (
              <option key={size} value={size}>
                {size} / sayfa
              </option>
            ))}
          </Select>
        )}
        <Button
          size="sm"
          disabled={offset <= 0}
          onClick={() => onOffsetChange(Math.max(0, offset - limit))}
        >
          Önceki
        </Button>
        <span className="text-muted tabular-nums">
          {page} / {pages}
        </span>
        <Button
          size="sm"
          disabled={offset + limit >= total}
          onClick={() => onOffsetChange(offset + limit)}
        >
          Sonraki
        </Button>
      </div>
    </nav>
  );
}
