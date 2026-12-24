import type { PlaybackRequest } from "../../shared/playback";
import { context } from "../telemetry";
import type { PlaybackTrace } from "./playback-trace";

export type StreamPlayerResult =
  | { kind: "completed" }
  | { kind: "cancelled" }
  | { kind: "errored"; error: Error };

export interface StreamPlayback {
  jobId: string;
  finished: Promise<StreamPlayerResult>;
  cancel(): void;
}

export interface StreamPlayerDeps {
  createStream(
    request: {
      text: string;
      speaker?: string;
      gender?: string;
      race?: string;
      modelCharaId?: number;
      voiceOverrides?: Record<string, string>;
      volume?: number;
    },
    accountId: string,
    signal: AbortSignal,
  ): Promise<{ gain: number; reader: ReadableStreamDefaultReader<Uint8Array> }>;
  getAccountId?: () => string | undefined;

  createMediaSource(): MediaSource;
  revokeObjectURL(url: string): void;
  createObjectURL(mediaSource: MediaSource): string;
  createTrace(): PlaybackTrace;
  getSpeakingRate(): number;
  getVolume(): number;
  getMuted(): boolean;
  subscribeAudioSettings?: (listener: () => void) => () => void;
  onPlaybackEvent?: (event: "complete" | "cancel") => void;
}

export class StreamPlayer {
  private deps: StreamPlayerDeps;
  private gen = 0;
  private currentJob: StreamPlayback | null = null;

  constructor(deps: StreamPlayerDeps) {
    this.deps = deps;
  }

  play(job: PlaybackRequest): StreamPlayback {
    const gen = ++this.gen;
    const accountId = this.deps.getAccountId?.();
    const trace = this.deps.createTrace();
    let settled = false;
    let resolveFinished: (result: StreamPlayerResult) => void = () => {};
    const finished = new Promise<StreamPlayerResult>((resolve) => {
      resolveFinished = resolve;
    });

    const ac = new AbortController();
    const el = document.createElement("audio");
    el.style.display = "none";
    el.preload = "auto";
    document.body.appendChild(el);
    let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let cleanupAction = () => this.cleanupPlayback(el, trace);
    let didCleanup = false;
    const cleanup = () => {
      if (didCleanup) return;
      didCleanup = true;
      cleanupAction();
    };

    const playback: StreamPlayback = {
      jobId: job.id,
      finished,
      cancel: () => {
        if (settled) return;
        settled = true;
        ac.abort();
        void activeReader?.cancel().catch(() => {});
        cleanup();
        if (this.currentJob === playback) this.currentJob = null;
        this.deps.onPlaybackEvent?.("cancel");
        resolveFinished({ kind: "cancelled" });
      },
    };

    if (this.currentJob) {
      this.currentJob.cancel();
    }
    this.currentJob = playback;

    void this.startPlayback(
      job,
      gen,
      trace,
      ac,
      el,
      accountId,
      (nextCleanup) => {
        cleanupAction = nextCleanup;
      },
      (reader) => {
        if (settled || ac.signal.aborted || gen !== this.gen) {
          void reader.cancel().catch(() => {});
        } else {
          activeReader = reader;
        }
      },
      (result, abort = false) => {
        if (settled) return;
        settled = true;
        if (abort) {
          ac.abort();
          void activeReader?.cancel().catch(() => {});
        }
        cleanup();
        if (this.currentJob === playback) this.currentJob = null;
        resolveFinished(result);
      },
    );

    return playback;
  }

  cancel(): void {
    this.currentJob?.cancel();
    this.currentJob = null;
  }

  private cleanupPlayback(
    el: HTMLAudioElement,
    trace: PlaybackTrace,
    audioCtx: AudioContext | null = null,
    objectUrl: string | null = null,
  ): void {
    el.pause();
    el.removeAttribute("src");
    el.load();
    if (objectUrl) {
      this.deps.revokeObjectURL(objectUrl);
    }
    if (el.parentNode) {
      el.parentNode.removeChild(el);
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
    trace.finish();
  }

  private async startPlayback(
    job: PlaybackRequest,
    gen: number,
    trace: PlaybackTrace,
    ac: AbortController,
    el: HTMLAudioElement,
    accountId: string | undefined,
    setCleanup: (cleanup: () => void) => void,
    setReader: (reader: ReadableStreamDefaultReader<Uint8Array>) => void,
    finish: (result: StreamPlayerResult, abort?: boolean) => void,
  ): Promise<void> {
    try {
      if (!accountId) {
        finish({ kind: "cancelled" });
        return;
      }
      const requestPromise = context.with(trace.parentCtx, () =>
        this.deps.createStream(job.tts, accountId, ac.signal),
      );
      const streamPromise = requestPromise.then((stream) => {
        setReader(stream.reader);
        return stream;
      });
      // Attach a rejection handler before MediaSource setup can throw synchronously.
      void streamPromise.catch(() => {});

      const audioCtx = new AudioContext();
      let unsubscribeAudioSettings: (() => void) | undefined;
      let objectUrl: string | null = null;
      const cleanupCurrent = () => {
        unsubscribeAudioSettings?.();
        this.cleanupPlayback(el, trace, audioCtx, objectUrl);
      };
      setCleanup(cleanupCurrent);
      const gainNode = audioCtx.createGain();
      let baseGain = 1;
      const speakingRate = this.deps.getSpeakingRate();
      const updateGain = () => {
        const volume = this.deps.getVolume();
        const muted = this.deps.getMuted();
        gainNode.gain.value = baseGain * (muted ? 0 : volume);
      };
      updateGain();
      unsubscribeAudioSettings = this.deps.subscribeAudioSettings?.(updateGain);

      const source = audioCtx.createMediaElementSource(el);
      source.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      el.preservesPitch = true;
      const ms = this.deps.createMediaSource();
      const url = this.deps.createObjectURL(ms);
      objectUrl = url;

      const sourceOpen = new Promise<void>((resolve, reject) => {
        if (ms.readyState === "open") resolve();
        else {
          const onOpen = () => {
            ac.signal.removeEventListener("abort", onAbort);
            resolve();
          };
          const onAbort = () => {
            ms.removeEventListener("sourceopen", onOpen);
            reject(new DOMException("Playback aborted", "AbortError"));
          };
          ms.addEventListener("sourceopen", onOpen, { once: true });
          ac.signal.addEventListener("abort", onAbort, { once: true });
        }
      });
      el.src = url;

      const [stream] = await Promise.all([streamPromise, sourceOpen]);
      if (gen !== this.gen || ac.signal.aborted) {
        finish({ kind: "cancelled" }, true);
        return;
      }
      baseGain = stream.gain;
      updateGain();
      const sb = ms.addSourceBuffer("audio/mpeg");
      sb.mode = "sequence";
      const onPlaying = () => trace.playing();
      el.addEventListener("playing", onPlaying);
      el.defaultPlaybackRate = speakingRate;
      el.playbackRate = speakingRate;
      el.play().catch(() => {});

      try {
        while (true) {
          if (gen !== this.gen || ac.signal.aborted) return;
          const { done, value } = await stream.reader.read();
          if (gen !== this.gen || ac.signal.aborted) {
            finish({ kind: "cancelled" }, true);
            return;
          }
          if (done) break;

          if (gen === this.gen) {
            trace.chunkReceived(value.byteLength);
            trace.decoding();
          }

          if (sb.updating) {
            await new Promise<void>((resolve, reject) => {
              const onUpdateEnd = () => {
                ac.signal.removeEventListener("abort", onAbort);
                if (gen === this.gen) trace.decoded();
                resolve();
              };
              const onAbort = () => {
                sb.removeEventListener("updateend", onUpdateEnd);
                reject(new DOMException("Playback aborted", "AbortError"));
              };
              sb.addEventListener("updateend", onUpdateEnd, { once: true });
              ac.signal.addEventListener("abort", onAbort, { once: true });
            });
          } else if (gen === this.gen) {
            trace.decoded();
          }

          if (gen !== this.gen || ac.signal.aborted) {
            finish({ kind: "cancelled" }, true);
            return;
          }
          sb.appendBuffer(new Uint8Array(value).buffer);
        }

        if (sb.updating) {
          await new Promise<void>((resolve, reject) => {
            const onUpdateEnd = () => {
              ac.signal.removeEventListener("abort", onAbort);
              resolve();
            };
            const onAbort = () => {
              sb.removeEventListener("updateend", onUpdateEnd);
              reject(new DOMException("Playback aborted", "AbortError"));
            };
            sb.addEventListener("updateend", onUpdateEnd, { once: true });
            ac.signal.addEventListener("abort", onAbort, { once: true });
          });
        }

        if (ac.signal.aborted || gen !== this.gen) {
          finish({ kind: "cancelled" }, true);
          return;
        }
        if (ms.readyState === "open") {
          ms.endOfStream();
        }

        await new Promise<void>((resolve) => {
          if (el.ended || ac.signal.aborted) {
            resolve();
            return;
          }

          const onEnded = () => {
            ac.signal.removeEventListener("abort", onAbort);
            resolve();
          };
          const onAbort = () => {
            el.removeEventListener("ended", onEnded);
            resolve();
          };

          el.addEventListener("ended", onEnded, { once: true });
          ac.signal.addEventListener("abort", onAbort, { once: true });
        });

        if (ac.signal.aborted || gen !== this.gen) {
          finish({ kind: "cancelled" }, true);
          return;
        }

        trace.complete();

        if (gen !== this.gen) {
          finish({ kind: "cancelled" }, true);
          return;
        }

        this.deps.onPlaybackEvent?.("complete");
        finish({ kind: "completed" });
      } catch (err: unknown) {
        if (!ac.signal.aborted) {
          const error = err instanceof Error ? err : new Error(String(err));
          trace.error(error);
          finish({ kind: "errored", error }, true);
        } else {
          finish({ kind: "cancelled" }, true);
        }
      } finally {
        el.removeEventListener("playing", onPlaying);
      }
    } catch (err) {
      if (!ac.signal.aborted) {
        const error = err instanceof Error ? err : new Error(String(err));
        trace.error(error);
        finish({ kind: "errored", error }, true);
      } else {
        finish({ kind: "cancelled" }, true);
      }
    }
  }
}
