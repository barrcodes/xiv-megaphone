import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  legacy: vi.fn(),
}));

vi.mock("./api", () => ({
  getSpeechSettings: mocks.get,
  patchSpeechSettings: mocks.patch,
  SpeechSettingsConflictError: class SpeechSettingsConflictError extends Error {},
}));
vi.mock("./lib/ipc", () => ({ readLegacySpeechSettings: mocks.legacy }));

import { refreshSpeechSettings } from "./speech-settings";

const missingRow = {
  revision: null,
  speakingRate: 1.25,
  chatDuringDialogue: "finish-current" as const,
  voiceOverrides: {},
  lexicon: [],
};
const savedRow = { ...missingRow, revision: 4 };
const legacyCustom = {
  kind: "custom" as const,
  settings: {
    speakingRate: 1.5,
    chatDuringDialogue: "finish-current" as const,
    voiceOverrides: { Ysayle: "Voice" },
    lexicon: [{ term: "Ishgard", pronunciation: "Ish-gard" }],
  },
};

describe("refreshSpeechSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.get.mockResolvedValue(missingRow);
    mocks.legacy.mockResolvedValue({ kind: "default", settings: missingRow });
  });

  it("treats a saved defaults row as authoritative and does not read legacy settings", async () => {
    mocks.get.mockResolvedValue(savedRow);
    await expect(refreshSpeechSettings("user-1")).resolves.toEqual(savedRow);
    expect(mocks.legacy).not.toHaveBeenCalled();
    expect(mocks.patch).not.toHaveBeenCalled();
  });

  it("leaves missing/Default legacy data at defaults without creating a row", async () => {
    await expect(refreshSpeechSettings("user-1")).resolves.toEqual(missingRow);
    expect(mocks.legacy).toHaveBeenCalledOnce();
    expect(mocks.patch).not.toHaveBeenCalled();
  });

  it("silently imports custom selected settings with create-only revision null", async () => {
    mocks.legacy.mockResolvedValue(legacyCustom);
    mocks.patch.mockResolvedValue(savedRow);
    await expect(refreshSpeechSettings("user-1")).resolves.toEqual(savedRow);
    expect(mocks.patch).toHaveBeenCalledWith(legacyCustom.settings, null, "user-1", true);
  });

  it("refetches the winning row after a create conflict", async () => {
    const conflict = new (await import("./api")).SpeechSettingsConflictError();
    mocks.legacy.mockResolvedValue(legacyCustom);
    mocks.patch.mockRejectedValue(conflict);
    mocks.get.mockResolvedValueOnce(missingRow).mockResolvedValueOnce(savedRow);
    await expect(refreshSpeechSettings("user-1")).resolves.toEqual(savedRow);
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("does not return stale no-row defaults when a migration conflict refetch fails", async () => {
    const conflict = new (await import("./api")).SpeechSettingsConflictError();
    mocks.legacy.mockResolvedValue(legacyCustom);
    mocks.patch.mockRejectedValue(conflict);
    mocks.get.mockResolvedValueOnce(missingRow).mockRejectedValueOnce(new Error("offline"));
    await expect(refreshSpeechSettings("user-1")).rejects.toThrow("offline");
  });

  it("does not read legacy or patch if the initiating account became stale", async () => {
    const current = { value: true };
    mocks.get.mockImplementation(async () => {
      current.value = false;
      return missingRow;
    });
    await expect(refreshSpeechSettings("user-1", () => current.value)).resolves.toEqual(missingRow);
    expect(mocks.legacy).not.toHaveBeenCalled();
    expect(mocks.patch).not.toHaveBeenCalled();
  });

  it("allows a later refresh to retry after a migration upload failure", async () => {
    mocks.legacy.mockResolvedValue(legacyCustom);
    mocks.patch.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(savedRow);
    await expect(refreshSpeechSettings("user-1")).resolves.toEqual(missingRow);
    await expect(refreshSpeechSettings("user-1")).resolves.toEqual(savedRow);
    expect(mocks.legacy).toHaveBeenCalledTimes(2);
  });

  it("keeps legacy originals untouched and leaves account defaults usable after an invalid voice", async () => {
    mocks.legacy.mockResolvedValue(legacyCustom);
    mocks.patch.mockRejectedValue(new Error("422"));
    await expect(refreshSpeechSettings("user-1")).resolves.toEqual(missingRow);
    expect(mocks.patch).toHaveBeenCalledWith(legacyCustom.settings, null, "user-1", true);
  });
});
