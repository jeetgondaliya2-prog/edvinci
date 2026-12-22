# ReceiptIQ API Reference

All API routes run server-side inside Next.js App Router (`src/app/api/**`).

## Workspace & Settings
- `GET /api/workspace` — Returns settings, integration status, analytics summary, receipts, policies, violations, team members, splits, settlements, exchange rate cache, audit logs, and downloadable demo file links.
- `PATCH /api/workspace` — Updates workspace metadata (`company_name`, `report_title_prefix`, `user_name`, `user_email`) or switches `reporting_currency` (recalculates all stored receipts using historical Frankfurter rates).

## Receipts & Ingestion
- `GET /api/receipts?q=&category=&status=&currency=` — Lists filtered receipts.
- `POST /api/receipts` — Creates a manual/cash expense entry with validation, historical FX conversion, policy evaluation, and audit logging.
- `POST /api/receipts/bulk` — `{ action: "verify" | "delete", receiptIds }` — Performs atomic bulk verification or deletion across selected receipts.
- `POST /api/receipts/upload` — Accepts `multipart/form-data` (`files` or `file`). Validates MIME/size, computes SHA-256 hash, stores original binary, converts PDFs to PNGs via `mupdf` if needed, calls Groq multimodal extraction, converts via Frankfurter historical FX, runs duplicate/error validation, evaluates spending policies, and logs audit event.
- `GET /api/receipts/[id]` — Returns receipt details, line items, audit logs, policy violations, split record, and matched duplicate original receipt.
- `PATCH /api/receipts/[id]` — Applies manual edits, line-item edits, warning resolutions, or `verification_status` changes; records field-level audit logs; re-runs FX conversion, confidence scoring, validation, and policy evaluation.
- `DELETE /api/receipts/[id]` — Deletes receipt, cleans up uploaded binary, revalidates any linked duplicates, and updates policy violations.
- `POST /api/receipts/[id]/reprocess` — Retries Groq multimodal extraction on an existing uploaded file.
- `GET /api/receipts/[id]/file` — Streams original uploaded PNG/JPEG/PDF inline.

## Currency Conversion
- `GET /api/fx/convert?from=&to=&date=&amount=` — Looks up historical exchange rates on Frankfurter for any date (with cache + weekend rollback) and returns exact decimal conversion.
- `POST /api/fx/sync` — Retries historical Frankfurter FX lookup for receipts currently in `pending` conversion status.

## AI Expense Assistant (ReceiptIQ Copilot)
- `POST /api/assistant` — `{ question, history }` -> Invokes Groq AI (`llama-3.3-70b-versatile`) with 10 typed backend tool declarations (`get_total_expenses`, `get_expenses_by_category`, `get_expenses_by_date_range`, `get_top_merchants`, `get_duplicate_receipts`, `get_pending_receipts`, `get_tax_summary`, `get_expenses_by_currency`, `get_policy_violations`, `get_receipt_details`) and returns grounded answer + tool list + receipt references.
- `POST /api/assistant/tool` — `{ tool, args }` -> Executes a single deterministic backend tool directly.

## Spending Policies
- `GET /api/policies` — Lists configured policies and evaluated violations.
- `POST /api/policies` — Creates a new policy and re-evaluates all receipts.
- `PATCH /api/policies/[id]` — Updates or pauses/resumes a policy and re-evaluates.
- `DELETE /api/policies/[id]` — Deletes a policy and updates violations.
- `PATCH /api/policies/violations/[id]` — Updates violation status (`open` | `acknowledged` | `waived`).

## Team & Expense Splitting
- `GET /api/team` — Lists team members, expense splits, and computed settlements.
- `POST /api/team` — Adds a team member.
- `DELETE /api/team/[id]` — Removes a team member.
- `POST /api/splits` — Creates/updates an equal or custom split for a receipt (`sum(shares) === total_amount`).
- `PATCH /api/splits/[receiptId]` — Toggles settlement state for a member's share.
- `DELETE /api/splits/[receiptId]` — Removes split allocation.

## Reports & Demo Mode
- `GET /api/reports/export?format=csv|pdf|json&startDate=&endDate=&category=&merchant=&currency=&verificationStatus=&memberId=&reportTitle=` — Exports filtered CSV, formatted PDF report, or live JSON preview.
- `POST /api/demo` — `{ action: "load" | "clear_demo" | "clear_all" }` — Loads or resets the 7 labeled demonstration fixtures.
