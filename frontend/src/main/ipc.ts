import { app, type BrowserWindow, ipcMain, shell } from "electron";
import type { SupportedLanguage } from "../shared/i18n/types";
import type { ConnectionStatus } from "../shared/types";
import {
  getPort,
  getStartOnStartup,
  getVolume,
  setLanguage,
  setPort,
  setStartOnStartup,
  setVolume,
} from "./config";
import { getI18nState, setMainLanguage } from "./i18n";
import { readSelectedLegacySpeechSettings } from "./presets";
import type { TtsManager } from "./tts-manager";

let registered = false;

export function registerIpcHandlers(
  getWindow: () => BrowserWindow | null,
  ttsManager: TtsManager,
  reconnect: () => void,
  onLanguageChanged: () => void,
) {
  if (registered) return;
  registered = true;

  ipcMain.handle("speechSettings:readLegacy", () => readSelectedLegacySpeechSettings());
  ipcMain.handle("getConnectionState", () => ({
    status: ttsManager.getStatus(),
  }));
  ipcMain.handle("reconnect", async () => {
    reconnect();
  });
  ipcMain.handle("disconnect", () => ttsManager.disconnect());
  ipcMain.handle("getPort", async () => ({ port: await getPort() }));
  ipcMain.handle("setPort", async (_, p) => {
    await setPort(p);
  });
  ipcMain.handle("getStartOnStartup", async () => ({
    enabled: await getStartOnStartup(),
  }));
  ipcMain.handle("setStartOnStartup", async (_, en) => setStartOnStartup(en));
  ipcMain.handle("getVolume", async () => ({ volume: await getVolume() }));
  ipcMain.handle("setVolume", async (_, v) => {
    await setVolume(v);
  });

  ipcMain.handle("setAuthState", async (_, authenticated: boolean) => {
    if (authenticated) {
      reconnect();
    } else {
      ttsManager.disconnect();
      getWindow()?.show();
    }
  });

  ipcMain.handle("policy:show-dialog", () => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.focus();
      win.show();
    }
  });

  ipcMain.handle("shellOpenExternal", async (_, url: string) => {
    await shell.openExternal(url);
  });

  ipcMain.handle("app:get-version", () => app.getVersion());
  ipcMain.handle("app:get-i18n-state", () => getI18nState());
  ipcMain.handle("app:set-language", async (_, language: SupportedLanguage | null) => {
    await setLanguage(language);
    const state = await setMainLanguage(language);
    onLanguageChanged();
    return state;
  });
}

export function pushConnectionChanged(
  getWindow: () => BrowserWindow | null,
  status: ConnectionStatus,
) {
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send("onConnectionChanged", status);
  }
}
