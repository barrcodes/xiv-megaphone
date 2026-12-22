import { create } from "zustand";
import { DEFAULT_PORT } from "../shared/defaults";
import type { ConnectionStatus, LogLine, SpeechSettingsDocument } from "../shared/types";

interface AppStore {
  speechSettings: SpeechSettingsDocument | null;
  speechSettingsAccountId: string | null;
  speechSettingsLoadedAccountId: string | null;
  speechSettingsLoadErrorAccountId: string | null;
  connectionStatus: ConnectionStatus;
  port: number;
  startOnStartup: boolean;
  logs: LogLine[];
  volume: number;
  muted: boolean;
  setSpeechSettings: (accountId: string, settings: SpeechSettingsDocument) => void;
  beginSpeechSettingsLoad: (accountId: string) => void;
  markSpeechSettingsLoaded: (accountId: string) => void;
  setSpeechSettingsLoadError: (accountId: string | null) => void;
  clearSpeechSettings: () => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  setPort: (port: number) => void;
  setStartOnStartup: (enabled: boolean) => void;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  appendLog: (line: LogLine) => void;
}

export const useStore = create<AppStore>((set) => ({
  speechSettings: null,
  speechSettingsAccountId: null,
  speechSettingsLoadedAccountId: null,
  speechSettingsLoadErrorAccountId: null,
  connectionStatus: "disconnected",
  port: DEFAULT_PORT,
  startOnStartup: false,
  logs: [],
  volume: 1.0,
  muted: false,
  setSpeechSettings: (accountId, speechSettings) =>
    set((state) => {
      if (state.speechSettingsAccountId !== accountId) return state;
      const currentRevision = state.speechSettings?.revision;
      if (
        currentRevision !== undefined &&
        currentRevision !== null &&
        (speechSettings.revision === null || speechSettings.revision < currentRevision)
      ) {
        return state;
      }
      return { speechSettings: { ...speechSettings }, speechSettingsAccountId: accountId };
    }),
  beginSpeechSettingsLoad: (accountId) =>
    set((state) =>
      state.speechSettingsAccountId === accountId
        ? state
        : {
            speechSettings: null,
            speechSettingsAccountId: accountId,
            speechSettingsLoadedAccountId: null,
            speechSettingsLoadErrorAccountId: null,
          },
    ),
  markSpeechSettingsLoaded: (accountId) =>
    set((state) =>
      state.speechSettingsAccountId === accountId
        ? { speechSettingsLoadedAccountId: accountId }
        : state,
    ),
  setSpeechSettingsLoadError: (accountId) =>
    set((state) => ({
      speechSettingsLoadErrorAccountId:
        accountId !== null && state.speechSettingsAccountId === accountId ? accountId : null,
    })),
  clearSpeechSettings: () =>
    set({
      speechSettings: null,
      speechSettingsAccountId: null,
      speechSettingsLoadedAccountId: null,
      speechSettingsLoadErrorAccountId: null,
    }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  setPort: (port) => set({ port }),
  setStartOnStartup: (startOnStartup) => set({ startOnStartup }),
  setVolume: (volume) => set({ volume }),
  setMuted: (muted) => set({ muted }),
  appendLog: (line) => set((state) => ({ logs: [...state.logs, line] })),
}));
