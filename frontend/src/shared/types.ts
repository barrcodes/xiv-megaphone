export interface LogLine {
  level: "log" | "warn" | "error";
  message: string;
  timestamp: string;
}

export type ConnectionStatus = "disconnected" | "connecting" | "connected";

export interface SpeechSettingsDocument {
  revision: number | null;
  speakingRate: number;
  voiceOverrides: Record<string, string>;
  lexicon: Array<{ term: string; pronunciation: string }>;
}

export type SpeechSettingsDraft = Omit<SpeechSettingsDocument, "revision">;

export interface LegacySpeechSettings {
  kind: "custom" | "default" | "unavailable";
  settings: SpeechSettingsDraft;
}
