import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaybackRequest } from "../../shared/playback";
import { PlaybackTrace } from "./playback-trace";
import { StreamPlayer, type StreamPlayerDeps } from "./stream-player";

vi.mock("../telemetry", () => ({
  tracer: {
    startSpan: vi.fn(() => ({
      end: vi.fn(),
      setAttribute: vi.fn(),
      setStatus: vi.fn(),
      recordException: vi.fn(),
    })),
  },
  context: {
    active: vi.fn(() => "ctx"),
    with: (_ctx: unknown, fn: () => unknown) => fn(),
  },
  trace: { setSpan: vi.fn(() => "parent-ctx") },
}));

let mockGainNode: {
  gain: { value: number };
  connect: ReturnType<typeof vi.fn>;
};

interface FakeAudioElement {
  ended: boolean;
  error: { code: number } | null;
  play: ReturnType<typeof vi.fn>;
  __dispatch: (event: string) => void;
  __listenerCount: (event: string) => number;
}

function getLatestAudioElement(): FakeAudioElement {
  const createElement = document.createElement as unknown as {
    mock: { results: Array<{ value: FakeAudioElement }> };
  };
  const latest = createElement.mock.results.at(-1)?.value;
  if (!latest) throw new Error("no fake audio element was created");
  return latest;
}

beforeAll(() => {
  const fakeElementProto = () => {
    const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
    return {
      style: {},
      preload: "",
      src: "",
      ended: true,
      error: null as { code: number } | null,
      preservesPitch: false,
      playbackRate: 1,
      defaultPlaybackRate: 1,
      parentNode: null,
      pause: vi.fn(),
      load: vi.fn(),
      removeAttribute: vi.fn(),
      play: vi.fn(() => {
        setTimeout(() => {
          const endedHandlers = listeners.get("ended") ?? [];
          for (const handler of endedHandlers) handler();
        }, 0);
        return Promise.resolve();
      }),
      addEventListener: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
        const arr = listeners.get(event) ?? [];
        arr.push(handler);
        listeners.set(event, arr);
      }),
      removeEventListener: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
        const arr = listeners.get(event) ?? [];
        listeners.set(
          event,
          arr.filter((h) => h !== handler),
        );
      }),
      __listeners: listeners,
      __dispatch: (event: string) => {
        for (const handler of [...(listeners.get(event) ?? [])]) handler();
      },
      __listenerCount: (event: string) => listeners.get(event)?.length ?? 0,
    };
  };
  vi.stubGlobal("document", {
    body: {
      appendChild: vi.fn(),
      removeChild: vi.fn(),
    },
    createElement: vi.fn(() => fakeElementProto()),
  });

  mockGainNode = { gain: { value: 0 }, connect: vi.fn() };
  vi.stubGlobal("AudioContext", function FakeAudioContext() {
    return {
      createGain: vi.fn(() => mockGainNode),
      createMediaElementSource: vi.fn(() => ({ connect: vi.fn() })),
      destination: "dest",
      close: vi.fn(() => Promise.resolve()),
    };
  });
});

function makeRequest(overrides?: Partial<PlaybackRequest>): PlaybackRequest {
  return {
    id: "req_1",
    receivedAt: 1000,
    audioClass: "npc",
    source: "AddonTalk",
    chatType: null,
    tts: { text: "hello", speechSettingsMode: "account" },
    ...overrides,
  };
}

function createFakeSourceBuffer() {
  let updating = false;
  let autoComplete = true;
  let onAppend: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const complete = () => {
    updating = false;
    for (const listener of [...listeners]) listener();
  };
  return {
    mode: "",
    get updating() {
      return updating;
    },
    appendBuffer: vi.fn((_data: BufferSource) => {
      updating = true;
      onAppend?.();
      if (autoComplete) setTimeout(complete, 0);
    }),
    addEventListener: vi.fn((event: string, handler: () => void) => {
      if (event === "updateend") listeners.add(handler);
    }),
    removeEventListener: vi.fn((event: string, handler: () => void) => {
      if (event === "updateend") listeners.delete(handler);
    }),
    __setUpdating(value: boolean) {
      updating = value;
    },
    __setAutoComplete(value: boolean) {
      autoComplete = value;
    },
    __setOnAppend(callback: () => void) {
      onAppend = callback;
    },
    __dispatchUpdateEnd() {
      for (const listener of [...listeners]) listener();
    },
    __complete() {
      complete();
    },
    __listenerCount: () => listeners.size,
  };
}

function createFakeMediaSource() {
  let readyState = "closed";
  const sb = createFakeSourceBuffer();
  let onSourceOpen: (() => void) | null = null;
  return {
    get readyState() {
      return readyState;
    },
    addSourceBuffer: vi.fn(() => sb),
    endOfStream: vi.fn(),
    addEventListener: vi.fn((event: string, handler: () => void) => {
      if (event === "sourceopen") onSourceOpen = handler;
    }),
    removeEventListener: vi.fn(),
    __open() {
      readyState = "open";
      onSourceOpen?.();
    },
    __sb: sb,
  };
}

function makeDeps() {
  let readerResolve: ((reader: ReadableStreamDefaultReader<Uint8Array>) => void) | null = null;
  const readerPromise = new Promise<ReadableStreamDefaultReader<Uint8Array>>((resolve) => {
    readerResolve = resolve;
  });

  const ms = createFakeMediaSource();
  let audioSettingsListener: (() => void) | null = null;

  const deps: StreamPlayerDeps & {
    __ms: ReturnType<typeof createFakeMediaSource>;
    __resolveReader: (reader: ReadableStreamDefaultReader<Uint8Array>) => void;
    __notifyAudioSettings: () => void;
  } = {
    createStream: vi.fn(() => readerPromise.then((reader) => ({ gain: 0.8, reader }))),
    createMediaSource: vi.fn(() => ms as unknown as MediaSource),
    revokeObjectURL: vi.fn(),
    createObjectURL: vi.fn(() => "blob:fake"),
    createTrace: vi.fn(() => new PlaybackTrace()),
    getSpeakingRate: vi.fn(() => 1.0),
    getVolume: vi.fn(() => 0.5),
    getMuted: vi.fn(() => false),
    getAccountId: vi.fn(() => "user-1"),
    subscribeAudioSettings: vi.fn((listener: () => void) => {
      audioSettingsListener = listener;
      return () => {
        audioSettingsListener = null;
      };
    }),
    __ms: ms,
    __resolveReader: (reader) => readerResolve?.(reader),
    __notifyAudioSettings: () => audioSettingsListener?.(),
  };

  return deps;
}

function createFakeReader() {
  let done = false;
  return {
    read: vi.fn(() => {
      if (done)
        return Promise.resolve({
          done: true,
          value: undefined as unknown as Uint8Array,
        });
      done = true;
      return Promise.resolve({ done: false, value: new Uint8Array([1, 2, 3]) });
    }),
    cancel: vi.fn(() => Promise.resolve()),
    releaseLock: vi.fn(),
    get closed() {
      return Promise.resolve();
    },
  };
}

describe("StreamPlayer", () => {
  let deps: ReturnType<typeof makeDeps>;

  beforeEach(() => {
    deps = makeDeps();
  });

  describe("play", () => {
    it("returns a StreamPlayback with cancel and finished", () => {
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      expect(pb.jobId).toBe("req_1");
      expect(typeof pb.cancel).toBe("function");
      expect(pb.finished).toBeInstanceOf(Promise);
    });

    it("cancels previous active playback when play is called again", () => {
      const player = new StreamPlayer(deps);
      const pb1 = player.play(makeRequest({ id: "req_1" }));
      player.play(makeRequest({ id: "req_2" }));

      return expect(pb1.finished).resolves.toEqual({ kind: "cancelled" });
    });

    it("does not cancel a completed playback when another job starts", async () => {
      const events: string[] = [];
      deps.onPlaybackEvent = (event) => events.push(event);
      deps.createStream = vi.fn(() =>
        Promise.resolve({ gain: 1, reader: createFakeReader() as never }),
      );
      const player = new StreamPlayer(deps);
      const first = player.play(makeRequest({ id: "first" }));
      await new Promise((r) => setTimeout(r, 0));
      deps.__ms.__open();
      await expect(first.finished).resolves.toEqual({ kind: "completed" });

      deps.createStream = vi.fn(
        () =>
          new Promise<{ gain: number; reader: ReadableStreamDefaultReader<Uint8Array> }>(() => {}),
      );
      const second = player.play(makeRequest({ id: "second" }));
      expect(events).toEqual(["complete"]);
      second.cancel();
    });
  });

  describe("successful playback", () => {
    it("rechecks updating after stale updateend events before appendBuffer", async () => {
      const reader = createFakeReader();
      deps.createStream = vi.fn(() => Promise.resolve({ gain: 1, reader: reader as never }));
      deps.__ms.__sb.__setUpdating(true);
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());
      await new Promise((r) => setTimeout(r, 0));
      deps.__ms.__open();
      await new Promise((r) => setTimeout(r, 0));

      deps.__ms.__sb.__dispatchUpdateEnd();
      await new Promise((r) => setTimeout(r, 0));
      expect(deps.__ms.__sb.appendBuffer).not.toHaveBeenCalled();
      expect(deps.__ms.__sb.__listenerCount()).toBe(1);
      deps.__ms.__sb.__complete();
      await expect(pb.finished).resolves.toEqual({ kind: "completed" });
      expect(deps.__ms.__sb.appendBuffer).toHaveBeenCalledTimes(1);
    });

    it("rechecks updating after stale updateend events before endOfStream", async () => {
      deps.createStream = vi.fn(() =>
        Promise.resolve({ gain: 1, reader: createFakeReader() as never }),
      );
      deps.__ms.__sb.__setAutoComplete(false);
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());
      await new Promise((r) => setTimeout(r, 0));
      deps.__ms.__open();
      await new Promise((r) => setTimeout(r, 0));

      expect(deps.__ms.__sb.appendBuffer).toHaveBeenCalledTimes(1);
      expect(deps.__ms.__sb.__listenerCount()).toBe(1);
      deps.__ms.__sb.__dispatchUpdateEnd();
      await new Promise((r) => setTimeout(r, 0));
      expect(deps.__ms.endOfStream).not.toHaveBeenCalled();
      expect(deps.__ms.__sb.__listenerCount()).toBe(1);
      deps.__ms.__sb.__complete();
      await expect(pb.finished).resolves.toEqual({ kind: "completed" });
      expect(deps.__ms.endOfStream).toHaveBeenCalledTimes(1);
    });

    it("creates stream and plays audio", async () => {
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      // yield to let startPlayback reach createMediaSource / sourceopen listener setup
      await new Promise((r) => setTimeout(r, 0));

      deps.__ms.__open();
      deps.__resolveReader(
        createFakeReader() as unknown as ReadableStreamDefaultReader<Uint8Array>,
      );

      const result = await pb.finished;
      expect(result).toEqual({ kind: "completed" });
      expect(deps.createStream).toHaveBeenCalledWith(
        { text: "hello", speechSettingsMode: "account" },
        "user-1",
        expect.any(AbortSignal),
      );
      expect(deps.__ms.__sb.appendBuffer).toHaveBeenCalled();
    });

    it("applies speaking rate, gain, and volume", async () => {
      deps.getSpeakingRate = vi.fn(() => 1.5);
      deps.getVolume = vi.fn(() => 0.7);
      deps.getMuted = vi.fn(() => false);
      deps.createStream = vi.fn(() =>
        Promise.resolve({ gain: 0.5, reader: createFakeReader() as never }),
      );

      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      await new Promise((r) => setTimeout(r, 0));

      deps.__ms.__open();
      await new Promise((r) => setTimeout(r, 0));

      await pb.finished;
      expect(mockGainNode.gain.value).toBe(0.35);
    });

    it("mutes audio when muted is true", async () => {
      deps.getMuted = vi.fn(() => true);
      deps.createStream = vi.fn(() =>
        Promise.resolve({ gain: 0.5, reader: createFakeReader() as never }),
      );
      deps.getVolume = vi.fn(() => 0.7);

      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      await new Promise((r) => setTimeout(r, 0));

      deps.__ms.__open();
      const reader = createFakeReader();
      deps.__resolveReader(reader as unknown as ReadableStreamDefaultReader<Uint8Array>);

      await pb.finished;
      expect(mockGainNode.gain.value).toBe(0);
    });

    it("updates gain when volume or mute changes during playback", async () => {
      let volume = 0.5;
      let muted = false;
      deps.getVolume = vi.fn(() => volume);
      deps.getMuted = vi.fn(() => muted);
      deps.createStream = vi.fn(() =>
        Promise.resolve({ gain: 0.8, reader: createFakeReader() as never }),
      );

      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      await new Promise((r) => setTimeout(r, 0));
      deps.__ms.__open();
      await new Promise((r) => setTimeout(r, 0));
      expect(mockGainNode.gain.value).toBe(0.4);

      volume = 0.25;
      deps.__notifyAudioSettings();
      expect(mockGainNode.gain.value).toBe(0.2);

      muted = true;
      deps.__notifyAudioSettings();
      expect(mockGainNode.gain.value).toBe(0);

      await pb.finished;
    });
  });

  describe("cancellation", () => {
    it("removes the updateend listener when cancelled during a buffer wait", async () => {
      const reader = createFakeReader();
      deps.createStream = vi.fn(() => Promise.resolve({ gain: 1, reader: reader as never }));
      deps.__ms.__sb.__setUpdating(true);
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());
      await new Promise((r) => setTimeout(r, 0));
      deps.__ms.__open();
      await new Promise((r) => setTimeout(r, 0));

      expect(deps.__ms.__sb.__listenerCount()).toBe(1);
      pb.cancel();

      await expect(pb.finished).resolves.toEqual({ kind: "cancelled" });
      expect(deps.__ms.__sb.__listenerCount()).toBe(0);
    });

    it("cancels while sourceopen is pending and cancels a response reader that arrives late", async () => {
      let resolveStream!: (stream: {
        gain: number;
        reader: ReadableStreamDefaultReader<Uint8Array>;
      }) => void;
      deps.createStream = vi.fn(
        () =>
          new Promise<{ gain: number; reader: ReadableStreamDefaultReader<Uint8Array> }>(
            (resolve) => {
              resolveStream = resolve;
            },
          ),
      );
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());
      await new Promise((r) => setTimeout(r, 0));

      pb.cancel();
      await expect(pb.finished).resolves.toEqual({ kind: "cancelled" });
      expect(deps.__ms.addSourceBuffer).not.toHaveBeenCalled();
      expect(deps.revokeObjectURL).toHaveBeenCalledWith("blob:fake");

      const lateReader = createFakeReader();
      resolveStream({
        gain: 1,
        reader: lateReader as unknown as ReadableStreamDefaultReader<Uint8Array>,
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(lateReader.cancel).toHaveBeenCalledTimes(1);
    });

    it("resolves as cancelled when cancel is called before createStream resolves", async () => {
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      pb.cancel();
      const result = await pb.finished;

      expect(result).toEqual({ kind: "cancelled" });
    });

    it("cleans up after cancellation", async () => {
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      pb.cancel();

      await pb.finished;
      expect(deps.revokeObjectURL).toHaveBeenCalledWith("blob:fake");
    });
  });

  describe("cancel() method", () => {
    it("cancels the current job", () => {
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      player.cancel();

      return expect(pb.finished).resolves.toEqual({ kind: "cancelled" });
    });

    it("is safe to call when no active job", () => {
      const player = new StreamPlayer(deps);
      expect(() => player.cancel()).not.toThrow();
    });
  });

  describe("error handling", () => {
    it("settles errored when HTMLAudioElement.play rejects", async () => {
      const reader = createFakeReader();
      deps.createStream = vi.fn(() => Promise.resolve({ gain: 1, reader: reader as never }));
      const player = new StreamPlayer(deps);
      const playback = player.play(makeRequest());
      const audio = getLatestAudioElement();
      const error = new Error("play was blocked");
      audio.play = vi.fn(() => Promise.reject(error));
      await new Promise((resolve) => setTimeout(resolve, 0));
      deps.__ms.__open();

      await expect(playback.finished).resolves.toEqual({ kind: "errored", error });
      expect(reader.cancel).toHaveBeenCalledTimes(1);
      expect(deps.revokeObjectURL).toHaveBeenCalledTimes(1);
      expect(audio.__listenerCount("playing")).toBe(0);
    });

    it("appends the first chunk while the HTMLAudioElement.play promise is pending", async () => {
      const reader = createFakeReader();
      deps.createStream = vi.fn(() => Promise.resolve({ gain: 1, reader: reader as never }));
      const player = new StreamPlayer(deps);
      const playback = player.play(makeRequest());
      const audio = getLatestAudioElement();
      let resolvePlay!: () => void;
      audio.play = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolvePlay = resolve;
          }),
      );
      deps.__ms.__sb.__setOnAppend(() => resolvePlay());

      await new Promise((resolve) => setTimeout(resolve, 0));
      deps.__ms.__open();

      await expect(playback.finished).resolves.toEqual({ kind: "completed" });
      expect(deps.__ms.__sb.appendBuffer).toHaveBeenCalledTimes(1);
      expect(audio.play).toHaveBeenCalledTimes(1);
    });

    it("settles errored on a media element error while waiting for ended", async () => {
      const reader = {
        read: vi.fn(() => Promise.resolve({ done: true, value: undefined as never })),
        cancel: vi.fn(() => Promise.resolve()),
        releaseLock: vi.fn(),
        closed: Promise.resolve(),
      };
      deps.createStream = vi.fn(() => Promise.resolve({ gain: 1, reader: reader as never }));
      const player = new StreamPlayer(deps);
      const playback = player.play(makeRequest());
      const audio = getLatestAudioElement();
      audio.ended = false;
      audio.play = vi.fn(() => Promise.resolve());
      await new Promise((resolve) => setTimeout(resolve, 0));
      deps.__ms.__open();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(deps.__ms.endOfStream).toHaveBeenCalledTimes(1);

      audio.error = { code: 3 };
      audio.__dispatch("error");

      await expect(playback.finished).resolves.toMatchObject({
        kind: "errored",
        error: new Error("Audio element playback failed (media error 3)"),
      });
      expect(reader.cancel).toHaveBeenCalledTimes(1);
      expect(deps.revokeObjectURL).toHaveBeenCalledTimes(1);
    });

    it("settles media errors and cancels a reader with a pending read", async () => {
      let finishRead!: (value: { done: boolean; value?: Uint8Array }) => void;
      const cancel = vi.fn(() => {
        finishRead({ done: true });
        return Promise.resolve();
      });
      const reader = {
        read: vi.fn(
          () =>
            new Promise<{ done: boolean; value?: Uint8Array }>((resolve) => {
              finishRead = resolve;
            }),
        ),
        cancel,
        releaseLock: vi.fn(),
        closed: Promise.resolve(),
      };
      deps.createStream = vi.fn(() => Promise.resolve({ gain: 1, reader: reader as never }));
      const player = new StreamPlayer(deps);
      const playback = player.play(makeRequest());
      const audio = getLatestAudioElement();
      audio.play = vi.fn(() => Promise.resolve());
      await new Promise((resolve) => setTimeout(resolve, 0));
      deps.__ms.__open();
      await new Promise((resolve) => setTimeout(resolve, 0));

      audio.error = { code: 4 };
      audio.__dispatch("error");

      await expect(playback.finished).resolves.toMatchObject({ kind: "errored" });
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(deps.revokeObjectURL).toHaveBeenCalledTimes(1);
    });

    it("resolves as errored when createStream fails", async () => {
      const err = new Error("stream creation failed");
      deps.createStream = vi.fn(() => Promise.reject(err));

      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      const result = await pb.finished;
      expect(result).toEqual({ kind: "errored", error: err });
    });

    it("treats an unrequested createStream AbortError as a failure", async () => {
      const err = new Error("aborted");
      err.name = "AbortError";
      deps.createStream = vi.fn(() => Promise.reject(err));

      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());

      const result = await pb.finished;
      expect(result).toEqual({ kind: "errored", error: err });
    });

    it("resolves as errored when stream audio fails", async () => {
      const err = new Error("stream read failed");
      deps.createStream = vi.fn(() =>
        Promise.resolve({
          gain: 1,
          reader: {
            read: vi.fn(() => Promise.reject(err)),
            cancel: vi.fn(() => Promise.resolve()),
            releaseLock: vi.fn(),
            closed: Promise.resolve(),
          } as unknown as ReadableStreamDefaultReader<Uint8Array>,
        }),
      );
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());
      await new Promise((r) => setTimeout(r, 0));
      deps.__ms.__open();

      const result = await pb.finished;
      expect(result).toEqual({ kind: "errored", error: err });
    });

    it("treats an unrequested reader AbortError as a failure", async () => {
      const err = new Error("aborted");
      err.name = "AbortError";
      deps.createStream = vi.fn(() =>
        Promise.resolve({
          gain: 1,
          reader: {
            read: vi.fn(() => Promise.reject(err)),
            cancel: vi.fn(() => Promise.resolve()),
            releaseLock: vi.fn(),
            closed: Promise.resolve(),
          } as unknown as ReadableStreamDefaultReader<Uint8Array>,
        }),
      );
      const player = new StreamPlayer(deps);
      const pb = player.play(makeRequest());
      await new Promise((r) => setTimeout(r, 0));
      deps.__ms.__open();

      const result = await pb.finished;
      expect(result).toEqual({ kind: "errored", error: err });
    });
  });
});
