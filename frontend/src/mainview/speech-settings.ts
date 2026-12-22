import type { SpeechSettingsDocument } from "../shared/types";
import { getSpeechSettings, patchSpeechSettings, SpeechSettingsConflictError } from "./api";
import { readLegacySpeechSettings } from "./lib/ipc";

/**
 * Loads the server document and performs a silent, create-only import when no row exists.
 * Callers must supply an account-generation guard before publishing the result.
 */
export async function refreshSpeechSettings(
  accountId: string,
  isCurrent: () => boolean = () => true,
): Promise<SpeechSettingsDocument> {
  const serverSettings = await getSpeechSettings(accountId);
  if (!isCurrent()) return serverSettings;
  if (serverSettings.revision !== null) return serverSettings;

  const legacy = await readLegacySpeechSettings();
  if (!isCurrent()) return serverSettings;
  if (legacy.kind !== "custom") return serverSettings;

  try {
    return await patchSpeechSettings(legacy.settings, null, accountId, true);
  } catch (error) {
    if (error instanceof SpeechSettingsConflictError) {
      // Another client created the row during migration. Its document is authoritative.
      return await getSpeechSettings(accountId);
    }
    // Keep the fetched account defaults usable. The next focus/load retries migration.
    return serverSettings;
  }
}
