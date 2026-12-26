"use client";

import type { ReactNode } from "react";
import { Badge, Field, Input, Segmented, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import type {
  KeywordRanker,
  QueryExpansion,
  SearchConfig,
  SearchMode,
  VectorStoreName,
} from "@/lib/api";
import {
  EXPANSION_LABELS,
  isRelevant,
  labErrors,
  MODE_LABELS,
  MODE_TITLES,
  RANKER_LABELS,
  type LabOptions,
  type NumericKey,
} from "./options";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-md border border-line p-3">
      <legend className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">{title}</legend>
      <div className="grid grid-cols-2 gap-3">{children}</div>
    </fieldset>
  );
}

/**
 * Options panel of a search configuration. Select lists, defaults
 * and number limits come from the `GET /api/search/config` response.
 */
export default function OptionsPanel({
  title,
  value,
  onChange,
  config,
  actions,
  className,
}: {
  /** Accessible name and heading of the panel, e.g. "Yapılandırma A". */
  title: string;
  value: LabOptions;
  onChange: (next: LabOptions) => void;
  config: SearchConfig;
  actions?: ReactNode;
  className?: string;
}) {
  const errors = labErrors(value, config);
  const set = <K extends keyof LabOptions>(key: K, next: LabOptions[K]) =>
    onChange({ ...value, [key]: next });

  const numberField = (
    key: Exclude<NumericKey, "ef_search">,
    label: string,
    hint?: string,
    step: number | "any" = 1,
  ) => {
    const limit = config.limits[key];
    const relevant = isRelevant(key, value, config);
    const range = limit?.min != null && limit?.max != null ? `${limit.min}–${limit.max}` : null;
    return (
      <Field
        label={label}
        hint={[hint, range].filter(Boolean).join(" · ") || undefined}
        error={relevant ? errors[key] : undefined}
        className={cn(!relevant && "opacity-50")}
      >
        <Input
          type="number"
          inputMode={step === 1 ? "numeric" : "decimal"}
          min={limit?.min}
          max={limit?.max}
          step={step}
          disabled={!relevant}
          value={Number.isNaN(value[key]) ? "" : value[key]}
          aria-invalid={relevant && errors[key] ? true : undefined}
          onChange={(e) => set(key, e.target.value === "" ? NaN : Number(e.target.value))}
        />
      </Field>
    );
  };

  const modeOptions = config.modes.map((mode) => ({
    value: mode,
    label: MODE_LABELS[mode] ?? mode,
    title: MODE_TITLES[mode],
  }));
  const store = config.vector_stores.find((s) => s.name === value.vector_store);
  const storeRelevant = isRelevant("vector_store", value, config);
  const nativeRelevant = isRelevant("native_hybrid", value, config);
  const efLimit = config.limits.ef_search;

  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
      </div>

      <Group title="Arama">
        <div className="col-span-2 flex flex-col gap-1 text-sm">
          <span className="font-medium" aria-hidden="true">
            Mod
          </span>
          <Segmented<SearchMode>
            label={`${title}: arama modu`}
            value={value.mode}
            onChange={(mode) => set("mode", mode)}
            options={modeOptions}
            className="w-full"
          />
        </div>
        {numberField("top_k", "Sonuç sayısı (top_k)")}
        {numberField("candidates", "Aday sayısı", "Her aramadan alınan aday")}
      </Group>

      <Group title="Hibrit birleştirme (RRF)">
        {numberField("vector_weight", "Vektör ağırlığı", undefined, 0.1)}
        {numberField("keyword_weight", "Anahtar kelime ağırlığı", "0: yalnızca vektör sırası", 0.1)}
        {numberField("rrf_k", "rrf_k", "Küçük değer ilk sıraları öne çıkarır")}
        <Field
          label="Anahtar kelime sıralayıcı"
          hint="BM25 nadir terimlere daha çok ağırlık verir."
          className={cn(!isRelevant("keyword_ranker", value, config) && "opacity-50")}
        >
          <Select
            value={value.keyword_ranker}
            disabled={!isRelevant("keyword_ranker", value, config)}
            onChange={(e) => set("keyword_ranker", e.target.value as KeywordRanker)}
          >
            {config.keyword_rankers.map((ranker) => (
              <option key={ranker} value={ranker}>
                {RANKER_LABELS[ranker] ?? ranker}
              </option>
            ))}
          </Select>
        </Field>
      </Group>

      <Group title="Reranker ve sorgu genişletme">
        <label className="col-span-2 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={value.rerank}
            onChange={(e) => set("rerank", e.target.checked)}
          />
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2 font-medium">
              Cross-encoder ile yeniden sırala
              <Badge tone={config.reranker.available ? "ok" : "warn"}>
                {config.reranker.available ? "servis hazır" : "servis kapalı"}
              </Badge>
            </span>
            <span className="block text-xs break-words text-muted">
              {config.reranker.available
                ? (config.reranker.model ?? "model bilinmiyor")
                : "Servis kapalıyken istek hata vermez; reranker yalnızca uygulanmaz."}
            </span>
          </span>
        </label>
        {numberField("rerank_candidates", "Rerank aday sayısı", "Reranker'a verilen ilk N sonuç")}
        <Field
          label="Sorgu genişletme"
          hint={
            value.query_expansion === "none"
              ? undefined
              : "Her sorguya bir LLM çağrısı ekler (yaklaşık 0,6–1,2 sn)."
          }
        >
          <Select
            value={value.query_expansion}
            onChange={(e) => set("query_expansion", e.target.value as QueryExpansion)}
          >
            {config.query_expansions.map((mode) => (
              <option key={mode} value={mode}>
                {EXPANSION_LABELS[mode] ?? mode}
              </option>
            ))}
          </Select>
        </Field>
        {numberField("expansion_queries", "Ek sorgu sayısı", "Yalnızca çoklu sorguda")}
      </Group>

      <Group title="Vektör deposu">
        <Field
          label="Depo"
          hint={
            store && !store.available
              ? "Bu depo şu anda kapalı; arama pgvector ile yapılır."
              : undefined
          }
          className={cn(!storeRelevant && "opacity-50")}
        >
          <Select
            value={value.vector_store}
            disabled={!storeRelevant}
            onChange={(e) => set("vector_store", e.target.value as VectorStoreName)}
          >
            {config.vector_stores.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
                {s.default ? " (varsayılan)" : ""}
                {s.available ? "" : " · kapalı"}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="ef_search"
          hint={`HNSW arama genişliği; boş: deponun varsayılanı${
            efLimit?.min != null && efLimit?.max != null ? ` · ${efLimit.min}–${efLimit.max}` : ""
          }`}
          error={storeRelevant ? errors.ef_search : undefined}
          className={cn(!storeRelevant && "opacity-50")}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={efLimit?.min}
            max={efLimit?.max}
            step={1}
            placeholder="varsayılan"
            disabled={!storeRelevant}
            value={value.ef_search == null || Number.isNaN(value.ef_search) ? "" : value.ef_search}
            aria-invalid={storeRelevant && errors.ef_search ? true : undefined}
            onChange={(e) => set("ef_search", e.target.value === "" ? null : Number(e.target.value))}
          />
        </Field>
        <label className={cn("col-span-2 flex items-start gap-2 text-sm", !nativeRelevant && "opacity-50")}>
          <input
            type="checkbox"
            className="mt-0.5"
            checked={value.native_hybrid && nativeRelevant}
            disabled={!nativeRelevant}
            onChange={(e) => set("native_hybrid", e.target.checked)}
          />
          <span>
            <span className="font-medium">Birleştirmeyi depo yapsın (native hybrid)</span>
            <span className="block text-xs text-muted">
              Yalnızca hibrit modda ve bunu destekleyen depoda (Qdrant: yoğun + seyrek BM25 vektör,
              sunucuda RRF). Ağırlıklar, rrf_k ve sıralayıcı kullanılmaz.
            </span>
          </span>
        </label>
      </Group>
    </section>
  );
}
