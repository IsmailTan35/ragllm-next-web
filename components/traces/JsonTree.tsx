import { cn } from "@/lib/cn";

/**
 * Shows a JSON value as a collapsible tree. Nodes are native
 * <details> elements: they open and close with the keyboard (Tab, Enter/Space).
 */

const OPEN_DEPTH = 2;

function isContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return value != null && typeof value === "object";
}

function summarize(value: Record<string, unknown> | unknown[]): string {
  if (Array.isArray(value)) return `[${value.length} items]`;
  return `{${Object.keys(value).length} fields}`;
}

function Primitive({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <span className="text-muted">null</span>;
  if (typeof value === "string") {
    return <span className="break-words whitespace-pre-wrap text-ok">&quot;{value}&quot;</span>;
  }
  if (typeof value === "number") return <span className="text-accent">{String(value)}</span>;
  if (typeof value === "boolean") return <span className="text-warn">{String(value)}</span>;
  return <span>{String(value)}</span>;
}

function Node({ name, value, depth }: { name: string | null; value: unknown; depth: number }) {
  const label = name != null && <span className="text-fg">{name}: </span>;
  if (!isContainer(value)) {
    return (
      <div className="pl-4">
        {label}
        <Primitive value={value} />
      </div>
    );
  }
  const entries: [string, unknown][] = Array.isArray(value)
    ? value.map((item, index) => [String(index), item])
    : Object.entries(value);
  if (!entries.length) {
    return (
      <div className="pl-4">
        {label}
        <span className="text-muted">{Array.isArray(value) ? "[]" : "{}"}</span>
      </div>
    );
  }
  return (
    <details open={depth < OPEN_DEPTH} className="group/node">
      <summary className="cursor-pointer rounded-sm select-none hover:bg-raised">
        {label}
        <span className="text-muted">{summarize(value)}</span>
      </summary>
      <div className="ml-1.5 border-l border-line pl-2">
        {entries.map(([key, child]) => (
          <Node key={key} name={key} value={child} depth={depth + 1} />
        ))}
      </div>
    </details>
  );
}

export default function JsonTree({
  value,
  label,
  className,
}: {
  value: unknown;
  /** Name of the tree for screen readers. */
  label: string;
  className?: string;
}) {
  if (value == null || (isContainer(value) && Object.keys(value).length === 0)) {
    return <p className="text-sm text-muted">Empty.</p>;
  }
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "max-h-[32rem] overflow-auto rounded-md border border-line bg-panel p-2 font-mono text-xs leading-5",
        className,
      )}
    >
      {isContainer(value) ? (
        (Array.isArray(value) ? value.map((item, i) => [String(i), item] as const) : Object.entries(value)).map(
          ([key, child]) => <Node key={key} name={key} value={child} depth={1} />,
        )
      ) : (
        <Primitive value={value} />
      )}
    </div>
  );
}
