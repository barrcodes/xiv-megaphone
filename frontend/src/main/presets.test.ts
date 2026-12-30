import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ userData: "" }));
vi.mock("electron", () => ({ app: { getPath: () => mocked.userData } }));

describe("readSelectedLegacySpeechSettings", () => {
  let userData: string;
  let readSelectedLegacySpeechSettings: typeof import("./presets").readSelectedLegacySpeechSettings;

  beforeEach(async () => {
    userData = mkdtempSync(join(tmpdir(), "xiv-speech-settings-"));
    mocked.userData = userData;
    vi.resetModules();
    ({ readSelectedLegacySpeechSettings } = await import("./presets"));
  });

  afterEach(() => rmSync(userData, { recursive: true, force: true }));

  it("does not migrate an on-disk default preset when active.json is absent", () => {
    mkdirSync(join(userData, "presets"));
    writeFileSync(
      join(userData, "presets", "default.json"),
      JSON.stringify({
        speakingRate: 1.6,
        voiceOverrides: { Ysayle: "Legacy voice" },
        lexicon: {},
      }),
    );
    expect(readSelectedLegacySpeechSettings()).toEqual({
      kind: "unavailable",
      settings: {
        speakingRate: 1.25,
        chatDuringDialogue: "finish-current",
        voiceOverrides: {},
        lexicon: [],
      },
    });
    expect(existsSync(join(userData, "active.json"))).toBe(false);
  });

  it("imports a customized default preset only when active.json explicitly selects it", () => {
    mkdirSync(join(userData, "presets"));
    writeFileSync(join(userData, "active.json"), JSON.stringify({ activePresetId: "default" }));
    writeFileSync(
      join(userData, "presets", "default.json"),
      JSON.stringify({
        speakingRate: 1.6,
        chatDuringDialogue: "finish-current",
        voiceOverrides: { Ysayle: "Legacy voice" },
        lexicon: {},
      }),
    );

    expect(readSelectedLegacySpeechSettings()).toEqual({
      kind: "custom",
      settings: {
        speakingRate: 1.6,
        chatDuringDialogue: "finish-current",
        voiceOverrides: { Ysayle: "Legacy voice" },
        lexicon: [],
      },
    });
  });

  it("reads only the selected preset and preserves voice keys and lexicon order", () => {
    mkdirSync(join(userData, "presets"));
    writeFileSync(join(userData, "active.json"), JSON.stringify({ activePresetId: "chosen" }));
    writeFileSync(
      join(userData, "presets", "chosen.json"),
      JSON.stringify({
        speakingRate: 1.4,
        chatDuringDialogue: "finish-current",
        voiceOverrides: { Alisaie: "Voice A", Urianger: "Voice B" },
        lexicon: { first: "one", second: "two" },
      }),
    );
    writeFileSync(
      join(userData, "presets", "ignored.json"),
      JSON.stringify({ speakingRate: 1.9, voiceOverrides: { Ignored: "Voice" } }),
    );

    expect(readSelectedLegacySpeechSettings()).toEqual({
      kind: "custom",
      settings: {
        speakingRate: 1.4,
        chatDuringDialogue: "finish-current",
        voiceOverrides: { Alisaie: "Voice A", Urianger: "Voice B" },
        lexicon: [
          { term: "first", pronunciation: "one" },
          { term: "second", pronunciation: "two" },
        ],
      },
    });
    expect(readFileSync(join(userData, "active.json"), "utf-8")).toContain("chosen");
  });

  it("treats active Default as defaults and malformed or missing selected data as safe fallback", () => {
    writeFileSync(join(userData, "active.json"), JSON.stringify({ activePresetId: "default" }));
    expect(readSelectedLegacySpeechSettings().kind).toBe("default");
    writeFileSync(join(userData, "active.json"), JSON.stringify({ activePresetId: "missing" }));
    expect(readSelectedLegacySpeechSettings().kind).toBe("unavailable");
    writeFileSync(join(userData, "active.json"), "{");
    expect(readSelectedLegacySpeechSettings().kind).toBe("unavailable");
  });
});
