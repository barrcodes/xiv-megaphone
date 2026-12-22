import { contextBridge, type IpcRendererEvent, ipcRenderer } from "electron";
import type { SupportedLanguage } from "../shared/i18n/types";
import type { CancelScopePayload, DialogueEvent, PlaybackRequest } from "../shared/playback";
import type { ConnectionStatus, LegacySpeechSettings, LogLine } from "../shared/types";

contextBridge.exposeInMainWorld("electronAPI", {
  authCallback: (
    cb: (
      data: { code: string } | { access_token: string; refresh_token: string; type?: string },
    ) => void,
  ) => {
    const handler = (_: IpcRendererEvent, data: Parameters<typeof cb>[0]) => cb(data);
    ipcRenderer.on("authCallback", handler);
    return () => ipcRenderer.removeListener("authCallback", handler);
  },
  readLegacySpeechSettings: (): Promise<LegacySpeechSettings> =>
    ipcRenderer.invoke("speechSettings:readLegacy"),
  getConnectionState: () => ipcRenderer.invoke("getConnectionState"),
  reconnect: () => ipcRenderer.invoke("reconnect"),
  disconnect: () => ipcRenderer.invoke("disconnect"),
  getPort: () => ipcRenderer.invoke("getPort"),
  setPort: (port: number) => ipcRenderer.invoke("setPort", port),
  getStartOnStartup: () => ipcRenderer.invoke("getStartOnStartup"),
  setStartOnStartup: (enabled: boolean) => ipcRenderer.invoke("setStartOnStartup", enabled),
  getVolume: () => ipcRenderer.invoke("getVolume"),
  setVolume: (volume: number) => ipcRenderer.invoke("setVolume", volume),
  onConnectionChanged: (cb: (status: ConnectionStatus) => void) => {
    const handler = (_: IpcRendererEvent, d: ConnectionStatus) => cb(d);
    ipcRenderer.on("onConnectionChanged", handler);
    return () => ipcRenderer.removeListener("onConnectionChanged", handler);
  },
  onLogLine: (cb: (line: LogLine) => void) => {
    const handler = (_: IpcRendererEvent, d: LogLine) => cb(d);
    ipcRenderer.on("onLogLine", handler);
    return () => ipcRenderer.removeListener("onLogLine", handler);
  },
  createStream: (cb: (payload: PlaybackRequest) => void) => {
    const handler = (_: IpcRendererEvent, d: PlaybackRequest) => cb(d);
    ipcRenderer.on("createStream", handler);
    return () => ipcRenderer.removeListener("createStream", handler);
  },
  cancelStream: (cb: (payload: CancelScopePayload) => void) => {
    const handler = (_: IpcRendererEvent, d: CancelScopePayload) => cb(d);
    ipcRenderer.on("cancelStream", handler);
    return () => ipcRenderer.removeListener("cancelStream", handler);
  },
  dialogueEvent: (cb: (event: DialogueEvent) => void) => {
    const handler = (_: IpcRendererEvent, d: DialogueEvent) => cb(d);
    ipcRenderer.on("dialogueEvent", handler);
    return () => ipcRenderer.removeListener("dialogueEvent", handler);
  },
  setAuthState: (authenticated: boolean) => ipcRenderer.invoke("setAuthState", authenticated),
  onCheckoutComplete: (cb: (data: { status: "success" | "cancel" }) => void) => {
    const handler = (_: IpcRendererEvent, d: { status: "success" | "cancel" }) => cb(d);
    ipcRenderer.on("checkoutComplete", handler);
    return () => ipcRenderer.removeListener("checkoutComplete", handler);
  },
  getVersion: () => ipcRenderer.invoke("app:get-version"),
  shellOpenExternal: (url: string) => ipcRenderer.invoke("shellOpenExternal", url),
  showPolicyDialog: () => ipcRenderer.invoke("policy:show-dialog"),
  getI18nState: () => ipcRenderer.invoke("app:get-i18n-state"),
  setLanguage: (language: SupportedLanguage | null) =>
    ipcRenderer.invoke("app:set-language", language),
});
