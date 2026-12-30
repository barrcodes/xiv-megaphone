import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth-provider";
import { getConnectionState, getPort, getStartOnStartup, getVolume } from "@/lib/ipc";
import { queryClient } from "@/lib/query-client";
import { AudioPlayer } from "../audio/audio-player";
import { useRefreshBalanceOnStream } from "../queries/useRefreshBalanceOnStream";
import { refreshSpeechSettings } from "../speech-settings";
import { useStore } from "../store";
import { initTelemetry } from "../telemetry";
import { Sidebar } from "./Sidebar";
import { SpeechSettingsEditor } from "./SpeechSettingsEditor";
import { TooltipProvider } from "./ui/tooltip";

export const App: React.FC = () => {
  const {
    setSpeechSettings,
    clearSpeechSettings,
    setConnectionStatus,
    setPort,
    setStartOnStartup,
    setVolume,
  } = useStore();
  const { user, policiesAccepted } = useAuth();
  const location = useLocation();
  const showSpeechSettings = location.pathname === "/";
  const speechRequestId = useRef(0);
  const speechRefreshId = useRef(0);

  useRefreshBalanceOnStream();

  useEffect(() => {
    initTelemetry();
    Promise.all([getConnectionState(), getPort(), getStartOnStartup(), getVolume()])
      .then(([connectionState, portResult, startupResult, volumeResult]) => {
        setConnectionStatus(connectionState.status);
        setPort(portResult.port);
        setStartOnStartup(startupResult.enabled);
        setVolume(volumeResult.volume);
      })
      .catch((error: unknown) => {
        console.error("Failed to initialize app settings:", error);
      });
  }, [setConnectionStatus, setPort, setStartOnStartup, setVolume]);

  useEffect(() => {
    const accountId = user?.id;
    const requestId = ++speechRequestId.current;
    if (accountId) useStore.getState().beginSpeechSettingsLoad(accountId);
    if (useStore.getState().speechSettingsAccountId !== accountId) clearSpeechSettings();
    if (!accountId || policiesAccepted !== true) {
      return;
    }
    let alive = true;
    const refresh = () => {
      const refreshId = ++speechRefreshId.current;
      void refreshSpeechSettings(
        accountId,
        () =>
          alive && requestId === speechRequestId.current && refreshId === speechRefreshId.current,
      )
        .then((settings) => {
          if (
            alive &&
            requestId === speechRequestId.current &&
            refreshId === speechRefreshId.current
          ) {
            setSpeechSettings(accountId, settings);
            useStore.getState().setSpeechSettingsLoadError(null);
            useStore.getState().markSpeechSettingsLoaded(accountId);
          }
        })
        .catch((error: unknown) => {
          console.error("Failed to refresh speech settings:", error);
          if (
            alive &&
            requestId === speechRequestId.current &&
            refreshId === speechRefreshId.current
          ) {
            useStore.getState().setSpeechSettingsLoadError(accountId);
          }
        });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      window.removeEventListener("focus", refresh);
    };
  }, [user?.id, policiesAccepted, clearSpeechSettings, setSpeechSettings]);

  return (
    <TooltipProvider>
      <QueryClientProvider client={queryClient}>
        <div className="flex h-full overflow-hidden mesh-bg text-foreground">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <main className="min-h-0 flex-1 overflow-y-auto">
              <div className={showSpeechSettings ? "" : "hidden"}>
                <SpeechSettingsEditor active={showSpeechSettings} />
              </div>
              {!showSpeechSettings && <Outlet />}
            </main>
            <div className="shrink-0">
              <AudioPlayer />
            </div>
          </div>
        </div>
      </QueryClientProvider>
    </TooltipProvider>
  );
};
