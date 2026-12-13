export interface IntegrationStatus {
  aiConfigured: boolean;
  aiProvider: "Groq";
  aiModel: string;
  copilotModel: string;
  supabaseConfigured: boolean;
  persistenceMode: "supabase" | "local-file";
  storageBucket: string;
}

export function getIntegrationStatus(): IntegrationStatus {
  const aiConfigured = Boolean(process.env.GROQ_API_KEY?.trim());
  const aiModel =
    process.env.GROQ_MODEL?.trim() || "meta-llama/llama-4-scout-17b-16e-instruct";
  const copilotModel =
    process.env.GROQ_COPILOT_MODEL?.trim() || "llama-3.3-70b-versatile";
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const supabaseConfigured = Boolean(supabaseUrl && supabaseKey);

  return {
    aiConfigured,
    aiProvider: "Groq",
    aiModel,
    copilotModel,
    supabaseConfigured,
    persistenceMode: supabaseConfigured ? "supabase" : "local-file",
    storageBucket: process.env.SUPABASE_STORAGE_BUCKET?.trim() || "receipt-files",
  };
}
