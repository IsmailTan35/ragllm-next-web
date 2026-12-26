# ragllm-next-web

RagLLM'in web arayüzü: yerelde çalışan RAG platformunun ([`ragllm-api`](https://github.com/IsmailTan35/ragllm-api)) sohbet, belge yönetimi ve arama deneme ekranları. Next.js 16 (App Router), React 19, TypeScript ve Tailwind CSS v4 ile yazıldı. Ağır bir UI kitaplığı yok; ortak bileşenler `components/ui/` altında elle yazıldı.

Arayüzün kendi sunucu tarafı mantığı yoktur: tarayıcı, backend'i doğrudan `NEXT_PUBLIC_API_URL` (varsayılan `http://localhost:8000`) üzerinden çağırır. Kimlik doğrulama yoktur; proje yerelde çalışmak için tasarlandı.

## Sayfalar

| Yol | Ne yapar |
| --- | --- |
| `/` | Sohbet. Cevaplar akış hâlinde gelir, kullanılan kaynaklar her cevabın altında listelenir. Açık sohbet adreste tutulur (`/?c=<id>`): yenilemede aynı sohbet gelir, geri/ileri düğmeleri sohbetler arasında gezdirir. |
| `/documents` | Belge tablosu: ada göre filtre, duruma göre süzme, sütuna göre sıralama, çoklu yükleme (dosya seçme ve sürükle-bırak), tekli ve çoklu silme, satıra tıklayınca açılan ayrıntı paneli. İşlenen belge varken liste 2 saniyede bir yenilenir. |
| `/search` | Arama deneme alanı: sorgu, sonuç sayısı ve mod (`hybrid`, `vector`, `keyword`). Her sonuç için birleşik puan, `vector_rank` ve `keyword_rank` ile isteğin süresi gösterilir. Son sorgular tarayıcıda saklanır. |

Her sayfada görünen kabuk: sol gezinme çubuğu (dar ekranda açılır menü), backend ve model durumu göstergesi, açık / koyu / sistem tema seçimi.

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

`NEXT_PUBLIC_API_URL` derleme sırasında istemci paketine gömülür; compose dosyası bunu derleme argümanı olarak verir.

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

Backend başka bir adresteyse `.env.local` dosyasına `NEXT_PUBLIC_API_URL=http://...` yazın.

## Komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run dev` | Geliştirme sunucusu (`http://localhost:3000`) |
| `npm run lint` | ESLint |
| `npm run build` | Üretim derlemesi (`output: "standalone"`), tip denetimi dahil |
| `npm run start` | Derlenmiş uygulamayı çalıştırır |

CI (`.github/workflows/ci.yml`) her push ve pull request'te `npm ci`, `npm run lint` ve `npm run build` çalıştırır.

## Klasör yapısı

```
app/
  layout.tsx            Kök düzen: yazı tipleri, tema betiği, AppShell
  globals.css           Tema değişkenleri (renk, boşluk, yazı ölçeği) ve Markdown stili
  page.tsx              /            → components/chat/ChatView
  documents/page.tsx    /documents   → components/documents/DocumentsView
  search/page.tsx       /search      → components/search/SearchView
components/
  ui/                   Ortak bileşenler (aşağıda)
  shell/                Kabuk: AppShell, gezinme, tema, durum göstergesi, Page, useHealth
  chat/ documents/ search/   Sayfaya özgü bileşenler; her sayfanın kendi klasörü
lib/
  api/                  Backend istemcisi, alan başına bir dosya
  nav.ts                Gezinme öğeleri (tek yapılandırma noktası)
  theme.ts              Tema tercihi ve ilk boyama betiği
  storage.ts            useLocalStorage
  format.ts  cn.ts      Biçimlendiriciler, sınıf adı birleştirici
```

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
- **Veri alma** istemci tarafındadır (`"use client"` bileşenleri `lib/api` çağırır). `catch` bloklarında `useHealth().noteFailure(err)` çağırın: hata ağ hatasıysa durum göstergesi hemen güncellenir. Backend yeniden erişilebilir olduğunda veriyi yenilemek için effect bağımlılığına `useHealth().online` ekleyin.
- **`useSearchParams`** kullanan bileşen `<Suspense>` içinde olmalı (`cacheComponents` açık); örnek: `app/page.tsx`.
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
| `Icon` | Satır içi SVG simgeler (`IconName`) |

## API katmanı (`lib/api`)

| Dosya | İçerik |
| --- | --- |
| `client.ts` | `API_URL`, `ApiError`, `request`, `getJson`, `sendJson`, `sendVoid`, `streamNdjson`, `timed`, `errorMessage`, `isAbortError`, `isNetworkError`, `isNotFound` |
| `health.ts` | `getHealth` |
| `documents.ts` | `listDocuments`, `uploadDocuments`, `deleteDocument`, `ACCEPTED_EXTENSIONS`, `hasAcceptedExtension` |
| `conversations.ts` | `listConversations`, `getConversation`, `deleteConversation` |
| `chat.ts` | `streamChat` (NDJSON olayları: `meta`, `sources`, `token`, `error`, `done`) |
| `search.ts` | `searchChunks`, `SEARCH_MODES` |
| `index.ts` | Hepsini dışa aktarır: `import { listDocuments } from "@/lib/api"` |

Alan dosyaları doğrudan `fetch` çağırmaz; `client.ts` içindeki yardımcıları kullanır. Böylece hata mesajları ve ağ hatası davranışı her yerde aynıdır.
