import { describe, expect, it, vi } from "vitest";
import {
  areSpeechSettingsDraftsEqual,
  createSerializedLatestSaveQueue,
  isStaleSpeechSettingsSave,
  shouldAdoptSpeechSettingsRefresh,
  speechSettingsDraftFromForm,
  speechSettingsDraftSignature,
  speechSettingsRevisionForSave,
} from "../speech-settings-form";

describe("speech settings form validation", () => {
  const base = {
    speakingRate: 1.25,
    chatDuringDialogue: "finish-current" as const,
    voiceOverrides: [{ key: "Ysayle", voice: "Sparda" }],
    lexicon: [{ term: "Ishgard", pronunciation: "Ish-gard" }],
  };

  it("accepts catalog voices and preserves their canonical names", () => {
    expect(speechSettingsDraftFromForm(base, ["Sparda", "Victoria"])).toEqual({
      error: null,
      draft: {
        speakingRate: 1.25,
        chatDuringDialogue: "finish-current",
        voiceOverrides: { Ysayle: "Sparda" },
        lexicon: [{ term: "Ishgard", pronunciation: "Ish-gard" }],
      },
    });
  });

  it("rejects values outside the friendly voice catalog", () => {
    expect(
      speechSettingsDraftFromForm(
        { ...base, voiceOverrides: [{ key: "Ysayle", voice: "legacy-alias" }] },
        ["Sparda", "Victoria"],
      ),
    ).toEqual({ draft: null, error: "unknownVoice" });
  });

  it("treats voice override targets as case-insensitive", () => {
    expect(
      speechSettingsDraftFromForm({
        ...base,
        voiceOverrides: [
          { key: "Alphinaud", voice: "Sparda" },
          { key: "alphinaud", voice: "Victoria" },
        ],
      }),
    ).toEqual({ draft: null, error: "duplicateVoiceKey" });
  });

  it("treats lexicon uniqueness as exact and case-sensitive", () => {
    const distinctCase = {
      ...base,
      lexicon: [
        { term: "Ishgard", pronunciation: "Ish-gard" },
        { term: "ishgard", pronunciation: "ish-gard" },
      ],
    };
    expect(speechSettingsDraftFromForm(distinctCase).error).toBeNull();
    expect(
      speechSettingsDraftFromForm({
        ...base,
        lexicon: [
          { term: "Ishgard", pronunciation: "Ish-gard" },
          { term: "Ishgard", pronunciation: "ish-gard" },
        ],
      }),
    ).toEqual({ draft: null, error: "duplicateTerm" });
  });
});

describe("speech settings refresh handling", () => {
  const baseline = {
    revision: 3,
    speakingRate: 1.25,
    chatDuringDialogue: "finish-current" as const,
    voiceOverrides: { Ysayle: "Sparda" },
    lexicon: [{ term: "Ishgard", pronunciation: "Ish-gard" }],
  };

  it("adopts initial and refreshed values when the editor is pristine", () => {
    expect(shouldAdoptSpeechSettingsRefresh(null, null)).toBe(true);
    expect(
      shouldAdoptSpeechSettingsRefresh(
        {
          speakingRate: 1.25,
          chatDuringDialogue: "finish-current" as const,
          voiceOverrides: { Ysayle: "Sparda" },
          lexicon: [{ term: "Ishgard", pronunciation: "Ish-gard" }],
        },
        baseline,
        { ...baseline, revision: 4 },
      ),
    ).toBe(true);
  });

  it("does not reset on unchanged revisions and keeps dirty drafts on new revisions", () => {
    const pristineDraft = {
      speakingRate: 1.25,
      chatDuringDialogue: "finish-current" as const,
      voiceOverrides: { Ysayle: "Sparda" },
      lexicon: [{ term: "Ishgard", pronunciation: "Ish-gard" }],
    };
    expect(shouldAdoptSpeechSettingsRefresh(pristineDraft, baseline, baseline)).toBe(false);
    expect(
      shouldAdoptSpeechSettingsRefresh(
        {
          speakingRate: 1.5,
          chatDuringDialogue: "finish-current" as const,
          voiceOverrides: { Ysayle: "Sparda" },
          lexicon: [{ term: "Ishgard", pronunciation: "Ish-gard" }],
        },
        baseline,
        { ...baseline, revision: 4 },
      ),
    ).toBe(false);
  });

  it("ignores save responses that lose a race with a newer refresh", () => {
    expect(isStaleSpeechSettingsSave(4, 5)).toBe(true);
    expect(isStaleSpeechSettingsSave(5, 5)).toBe(false);
    expect(isStaleSpeechSettingsSave(null, null)).toBe(false);
  });

  it("keeps the original CAS revision until a reviewed conflict retry", () => {
    const latest = { ...baseline, revision: 4 };
    expect(speechSettingsRevisionForSave(baseline, latest, false)).toBe(3);
    expect(speechSettingsRevisionForSave(baseline, latest, true)).toBe(4);
  });

  it("treats lexicon and voice order from the server as semantically unchanged", () => {
    const localDraft = {
      speakingRate: 1.5,
      chatDuringDialogue: "finish-current" as const,
      voiceOverrides: { Ysayle: "Sparda", Alphinaud: "Victoria" },
      lexicon: [
        { term: "Zadnor", pronunciation: "Zad-nor" },
        { term: "Ishgard", pronunciation: "Ish-gard" },
      ],
    };
    const serverDocument = {
      revision: 4,
      speakingRate: 1.5,
      chatDuringDialogue: "finish-current" as const,
      voiceOverrides: { Alphinaud: "Victoria", Ysayle: "Sparda" },
      lexicon: [
        { term: "Ishgard", pronunciation: "Ish-gard" },
        { term: "Zadnor", pronunciation: "Zad-nor" },
      ],
    };

    expect(areSpeechSettingsDraftsEqual(localDraft, serverDocument)).toBe(true);
    expect(speechSettingsDraftSignature(localDraft)).toBe(
      speechSettingsDraftSignature(serverDocument),
    );
    const earlierRevision = { ...serverDocument, revision: 3 };
    expect(shouldAdoptSpeechSettingsRefresh(localDraft, earlierRevision, serverDocument)).toBe(
      true,
    );
    expect(shouldAdoptSpeechSettingsRefresh(localDraft, serverDocument)).toBe(true);
  });

  it("treats a chat-during-dialogue change as a distinct revisioned draft", () => {
    const localDraft = {
      speakingRate: baseline.speakingRate,
      chatDuringDialogue: "interrupt" as const,
      voiceOverrides: baseline.voiceOverrides,
      lexicon: baseline.lexicon,
    };
    expect(areSpeechSettingsDraftsEqual(localDraft, baseline)).toBe(false);
    expect(
      shouldAdoptSpeechSettingsRefresh(localDraft, baseline, { ...baseline, revision: 4 }),
    ).toBe(false);
  });
});

describe("serialized speech settings autosaves", () => {
  it("keeps one write in flight and sends only the latest later draft after it succeeds", async () => {
    const queue = createSerializedLatestSaveQueue<number>(String);
    let finishFirst!: (succeeded: boolean) => void;
    const writes: number[] = [];
    const write = vi.fn((value: number) => {
      writes.push(value);
      if (value === 1) return new Promise<boolean>((resolve) => (finishFirst = resolve));
      return Promise.resolve(true);
    });

    queue.enqueue(1, write);
    queue.enqueue(1, write);
    queue.enqueue(2, write);
    queue.enqueue(3, write);
    expect(writes).toEqual([1]);
    finishFirst(true);
    await vi.waitFor(() => expect(writes).toEqual([1, 3]));
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("does not continue queued autosaves after a conflict or failed write", async () => {
    const queue = createSerializedLatestSaveQueue<number>(String);
    let finishFirst!: (succeeded: boolean) => void;
    const writes: number[] = [];
    const write = vi.fn((value: number) => {
      writes.push(value);
      if (value === 1) return new Promise<boolean>((resolve) => (finishFirst = resolve));
      return Promise.resolve(true);
    });

    queue.enqueue(1, write);
    queue.enqueue(2, write);
    finishFirst(false);
    await vi.waitFor(() => expect(writes).toEqual([1]));
    expect(write).toHaveBeenCalledOnce();
  });

  it("drops a queued later edit if the draft reverts to the in-flight value", async () => {
    const queue = createSerializedLatestSaveQueue<number>(String);
    let finishFirst!: (succeeded: boolean) => void;
    const writes: number[] = [];
    const write = vi.fn((value: number) => {
      writes.push(value);
      if (value === 1) return new Promise<boolean>((resolve) => (finishFirst = resolve));
      return Promise.resolve(true);
    });

    queue.enqueue(1, write);
    queue.enqueue(2, write);
    queue.enqueue(1, write);
    finishFirst(true);
    await vi.waitFor(() => expect(writes).toEqual([1]));
    expect(write).toHaveBeenCalledOnce();
  });

  it("cancels queued drafts at an account boundary", async () => {
    const queue = createSerializedLatestSaveQueue<string>((value) => value);
    let finishFirst!: (succeeded: boolean) => void;
    const write = vi.fn((value: string) => {
      if (value === "account-a") {
        return new Promise<boolean>((resolve) => (finishFirst = resolve));
      }
      return Promise.resolve(true);
    });

    queue.enqueue("account-a", write);
    queue.enqueue("account-b", write);
    queue.cancel();
    finishFirst(true);
    await Promise.resolve();
    expect(write).toHaveBeenCalledOnce();
  });

  it("drops queued drafts that are no longer the current valid draft", async () => {
    const queue = createSerializedLatestSaveQueue<number>(String);
    let finishFirst!: (succeeded: boolean) => void;
    let latestDraft = 1;
    const writes: number[] = [];
    const write = vi.fn((value: number) => {
      writes.push(value);
      if (value === 1) return new Promise<boolean>((resolve) => (finishFirst = resolve));
      return Promise.resolve(true);
    });
    const isCurrent = (value: number) => value === latestDraft;

    queue.enqueue(1, write, isCurrent);
    latestDraft = 2;
    queue.enqueue(2, write, isCurrent);
    latestDraft = 3;
    finishFirst(true);
    await vi.waitFor(() => expect(writes).toEqual([1]));
    expect(write).toHaveBeenCalledOnce();
  });
});
