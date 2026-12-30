import { describe, expect, it } from "vitest";
import { useStore } from "./store";

describe("speech settings store revision ordering", () => {
  const saved = {
    revision: 7,
    speakingRate: 1.4,
    chatDuringDialogue: "finish-current" as const,
    voiceOverrides: {},
    lexicon: [],
  };

  it("does not let a delayed no-row response replace an already saved document", () => {
    useStore.getState().beginSpeechSettingsLoad("settings-test-account");
    useStore.getState().setSpeechSettings("settings-test-account", saved);
    useStore.getState().setSpeechSettings("settings-test-account", {
      ...saved,
      revision: null,
      speakingRate: 1.25,
      chatDuringDialogue: "finish-current" as const,
    });
    expect(useStore.getState().speechSettings).toEqual(saved);
    useStore.getState().clearSpeechSettings();
  });
});
