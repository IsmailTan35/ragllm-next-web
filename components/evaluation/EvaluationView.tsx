"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { Page } from "@/components/shell";
import { Alert, Tab, TabList, TabPanel, Tabs } from "@/components/ui";
import CompareTab from "./CompareTab";
import DatasetsTab from "./DatasetsTab";
import ExperimentsTab from "./ExperimentsTab";
import RunsTab from "./RunsTab";
import { useEvalOptions } from "./shared";

const TABS = ["datasets", "runs", "compare", "experiments"] as const;
type TabId = (typeof TABS)[number];

/**
 * Değerlendirme panosu. Etkin sekme ve seçimler adreste tutulur
 * (`?tab=compare&base=…&candidate=…`); böylece bağlantı paylaşılabilir ve
 * yenilemede aynı görünüm gelir. `useSearchParams` kullandığı için sayfa
 * bunu `<Suspense>` içinde çizer.
 */
export default function EvaluationView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { options, error: optionsError } = useEvalOptions();

  const requested = searchParams.get("tab");
  const tab: TabId = TABS.includes(requested as TabId) ? (requested as TabId) : "datasets";

  /** Adresteki parametreleri günceller; null/boş değer parametreyi siler. */
  const setParams = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  return (
    <Page
      title="Değerlendirme"
      description="Soru kümeleriyle arama ve cevap kalitesini ölçün, çalıştırmaları karşılaştırın, seçenek ızgaralarını deneyin."
    >
      {optionsError && (
        <Alert tone="warn">
          Seçenek şeması alınamadı ({optionsError}). Formlar düz JSON girişiyle çalışır; tür ve hata
          etiketleri ham adlarıyla görünür.
        </Alert>
      )}
      <Tabs value={tab} onChange={(value) => setParams({ tab: value === "datasets" ? null : value })}>
        <TabList label="Değerlendirme bölümleri" className="overflow-x-auto overflow-y-hidden">
          <Tab value="datasets">Veri kümeleri</Tab>
          <Tab value="runs">Çalıştırmalar</Tab>
          <Tab value="compare">Karşılaştırma</Tab>
          <Tab value="experiments">Deney matrisi</Tab>
        </TabList>
        <TabPanel value="datasets" className="flex flex-col gap-5 pt-4">
          <DatasetsTab
            options={options}
            selectedId={searchParams.get("dataset")}
            onSelect={(id) => setParams({ dataset: id })}
            onRun={(id) => setParams({ tab: "runs", dataset: id })}
          />
        </TabPanel>
        <TabPanel value="runs" className="flex flex-col gap-5 pt-4">
          <RunsTab
            options={options}
            initialDatasetId={searchParams.get("dataset")}
            onCompare={(base, candidate) => setParams({ tab: "compare", base, candidate })}
          />
        </TabPanel>
        <TabPanel value="compare" className="flex flex-col gap-5 pt-4">
          <CompareTab
            options={options}
            baseId={searchParams.get("base")}
            candidateId={searchParams.get("candidate")}
            onChange={(base, candidate) => setParams({ base, candidate })}
          />
        </TabPanel>
        <TabPanel value="experiments" className="flex flex-col gap-5 pt-4">
          <ExperimentsTab
            options={options}
            selectedId={searchParams.get("experiment")}
            onSelect={(id) => setParams({ experiment: id })}
          />
        </TabPanel>
      </Tabs>
    </Page>
  );
}
