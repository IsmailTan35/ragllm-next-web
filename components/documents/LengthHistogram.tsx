import type { HistogramBucket } from "@/lib/api";
import { formatNumber } from "./labels";

const WIDTH = 560;
const HEIGHT = 182;
const PAD = { top: 28, right: 8, bottom: 24, left: 30 };

/**
 * Chunk length (characters) histogram. Buckets come from the backend with equal width
 * and no gaps. For screen readers the same data is also given in a hidden table.
 */
export function LengthHistogram({
  buckets,
  median,
}: {
  buckets: HistogramBucket[];
  /** If given, the median is marked with a vertical line. */
  median?: number;
}) {
  if (buckets.length === 0) return null;

  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  const start = buckets[0].from;
  const end = buckets[buckets.length - 1].to + 1;
  const span = Math.max(1, end - start);
  const step = plotWidth / buckets.length;
  const gap = Math.min(4, step * 0.15);
  // At most ~8 boundaries are written so that the axis labels are not cramped.
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 8));
  const x = (value: number) => PAD.left + ((value - start) / span) * plotWidth;
  const y = (count: number) => PAD.top + plotHeight - (count / maxCount) * plotHeight;
  const total = buckets.reduce((sum, b) => sum + b.count, 0);

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Chunk length distribution: ${total} chunks, ${buckets.length} ranges, ${maxCount} chunks in the fullest range`}
        className="h-auto w-full max-w-2xl"
      >
        {/* Horizontal guide lines: 0, half, max */}
        {[0, 0.5, 1].map((ratio) => {
          const value = Math.round(maxCount * ratio);
          const lineY = y(maxCount * ratio);
          return (
            <g key={ratio}>
              <line x1={PAD.left} x2={WIDTH - PAD.right} y1={lineY} y2={lineY} className="stroke-line" strokeWidth={1} />
              <text x={PAD.left - 6} y={lineY + 3} textAnchor="end" className="fill-muted text-[10px] tabular-nums">
                {ratio === 0.5 && maxCount < 2 ? "" : value}
              </text>
            </g>
          );
        })}
        {buckets.map((bucket, i) => {
          const barHeight = (bucket.count / maxCount) * plotHeight;
          const barX = PAD.left + i * step + gap / 2;
          return (
            <g key={bucket.from}>
              <rect
                x={barX}
                y={PAD.top + plotHeight - barHeight}
                width={Math.max(1, step - gap)}
                height={barHeight}
                rx={2}
                className="fill-accent"
              >
                <title>{`${bucket.from}–${bucket.to} characters: ${bucket.count} chunks`}</title>
              </rect>
              {bucket.count > 0 && buckets.length <= 16 && (
                <text
                  x={barX + (step - gap) / 2}
                  y={PAD.top + plotHeight - barHeight - 3}
                  textAnchor="middle"
                  className="fill-fg text-[10px] tabular-nums"
                >
                  {bucket.count}
                </text>
              )}
              {i % labelEvery === 0 && (
                <text
                  x={PAD.left + i * step}
                  y={HEIGHT - 8}
                  textAnchor={i === 0 ? "start" : "middle"}
                  className="fill-muted text-[10px] tabular-nums"
                >
                  {bucket.from}
                </text>
              )}
            </g>
          );
        })}
        <text x={WIDTH - PAD.right} y={HEIGHT - 8} textAnchor="end" className="fill-muted text-[10px] tabular-nums">
          {end}
        </text>
        {median != null && median >= start && median <= end && (
          <g>
            <line
              x1={x(median)}
              x2={x(median)}
              y1={PAD.top - 14}
              y2={PAD.top + plotHeight}
              className="stroke-fg"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
            <text
              x={x(median) + (x(median) > WIDTH - 90 ? -4 : 4)}
              y={PAD.top - 17}
              textAnchor={x(median) > WIDTH - 90 ? "end" : "start"}
              className="fill-fg text-[10px]"
            >
              median {formatNumber(median)}
            </text>
          </g>
        )}
      </svg>
      <figcaption className="mt-1 text-xs text-muted">
        Horizontal axis: chunk length (characters). Vertical axis: number of chunks.
      </figcaption>
      <table className="sr-only">
        <caption>Chunk length distribution</caption>
        <thead>
          <tr>
            <th scope="col">Range (characters)</th>
            <th scope="col">Number of chunks</th>
          </tr>
        </thead>
        <tbody>
          {buckets.map((bucket) => (
            <tr key={bucket.from}>
              <td>
                {bucket.from}–{bucket.to}
              </td>
              <td>{bucket.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
