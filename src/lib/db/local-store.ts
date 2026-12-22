import { promises as fs } from "node:fs";
import path from "node:path";
import type {
  AppDatabaseState,
  AuditLog,
  ExchangeRateRecord,
  ExpensePolicy,
  ExpenseSplit,
  PolicyViolation,
  Receipt,
  TeamMember,
  WorkspaceSettings,
} from "@/lib/types";

function getDataDir(): string {
  return process.env.RECEIPTIQ_DATA_DIR?.trim() || path.join(process.cwd(), "data");
}
function getDbFile(): string {
  return path.join(getDataDir(), "receiptiq-db.json");
}
function getUploadsDir(): string {
  return path.join(getDataDir(), "uploads");
}

function defaultDbState(): AppDatabaseState {
  const now = new Date().toISOString();
  return {
    settings: {
      company_name: "ReceiptIQ Workspace",
      report_title_prefix: "Expense Intelligence Report",
      reporting_currency: "INR",
      user_name: "Suresh Nair",
      user_email: "finance@receiptiq.dev",
    },
    receipts: [],
    exchange_rates: [],
    policies: [
      {
        id: "00000000-0000-4000-8000-000000000101",
        name: "Meals & Dining Cap",
        description: "Maximum per-receipt meal expense limit before policy escalation.",
        policy_type: "category_limit",
        category: "Meals & Dining",
        max_amount: 1500,
        currency: "INR",
        is_active: true,
        created_at: now,
        updated_at: now,
      },
      {
        id: "00000000-0000-4000-8000-000000000102",
        name: "Accommodation Cap",
        description: "Maximum per-receipt hotel stay limit.",
        policy_type: "category_limit",
        category: "Accommodation",
        max_amount: 12000,
        currency: "INR",
        is_active: true,
        created_at: now,
        updated_at: now,
      },
      {
        id: "00000000-0000-4000-8000-000000000103",
        name: "Travel & Transport Cap",
        description: "Maximum single travel booking before manager approval.",
        policy_type: "category_limit",
        category: "Travel & Transport",
        max_amount: 25000,
        currency: "INR",
        is_active: true,
        created_at: now,
        updated_at: now,
      },
    ],
    policy_violations: [],
    team_members: [
      {
        id: "00000000-0000-4000-8000-000000000201",
        name: "Aarav Mehta",
        email: "aarav@receiptiq.dev",
        role: "Engineering Lead",
        department: "Product",
        avatar_color: "#2563EB",
        created_at: now,
      },
      {
        id: "00000000-0000-4000-8000-000000000202",
        name: "Maya Lin",
        email: "maya@receiptiq.dev",
        role: "Operations",
        department: "Finance",
        avatar_color: "#0EA5E9",
        created_at: now,
      },
      {
        id: "00000000-0000-4000-8000-000000000203",
        name: "Elena Rostova",
        email: "elena@receiptiq.dev",
        role: "Design Lead",
        department: "Design",
        avatar_color: "#10B981",
        created_at: now,
      },
    ],
    expense_splits: [],
    audit_logs: [],
  };
}

// Simple in-process async mutex to serialize mutations safely across parallel batch uploads
let writeChain: Promise<unknown> = Promise.resolve();

async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeChain.then(fn, fn);
  writeChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function ensureDirs() {
  await fs.mkdir(getDataDir(), { recursive: true });
  await fs.mkdir(getUploadsDir(), { recursive: true });
}

async function readStateRaw(): Promise<AppDatabaseState> {
  await ensureDirs();
  try {
    const raw = await fs.readFile(getDbFile(), "utf8");
    const parsed = JSON.parse(raw) as Partial<AppDatabaseState>;
    const defaults = defaultDbState();
    return {
      settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
      receipts: parsed.receipts ?? [],
      exchange_rates: parsed.exchange_rates ?? [],
      policies: parsed.policies ?? defaults.policies,
      policy_violations: parsed.policy_violations ?? [],
      team_members: parsed.team_members ?? defaults.team_members,
      expense_splits: parsed.expense_splits ?? [],
      audit_logs: parsed.audit_logs ?? [],
    };
  } catch {
    const initial = defaultDbState();
    await writeStateRaw(initial);
    return initial;
  }
}

async function writeStateRaw(state: AppDatabaseState): Promise<void> {
  await ensureDirs();
  const dbFile = getDbFile();
  const tmpFile = `${dbFile}.tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), "utf8");
  await fs.rename(tmpFile, dbFile);
}

export const localStore = {
  async readState(): Promise<AppDatabaseState> {
    return withLock(() => readStateRaw());
  },

  async mutateState<T>(
    mutator: (state: AppDatabaseState) => Promise<T> | T
  ): Promise<T> {
    return withLock(async () => {
      const state = await readStateRaw();
      const result = await mutator(state);
      await writeStateRaw(state);
      return result;
    });
  },

  async saveUploadedFile(
    receiptId: string,
    fileName: string,
    buffer: Buffer
  ): Promise<string> {
    await ensureDirs();
    const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
    const relativeName = `${receiptId}-${safe}`;
    const fullPath = path.join(getUploadsDir(), relativeName);
    await fs.writeFile(fullPath, buffer);
    return `local:${relativeName}`;
  },

  async readUploadedFile(filePath: string): Promise<Buffer | null> {
    if (filePath.startsWith("local:")) {
      const rel = filePath.slice("local:".length);
      const safeRel = path.basename(rel);
      const fullPath = path.join(getUploadsDir(), safeRel);
      try {
        return await fs.readFile(fullPath);
      } catch {
        return null;
      }
    }
    if (filePath.startsWith("public:")) {
      const rel = filePath.slice("public:".length).replace(/^\/+/, "");
      const fullPath = path.join(process.cwd(), "public", rel);
      const resolved = path.resolve(fullPath);
      const publicRoot = path.resolve(path.join(process.cwd(), "public"));
      if (!resolved.startsWith(publicRoot)) return null;
      try {
        return await fs.readFile(resolved);
      } catch {
        return null;
      }
    }
    return null;
  },

  async deleteUploadedFile(filePath: string): Promise<void> {
    if (!filePath.startsWith("local:")) return;
    const safeRel = path.basename(filePath.slice("local:".length));
    const fullPath = path.join(getUploadsDir(), safeRel);
    try {
      await fs.unlink(fullPath);
    } catch {
      // ignore missing file
    }
  },
};

export type {
  AuditLog,
  ExchangeRateRecord,
  ExpensePolicy,
  ExpenseSplit,
  PolicyViolation,
  Receipt,
  TeamMember,
  WorkspaceSettings,
};
