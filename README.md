# ragllm-next-web

RagLLM'in web arayüzü: yerelde çalışan RAG platformunun ([`ragllm-api`](https://github.com/IsmailTan35/ragllm-api)) sohbet, belge yönetimi, arama, değerlendirme ve izleme ekranları. Next.js 16 (App Router), React 19, TypeScript ve Tailwind CSS v4 ile yazıldı. Hazır bir UI kitaplığı, durum yönetimi kitaplığı ya da grafik kitaplığı kullanılmadı; ortak bileşenler `components/ui/` altında elle yazıldı, grafikler SVG ve CSS ile çizildi.

Arayüzün kendi sunucu tarafı mantığı yoktur: tarayıcı backend'i doğrudan çağırır. Kimlik doğrulama yoktur; proje yerelde çalışmak için tasarlandı.

İçindekiler: [Sayfalar](#sayfalar) · [Backend bağlantısı](#backend-bağlantısı) · [Çalıştırma](#çalıştırma) · [Komutlar](#komutlar) · [Mimari](#mimari) · [Yeni sayfa ekleme](#yeni-sayfa-ekleme) · [Ortak bileşenler](#ortak-bileşenler-componentsui)

## Sayfalar

Her `app/**/page.tsx` dosyası tek bir görünüm bileşenini döndürür. Gezinme çubuğundaki sıra `lib/nav.ts` içindedir.

| Yol | Sayfa | Görünüm bileşeni | Backend alanı |
| --- | --- | --- | --- |
| `/` | Sohbet | `chat/ChatView` | `/api/chat`, `/api/conversations`, `/api/messages/{id}/feedback` |
| `/documents` | Belgeler | `documents/DocumentsView` | `/api/documents` |
| `/documents/[id]` | Belge ayrıntısı | `documents/DocumentDetailView` | `/api/documents/{id}`, `/api/chunks` |
| `/collections` | Koleksiyonlar | `collections/CollectionsView` | `/api/collections` |
| `/search` | Arama laboratuvarı | `search/SearchView` | `/api/search/detail`, `/api/search/config`, `/api/vector-stores` |
| `/evaluation` | Değerlendirme | `evaluation/EvaluationView` | `/api/evaluation` |
| `/evaluation/runs/[id]` | Çalıştırma ayrıntısı | `evaluation/RunDetailView` | `/api/evaluation/runs/{id}` |
| `/traces` | İzler | `traces/TracesView` | `/api/traces` |
| `/traces/[id]` | İz ayrıntısı | `traces/TraceDetailView` | `/api/traces/{id}`, `/api/traces/{id}/replay` |
| `/models` | Modeller | `models/ModelsView` | `/api/models` |
| `/stats` | İstatistikler | `stats/StatsView` | `/api/stats`, `/api/feedback` |
| `/settings` | Ayarlar | `settings/SettingsView` | `/api/settings` |

Her sayfada görünen kabuk: sol gezinme çubuğu (dar ekranda açılır menü), backend ve model durumu göstergesi, açık / koyu / sistem tema seçimi.

### `/` Sohbet

- Cevaplar akış hâlinde gelir; kullanılan kaynaklar her cevabın altında listelenir.
- Açık sohbet adreste tutulur (`/?c=<id>`): yenilemede aynı sohbet gelir, geri/ileri düğmeleri sohbetler arasında gezdirir.
- Cevap altında: denetim uyarıları (geçersiz atıf, desteklenmeyen sayı), "belgelerde bulunamadı" ve "yarıda kesildi" rozetleri, bağlama sığmayan parça bilgisi, kullanılan / kullanılmayan kaynaklar, kopyala, yeniden üret, beğen / beğenme (neden + not), takip soruları, iz bağlantısı (`/traces/<id>`).
- Kuyruk durumu ("Sırada: 1"), hata koduna göre Türkçe mesaj, Durdur düğmesi, kullanıcı mesajını düzenleyip yeniden sorma.
- Seçenekler paneli: istek başına model, arama modu, `top_k`, şablon, belge / koleksiyon süzgeci ve `generation` alanları. Seçimler tarayıcıda saklanır.
- Sohbet listesi: arama, sabitleme, arşiv, yeniden adlandırma, LLM ile başlık, Markdown / JSON dışa aktarma, silme.

### `/documents` Belgeler

- Ekleme: dosya yükleme (sürükle-bırak, çoklu; PDF, DOCX, PPTX, XLSX, CSV, HTML, EPUB, EML, MD, TXT, görseller), URL'den içe aktarma ve metin yapıştırma sekmeleri.
- Gelişmiş seçenekler `GET /api/documents/options` cevabından kurulur: parçalama stratejisi, boyut, örtüşme, bağlamsal parça, koleksiyon, etiketler, kopya davranışı. Aynı içerik zaten yüklüyse (`duplicate: true`) var olan belgeye bağlantılı bildirim gösterilir.
- Liste: sunucu tarafında süzme (ad, etiket, koleksiyon, tür, durum), sıralama ve sayfalama. İşlenen belgelerde aşama ve ilerleme çubuğu (1,5 saniyede bir yoklama; sekme gizliyken durur), tür / kaynak / OCR rozetleri, etiketler, koleksiyon, `reindex_error` uyarısı.
- Toplu işlemler: silme, strateji seçerek yeniden indeksleme, koleksiyona taşıma (hepsi onay penceresiyle).
- Koleksiyon süzgeci adreste tutulur (`/documents?collection=<id>`).

### `/documents/[id]` Belge ayrıntısı

- Üstveri, yeniden adlandırma, etiket düzenleme, koleksiyon değiştirme, strateji seçerek yeniden indeksleme, başarısız belgeyi yeniden deneme, özgün dosyayı indirme, silme.
- İstatistikler: parça uzunluğu dağılımı (SVG histogram), ortalama / ortanca / p90, örtüşme oranı, yaklaşık token sayıları.
- Parça gezgini: parça listesi (metin ve sayfa süzgeci, sayfalama); seçili parçanın başlık yolu, sayfası, karakter aralığı ve token tahmini. Parça seçilince belgenin tam metninde ilgili aralık vurgulanır; önceki / sonraki ile belge sırasında gezilir.
- `?chunk=<parça kimliği>` ile doğrudan bir parça açılır (arama sonuçları buraya bağlanır).

### `/collections` Koleksiyonlar

- Belge ve parça sayılarıyla liste, oluşturma, yeniden adlandırma / açıklama düzenleme, silme.
- Dolu koleksiyon silinirken belgelere ne olacağı seçilmeden onaylanamaz: başka koleksiyona taşı ya da belgeleri de sil.
- Koleksiyon adına tıklamak o koleksiyona süzülmüş belge listesini açar.

### `/search` Arama laboratuvarı

Cevap üretilmez; yalnızca arama aşamaları çalışır.

- Seçenek paneli `GET /api/search/config` cevabından kurulur: mod, sonuç ve aday sayısı, vektör / anahtar kelime ağırlıkları, `rrf_k`, anahtar kelime sıralayıcı, reranker ve aday sayısı, sorgu genişletme (`multi_query`, `hyde`), vektör deposu, `native_hybrid`, `ef_search`.
- Kapsam süzgeci: tüm belgeler, bir koleksiyon ya da seçili belgeler.
- Her sonuçta vektör / anahtar kelime sırası ve puanı, RRF puanı, reranker puanı ve sıra değişimi, parça gezginine bağlantı.
- `POST /api/search/detail` cevabından: aşama süreleri (yığılmış çubuk + değerler), üretilen sorgular, reranker ve depo notları, çözülmüş seçenekler.
- Karşılaştırma: aynı soru iki yapılandırmayla sırayla çalıştırılır; iki sonuç listesi yan yana, ortak ve yalnızca bir tarafta olan parçalar ve sıra farkları işaretli.
- Vektör depoları kartı: `GET /api/vector-stores` durumu (kayıt sayısı, HNSW parametreleri, eşitleme durumu) ve onaylı "Qdrant'ı eşitle" / "Yeniden kur" düğmeleri.
- Son sorgular tarayıcıda saklanır.

### `/evaluation` Değerlendirme

Dört sekme; etkin sekme ve seçimler adreste tutulur.

- Veri kümeleri: JSONL içe aktarma (ad, `replace`; 422 hatasında satır numarası ve o satırın metni gösterilir), soru sayısı ve tür dağılımıyla liste, soru tablosu, JSONL indirme.
- Çalıştırmalar: başlatma formu (`RagOptions` alanları `GET /api/evaluation/options` şemasından üretilir; `with_answers`, `judge`, `judge_model`, `limit`, `question_types`, `scope_to_dataset`), durum ve canlı ilerleme çubuğuyla liste (2 saniyede bir yoklama; sekme gizliyken durur), özet metrikler, iptal, silme.
- Karşılaştırma: iki çalıştırma için seçenek farkları, metrik farkları (▲ iyileşti / ▼ geriledi; renk, işaret ve metin birlikte), iyileşen ve gerileyen sorular.
- Deney matrisi: ızgara girişi (eksen = alan + virgüllü değerler), sıralanabilir sonuç tablosu (sütunun en iyi değeri vurgulu), atlanan yapılandırmalar nedenleriyle, ilerleme, iptal.
- Çalıştırma, karşılaştırma ve deneyler JSON / Markdown olarak indirilebilir.

### `/evaluation/runs/[id]` Çalıştırma ayrıntısı

- Metrik kartları, arama ve cevap metriklerinin tamamı, soru türüne göre kırılım, aşama gecikmeleri (p50 / p95), hata türleri ve hattın notları.
- Soru tablosu (`only_failed` ve tür süzgeci); satır açılınca cevap, referans cevap, eksik anahtar bilgiler, atıflar, hakem kararı ve gerekçesi, parçalar ve süreler.
- Çalıştırma sürerken sayfa kendini yeniler.

### `/traces` İzler

- Soru metni, model, hata, geri bildirim, cevap durumu, süre eşiği ve tarih aralığına göre süzme; süzgeçler adreste tutulur.
- Sayfalama, hata / uyarı / geri bildirim / yeniden çalıştırma rozetleri, silme.

### `/traces/[id]` İz ayrıntısı

- Aşama sürelerinin yatay şelale grafiği (CSS; her sürenin metni de yazılı), soru ve yeniden yazılmış sorgu, parçalar ve puanları, `extra` verisinin açılır JSON ağacı, geri bildirim.
- Yeniden çalıştırma (replay): aynı ya da değiştirilmiş seçeneklerle çalıştırır; özgün iz ile yeni sonucu (cevap, parçalar, seçenek ve süre farkları) yan yana gösterir.

### `/models` Modeller

- Ollama'daki modeller: tür, boyut, bellekte mi, VRAM, ekran kartına sığar mı.
- Varsayılan sohbet modelini seçme (sığmayan model için onay), ilerleme çubuğuyla model indirme (durdurulabilir), onaylı silme.
- Embedding modeli kilitlidir; nedeni gösterilir.

### `/stats` İstatistikler

- Toplam sayılar; dönem (7 / 30 / 90 / 365 gün) için günlük soru grafiği, cevap oranları, aşama gecikmeleri (p50 / p95), en çok kaynak gösterilen belgeler, model kullanımı ve geri bildirim özeti.

### `/settings` Ayarlar

- Form `GET /api/settings/schema` cevabından üretilir (bölüm başına sekme). Backend'e eklenen yeni bir ayar alanı arayüz değişikliği olmadan görünür.
- Yalnızca değişen alanlar kaydedilir; alan / bölüm / tümü için varsayılana döndürme; alan düzeyinde 422 mesajları.
- Şablonlar sekmesi: şablon listesi ve özel sistem istemi düzenleyicisi.

## Backend bağlantısı

- Taban adres `NEXT_PUBLIC_API_URL` değişkeninden okunur (varsayılan `http://localhost:8000`; `lib/api/client.ts`). Değer derleme sırasında istemci paketine gömülür; çalışma zamanında değiştirilemez.
- İstekler tarayıcıdan doğrudan backend'e gider. Next.js tarafında API rotası, vekil ya da sunucu tarafı veri alma yoktur. Bu yüzden backend'in CORS ayarı arayüzün adresine izin vermelidir; `ragllm-api` içindeki `docker-compose.yml` bunu `http://localhost:${FRONTEND_PORT}` (varsayılan 3000) olarak ayarlar.
- Sohbet cevabı ve model indirme ilerlemesi NDJSON akışıdır (`streamNdjson`): yanıt gövdesi satır satır okunur, her satır bir olaydır.
- Her istek `cache: "no-store"` ile gönderilir. Başarısız yanıtlar `ApiError` olur; `status: 0` backend'e hiç ulaşılamadığını gösterir.
- Kabuk `GET /api/health` uç noktasını yoklar: modeller hazır değilken 4 saniyede bir, hazırken 30 saniyede bir. Durum göstergesi ve "modeller henüz hazır değil" uyarısı buradan beslenir.

## Çalıştırma

### `ragllm-api` ile birlikte (Docker)

Arayüz, `ragllm-api` reposundaki `docker-compose.yml` içinde `frontend` servisi olarak tanımlıdır. İki repo yan yana durmalıdır (`ragllm-api/` ve `ragllm-next-web/`):

```bash
cd ../ragllm-api
docker compose up -d --build
```

Arayüz `http://localhost:3000`, API `http://localhost:8000` adresinde açılır. Yalnızca arayüzü yeniden derlemek için:

```bash
docker compose up -d --build frontend
```

Compose dosyası `NEXT_PUBLIC_API_URL` değerini derleme argümanı olarak verir. İmaj `output: "standalone"` derlemesini `node server.js` ile çalıştırır (`Dockerfile`).

### Geliştirme sunucusu

Backend CORS'u yalnızca `http://localhost:3000` için açıktır; bu yüzden geliştirme sunucusu da 3000 portunda çalışmalıdır. Önce konteynerdeki arayüzü durdurun:

```bash
cd ../ragllm-api
docker compose stop frontend      # 3000 portunu boşaltır; backend çalışmaya devam eder
cd ../ragllm-next-web
npm install
npm run dev
```

İş bitince geliştirme sunucusunu durdurup konteyneri yeni kodla ayağa kaldırın: `docker compose up -d --build frontend`.

Backend başka bir adresteyse `.env.local` dosyasına `NEXT_PUBLIC_API_URL=http://...` yazın. Bu dosya yalnızca geliştirme sunucusunu ve yerel `npm run build` çıktısını etkiler; Docker imajına kopyalanmaz (`.dockerignore`).

## Komutlar

Node 22 ile geliştirildi (CI ve Docker imajı da Node 22 kullanır).

| Komut | Açıklama |
| --- | --- |
| `npm install` | Bağımlılıkları kurar |
| `npm run dev` | Geliştirme sunucusu (`http://localhost:3000`) |
| `npm run lint` | ESLint (`eslint-config-next`) |
| `npm run build` | Üretim derlemesi (`output: "standalone"`), tip denetimi dahil |
| `npm run start` | Derlenmiş uygulamayı çalıştırır |

Otomatik test yoktur. CI (`.github/workflows/ci.yml`) her push ve pull request'te `npm ci`, `npm run lint` ve `npm run build` çalıştırır.

## Mimari

### Katmanlar

```
app/**/page.tsx          yol → görünüm bileşeni (başlık için metadata, gerekirse <Suspense>)
        ↓
components/<alan>/       sayfanın görünümü ve ona özgü parçalar ("use client")
        ↓
lib/api/<alan>.ts        uç nokta fonksiyonları ve tipleri
        ↓
lib/api/client.ts        fetch, hata türü, JSON ve NDJSON yardımcıları
        ↓
backend (NEXT_PUBLIC_API_URL)
```

- Sayfa dosyaları mantık içermez. Veri alma istemci bileşenlerindedir.
- Alan dosyaları doğrudan `fetch` çağırmaz; `client.ts` içindeki yardımcıları kullanır. Hata mesajları ve ağ hatası davranışı böylece her yerde aynıdır.
- Her alanın bileşenleri kendi klasöründedir ve başka alanın klasörüne dokunmaz. Alanlar arası ortak şeyler `components/ui`, `components/shell` ve `lib` altındadır.

### Klasör yapısı

```
app/
  layout.tsx                    Kök düzen: yazı tipleri, tema betiği, AppShell
  globals.css                   Tema değişkenleri (renk, boşluk, yazı ölçeği) ve Markdown stili
  page.tsx                      /                      → chat/ChatView
  documents/page.tsx            /documents             → documents/DocumentsView
  documents/[id]/page.tsx       /documents/[id]        → documents/DocumentDetailView
  collections/page.tsx          /collections           → collections/CollectionsView
  search/page.tsx               /search                → search/SearchView
  evaluation/page.tsx           /evaluation            → evaluation/EvaluationView
  evaluation/runs/[id]/page.tsx /evaluation/runs/[id]  → evaluation/RunDetailView
  traces/page.tsx               /traces                → traces/TracesView
  traces/[id]/page.tsx          /traces/[id]           → traces/TraceDetailView
  models/page.tsx               /models                → models/ModelsView
  stats/page.tsx                /stats                 → stats/StatsView
  settings/page.tsx             /settings              → settings/SettingsView
components/
  ui/           Ortak bileşenler (aşağıda)
  shell/        Kabuk: AppShell, gezinme, tema, durum göstergesi, Page, HealthProvider / useHealth
  chat/         ChatView, ConversationList, MessageList, Composer, ChatOptionsPanel
  documents/    DocumentsView, DocumentDetailView, UploadPanel, ChunkExplorer, ReindexDialog, hooks.ts
  collections/  CollectionsView
  search/       SearchView, OptionsPanel, ResultCard, RunSummary, ScopeFilter, VectorStoresCard
  evaluation/   EvaluationView, DatasetsTab, RunsTab, CompareTab, ExperimentsTab, RunDetailView
  traces/       TracesView, TraceDetailView, Waterfall, ReplayPanel, JsonTree
  models/       ModelsView
  stats/        StatsView
  settings/     SettingsView, SchemaField, TemplatesPanel
lib/
  api/                  Backend istemcisi, alan başına bir dosya
  nav.ts                Gezinme öğeleri (tek yapılandırma noktası)
  theme.ts              Tema tercihi ve ilk boyama betiği
  storage.ts            useLocalStorage
  useStableCallback.ts  memo'lu alt bileşenler için başvurusu değişmeyen olay işleyici
  format.ts  cn.ts      Biçimlendiriciler (bayt, tarih, süre, oran), sınıf adı birleştirici
```

### Durum yönetimi

Durum yönetimi kitaplığı yoktur. Durum dört yerde tutulur:

| Nerede | Ne | Örnek |
| --- | --- | --- |
| Bileşen durumu (`useState`) | Sayfanın verisi ve arayüz durumu. Her görünüm kendi verisini yükler; sayfalar arasında paylaşılan önbellek yoktur | `ChatView` içindeki mesajlar, sohbet listesi, akış durumu |
| Adres (URL) | Yenilemede ve paylaşımda korunması gereken seçimler | `/?c=<sohbet>`, `/documents?collection=<id>`, `/documents/<id>?chunk=<id>`, değerlendirme sekmesi, iz süzgeçleri |
| `localStorage` | Tarayıcıya özgü tercihler | Tema (`ragllm-theme`), sohbet seçenekleri (`ragllm-chat-options`), son aramalar (`ragllm-search-history`) |
| React context | Kabuk genelinde üç şey: backend durumu (`HealthProvider`), bildirimler (`ToastProvider`), sekme bileşeninin iç durumu | `useHealth()`, `useToast()` |

Kalıcı her şey backend'dedir: sohbetler, belgeler, ayarlar, izler, değerlendirme çalıştırmaları.

Tekrar eden kalıplar:

- **Veri yükleme:** `components/documents/hooks.ts` içindeki `useResource(key, load)` bir anahtar değiştikçe veriyi yükler, önceki isteği `AbortController` ile iptal eder, sayfa değişirken eski veriyi ekranda tutar ve backend yeniden erişilebilir olunca kendiliğinden yeniler. Diğer görünümler aynı işi kendi `useEffect` bloklarıyla yapar.
- **Yoklama:** uzun süren işler (belge işleme, değerlendirme çalıştırması) aralıklı yoklanır; sekme gizliyken yoklama durur, görünür olunca hemen bir kez çalışır (`usePolling`). Sunucudan itme (WebSocket, SSE) yoktur.
- **Akış:** sohbet cevabı NDJSON olaylarıyla gelir; `ChatView` her `token` olayında son mesajı günceller. Mesaj satırları `memo` ile sarılıdır ve olay işleyicileri `useStableCallback` ile sabitlenir; akış sırasında yalnızca değişen mesaj yeniden çizilir. Durdur düğmesi isteği `AbortController` ile keser; backend o ana kadarki cevabı kaydeder.
- **Hata ve bağlantı:** `catch` bloklarında `useHealth().noteFailure(err)` çağrılır. Hata ağ hatasıysa durum göstergesi hemen güncellenir.
- **Şemadan üretilen formlar:** ayarlar, sohbet seçenekleri, arama paneli ve değerlendirme formu alanlarını backend'in şema uç noktalarından alır (`/api/settings/schema`, `/api/search/config`, `/api/evaluation/options`, `/api/documents/options`).
- **`localStorage` ve hydration:** `useLocalStorage` değeri `useSyncExternalStore` ile okur; sunucuda ve ilk hydration sırasında varsayılanı döndürür. Tema ilk boyamadan önce satır içi bir betikle uygulanır (`lib/theme.ts`).

### API katmanı (`lib/api`)

| Dosya | İçerik |
| --- | --- |
| `client.ts` | `API_URL`, `ApiError`, `request`, `getJson`, `sendJson`, `sendVoid`, `streamNdjson`, `timed`, `errorMessage`, `errorCode`, `isAbortError`, `isNetworkError`, `isNotFound` |
| `health.ts` | `getHealth` |
| `documents.ts` | `listDocuments`, `listDocumentsBy`, `queryDocuments` (süzme, sıralama, sayfalama), `listDocumentTags`, `getIngestOptions`, `uploadDocuments(files, options)`, `importDocumentFromUrl`, `createDocumentFromText`, `getDocument`, `updateDocument`, `deleteDocument`, `reindexDocument`, `reindexDocuments`, `retryDocument`, `getDocumentText`, `getDocumentStats`, `documentFileUrl`, `ACCEPTED_EXTENSIONS`, `hasAcceptedExtension` |
| `chunks.ts` | `listDocumentChunks`, `getChunk` (parça + komşuları) |
| `collections.ts` | `listCollections`, `getCollection`, `createCollection`, `updateCollection`, `moveDocumentsToCollection`, `deleteCollection`, `DEFAULT_COLLECTION_ID` |
| `conversations.ts` | `listConversations` (arşiv süzgeci), `getConversation`, `deleteConversation`, `searchConversations`, `updateConversation` (başlık, sabitleme, arşiv, seçenekler), `generateConversationTitle`, `exportConversation`, `conversationExportUrl`, `listMessageVersions` |
| `chat.ts` | `streamChat`, `streamRegenerate`, `streamEditMessage` (NDJSON olayları: `meta`, `sources`, `queue`, `token`, `followups`, `title`, `error`, `done`; bilinmeyen olay türleri yok sayılır), `chatErrorText` (hata kodu → Türkçe mesaj), `listChatCollections`, `listCollectionDocumentIds`, `ChatOverrides` |
| `search.ts` | `searchChunks`, `searchDetail`, `getSearchConfig`, `getVectorStores`, `syncQdrant`, `rebuildQdrant`, `SEARCH_MODES`, `SearchOptions` |
| `evaluation.ts` | Veri kümeleri (`listEvalDatasets`, `getEvalDataset`, `importEvalDataset`, `deleteEvalDataset`), çalıştırmalar (`listEvalRuns`, `getEvalRun`, `createEvalRun`, `cancelEvalRun`, `deleteEvalRun`, `getEvalResults`), `compareEvalRuns`, deneyler (`listEvalExperiments`, `getEvalExperiment`, `createEvalExperiment`, `cancelEvalExperiment`, `deleteEvalExperiment`), `getEvalOptions`, `downloadEvalExport`, `evalExportLocation`, `isEvalActive` |
| `settings.ts` | `getSettings`, `getSettingsSchema`, `updateSettings`, `resetSettings`, `getPromptTemplates`, `sectionValues`, `parseSettingsError` (422 metnini alanlara böler) |
| `models.ts` | `listModels`, `getDefaultModels`, `setDefaultChatModel`, `resetDefaultChatModel`, `pullModel` (NDJSON ilerleme), `deleteModel`, `modelErrorTitle` |
| `feedback.ts` | `putFeedback`, `getFeedback`, `deleteFeedback`, `getFeedbackReasons`, `listFeedback`, `feedbackExportPath`, `feedbackReasonLabel` |
| `stats.ts` | `getStats({ days, top })` |
| `traces.ts` | `traceHref`, `listTraces`, `listTraceModels`, `getTrace`, `deleteTrace`, `replayTrace` |
| `trace-detail.ts` | `fetchTraceAnswer`: izin bağlı olduğu sohbet mesajından özgün cevabı okur. `index.ts` üzerinden dışa aktarılmaz; doğrudan içe aktarılır |
| `index.ts` | `trace-detail.ts` dışındakilerin hepsini dışa aktarır: `import { listDocuments } from "@/lib/api"` |

Uç noktaların istek ve cevap biçimleri backend reposundadır: `ragllm-api/docs/api/*.md`.

## Yeni sayfa ekleme

1. `app/<yol>/page.tsx` dosyasını oluşturun. Sayfa dosyası kısa kalsın: başlık için `metadata` dışa aktarıp asıl bileşeni döndürsün.
2. Sayfanın bileşenlerini `components/<alan>/` altında yeni bir klasöre koyun. Başka sayfaların klasörlerine dokunmayın.
3. `lib/nav.ts` içindeki `NAV_ITEMS` dizisine bir satır ekleyin (`href`, `label`, `icon`). Kabuk bağlantıyı ve etkin durumu kendiliğinden gösterir. Simge `components/ui/Icon.tsx` içindeki adlardan biri olmalı; yoksa oraya bir satır ekleyin.
4. Yeni uç noktalar için `lib/api/<alan>.ts` açın ve `lib/api/index.ts` dosyasına bir `export * from "./<alan>"` satırı ekleyin.

Örnek sayfa:

```tsx
// app/settings/page.tsx
import type { Metadata } from "next";
import SettingsView from "@/components/settings/SettingsView";

export const metadata: Metadata = { title: "Ayarlar" };

export default function SettingsPage() {
  return <SettingsView />;
}
```

```tsx
// components/settings/SettingsView.tsx
"use client";

import { Page, useHealth } from "@/components/shell";
import { Button, Card, useToast } from "@/components/ui";

export default function SettingsView() {
  const toast = useToast();
  const { noteFailure } = useHealth();
  return (
    <Page title="Ayarlar" description="Çalışma zamanı ayarları" width="narrow">
      <Card>...</Card>
    </Page>
  );
}
```

### Kurallar

- **Renk yazmayın.** `app/globals.css` içindeki değişkenlerden üretilen sınıfları kullanın: `bg-bg`, `bg-panel`, `bg-raised`, `border-line`, `text-fg`, `text-muted`, `text-accent`, `text-danger`, `text-ok`, `text-warn`; yumuşak zeminler için `bg-ok/10` gibi saydamlık ekleri. Açık ve koyu tema bu değişkenlerle kendiliğinden çalışır.
- **Sayfa düzeni** için `Page` bileşenini kullanın (başlık, açıklama, eylemler, kaydırma). Tam yükseklikte kendi düzenini kuran sayfalar (sohbet gibi) kök öğesine `h-full` verir.
- **Veri alma** istemci tarafındadır (`"use client"` bileşenleri `lib/api` çağırır). `catch` bloklarında `useHealth().noteFailure(err)` çağırın. Backend yeniden erişilebilir olduğunda veriyi yenilemek için effect bağımlılığına `useHealth().online` ekleyin.
- **`useSearchParams` ve `useParams`** kullanan bileşen `<Suspense>` içinde olmalı (`next.config.ts` içinde `cacheComponents` açık); örnek: `app/page.tsx`, `app/traces/[id]/page.tsx`.
- **Bildirimler** için `useToast()`; kalıcı sayfa içi uyarılar için `Alert`.
- Arayüz metinleri ve kod yorumları Türkçe; değişken ve fonksiyon adları İngilizce.
- `AGENTS.md` içindeki uyarıya uyun: bu Next.js sürümü için belgeler `node_modules/next/dist/docs/` altındadır.

## Ortak bileşenler (`components/ui`)

Hepsi `@/components/ui` üzerinden içe aktarılır.

| Bileşen | Kullanım |
| --- | --- |
| `Button`, `ButtonLink`, `buttonClasses` | `variant`: `primary` / `secondary` / `ghost` / `danger`; `size`: `sm` / `md`; `icon`, `loading` |
| `IconButton` | Yalnızca simge; `label` zorunlu (aria-label ve ipucu) |
| `Badge` | `tone`: `neutral` / `accent` / `ok` / `warn` / `danger` |
| `Card`, `CardHeader` | Kenarlıklı kutu, isteğe bağlı başlık satırı |
| `Field`, `Input`, `Textarea`, `Select` | Form denetimleri; `Field` etiket, yardım ve hata metnini bağlar |
| `Segmented` | Az seçenekli tekli seçim (radyo grubu) |
| `Tabs`, `TabList`, `Tab`, `TabPanel` | Denetimli sekmeler; ok tuşları, Home, End |
| `Table`, `THead`, `TBody`, `Tr`, `Th`, `Td` | `Th` üzerinde `sort` ve `onSort` ile sıralanabilir başlık (`aria-sort`) |
| `Dialog` | Yerel `<dialog>` tabanlı modal; `placement`: `center` / `right` (yan panel) / `left` (açılır menü) |
| `ToastProvider`, `useToast` | Geçici bildirimler: `toast({ title, description, tone })` |
| `Alert` | Sayfa içi uyarı kutusu: `info` / `warn` / `danger` |
| `Spinner`, `EmptyState` | Yükleme göstergesi, boş durum açıklaması |
| `ConfirmDeleteButton` | İki tıklamalı silme onayı; `children` verilmezse simge, verilirse metinli düğme |
| `ConfirmDialog` | Onay penceresi: `open`, `title`, `confirmLabel`, `tone` (`danger` / `primary`), `busy`, `onConfirm`, `onClose` |
| `Menu` | Düğmeden açılan eylem menüsü (`role="menu"`); ok tuşları, Home, End, Esc |
| `ProgressBar` | İlerleme çubuğu: `value` 0–1 ya da `null` (belirsiz), `label`, `tone` |
| `Icon` | Satır içi SVG simgeler (`IconName`) |
