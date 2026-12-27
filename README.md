# ragllm-next-web

The web interface of RagLLM, a RAG platform that runs locally ([`ragllm-api`](https://github.com/IsmailTan35/ragllm-api)): chat, document management, retrieval, evaluation and tracing screens. Built with Next.js 16 (App Router), React 19, TypeScript and Tailwind CSS v4. No UI kit, state management library or chart library is used; shared components are written by hand under `components/ui/` and charts are drawn with SVG and CSS.

The interface has no server-side logic of its own: the browser calls the backend directly. There is no authentication; the project is designed to run locally.

The interface text is in English, as are code, comments and this document. The backend's prompts to the answer model and the sample documents are partly Turkish; see the `ragllm-api` README.

Contents: [Pages](#pages) · [Backend connection](#backend-connection) · [Running](#running) · [Commands](#commands) · [Architecture](#architecture) · [Adding a page](#adding-a-page) · [Shared components](#shared-components-componentsui)

## Pages

Each `app/**/page.tsx` file returns a single view component. The order in the navigation bar is defined in `lib/nav.ts`.

| Path | Page | View component | Backend area |
| --- | --- | --- | --- |
| `/` | Chat | `chat/ChatView` | `/api/chat`, `/api/conversations`, `/api/messages/{id}/feedback` |
| `/documents` | Documents | `documents/DocumentsView` | `/api/documents` |
| `/documents/[id]` | Document detail | `documents/DocumentDetailView` | `/api/documents/{id}`, `/api/chunks` |
| `/collections` | Collections | `collections/CollectionsView` | `/api/collections` |
| `/search` | Search lab | `search/SearchView` | `/api/search/detail`, `/api/search/config`, `/api/vector-stores` |
| `/evaluation` | Evaluation | `evaluation/EvaluationView` | `/api/evaluation` |
| `/evaluation/runs/[id]` | Run detail | `evaluation/RunDetailView` | `/api/evaluation/runs/{id}` |
| `/traces` | Traces | `traces/TracesView` | `/api/traces` |
| `/traces/[id]` | Trace detail | `traces/TraceDetailView` | `/api/traces/{id}`, `/api/traces/{id}/replay` |
| `/models` | Models | `models/ModelsView` | `/api/models` |
| `/stats` | Statistics | `stats/StatsView` | `/api/stats`, `/api/feedback` |
| `/settings` | Settings | `settings/SettingsView` | `/api/settings` |

The shell shown on every page: a navigation bar on the left (a drawer on narrow screens), a backend and model status indicator, and a light / dark / system theme switch.

### `/` Chat

- Answers are streamed; the sources used are listed under each answer.
- The open conversation is kept in the address (`/?c=<id>`): a reload shows the same conversation, and back/forward move between conversations.
- Under each answer: check warnings (invalid citation, unsupported number), "Not found in the documents" and "Interrupted: …" badges, chunks that did not fit the context, used and unused sources, copy, regenerate, like / dislike (reason and note), follow-up questions, and a link to the trace (`/traces/<id>`).
- Queue status, a message per error code, a Stop button, and editing a user message to ask again.
- Options panel: per-request model, retrieval mode, `top_k`, template, document / collection filter and `generation` fields. Choices are stored in the browser.
- Conversation list: search, pin, archive, rename, LLM-generated title, Markdown / JSON export, delete.

### `/documents` Documents

- Adding: tabs for file upload (drag and drop, multiple files; PDF, DOCX, PPTX, XLSX, CSV, HTML, EPUB, EML, MD, TXT, images), import from a URL and pasted text.
- Advanced options are built from `GET /api/documents/options`: chunking strategy, size, overlap, contextual chunks, collection, tags, duplicate behaviour. If the same content is already uploaded (`duplicate: true`), a notice links to the existing document.
- List: server-side filtering (name, tag, collection, type, status), sorting and paging. Documents being processed show their stage and a progress bar (polled every 1.5 seconds; paused while the tab is hidden), along with type / source / OCR badges, tags, collection and a `reindex_error` warning.
- Bulk actions: delete, re-index with a chosen strategy, move to a collection (each with a confirmation dialog).
- The collection filter is kept in the address (`/documents?collection=<id>`).

### `/documents/[id]` Document detail

- Metadata, rename, edit tags, change collection, re-index with a chosen strategy, retry a failed document, download the original file, delete.
- Statistics: chunk length distribution (SVG histogram), mean / median / p90, overlap ratio, approximate token counts.
- Chunk explorer: chunk list (text and page filter, paging); the selected chunk's heading path, page, character range and token estimate. Selecting a chunk highlights its range in the document's full text; previous / next move in document order.
- `?chunk=<chunk id>` opens a chunk directly (search results link here).

### `/collections` Collections

- List with document and chunk counts; create, rename / edit description, delete.
- Deleting a non-empty collection cannot be confirmed until you choose what happens to its documents: move them to another collection or delete them too.
- Clicking a collection name opens the document list filtered to that collection.

### `/search` Search lab

No answer is generated; only the retrieval stages run.

- The options panel is built from `GET /api/search/config`: mode, result and candidate counts, vector / keyword weights, `rrf_k`, keyword ranker, reranker and its candidate count, query expansion (`multi_query`, `hyde`), vector store, `native_hybrid`, `ef_search`.
- Scope filter: all documents, one collection or selected documents.
- Each result shows its vector / keyword rank and score, RRF score, reranker score and rank change, and a link to the chunk explorer.
- From `POST /api/search/detail`: stage timings (stacked bar plus values), generated queries, reranker and store notes, resolved options.
- Comparison: the same question is run with two configurations in turn; the two result lists are shown side by side with shared chunks, chunks on one side only and rank differences marked.
- Vector stores card: status from `GET /api/vector-stores` (record count, HNSW parameters, sync state) and confirmed "Sync Qdrant" / "Rebuild" buttons.
- Recent queries are stored in the browser.

### `/evaluation` Evaluation

Four tabs; the active tab and selections are kept in the address.

- Datasets: JSONL import (name, `replace`; on a 422 error the line number and the text of that line are shown), a list with question counts and type distribution, the question table, JSONL download.
- Runs: a start form (the `RagOptions` fields are generated from the `GET /api/evaluation/options` schema; `with_answers`, `judge`, `judge_model`, `limit`, `question_types`, `scope_to_dataset`), a list with status and a live progress bar (polled every 2 seconds; paused while the tab is hidden), summary metrics, cancel, delete.
- Comparison: for two runs, option differences, metric differences (▲ improved / ▼ regressed; shown with colour, symbol and text together), and the questions that improved or regressed.
- Experiment grid: grid input (axis = field + comma-separated values), a sortable result table (the best value in each column is highlighted), skipped configurations with their reasons, progress, cancel.
- Runs, comparisons and experiments can be downloaded as JSON / Markdown.

### `/evaluation/runs/[id]` Run detail

- Metric cards, the full retrieval and answer metrics, breakdown by question type, stage latencies (p50 / p95), error types and pipeline notes.
- Question table (`only_failed` and type filter); an expanded row shows the answer, the reference answer, missing key facts, citations, the judge's verdict and reasoning, chunks and timings.
- The page refreshes itself while the run is in progress.

### `/traces` Traces

- Filter by question text, model, error, feedback, answer state, duration threshold and date range; filters are kept in the address.
- Paging, badges for error / warning / feedback / replay, delete.

### `/traces/[id]` Trace detail

- A horizontal waterfall chart of stage timings (CSS; each duration is also written as text), the question and the rewritten query, chunks and their scores, a collapsible JSON tree of the `extra` data, feedback.
- Replay: runs the question again with the same or changed options and shows the original trace and the new result (answer, chunks, option and timing differences) side by side.

### `/models` Models

- The models in Ollama: kind, size, loaded or not, VRAM, whether it fits the graphics card.
- Choose the default chat model (with confirmation for a model that does not fit), download a model with a progress bar (can be stopped), delete with confirmation.
- The embedding model is locked; the reason is shown.

### `/stats` Statistics

- Totals; for a period (7 / 30 / 90 / 365 days) a daily question chart, answer rates, stage latencies (p50 / p95), the most cited documents, model usage and a feedback summary.

### `/settings` Settings

- The form is generated from `GET /api/settings/schema` (one tab per section). A setting added in the backend appears without an interface change.
- Only changed fields are saved; reset to default per field / section / everything; field-level 422 messages.
- Templates tab: the template list and an editor for the custom system prompt.

## Backend connection

- The base address is read from `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`; `lib/api/client.ts`). The value is embedded in the client bundle at build time and cannot be changed at run time.
- Requests go from the browser straight to the backend. There are no Next.js API routes, no proxy and no server-side data fetching. The backend's CORS setting must therefore allow the interface's address; `docker-compose.yml` in `ragllm-api` sets it to `http://localhost:${FRONTEND_PORT}` (3000 by default).
- Chat answers and model download progress are NDJSON streams (`streamNdjson`): the response body is read line by line and each line is one event.
- Every request is sent with `cache: "no-store"`. Failed responses become an `ApiError`; `status: 0` means the backend could not be reached at all.
- The shell polls `GET /api/health`: every 4 seconds while the models are not ready and every 30 seconds once they are. The status indicator and the "Models are not ready yet" warning are fed from it.

## Running

### With `ragllm-api` (Docker)

The interface is defined as the `frontend` service in `docker-compose.yml` of the `ragllm-api` repository. The two repositories must sit side by side (`ragllm-api/` and `ragllm-next-web/`):

```bash
cd ../ragllm-api
docker compose up -d --build
```

The interface opens at `http://localhost:3000` and the API at `http://localhost:8000`. To rebuild only the interface:

```bash
docker compose up -d --build frontend
```

The compose file passes `NEXT_PUBLIC_API_URL` as a build argument. The image runs the `output: "standalone"` build with `node server.js` (`Dockerfile`).

### Development server

The backend's CORS is open only for `http://localhost:3000`, so the development server must also run on port 3000. Stop the interface container first:

```bash
cd ../ragllm-api
docker compose stop frontend      # frees port 3000; the backend keeps running
cd ../ragllm-next-web
npm install
npm run dev
```

When you are done, stop the development server and bring the container up with the new code: `docker compose up -d --build frontend`.

If the backend is at another address, put `NEXT_PUBLIC_API_URL=http://...` in `.env.local`. That file only affects the development server and a local `npm run build`; it is not copied into the Docker image (`.dockerignore`).

## Commands

Developed with Node 22 (CI and the Docker image also use Node 22).

| Command | Description |
| --- | --- |
| `npm install` | Installs dependencies |
| `npm run dev` | Development server (`http://localhost:3000`) |
| `npm run lint` | ESLint (`eslint-config-next`) |
| `npm run build` | Production build (`output: "standalone"`), including type checking |
| `npm run start` | Runs the built application |

There are no automated tests. CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run lint` and `npm run build` on every push and pull request.

## Architecture

### Layers

```
app/**/page.tsx          route → view component (metadata for the title, <Suspense> where needed)
        ↓
components/<area>/       the page's view and its own parts ("use client")
        ↓
lib/api/<area>.ts        endpoint functions and types
        ↓
lib/api/client.ts        fetch, error type, JSON and NDJSON helpers
        ↓
backend (NEXT_PUBLIC_API_URL)
```

- Page files contain no logic. Data fetching lives in client components.
- Area files never call `fetch` directly; they use the helpers in `client.ts`, so error messages and network failure behaviour are the same everywhere.
- Each area's components live in their own folder and do not reach into another area's folder. Things shared between areas are under `components/ui`, `components/shell` and `lib`.

### Folder layout

```
app/
  layout.tsx                    Root layout: fonts, theme script, AppShell
  globals.css                   Theme variables (colour, spacing, type scale) and Markdown styles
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
  ui/           Shared components (see below)
  shell/        Shell: AppShell, navigation, theme, status indicator, Page, HealthProvider / useHealth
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
  api/                  Backend client, one file per area
  nav.ts                Navigation items (single point of configuration)
  theme.ts              Theme preference and first-paint script
  storage.ts            useLocalStorage
  useStableCallback.ts  Event handler with a stable reference, for memoised child components
  format.ts  cn.ts      Formatters (bytes, date, duration, ratio), class name joiner
```

### State management

There is no state management library. State lives in four places:

| Where | What | Example |
| --- | --- | --- |
| Component state (`useState`) | The page's data and interface state. Each view loads its own data; there is no cache shared between pages | Messages, conversation list and streaming state in `ChatView` |
| Address (URL) | Choices that should survive a reload and be shareable | `/?c=<conversation>`, `/documents?collection=<id>`, `/documents/<id>?chunk=<id>`, the evaluation tab, trace filters |
| `localStorage` | Browser-specific preferences | Theme (`ragllm-theme`), chat options (`ragllm-chat-options`), recent searches (`ragllm-search-history`) |
| React context | Three shell-wide things: backend status (`HealthProvider`), notifications (`ToastProvider`), the tab component's internal state | `useHealth()`, `useToast()` |

Everything persistent is in the backend: conversations, documents, settings, traces, evaluation runs.

Recurring patterns:

- **Loading data:** `useResource(key, load)` in `components/documents/hooks.ts` loads data whenever a key changes, cancels the previous request with an `AbortController`, keeps the old data on screen while the page changes, and reloads by itself when the backend becomes reachable again. Other views do the same with their own `useEffect` blocks.
- **Polling:** long-running jobs (document processing, evaluation runs) are polled at intervals; polling stops while the tab is hidden and runs once immediately when it becomes visible (`usePolling`). There is no server push (WebSocket, SSE).
- **Streaming:** chat answers arrive as NDJSON events; `ChatView` updates the last message on every `token` event. Message rows are wrapped in `memo` and their event handlers are stabilised with `useStableCallback`, so only the changing message is re-rendered during a stream. The Stop button aborts the request with an `AbortController`; the backend saves the answer up to that point.
- **Errors and connectivity:** `catch` blocks call `useHealth().noteFailure(err)`. If the error is a network error, the status indicator updates at once.
- **Forms generated from schemas:** settings, chat options, the search panel and the evaluation form take their fields from the backend's schema endpoints (`/api/settings/schema`, `/api/search/config`, `/api/evaluation/options`, `/api/documents/options`).
- **`localStorage` and hydration:** `useLocalStorage` reads the value with `useSyncExternalStore` and returns the default on the server and during the first hydration. The theme is applied by an inline script before the first paint (`lib/theme.ts`).

### API layer (`lib/api`)

| File | Contents |
| --- | --- |
| `client.ts` | `API_URL`, `ApiError`, `request`, `getJson`, `sendJson`, `sendVoid`, `streamNdjson`, `timed`, `errorMessage`, `errorCode`, `isAbortError`, `isNetworkError`, `isNotFound` |
| `health.ts` | `getHealth` |
| `documents.ts` | Listing with filtering, sorting and paging; upload, URL import and pasted text; get, update, delete; re-index and retry; extracted text, statistics, original file URL; accepted extensions |
| `chunks.ts` | `listDocumentChunks`, `getChunk` (a chunk with its neighbours) |
| `collections.ts` | `listCollections`, `getCollection`, `createCollection`, `updateCollection`, `moveDocumentsToCollection`, `deleteCollection`, `DEFAULT_COLLECTION_ID` |
| `conversations.ts` | List (with archive filter), get, delete, search, update (title, pin, archive, options), generate title, export, message versions |
| `chat.ts` | `streamChat`, `streamRegenerate`, `streamEditMessage` (NDJSON events: `meta`, `sources`, `queue`, `token`, `followups`, `title`, `error`, `done`; unknown event types are ignored), `chatErrorText` (error code → message), `listCollectionDocumentIds`, `ChatOverrides` |
| `search.ts` | `searchChunks`, `searchDetail`, `getSearchConfig`, `getVectorStores`, `syncQdrant`, `rebuildQdrant`, `SEARCH_MODES`, `SearchOptions` |
| `evaluation.ts` | Datasets, runs, results, comparison, experiments, the options schema and exports |
| `settings.ts` | `getSettings`, `getSettingsSchema`, `updateSettings`, `resetSettings`, `getPromptTemplates`, `sectionValues`, `parseSettingsError` (splits a 422 message into fields) |
| `models.ts` | `listModels`, `getDefaultModels`, `setDefaultChatModel`, `resetDefaultChatModel`, `pullModel` (NDJSON progress), `deleteModel`, `modelErrorTitle` |
| `feedback.ts` | `putFeedback`, `getFeedback`, `deleteFeedback`, `getFeedbackReasons`, `listFeedback`, `feedbackExportPath`, `feedbackReasonLabel` |
| `stats.ts` | `getStats({ days, top })` |
| `traces.ts` | `traceHref`, `listTraces`, `listTraceModels`, `getTrace`, `deleteTrace`, `replayTrace` |
| `trace-detail.ts` | `fetchTraceAnswer`: reads the original answer from the conversation message a trace belongs to. Not re-exported from `index.ts`; import it directly |
| `index.ts` | Re-exports everything except `trace-detail.ts`: `import { listDocuments } from "@/lib/api"` |

Request and response formats of the endpoints are documented in the backend repository: `ragllm-api/docs/api/*.md`.

## Adding a page

1. Create `app/<path>/page.tsx`. Keep the page file short: export `metadata` for the title and return the actual component.
2. Put the page's components in a new folder under `components/<area>/`. Do not touch other pages' folders.
3. Add one line to the `NAV_ITEMS` array in `lib/nav.ts` (`href`, `label`, `icon`). The shell shows the link and its active state automatically. The icon must be one of the names in `components/ui/Icon.tsx`; add a line there if it is missing.
4. For new endpoints, create `lib/api/<area>.ts` and add an `export * from "./<area>"` line to `lib/api/index.ts`.

Example page:

```tsx
// app/settings/page.tsx
import type { Metadata } from "next";
import SettingsView from "@/components/settings/SettingsView";

export const metadata: Metadata = { title: "Settings" };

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
    <Page title="Settings" description="Runtime settings" width="narrow">
      <Card>...</Card>
    </Page>
  );
}
```

### Rules

- **Do not write colours.** Use the classes generated from the variables in `app/globals.css`: `bg-bg`, `bg-panel`, `bg-raised`, `border-line`, `text-fg`, `text-muted`, `text-accent`, `text-danger`, `text-ok`, `text-warn`; add opacity suffixes such as `bg-ok/10` for soft backgrounds. Light and dark themes work through these variables.
- **Page layout:** use the `Page` component (title, description, actions, scrolling). Pages that build their own full-height layout (such as chat) give their root element `h-full`.
- **Data fetching** is client-side (`"use client"` components call `lib/api`). Call `useHealth().noteFailure(err)` in `catch` blocks. To reload data when the backend becomes reachable again, add `useHealth().online` to the effect's dependencies.
- **`useSearchParams` and `useParams`:** a component that uses them must be inside `<Suspense>` (`cacheComponents` is on in `next.config.ts`); see `app/page.tsx` and `app/traces/[id]/page.tsx`.
- **Notifications:** `useToast()`; use `Alert` for persistent in-page warnings.
- Interface text is English, like comments and variable and function names. Do not add text in another language to the interface.
- Follow the note in `AGENTS.md`: the documentation for this Next.js version is under `node_modules/next/dist/docs/`.

## Shared components (`components/ui`)

All of them are imported from `@/components/ui`.

| Component | Use |
| --- | --- |
| `Button`, `ButtonLink`, `buttonClasses` | `variant`: `primary` / `secondary` / `ghost` / `danger`; `size`: `sm` / `md`; `icon`, `loading` |
| `IconButton` | Icon only; `label` is required (aria-label and tooltip) |
| `Badge` | `tone`: `neutral` / `accent` / `ok` / `warn` / `danger` |
| `Card`, `CardHeader` | Bordered box with an optional header row |
| `Field`, `Input`, `Textarea`, `Select` | Form controls; `Field` connects the label, help text and error text |
| `Segmented` | Single choice among a few options (radio group) |
| `Tabs`, `TabList`, `Tab`, `TabPanel` | Controlled tabs; arrow keys, Home, End |
| `Table`, `THead`, `TBody`, `Tr`, `Th`, `Td` | Sortable header through `sort` and `onSort` on `Th` (`aria-sort`) |
| `Dialog` | Modal based on the native `<dialog>`; `placement`: `center` / `right` (side panel) / `left` (drawer) |
| `ToastProvider`, `useToast` | Transient notifications: `toast({ title, description, tone })` |
| `Alert` | In-page message box: `info` / `warn` / `danger` |
| `Spinner`, `EmptyState` | Loading indicator, empty-state description |
| `ConfirmDeleteButton` | Two-click delete confirmation; an icon without `children`, a text button with them |
| `ConfirmDialog` | Confirmation dialog: `open`, `title`, `confirmLabel`, `tone` (`danger` / `primary`), `busy`, `confirmDisabled`, `onConfirm`, `onClose` |
| `Menu` | Action menu opened from a button (`role="menu"`); arrow keys, Home, End, Esc |
| `ProgressBar` | Progress bar: `value` 0–1 or `null` (indeterminate), `label`, `tone` |
| `Icon` | Inline SVG icons (`IconName`) |
