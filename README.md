# ReceiptIQ — Expense Intelligence & Automated Reporting Platform

> **"From scattered receipts to intelligent, audit-ready expense reports."**

[![Next.js 16](https://img.shields.io/badge/Next.js-16.5.1-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Groq AI](https://img.shields.io/badge/Groq-Llama_4_Scout_%26_Llama_3.3-F55036?style=flat-square)](https://console.groq.com/)
[![Supabase](https://img.shields.io/badge/Database-Supabase_PostgreSQL_%2B_Local-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Frankfurter FX](https://img.shields.io/badge/FX_Rates-Frankfurter_Historical_API-2563EB?style=flat-square)](https://frankfurter.dev/)

Built for **Edvinci AI Hackathon 2026 — Problem Statement PS-02**: *Turn a pile of receipts into a finished expense report.*

---

## Table of Contents

- [1. Overview & Problem Solved](#1-overview--problem-solved)
- [2. Core Capabilities & Features](#2-core-capabilities--features)
- [3. System Architecture](#3-system-architecture)
- [4. Database Schema](#4-database-schema)
- [5. Complete Project Structure](#5-complete-project-structure)
- [6. Technology Stack](#6-technology-stack)
- [7. AI Extraction & Confidence Methodology](#7-ai-extraction--confidence-methodology)
- [8. Historical Currency Conversion](#8-historical-currency-conversion)
- [9. Getting Started Locally](#9-getting-started-locally)
- [10. Demo Dataset & Synthetic Test Receipts](#10-demo-dataset--synthetic-test-receipts)
- [11. Testing & Verification](#11-testing--verification)
- [12. Deployment (Vercel + Supabase)](#12-deployment-vercel--supabase)
- [13. Documentation & References](#13-documentation--references)

---

## 1. Overview & Problem Solved

### The Pain Point
Freelancers, startup teams, researchers, and students accumulate messy piles of receipts across phone photos, screenshots, thermal bills, and multi-page PDF invoices in multiple languages and currencies. Turning them into accurate reimbursement reports manually requires transcribing line items, hunting down duplicate submissions, looking up historical FX rates for every transaction date, reconciling taxes, enforcing spending caps, and formatting spreadsheets or PDFs.

### The ReceiptIQ Solution
**ReceiptIQ** automates the entire pipeline end-to-end while keeping humans in final control:
- **Zero hallucinations**: Never guesses illegible amounts, dates, or currencies.
- **Real historical FX math**: Looks up exact transaction-date exchange rates via Frankfurter and computes totals with `decimal.js`.
- **Full auditability**: Every AI extraction warning, duplicate flag, policy violation, and manual edit is tracked in `audit_logs`.
- **Dual persistence**: Runs zero-config locally (`data/receiptiq-db.json`) or connects directly to **Supabase PostgreSQL + Storage**.

---

## 2. Core Capabilities & Features

| Area | Implemented Features |
| :--- | :--- |
| **Smart Batch Ingestion** | Drag-and-drop multi-file upload (`JPG`, `JPEG`, `PNG`, `PDF` up to 15 MB), per-file validation, thumbnail previews, individual progress/status, isolated error handling, and single-receipt retry (`/upload`). |
| **Groq Multimodal Extraction** | Server-side `groq-sdk` (`meta-llama/llama-4-scout-17b-16e-instruct`) for vision extraction + pure-WASM `mupdf` PDF-to-PNG page rendering (up to 5 pages + embedded text extraction). Strict Zod schema (`AiExtractionSchema`) validation. |
| **Historical FX Conversion** | Date-specific Frankfurter API (`v1` + `v2` lookback) conversion into `INR`, `USD`, `EUR`, `GBP`, `JPY`, `AUD`, `CAD`, `CHF`, `SGD`; weekend/holiday rollback (`applied_rate_date`); rate caching (`exchange_rates`); `decimal.js` arithmetic; on-demand historical FX lookup calculator. |
| **Error & Duplicate Detection** | Exact SHA-256 hash matching + fuzzy matching (normalized merchant, amount, currency, date, invoice #); missing fields; blurry/cropped/unreadable flags; `subtotal + tax != total` checks; line-item sum checks; invalid/future date checks. |
| **Human Verification Workbench** | Split-pane review screen (`/receipts/[id]`) with zoomable/rotatable image or embedded PDF viewer, editable fields & line items, transparent per-field confidence reasons, warning resolution, Prev/Next receipt stepper, and field-level audit trail. |
| **Triage & Bulk Actions** | Filterable Receipt Inbox (`/inbox`) with URL-synced tabs (`All`, `Needs Review`, `Critical`, `Duplicates`, `Verified`, `Failed`), multi-select checkboxes, bulk verify, and bulk delete. |
| **Manual Ledger & Search** | Full multi-currency Expenses Ledger (`/expenses`) with `Add Manual Expense` modal, filter-aware CSV export, and global `Ctrl+K` / `⌘K` Command Palette (`CommandPalette`). |
| **ReceiptIQ Copilot** | Conversational assistant (`/assistant`) powered by Groq (`llama-3.3-70b-versatile`) tool calling across 10 deterministic backend ledger tools (`get_total_expenses`, `get_top_merchants`, `get_duplicate_receipts`, `get_tax_summary`, `get_policy_violations`, etc.) returning clickable receipt references + a Deterministic Tool Explorer. |
| **Spending Policy Engine** | Deterministic rules (`/policies`) for category caps, restricted categories, daily/monthly spending ceilings, and custom receipt limits with inline cap editing and violation acknowledgement/waiving. |
| **Team & Expense Splitting** | Team directory (`/team`), equal splits with exact integer minor-unit remainder distribution, custom split validation, member net balance cards, settlement transfers ("who owes whom"), and currency-switch split synchronization. |
| **Analytics & Reports** | Live Recharts dashboards (`/`, `/analytics`), spending anomaly detection (`>2x` mean), 3-month rolling forecast, filterable CSV (`papaparse`) and formatted multi-section PDF (`jspdf` + `jspdf-autotable`) exports disclosing unverified and duplicate receipts. |
| **Themes & Settings** | Crafted Obsidian Dark & Warm Paper Light themes, live reporting currency switcher, workspace metadata, integration diagnostics, and workspace audit trail (`/settings`). |

---

## 3. System Architecture

```mermaid
flowchart LR
  UI["Next.js 16 App Router UI<br/>(Dark/Light + Ctrl+K Palette)"] -->|"Batch Upload / Manual Entry"| API_INGEST["/api/receipts/upload & /api/receipts"]
  API_INGEST --> VAL_FILE["MIME, Size & SHA-256 Validator"]
  VAL_FILE --> PDF_REND["MuPDF WASM<br/>(PDF -> PNG Pages + Text)"]
  PDF_REND --> GROQ_V["Groq Vision API<br/>(Llama 4 Scout JSON Mode)"]
  VAL_FILE --> GROQ_V
  GROQ_V --> ZOD["Zod Schema + Transparent<br/>Confidence & Validation Engine"]
  ZOD --> FX["Frankfurter Historical FX API<br/>(v1/v2 + Cache + decimal.js)"]
  FX --> POL["Deterministic Policy Engine"]
  POL --> DB[("Dual Persistence Adapter<br/>Supabase Postgres/Storage OR Local JSON/Disk")]
  UI -->|"Natural Language Queries"| COPILOT["/api/assistant<br/>(Groq Llama 3.3 Tool Calling)"]
  COPILOT --> TOOLS["10 Deterministic Ledger Tools"]
  TOOLS --> DB
  UI -->|"Filtered CSV / PDF"| REP["/api/reports/export<br/>(PapaParse + jsPDF)"]
  REP --> DB
```

---

## 4. Database Schema

Production DDL is defined in [`supabase/schema.sql`](supabase/schema.sql) with 9 normalized tables, foreign keys, indexes, `updated_at` triggers, Row-Level Security (RLS) policies, and a private `receipt-files` storage bucket.

```mermaid
erDiagram
  users ||--o{ receipts : owns
  receipts ||--o{ receipt_line_items : contains
  receipts ||--o{ policy_violations : triggers
  expense_policies ||--o{ policy_violations : enforces
  receipts ||--o| expense_splits : splits
  team_members ||--o{ expense_splits : pays
  receipts ||--o{ audit_logs : tracks

  receipts {
    uuid id PK
    text file_name
    text file_hash
    text file_path
    text merchant_name
    date receipt_date
    numeric original_amount
    char original_currency
    numeric converted_amount
    char reporting_currency
    numeric exchange_rate
    date applied_rate_date
    text conversion_status
    text verification_status
    text duplicate_status
    jsonb extraction_confidence
    jsonb warnings
  }
```

---

## 5. Complete Project Structure

```text
edvinci/
├── .env.example                                  # Environment variable template (Groq + optional Supabase)
├── .gitignore                                    # Ignores node_modules, .next, .env*, and runtime /data
├── AGENTS.md                                     # Next.js 16 local framework guidance
├── next.config.ts                                # Next.js 16 config (Cache Components + Partial Prefetching)
├── package.json                                  # Dependencies and scripts (dev, build, lint, test, typecheck)
├── tsconfig.json                                 # Strict TypeScript compiler config (@/* path alias)
├── vitest.config.ts                              # Vitest node test configuration
├── README.md                                     # Project documentation (this file)
│
├── docs/
│   ├── API.md                                    # Full REST API endpoint reference
│   └── DEMO_SCRIPT.md                            # 3-minute hackathon judge walkthrough & pitch summary
│
├── scripts/
│   └── generate-demo-receipts.py                 # Pillow generator script for the 7 synthetic sample receipts
│
├── public/
│   └── demo-receipts/                            # Synthetic test receipt images & PDF
│       ├── 01-bengaluru-third-wave-coffee-inr.png
│       ├── 02-san-francisco-blue-bottle-usd.pdf
│       ├── 03-berlin-hotel-eur.png
│       ├── 04-tokyo-shinkansen-jpy.png
│       ├── 05-blurry-cropped-taxi-receipt.png
│       ├── 06-duplicate-third-wave-coffee-inr.png
│       └── 07-london-office-supplies-missing-tax.png
│
├── supabase/
│   └── schema.sql                                # Complete 9-table PostgreSQL schema, RLS, triggers & storage bucket
│
├── src/
│   ├── app/
│   │   ├── globals.css                           # Tailwind v4 tokens for Obsidian Dark & Warm Paper Light themes
│   │   ├── layout.tsx                            # Root HTML layout mounting WorkspaceProvider & AppShell
│   │   ├── page.tsx                              # Overview Dashboard (KPI strip, charts, action queue, ledger)
│   │   ├── inbox/page.tsx                        # Receipt Inbox & Triage (URL-synced tabs, bulk verify/delete)
│   │   ├── upload/page.tsx                       # Drag-and-drop batch uploader with per-file progress & retries
│   │   ├── expenses/page.tsx                     # Filterable Expenses Ledger + Add Manual Expense modal
│   │   ├── receipts/[id]/page.tsx                # Split-pane verification editor, preview zoom/rotate, audit trail
│   │   ├── assistant/page.tsx                    # ReceiptIQ Copilot chat + Deterministic Backend Tool Explorer
│   │   ├── analytics/page.tsx                    # Analytics, anomaly inspection, FX rate cache & historical FX lookup
│   │   ├── reports/page.tsx                      # Filterable Report Builder with live preview & CSV/PDF downloads
│   │   ├── policies/page.tsx                     # Configurable Spending Policy Engine & violation management
│   │   ├── team/page.tsx                         # Team Directory, Equal/Custom Splits & Settlement summary
│   │   ├── settings/page.tsx                     # Workspace preferences, integration health, demo reset & audit logs
│   │   └── api/
│   │       ├── workspace/route.ts                # GET snapshot & PATCH settings / global currency switch
│   │       ├── receipts/route.ts                 # GET filtered receipts & POST manual expense
│   │       ├── receipts/upload/route.ts          # POST multipart batch receipt ingestion & Groq extraction
│   │       ├── receipts/bulk/route.ts            # POST bulk verify / bulk delete
│   │       ├── receipts/[id]/route.ts            # GET, PATCH (manual edits/verify), DELETE receipt
│   │       ├── receipts/[id]/reprocess/route.ts  # POST retry Groq AI extraction
│   │       ├── receipts/[id]/file/route.ts       # GET inline receipt image/PDF stream
│   │       ├── fx/convert/route.ts               # GET on-demand Frankfurter historical currency conversion
│   │       ├── fx/sync/route.ts                  # POST retry pending historical FX conversions
│   │       ├── assistant/route.ts                # POST ReceiptIQ Copilot conversation (Groq tool calling)
│   │       ├── assistant/tool/route.ts           # POST direct deterministic ledger tool execution
│   │       ├── policies/route.ts                 # GET & POST spending policies
│   │       ├── policies/[id]/route.ts            # PATCH & DELETE policy
│   │       ├── policies/violations/[id]/route.ts # PATCH violation status (open/acknowledged/waived)
│   │       ├── team/route.ts                     # GET & POST team members + settlements
│   │       ├── team/[id]/route.ts                # DELETE team member
│   │       ├── splits/route.ts                   # POST equal/custom expense split
│   │       ├── splits/[receiptId]/route.ts       # PATCH settle share & DELETE split
│   │       ├── reports/export/route.ts           # GET filtered CSV, PDF, or JSON report summary
│   │       └── demo/route.ts                     # POST load/clear demo dataset
│   │
│   ├── components/
│   │   ├── app-shell.tsx                         # Sidebar (10 routes), top bar, notifications, theme & currency switch
│   │   ├── command-palette.tsx                   # Global Ctrl+K / Cmd+K quick navigation & receipt search modal
│   │   ├── workspace-provider.tsx                # Client state context, theme persistence & toast notifications
│   │   ├── ui/primitives.tsx                     # Reusable Card, Button, Input, Select, Badge, Skeleton, EmptyState
│   │   └── charts/overview-charts.tsx            # Recharts monthly trend, category donut, weekly & MoM comparison
│   │
│   └── lib/
│       ├── types.ts                              # Canonical TypeScript interfaces & Zod validation schemas
│       ├── utils.ts                              # Currency formatting, date formatting & decimal rounding helpers
│       ├── ai/
│       │   ├── groq-extractor.ts                 # Groq Llama 4 Scout vision extractor + MuPDF PDF-to-PNG renderer
│       │   ├── copilot.ts                        # Groq Llama 3.3 tool-calling conversation loop with fallback
│       │   └── copilot-tools.ts                  # 10 deterministic financial query tools returning receipt citations
│       ├── analytics/engine.ts                   # KPIs, trends, forecasts, anomalies & grounded insights engine
│       ├── db/
│       │   ├── config.ts                         # Server-side Groq & Supabase integration detection
│       │   ├── index.ts                          # Unified database & file storage repository interface
│       │   ├── local-store.ts                    # Atomic mutex-locked JSON & local file persistence (./data)
│       │   └── supabase-store.ts                 # Production Supabase PostgreSQL & Storage adapter
│       ├── demo/fixtures.ts                      # Labeled 7-receipt demo dataset loader & reset logic
│       ├── fx/frankfurter.ts                     # Frankfurter v1/v2 historical FX lookup, caching & decimal math
│       ├── policies/engine.ts                    # Deterministic policy rule evaluator
│       ├── receipts/pipeline.ts                  # End-to-end ingestion, editing, bulk ops & FX cascade orchestrator
│       ├── reports/generator.ts                  # Filter engine, RFC-4180 CSV & jsPDF financial report builder
│       ├── splitting/engine.ts                   # Minor-unit exact equal/custom split & settlement graph solver
│       └── validation/engine.ts                  # Exact SHA-256 + fuzzy duplicate, 10-check validator & confidence
│
└── tests/
    ├── copilot-tools.test.ts                     # Verifies all 10 Copilot backend ledger tools
    ├── duplicates-and-validation.test.ts         # Tests exact/fuzzy duplicates, math mismatches & critical flags
    ├── e2e-scenarios.test.ts                     # Runs all 6 hackathon scenarios end-to-end + bulk/manual/split sync
    ├── extraction-validation.test.ts             # Tests Zod schema, date normalization, MuPDF PDF rendering & confidence
    ├── fx-frankfurter.test.ts                    # Tests decimal FX math, caching, weekend rollback & error states
    └── policies-splitting-reports.test.ts        # Tests policies, cent-exact splitting, settlements, CSV & PDF output
```

---

## 6. Technology Stack

- **Framework**: Next.js 16.5.1 (App Router, Turbopack, Cache Components), React 19, TypeScript 5
- **Styling & Visualization**: Tailwind CSS v4, Lucide React, Recharts
- **AI & Document Processing**: `groq-sdk` (`meta-llama/llama-4-scout-17b-16e-instruct` & `llama-3.3-70b-versatile`), `mupdf` (pure-WASM PDF rendering & text extraction)
- **Financial Math & Validation**: `decimal.js`, `zod`
- **External Exchange Rates**: Frankfurter API (`api.frankfurter.dev` v1 & v2)
- **Exports**: `jspdf`, `jspdf-autotable`, `papaparse`
- **Persistence**: `@supabase/supabase-js` (PostgreSQL + Storage) with automatic atomic local JSON/disk fallback
- **Testing**: Vitest 5

---

## 7. AI Extraction & Confidence Methodology

1. **Server-Side Only**: `GROQ_API_KEY` is read exclusively in server modules (`src/lib/ai/groq-extractor.ts` and `src/lib/ai/copilot.ts`).
2. **PDF + Image Pipeline**: `JPG`/`PNG` uploads go directly to Groq Vision; `PDF` files are rendered page-by-page (up to 5 pages) into PNGs and text-extracted via `mupdf` before passing both visual pages and extracted text context to Llama 4 Scout.
3. **Transparent Deterministic Confidence**: Rather than asking an LLM to invent arbitrary confidence percentages, Groq reports factual legibility (`clear`, `partial`, `unreadable`, `missing`) and `image_quality`. The backend validation engine then calculates deterministic per-field scores based on:
   - Legibility tier & document quality penalties (`blurry`, `cropped`, `unreadable`)
   - Mathematical reconciliation (`subtotal + tax ≈ total`)
   - ISO-4217 currency & ISO-8601 date validity
4. **Grounded Copilot**: `ReceiptIQ Copilot` cannot fabricate numbers; it calls the 10 typed backend tools in `src/lib/ai/copilot-tools.ts` and attaches clickable receipt references.

---

## 8. Historical Currency Conversion

- Every receipt with a valid `original_amount`, `original_currency`, and `receipt_date` is converted into the active `reporting_currency` via `src/lib/fx/frankfurter.ts`.
- **Exact Historical Dates**: Queries `https://api.frankfurter.dev/v1/{receipt_date}?base=...&symbols=...` (with `v2` range fallback) — never uses today's rate for past receipts.
- **Weekend & Holiday Handling**: Records the central bank's prior business day in `applied_rate_date` and `exchange_rate_source`.
- **Caching & Precision**: Rates are cached in `exchange_rates`; amounts are multiplied using `Decimal` (`ROUND_HALF_UP`). Unsupported pairs are marked `unsupported` and offline/future lookups are marked `pending`.

---

## 9. Getting Started Locally

### Prerequisites
- Node.js 20+ (tested on Node v24.14.0)
- npm 10+

### Installation
```bash
git clone https://github.com/jeetgondaliya2-prog/edvinci.git
cd edvinci
npm install
cp .env.example .env.local
```

### Environment Variables (`.env.local`)
```env
# Required for live AI receipt extraction & natural-language Copilot chat
# Obtain from: https://console.groq.com/keys
GROQ_API_KEY=

# Optional model overrides
GROQ_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
GROQ_COPILOT_MODEL=llama-3.3-70b-versatile

# Optional Supabase Postgres & Storage (omit to use zero-config local persistence in ./data/)
# Obtain from: Supabase Dashboard -> Project Settings -> API
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_STORAGE_BUCKET=receipt-files
```

### Optional Supabase Setup
1. Create a project in [Supabase](https://supabase.com/dashboard).
2. Run the SQL script [`supabase/schema.sql`](supabase/schema.sql) inside the Supabase SQL Editor.
3. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to `.env.local`.

### Start Development Server
```bash
npm run dev
```
Open `http://localhost:3000`.

---

## 10. Demo Dataset & Synthetic Test Receipts

Synthetic sample files live in `public/demo-receipts/` (generated via [`scripts/generate-demo-receipts.py`](scripts/generate-demo-receipts.py)):

1. `01-bengaluru-third-wave-coffee-inr.png` — Indian GST meal receipt in `INR` (triggers the ₹1,500 meal policy cap)
2. `02-san-francisco-blue-bottle-usd.pdf` — US PDF receipt in `USD` (`2026-11-20`)
3. `03-berlin-hotel-eur.png` — German-language hotel invoice in `EUR` (`MwSt 7%`)
4. `04-tokyo-shinkansen-jpy.png` — Japanese-language Shinkansen receipt in `JPY`
5. `05-blurry-cropped-taxi-receipt.png` — Intentionally blurred & cropped receipt (triggers critical/missing flags)
6. `06-duplicate-third-wave-coffee-inr.png` — Exact SHA-256 duplicate of receipt #1
7. `07-london-office-supplies-missing-tax.png` — UK receipt in `GBP` missing tax breakdown

Click **Load Demo Dataset (7 Receipts)** on `/` (or **Reset Demo**) to inspect labeled demonstration fixtures paired with live Frankfurter historical FX conversion, or download the files on `/upload` to test live Groq extraction.

---

## 11. Testing & Verification

Run the full verification suite:

```bash
npm run typecheck   # TypeScript strict checking (tsc --noEmit)
npm run lint        # ESLint Next.js & React checks
npm test            # Vitest suite across all 6 test files
npm run build       # Production Next.js build verification
```

---

## 12. Deployment (Vercel + Supabase)

1. Push your repository to GitHub (`https://github.com/jeetgondaliya2-prog/edvinci`).
2. Import the project at [vercel.com/new](https://vercel.com/new).
3. Configure `GROQ_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in Vercel Project Settings → Environment Variables. *(Supabase is strongly recommended for serverless deployments since Vercel filesystems are ephemeral.)*
4. Deploy with the default `next build` preset.

---

## 13. Documentation & References

- [API Reference (`docs/API.md`)](docs/API.md)
- [3-Minute Hackathon Demo Script (`docs/DEMO_SCRIPT.md`)](docs/DEMO_SCRIPT.md)
- [Supabase Database Schema (`supabase/schema.sql`)](supabase/schema.sql)
