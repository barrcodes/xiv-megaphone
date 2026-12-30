import type { SpeechSettingsDocument, SpeechSettingsDraft } from "../shared/types";

export interface SpeechSettingsFormValues {
  speakingRate: number;
  chatDuringDialogue: SpeechSettingsDraft["chatDuringDialogue"];
  voiceOverrides: Array<{ key: string; voice: string }>;
  lexicon: Array<{ term: string; pronunciation: string }>;
}

export type SpeechSettingsValidationError =
  | "rate"
  | "voiceKey"
  | "duplicateVoiceKey"
  | "voice"
  | "unknownVoice"
  | "term"
  | "pronunciation"
  | "duplicateTerm";

export function speechSettingsDraftSignature(draft: SpeechSettingsDraft | null): string | null {
  if (draft === null) return null;
  const voiceOverrides = Object.entries(draft.voiceOverrides).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  const lexicon = [...draft.lexicon]
    .sort((left, right) => (left.term < right.term ? -1 : left.term > right.term ? 1 : 0))
    .map(({ term, pronunciation }) => [term, pronunciation]);
  return JSON.stringify([draft.speakingRate, draft.chatDuringDialogue, voiceOverrides, lexicon]);
}

export function areSpeechSettingsDraftsEqual(
  left: SpeechSettingsDraft | null,
  right: SpeechSettingsDraft | null,
): boolean {
  return speechSettingsDraftSignature(left) === speechSettingsDraftSignature(right);
}

export function shouldAdoptSpeechSettingsRefresh(
  draft: SpeechSettingsDraft | null,
  previousBaseline: SpeechSettingsDocument | null,
  incoming?: SpeechSettingsDocument,
): boolean {
  if (previousBaseline === null) return true;
  if (incoming !== undefined && incoming.revision === previousBaseline.revision) return false;
  if (!draft) return false;
  return areSpeechSettingsDraftsEqual(draft, previousBaseline);
}

export function isStaleSpeechSettingsSave(
  savedRevision: number | null,
  currentRevision: number | null | undefined,
): boolean {
  return (
    savedRevision !== null &&
    currentRevision !== null &&
    currentRevision !== undefined &&
    savedRevision < currentRevision
  );
}

export function speechSettingsRevisionForSave(
  baseline: SpeechSettingsDocument | null,
  conflict: SpeechSettingsDocument | null,
  reviewedRetry: boolean,
): number | null {
  return reviewedRetry && conflict ? conflict.revision : (baseline?.revision ?? null);
}

export function createSerializedLatestSaveQueue<T>(signature: (value: T) => string) {
  let activeSignature: string | null = null;
  let queued: {
    value: T;
    write: (value: T) => Promise<boolean>;
    isCurrent: (value: T) => boolean;
  } | null = null;
  let generation = 0;

  const run = async (
    first: T,
    write: (value: T) => Promise<boolean>,
    isCurrent: (value: T) => boolean,
    runGeneration: number,
  ) => {
    let current: {
      value: T;
      write: (value: T) => Promise<boolean>;
      isCurrent: (value: T) => boolean;
    } | null = { value: first, write, isCurrent };
    try {
      while (current && runGeneration === generation) {
        if (!current.isCurrent(current.value)) {
          current = queued;
          queued = null;
          continue;
        }
        activeSignature = signature(current.value);
        let succeeded = false;
        try {
          succeeded = await current.write(current.value);
        } catch {
          queued = null;
          break;
        } finally {
          if (runGeneration === generation) activeSignature = null;
        }
        if (!succeeded) {
          queued = null;
          break;
        }
        current = queued;
        queued = null;
      }
    } finally {
      if (runGeneration === generation) activeSignature = null;
    }
  };

  return {
    enqueue(
      value: T,
      write: (value: T) => Promise<boolean>,
      isCurrent: (value: T) => boolean = () => true,
    ) {
      const valueSignature = signature(value);
      if (activeSignature !== null) {
        if (activeSignature === valueSignature) {
          queued = null;
          return;
        }
        if (queued && signature(queued.value) === valueSignature) return;
        queued = { value, write, isCurrent };
        return;
      }
      void run(value, write, isCurrent, generation);
    },
    cancel() {
      generation += 1;
      activeSignature = null;
      queued = null;
    },
  };
}

export function speechSettingsDraftFromForm(
  values: SpeechSettingsFormValues,
  availableVoices?: string[],
):
  | { draft: SpeechSettingsDraft; error: null }
  | { draft: null; error: SpeechSettingsValidationError } {
  if (
    !Number.isFinite(values.speakingRate) ||
    values.speakingRate < 0.5 ||
    values.speakingRate > 2
  ) {
    return { draft: null, error: "rate" };
  }

  const seenVoiceKeys = new Set<string>();
  for (const row of values.voiceOverrides) {
    if (!row.key.trim()) return { draft: null, error: "voiceKey" };
    const normalizedKey = row.key.trim().toLowerCase();
    if (seenVoiceKeys.has(normalizedKey)) return { draft: null, error: "duplicateVoiceKey" };
    seenVoiceKeys.add(normalizedKey);
    if (!row.voice.trim()) return { draft: null, error: "voice" };
    if (availableVoices && !availableVoices.includes(row.voice)) {
      return { draft: null, error: "unknownVoice" };
    }
  }
  const seenTerms = new Set<string>();
  for (const row of values.lexicon) {
    if (!row.term.trim()) return { draft: null, error: "term" };
    if (!row.pronunciation.trim()) return { draft: null, error: "pronunciation" };
    if (seenTerms.has(row.term)) return { draft: null, error: "duplicateTerm" };
    seenTerms.add(row.term);
  }

  return {
    draft: {
      speakingRate: values.speakingRate,
      chatDuringDialogue: values.chatDuringDialogue,
      voiceOverrides: Object.fromEntries(values.voiceOverrides.map((row) => [row.key, row.voice])),
      lexicon: values.lexicon.map(({ term, pronunciation }) => ({ term, pronunciation })),
    },
    error: null,
  };
}
