# ReceiptIQ — AI Expense Intelligence

> **"From scattered receipts to intelligent expense reports."**

Built for **Edvinci AI Hackathon 2026 — Problem Statement PS-02**: *Turn a pile of receipts into a finished expense report.*

---

## 1. Problem Statement & Who We Serve

**Problem Being Solved:**
Freelancers, startup teams, students, and small businesses accumulate messy batches of receipts across paper photos, screenshots, thermal bills, and PDF invoices in multiple languages and currencies. Turning them into accurate expense reports manually requires hours of transcription, hunting down duplicate charges, looking up historical FX rates per receipt date, reconciling taxes, checking spending policies, and formatting spreadsheets or PDFs.

**Target Users:**
- **Freelancers & Consultants** billing multi-currency client travel expenses
- **Early-Stage Startups & Small Teams** managing team reimbursements and shared expenses
- **Students & Researchers** tracking conference, transit, and meal stipends

---

## 2. Solution Overview & Key Features

ReceiptIQ converts raw receipt piles into verified, multi-currency financial reports through an auditable end-to-end pipeline:

1. **Smart Multi-Format Batch Upload (`/upload`)**: Drag-and-drop JPG, JPEG, PNG, and PDF files simultaneously with per-file progress, validation, preview, retry, and isolated error handling (bad files never block the batch).
2. **Groq Multimodal Extraction (Server-Side)**: Uses Groq AI (`groq-sdk` with `meta-llama/llama-4-scout-17b-16e-instruct`) for vision extraction of JPG/JPEG/PNG receipts and pure-WASM MuPDF rendering (`mupdf`) for PDF invoices, enforcing strict JSON mode (`json_object`) + Zod validation. Never fabricates missing amounts, dates, or currencies; flags blurry, cropped, or unreadable documents; supports multilingual receipts.
3. **Historical Exchange Rate Conversion (Frankfurter API)**: Fetches genuine historical central-bank rates for each receipt's exact transaction date (`https://api.frankfurter.dev`), handles weekends/holidays by recording `applied_rate_date`, caches rates in DB (`exchange_rates`), and uses exact `decimal.js` arithmetic.
4. **Intelligent Error & Duplicate Detection**: Detects exact binary duplicates (SHA-256 hash) and fuzzy duplicates (normalized merchant + amount + currency + date), subtotal/tax/total mismatches, line-item discrepancies, future/invalid dates, and missing fields — displayed via a 4-tier warning system (`Critical` / `Needs review` / `Possible` / `Verified`).
5. **Human-in-the-Loop Verification (`/receipts/[id]`)**: Split-pane workbench pairing zoomable/rotatable receipt previews (or PDF embed) with editable fields, line-item editor, transparent confidence breakdowns, warning resolution, and full `audit_logs`. Edits cascade instantaneously across FX conversion, analytics, policies, and exports.
6. **ReceiptIQ Copilot (`/assistant`)**: Conversational Groq AI (`llama-3.3-70b-versatile`) assistant backed by 10 deterministic server-side financial tools (`get_total_expenses`, `get_top_merchants`, `get_duplicate_receipts`, `get_tax_summary`, `get_policy_violations`, etc.) returning clickable receipt citations.
7. **Configurable Spending Policy Engine (`/policies`)**: Deterministic backend rules for category caps, restricted categories, daily/monthly spending ceilings, and custom receipt limits.
8. **Team Expense Splitting (`/team`)**: Equal (with exact integer minor-unit remainder distribution) and custom amount splits, plus minimal "who owes whom" settlement transfers.
9. **Audit-Ready CSV & PDF Exports (`/reports`)**: Filterable financial exports including executive totals, category & merchant breakdowns, full transaction ledger, and explicit disclosures for unverified or duplicate receipts.

---

## 3. Architecture Diagram

```mermaid
flowchart LR
  U[Browser UI - Next.js 16 + Tailwind] -->|Batch Upload JPG/PNG/PDF| API_UP[/api/receipts/upload]
  API_UP --> VAL_FILE[File & SHA-256 Validator]
  VAL_FILE --> STORE[(Supabase Postgres + Storage OR Local File Store)]
  VAL_FILE --> GROQ[Groq Llama 4 Scout Vision + MuPDF PDF Renderer]
  GROQ -->|Strict Zod JSON| CONF[Transparent Confidence & Validation Engine]
  CONF --> FX[Frankfurter Historical FX API + Cache]
  FX --> POL[Deterministic Spending Policy Engine]
  POL --> STORE
  U -->|Chat Questions| COPILOT[/api/assistant]
  COPILOT --> TOOLS[10 Deterministic Ledger Tools]
  TOOLS --> STORE
  U -->|Export CSV/PDF| REP[/api/reports/export]
  REP --> PDF[jsPDF + PapaParse]
  PDF --> STORE
```

---

## 4. Database Schema Diagram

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
    text file_hash
    text merchant_name
    date receipt_date
    numeric original_amount
    char original_currency
    numeric converted_amount
    char reporting_currency
    numeric exchange_rate
    date applied_rate_date
    text verification_status
    text duplicate_status
    jsonb extraction_confidence
    jsonb warnings
  }
```

Full production PostgreSQL DDL with indexes, triggers, RLS policies, and Storage bucket setup is located at [supabase/schema.sql](supabase/schema.sql).

---

## 5. Technology Stack

- **Framework**: Next.js 16 (App Router), React 19, TypeScript
- **Styling & Charts**: Tailwind CSS v4, Lucide Icons, Recharts
- **AI**: Official Groq SDK (`groq-sdk`), `meta-llama/llama-4-scout-17b-16e-instruct` (vision) & `llama-3.3-70b-versatile` (tool calling), plus `mupdf` (WASM PDF-to-PNG rendering)
- **Financial Math & Validation**: `decimal.js`, `zod`
- **Currency Data**: Frankfurter API (`api.frankfurter.dev` v1 & v2)
- **Exports**: `jspdf`, `jspdf-autotable`, `papaparse`
- **Database**: Supabase PostgreSQL + Supabase Storage (with automatic Local File Persistence fallback when Supabase env vars are omitted)
- **Testing**: Vitest

---

## 6. AI Integration & Confidence Strategy

- **Server-Side Security**: `GROQ_API_KEY` is read strictly on the server inside `src/lib/ai/groq-extractor.ts` and `src/lib/ai/copilot.ts`. It is never exposed to browser bundles.
- **PDF & Image Support**: JPG/PNG images are sent directly as data URLs; PDFs are rendered to PNG pages (up to 5 pages) and text-extracted via `mupdf` before passing to Groq Llama 4 Scout Vision.
- **No Hallucinations**: Prompts and Zod schemas explicitly forbid guessing missing totals, dates, or currencies (`null` is returned when illegible).
- **Transparent Confidence**: Rather than presenting opaque model-invented numbers, ReceiptIQ asks Groq only for factual legibility states (`clear`, `partial`, `unreadable`, `missing`) and `image_quality`, then deterministically calculates field scores based on legibility, image quality penalties, mathematical reconciliation (`subtotal + tax == total`), ISO currency verification, and date validity.
- **Tool-Based Copilot**: ReceiptIQ Copilot never generates financial figures from memory; Groq invokes 10 typed backend tools that execute exact `Decimal` queries over stored receipts.

---

## 7. Historical Currency Conversion Explanation

1. When a receipt is extracted or edited (or when the user switches the global reporting currency), `src/lib/fx/frankfurter.ts` inspects `original_currency`, `original_amount`, and `receipt_date`.
2. It checks the `exchange_rates` cache first to avoid redundant external calls.
3. For cache misses, it queries Frankfurter (`https://api.frankfurter.dev/v1/{date}?base=...&symbols=...` with v2 range fallback) for the receipt's exact historical date.
4. Weekend/public-holiday dates resolve to the latest prior central-bank business day, recorded explicitly in `applied_rate_date`.
5. `converted_amount` is calculated via `Decimal(original_amount).times(rate)`. Unsupported currencies are marked `unsupported` and temporary network/future-date failures are marked `pending` — rates are never hardcoded or fabricated.

---

## 8. Installation & Running Locally

### Prerequisites
- Node.js 20+ (tested on Node v24.14.0)
- npm 10+

### Setup
```bash
git clone <your-repo-url>
cd edvinci
npm install
cp .env.example .env.local
```

Edit `.env.local`:
```env
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
GROQ_COPILOT_MODEL=llama-3.3-70b-versatile

# Optional — omit to run with local JSON + disk persistence in ./data/
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

If using Supabase:
1. Create a Supabase project.
2. Execute `supabase/schema.sql` in the Supabase SQL Editor.
3. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.

### Run Development Server
```bash
npm run dev
```
Open `http://localhost:3000`.

### Run Tests & Production Build Check
```bash
npm run typecheck
npm test
npm run build
```

---

## 9. Sample Receipts & Demo Mode

Synthetic test receipt files are located in `public/demo-receipts/`:
1. `01-bengaluru-third-wave-coffee-inr.png` — Indian GST receipt in INR (exceeds ₹1,500 meal cap)
2. `02-san-francisco-blue-bottle-usd.pdf` — US PDF invoice in USD (`2026-11-20`)
3. `03-berlin-hotel-eur.png` — German-language hotel receipt in EUR (`MwSt 7%`)
4. `04-tokyo-shinkansen-jpy.png` — Japanese-language rail receipt in JPY
5. `05-blurry-cropped-taxi-receipt.png` — Intentionally blurred & cropped receipt
6. `06-duplicate-third-wave-coffee-inr.png` — Exact duplicate of receipt #1
7. `07-london-office-supplies-missing-tax.png` — GBP receipt missing printed tax line

You can either click **Load Demo Dataset (7 Receipts)** on the dashboard (clearly labeled as precomputed demonstration fixtures paired with live Frankfurter historical FX conversion) or download those files on `/upload` and drag-and-drop them for live Groq multimodal extraction.

---

## 10. Deployment (Vercel)

1. Push the repository to GitHub.
2. Import the project in [Vercel](https://vercel.com).
3. Add `GROQ_API_KEY` (and optional Supabase env vars) under Project Settings → Environment Variables.
4. Note: Serverless Vercel deployments have an ephemeral filesystem, so configure Supabase PostgreSQL & Storage for production persistence on Vercel.
5. Deploy (`next build`).

---

## 11. Known Limitations & Future Improvements

**Known Limitations:**
- Local file persistence (`./data/`) is ideal for local development and hackathon evaluation, whereas production multi-user serverless hosting requires Supabase credentials.
- Live AI extraction and Copilot natural-language chat require a valid server-side `GROQ_API_KEY` (the deterministic backend tool explorer and demo fixtures continue working without one).
- Future-dated receipts cannot retrieve historical FX rates and remain `pending` until their date arrives.

**Future Improvements:**
- Inbound email receipt forwarding webhook (`receipts@workspace.receiptiq.dev`)
- Multi-user SSO & approval workflows via Supabase Auth
- Accounting ERP export connectors (QuickBooks, Xero, Zoho Books)
