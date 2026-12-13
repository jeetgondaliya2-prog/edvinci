# ReceiptIQ — 3-Minute Hackathon Demo Script & Submission Summary

## Short Hackathon Submission Description

**The Problem:** Freelancers, students, and small startup teams receive scattered receipts as phone photos, screenshots, and PDF invoices across different languages and currencies. Turning them into accurate expense reports manually takes hours of data entry, historical FX lookup, duplicate checking, and spreadsheet formatting.

**Who It Serves:** Freelancers, startup founders, remote teams, and students managing multi-currency reimbursements and expense reporting.

**How AI Helps:** ReceiptIQ uses Groq AI's multimodal Llama 4 Scout vision model (paired with pure-WASM `mupdf` PDF page rendering) on the server to extract structured JSON (merchant, date, totals, taxes, line items, language, document quality) while strictly refusing to guess blurry or missing values. ReceiptIQ Copilot uses Groq function calling over 10 deterministic backend ledger tools so users can ask natural-language spending questions backed by real stored receipts.

**What Makes It Useful:** ReceiptIQ pairs AI extraction with deterministic financial rigor: historical date-specific exchange rates via Frankfurter API, `decimal.js` arithmetic, SHA-256 + fuzzy duplicate detection, configurable spending policies, cent-exact team expense splitting, human-in-the-loop audit trails, and downloadable CSV + PDF financial reports.

---

## 3-Minute Judge Walkthrough

1. **0:00 – 0:30 | Empty State & Demo Mode (`/` Overview)**
   - Show the clean Linear/Stripe-inspired dark UI and empty-state onboarding.
   - Click **Load Demo Dataset (7 Receipts)** (or drag-and-drop the files from `public/demo-receipts/` in `/upload`).
   - Highlight live KPIs across INR, USD PDF, EUR (German), and JPY (Japanese) receipts, all historically converted into `INR` via Frankfurter API.

2. **0:30 – 1:10 | Error Detection & Human Verification (`/inbox` -> `/receipts/[id]`)**
   - Filter by **Duplicates** -> show exact SHA-256 duplicate detection (`06-duplicate-third-wave-coffee-inr.png`).
   - Inspect `05-blurry-cropped-taxi-receipt.png` -> show that blurred/missing fields are flagged `Critical / Needs review` instead of hallucinated.
   - Edit a receipt amount or fill in the missing taxi amount -> click **Save & Verify** -> show audit log entry, confidence score recalculation, and instant dashboard/report update.

3. **1:10 – 1:45 | Historical FX Switching (Top Navigation)**
   - Switch global currency selector in the top bar from `INR` to `USD` (or `EUR`).
   - Show all receipts and dashboard charts recalculate using each receipt's historical date rate.

4. **1:45 – 2:20 | ReceiptIQ Copilot (`/assistant`)**
   - Ask: *"Show my top five merchants"* or *"Which receipts are duplicates?"* or *"How much tax did I pay?"*
   - Point out the backend tool pills executed (`get_top_merchants`, `get_duplicate_receipts`) and clickable receipt citations.

5. **2:20 – 3:00 | Policies, Splitting & Final Reports (`/policies`, `/team`, `/reports`)**
   - Show `/policies`: ₹1,500 Meal policy violation caught deterministically on Third Wave Coffee (₹1,843.04).
   - Show `/team`: Equal split with cent-accurate remainder distribution and settlement transfers.
   - Open `/reports` -> click **Download CSV** and **Download PDF Report** -> show totals match and unverified/duplicate disclosures are clearly presented.
