import { getIntegrationStatus } from "@/lib/db/config";
import { localStore } from "@/lib/db/local-store";
import { supabaseStore } from "@/lib/db/supabase-store";
import type { AppDatabaseState } from "@/lib/types";

export const db = {
  async readState(): Promise<AppDatabaseState> {
    const status = getIntegrationStatus();
    if (status.supabaseConfigured) {
      return supabaseStore.readState();
    }
    return localStore.readState();
  },

  async mutateState<T>(
    mutator: (state: AppDatabaseState) => Promise<T> | T
  ): Promise<T> {
    const status = getIntegrationStatus();
    if (status.supabaseConfigured) {
      const prev = await supabaseStore.readState();
      const cloned: AppDatabaseState = structuredClone(prev);
      const result = await mutator(cloned);
      await supabaseStore.syncState(cloned, prev);
      return result;
    }
    return localStore.mutateState(mutator);
  },

  async saveUploadedFile(
    receiptId: string,
    fileName: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<string> {
    const status = getIntegrationStatus();
    if (status.supabaseConfigured) {
      return supabaseStore.saveUploadedFile(receiptId, fileName, buffer, mimeType);
    }
    return localStore.saveUploadedFile(receiptId, fileName, buffer);
  },

  async readUploadedFile(filePath: string): Promise<Buffer | null> {
    const status = getIntegrationStatus();
    if (status.supabaseConfigured) {
      return supabaseStore.readUploadedFile(filePath);
    }
    return localStore.readUploadedFile(filePath);
  },

  async deleteUploadedFile(filePath: string): Promise<void> {
    const status = getIntegrationStatus();
    if (status.supabaseConfigured) {
      await supabaseStore.deleteUploadedFile(filePath);
      return;
    }
    await localStore.deleteUploadedFile(filePath);
  },
};
