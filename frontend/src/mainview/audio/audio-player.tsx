import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { createStream } from "../api";
import { Button } from "../components/ui/button";
import { useAuth } from "../lib/auth-provider";
import { useStore } from "../store";
import { AudioScheduler } from "./audio-scheduler";
import { PlaybackTrace } from "./playback-trace";
import { StreamPlayer } from "./stream-player";

export function AudioPlayer() {
  const { t } = useTranslation();
  const schedulerRef = useRef<AudioScheduler | null>(null);
  const [playbackState, setPlaybackState] = useState({
    npcQueue: 0,
    rejected: 0,
    npcQueueFull: false,
    active: false,
    activeNpc: false,
  });
  const { user } = useAuth();
  const accountId = user?.id;
  const chatDuringDialogue = useStore((state) =>
    state.speechSettingsAccountId === accountId
      ? (state.speechSettings?.chatDuringDialogue ?? "finish-current")
      : "finish-current",
  );
  const connectionStatus = useStore((state) => state.connectionStatus);
  const accountIdRef = useRef(accountId);
  accountIdRef.current = accountId;
  const previousAccountId = useRef(accountId);

  useEffect(() => {
    const makePlayer = () =>
      new StreamPlayer({
        createStream,
        createMediaSource: () => new MediaSource(),
        createObjectURL: (mediaSource) => URL.createObjectURL(mediaSource),
        revokeObjectURL: (url) => URL.revokeObjectURL(url),
        createTrace: () => new PlaybackTrace(),
        getAccountId: () => accountIdRef.current,
        getSpeakingRate: () => {
          const state = useStore.getState();
          return state.speechSettingsAccountId === accountIdRef.current
            ? (state.speechSettings?.speakingRate ?? 1.25)
            : 1.25;
        },
        getVolume: () => useStore.getState().volume,
        getMuted: () => useStore.getState().muted,
        subscribeAudioSettings: (listener) => useStore.subscribe(listener),
        onPlaybackEvent: (event) => {
          window.dispatchEvent(new CustomEvent("xiv:stream-event", { detail: event }));
        },
      });

    const scheduler = new AudioScheduler(
      makePlayer(),
      makePlayer(),
      [makePlayer(), makePlayer(), makePlayer()],
      {
        onChange: () =>
          setPlaybackState({
            npcQueue: scheduler.npcQueueLength,
            rejected: scheduler.rejectedNpcCountValue,
            npcQueueFull: scheduler.npcQueueFull,
            active: scheduler.currentRequest !== null,
            activeNpc: scheduler.hasActiveNpc,
          }),
      },
    );
    schedulerRef.current = scheduler;
    setPlaybackState({
      npcQueue: 0,
      rejected: 0,
      npcQueueFull: false,
      active: false,
      activeNpc: false,
    });

    const removeCreateStream = window.electronAPI.createStream((request) => {
      scheduler.enqueue(request);
    });
    const removeCancelStream = window.electronAPI.cancelStream(({ scope }) => {
      scheduler.cancel(scope);
    });
    const removeDialogueEvent = window.electronAPI.dialogueEvent((event) => {
      scheduler.handleDialogueEvent(event);
    });

    return () => {
      removeCreateStream();
      removeCancelStream();
      removeDialogueEvent();
      scheduler.reset();
      schedulerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (previousAccountId.current !== accountId) schedulerRef.current?.reset();
    previousAccountId.current = accountId;
  }, [accountId]);

  useEffect(() => {
    schedulerRef.current?.setChatDuringDialogue(chatDuringDialogue);
  }, [chatDuringDialogue]);

  useEffect(() => {
    if (connectionStatus === "disconnected") schedulerRef.current?.transportDisconnected();
  }, [connectionStatus]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const actions = [
      "play",
      "pause",
      "stop",
      "seekbackward",
      "seekforward",
      "seekto",
      "previoustrack",
      "nexttrack",
    ] as const;
    for (const action of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, () => {});
      } catch {
        // Some platforms do not support every media-session action.
      }
    }
  }, []);

  return (
    <section
      aria-label={t("playback.controls")}
      className="flex flex-wrap items-center gap-2 border-t border-border/60 bg-background/80 px-4 py-2"
    >
      <span className="px-1 text-xs text-muted-foreground" aria-live="polite">
        {t("playback.npcRemaining", { count: playbackState.npcQueue })}
      </span>
      <Button
        size="xs"
        variant="outline"
        aria-label={t("playback.skipCurrent")}
        disabled={!playbackState.active}
        onClick={() => schedulerRef.current?.skipCurrent()}
      >
        {t("playback.skipCurrent")}
      </Button>
      <Button
        size="xs"
        variant="outline"
        aria-label={t("playback.clearNpcQueue")}
        disabled={playbackState.npcQueue === 0 && !playbackState.activeNpc}
        onClick={() => schedulerRef.current?.cancel("npc")}
      >
        {t("playback.clearNpcQueue")}
      </Button>
      <Button
        size="xs"
        variant="destructive"
        aria-label={t("playback.stopAll")}
        onClick={() => schedulerRef.current?.cancel("all")}
      >
        {t("playback.stopAll")}
      </Button>
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="text-xs text-destructive"
      >
        {playbackState.rejected > 0
          ? t(playbackState.npcQueueFull ? "playback.npcQueueFull" : "playback.npcQueueMissed", {
              count: playbackState.rejected,
            })
          : ""}
      </span>
    </section>
  );
}
