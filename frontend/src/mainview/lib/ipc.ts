import type { ConnectionStatus, LegacySpeechSettings } from "shared/types";
import { useStore } from "../store";

const api = window.electronAPI;

export const authCallback = (
  cb: (
    data: { code: string } | { access_token: string; refresh_token: string; type?: string },
  ) => void,
) => api.authCallback(cb);
export const readLegacySpeechSettings = (): Promise<LegacySpeechSettings> =>
  api.readLegacySpeechSettings();
export const getConnectionState = (): Promise<{ status: ConnectionStatus }> =>
  api.getConnectionState();
export const reconnect = (): Promise<void> => api.reconnect();
export const disconnect = (): Promise<void> => api.disconnect();
export const getPort = (): Promise<{ port: number }> => api.getPort();
export const setPort = (port: number): Promise<void> => api.setPort(port);
export const getStartOnStartup = (): Promise<{ enabled: boolean }> => api.getStartOnStartup();
export const setStartOnStartup = (en: boolean): Promise<void> => api.setStartOnStartup(en);
export const getVolume = (): Promise<{ volume: number }> => api.getVolume();
export const setVolume = (vol: number): Promise<void> => api.setVolume(vol);
export const getVersion = (): Promise<string> => api.getVersion();
export const getApiKey = (): Promise<{ apiKey: string }> => api.getApiKey();
export const setApiKey = (key: string): Promise<void> => api.setApiKey(key);
export const getModel = (): Promise<{ model: string }> => api.getModel();
export const setModel = (model: string): Promise<void> => api.setModel(model);
export const getUseLocalBackend = (): Promise<{ enabled: boolean }> => api.getUseLocalBackend();
export const setUseLocalBackend = (en: boolean): Promise<void> => api.setUseLocalBackend(en);

api.onConnectionChanged((status) => useStore.getState().setConnectionStatus(status));
api.onLogLine((line) => useStore.getState().appendLog(line));
