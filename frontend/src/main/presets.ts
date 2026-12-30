import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import type { LegacySpeechSettings, SpeechSettingsDraft } from "../shared/types";

const presetsDir = join(app.getPath("userData"), "presets");
const activeFile = join(app.getPath("userData"), "active.json");

const DEFAULT_SPEECH_SETTINGS: SpeechSettingsDraft = {
  speakingRate: 1.25,
  chatDuringDialogue: "finish-current",
  voiceOverrides: {},
  lexicon: [],
};

/** Read only the selected legacy preset for one-time account import. Never creates or edits files. */
export function readSelectedLegacySpeechSettings(): LegacySpeechSettings {
  try {
    if (!existsSync(activeFile)) {
      return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
    }
    const active: unknown = JSON.parse(readFileSync(activeFile, "utf-8"));
    if (
      typeof active !== "object" ||
      active === null ||
      !("activePresetId" in active) ||
      typeof active.activePresetId !== "string"
    ) {
      return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
    }
    return readLegacyPreset(active.activePresetId);
  } catch {
    return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
  }
}

function readLegacyPreset(activePresetId: string): LegacySpeechSettings {
  try {
    if (
      activePresetId.includes("/") ||
      activePresetId.includes("\\") ||
      activePresetId.includes("..")
    ) {
      return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
    }
    const path = join(presetsDir, `${activePresetId}.json`);
    if (!existsSync(path)) {
      return {
        kind: activePresetId === "default" ? "default" : "unavailable",
        settings: DEFAULT_SPEECH_SETTINGS,
      };
    }
    const preset: unknown = JSON.parse(readFileSync(path, "utf-8"));
    if (
      typeof preset !== "object" ||
      preset === null ||
      !("speakingRate" in preset) ||
      typeof preset.speakingRate !== "number" ||
      !Number.isFinite(preset.speakingRate) ||
      !("voiceOverrides" in preset) ||
      typeof preset.voiceOverrides !== "object" ||
      preset.voiceOverrides === null ||
      Array.isArray(preset.voiceOverrides)
    ) {
      return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
    }

    const voiceEntries: Array<[string, string]> = [];
    for (const [key, value] of Object.entries(preset.voiceOverrides)) {
      if (typeof value !== "string")
        return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
      voiceEntries.push([key, value]);
    }
    const voiceOverrides = Object.fromEntries(voiceEntries);
    const hasLexicon = "lexicon" in preset;
    if (
      hasLexicon &&
      (typeof preset.lexicon !== "object" ||
        preset.lexicon === null ||
        Array.isArray(preset.lexicon))
    ) {
      return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
    }
    const legacyLexicon: unknown = hasLexicon ? preset.lexicon : {};
    if (Array.isArray(legacyLexicon)) {
      return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
    }
    const lexicon: SpeechSettingsDraft["lexicon"] = [];
    for (const [term, pronunciation] of Object.entries(legacyLexicon as Record<string, unknown>)) {
      if (typeof pronunciation !== "string") {
        return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
      }
      lexicon.push({ term, pronunciation });
    }
    const settings = {
      speakingRate: preset.speakingRate,
      chatDuringDialogue: "finish-current" as const,
      voiceOverrides,
      lexicon,
    };
    if (
      settings.speakingRate === DEFAULT_SPEECH_SETTINGS.speakingRate &&
      Object.keys(voiceOverrides).length === 0 &&
      lexicon.length === 0
    ) {
      return { kind: "default", settings: DEFAULT_SPEECH_SETTINGS };
    }
    return { kind: "custom", settings };
  } catch {
    return { kind: "unavailable", settings: DEFAULT_SPEECH_SETTINGS };
  }
}
