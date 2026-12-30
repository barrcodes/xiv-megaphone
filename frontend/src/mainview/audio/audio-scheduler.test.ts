import { describe, expect, it } from "vitest";
import type { DialogueEvent, PlaybackRequest } from "../../shared/playback";
import { DialogueEventReason, IpcEventType } from "../../shared/playback";
import {
  AudioScheduler,
  type IPlayer,
  type StreamPlayback,
  type StreamPlayerResult,
} from "./audio-scheduler";

function makeRequest(overrides: Partial<PlaybackRequest> = {}): PlaybackRequest {
  return {
    id: `req_${Math.random().toString(36).slice(2, 9)}`,
    receivedAt: Date.now(),
    audioClass: "chat",
    source: "Chat",
    chatType: null,
    tts: { text: "hello", voiceOverrides: {}, speechSettingsMode: "account" },
    ...overrides,
  };
}

function makeDialogueEvent(overrides: Partial<DialogueEvent> = {}): DialogueEvent {
  return {
    eventType:
      overrides.eventType ??
      (overrides.reason === DialogueEventReason.DialogueContextEnded ||
      overrides.reason === DialogueEventReason.TerritoryChanged ||
      overrides.reason === DialogueEventReason.LoggedOut ||
      overrides.reason === DialogueEventReason.PluginStopped
        ? IpcEventType.NpcDialogueSessionEnded
        : IpcEventType.NpcDialogueSessionStarted),
    sessionId: "session_1",
    source: "AddonTalk",
    reason: DialogueEventReason.AddonShown,
    ...overrides,
  };
}

/**
 * Flush pending microtasks so Promise .then() callbacks run.
 */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

class FakePlayer implements IPlayer {
  private currentPlayback: {
    request: PlaybackRequest;
    resolve: (result: StreamPlayerResult) => void;
  } | null = null;
  private playbacks = new Map<string, (result: StreamPlayerResult) => void>();
  currentRequest: PlaybackRequest | null = null;
  cancelled = false;
  cancelledJobIds: string[] = [];

  play(request: PlaybackRequest): StreamPlayback {
    this.currentPlayback?.resolve({ kind: "cancelled" });
    this.currentRequest = request;
    this.cancelled = false;
    let resolve: (result: StreamPlayerResult) => void = (_result) => {
      throw new Error("fake playback resolver was not initialized");
    };
    const finished = new Promise<StreamPlayerResult>((r) => {
      resolve = r;
    });
    this.currentPlayback = { request, resolve };
    this.playbacks.set(request.id, resolve);

    return {
      jobId: request.id,
      finished,
      cancel: () => {
        this.cancelled = true;
        this.cancelledJobIds.push(request.id);
        resolve({ kind: "cancelled" });
        if (this.currentPlayback?.request.id === request.id) {
          this.currentPlayback = null;
          this.currentRequest = null;
        }
      },
    };
  }

  cancel(): void {
    this.currentPlayback?.resolve({ kind: "cancelled" });
    if (this.currentPlayback) {
      this.cancelled = true;
      this.cancelledJobIds.push(this.currentPlayback.request.id);
    }
    this.currentPlayback = null;
    this.currentRequest = null;
  }

  completeNext(): void {
    const playback = this.currentPlayback;
    if (!playback) return;
    playback.resolve({ kind: "completed" });
    this.playbacks.delete(playback.request.id);
    this.currentPlayback = null;
    this.currentRequest = null;
  }

  complete(jobId: string): void {
    const resolve = this.playbacks.get(jobId);
    if (!resolve) return;
    resolve({ kind: "completed" });
    this.playbacks.delete(jobId);
    if (this.currentPlayback?.request.id === jobId) {
      this.currentPlayback = null;
      this.currentRequest = null;
    }
  }

  failNext(error?: Error): void {
    const playback = this.currentPlayback;
    if (!playback) return;
    playback.resolve({
      kind: "errored",
      error: error ?? new Error("fake error"),
    });
    this.playbacks.delete(playback.request.id);
    this.currentPlayback = null;
    this.currentRequest = null;
  }
}

function makeScheduler(mode: "finish-current" | "interleave" | "interrupt" = "finish-current") {
  const npcPlayer = new FakePlayer();
  const chatPlayer = new FakePlayer();
  const flavorPlayers = [new FakePlayer(), new FakePlayer(), new FakePlayer()];
  let now = 1000;

  const scheduler = new AudioScheduler(npcPlayer, chatPlayer, flavorPlayers, {
    maxChatQueue: 3,
    maxChatAgeMs: 5000,
    maxChatResumeAttempts: 2,
    flavorPoolSize: 3,
    chatDuringDialogue: mode,
    now: () => now,
  });

  return {
    npcPlayer,
    chatPlayer,
    flavorPlayers,
    scheduler,
    setMode: (next: "finish-current" | "interleave" | "interrupt") =>
      scheduler.setChatDuringDialogue(next),
    advanceTime: (ms: number) => {
      now += ms;
    },
  };
}

describe("AudioScheduler", () => {
  it("does not notify playback controls for chat-only or flavor-only queue changes", () => {
    let changes = 0;
    const scheduler = new AudioScheduler(new FakePlayer(), new FakePlayer(), [new FakePlayer()], {
      onChange: () => {
        changes += 1;
      },
    });
    scheduler.enqueue(makeRequest({ audioClass: "chat" }));
    const afterStart = changes;
    scheduler.enqueue(makeRequest({ audioClass: "chat" }));
    scheduler.enqueue(makeRequest({ audioClass: "flavor" }));
    expect(changes).toBe(afterStart);
  });

  it("keeps missed-line feedback after space opens, then clears it when NPC backlog drains", async () => {
    const npcPlayer = new FakePlayer();
    const scheduler = new AudioScheduler(npcPlayer, new FakePlayer(), [], {
      maxNpcQueue: 1,
    });
    scheduler.enqueue(makeRequest({ id: "npc-active", audioClass: "npc" }));
    scheduler.enqueue(makeRequest({ id: "npc-pending", audioClass: "npc" }));
    scheduler.enqueue(makeRequest({ id: "npc-rejected", audioClass: "npc" }));

    expect(scheduler.npcQueueFull).toBe(true);
    expect(scheduler.rejectedNpcCountValue).toBe(1);

    npcPlayer.completeNext();
    await flush();
    expect(scheduler.npcQueueFull).toBe(false);
    expect(scheduler.rejectedNpcCountValue).toBe(1);

    npcPlayer.completeNext();
    await flush();
    expect(scheduler.rejectedNpcCountValue).toBe(0);
  });

  it("clears missed-line feedback when Skip current removes the final NPC", () => {
    const npcPlayer = new FakePlayer();
    const scheduler = new AudioScheduler(npcPlayer, new FakePlayer(), [], {
      maxNpcQueue: 1,
    });
    scheduler.enqueue(makeRequest({ id: "npc-active", audioClass: "npc" }));
    scheduler.enqueue(makeRequest({ id: "npc-pending", audioClass: "npc" }));
    scheduler.enqueue(makeRequest({ id: "npc-rejected", audioClass: "npc" }));

    scheduler.skipCurrent();
    expect(npcPlayer.currentRequest?.id).toBe("npc-pending");
    expect(scheduler.rejectedNpcCountValue).toBe(1);

    scheduler.skipCurrent();
    expect(npcPlayer.currentRequest).toBeNull();
    expect(scheduler.rejectedNpcCountValue).toBe(0);
  });

  it("resets stale dialogue protection on disconnect without dropping NPC playback", async () => {
    const { scheduler, npcPlayer, chatPlayer } = makeScheduler();
    scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
    const chat = makeRequest({ audioClass: "chat" });
    scheduler.enqueue(chat);
    const npc1 = makeRequest({ audioClass: "npc" });
    const npc2 = makeRequest({ audioClass: "npc" });
    scheduler.enqueue(npc1);
    scheduler.enqueue(npc2);
    scheduler.transportDisconnected();
    expect(npcPlayer.currentRequest?.id).toBe(npc1.id);
    npcPlayer.completeNext();
    await flush();
    expect(npcPlayer.currentRequest?.id).toBe(npc2.id);
    npcPlayer.completeNext();
    await flush();
    expect(chatPlayer.currentRequest?.id).toBe(chat.id);
  });

  describe("NPC lane", () => {
    it("starts NPC immediately", () => {
      const { scheduler, npcPlayer } = makeScheduler();
      const req = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(req);

      expect(npcPlayer.currentRequest?.id).toBe(req.id);
    });

    it("queues NPC FIFO instead of replacing the active NPC", () => {
      const { scheduler, npcPlayer } = makeScheduler();
      const req1 = makeRequest({ audioClass: "npc" });
      const req2 = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);

      expect(npcPlayer.currentRequest?.id).toBe(req1.id);
      expect(scheduler.npcQueueLength).toBe(1);
      expect(npcPlayer.cancelled).toBe(false);
    });

    it("continues the NPC FIFO after a failed playback", async () => {
      const { scheduler, npcPlayer } = makeScheduler();
      const first = makeRequest({ audioClass: "npc" });
      const second = makeRequest({ audioClass: "npc" });
      scheduler.enqueue(first);
      scheduler.enqueue(second);
      npcPlayer.failNext();
      await flush();
      expect(npcPlayer.currentRequest?.id).toBe(second.id);
    });

    it("does not cancel the active NPC when a new NPC arrives", async () => {
      const { scheduler, npcPlayer } = makeScheduler();
      const req1 = makeRequest({ audioClass: "npc" });
      const req2 = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);

      expect(npcPlayer.cancelledJobIds).not.toContain(req1.id);
    });

    it("finishes active chat before starting queued NPC", async () => {
      const { scheduler, npcPlayer, chatPlayer } = makeScheduler();
      const chatReq = makeRequest({ audioClass: "chat" });
      const npcReq = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(chatReq);
      expect(chatPlayer.currentRequest?.id).toBe(chatReq.id);

      scheduler.enqueue(npcReq);
      expect(chatPlayer.currentRequest?.id).toBe(chatReq.id);

      chatPlayer.completeNext();
      await flush();
      expect(npcPlayer.currentRequest?.id).toBe(npcReq.id);
      npcPlayer.completeNext();
      expect(chatPlayer.currentRequest).toBeNull();
    });

    it("cancels active flavor when NPC starts", () => {
      const { scheduler, flavorPlayers, npcPlayer } = makeScheduler();

      scheduler.enqueue(makeRequest({ audioClass: "flavor" }));
      scheduler.enqueue(makeRequest({ audioClass: "flavor" }));
      scheduler.enqueue(makeRequest({ audioClass: "npc" }));

      expect(scheduler.activeFlavorCount).toBe(0);
      expect(flavorPlayers[0].cancelled).toBe(true);
      expect(flavorPlayers[1].cancelled).toBe(true);
      expect(npcPlayer.currentRequest?.audioClass).toBe("npc");
    });

    it("discards flavor while NPC is active and accepts it after NPC ends", async () => {
      const { scheduler, npcPlayer, flavorPlayers } = makeScheduler();
      const npc = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(npc);
      scheduler.enqueue(makeRequest({ audioClass: "flavor" }));

      expect(scheduler.activeFlavorCount).toBe(0);
      expect(flavorPlayers[0].currentRequest).toBeNull();

      npcPlayer.completeNext();
      await flush();
      const accepted = makeRequest({ audioClass: "flavor" });
      scheduler.enqueue(accepted);

      expect(flavorPlayers[0].currentRequest?.id).toBe(accepted.id);
    });

    it("accepts flavor after NPC cancellation", () => {
      const { scheduler, flavorPlayers } = makeScheduler();

      scheduler.enqueue(makeRequest({ audioClass: "npc" }));
      scheduler.cancel("npc");
      const flavor = makeRequest({ audioClass: "flavor" });
      scheduler.enqueue(flavor);

      expect(flavorPlayers[0].currentRequest?.id).toBe(flavor.id);
    });
  });

  describe("Chat lane", () => {
    it("starts chat immediately when idle", () => {
      const { scheduler, chatPlayer } = makeScheduler();
      const req = makeRequest({ audioClass: "chat" });

      scheduler.enqueue(req);

      expect(chatPlayer.currentRequest?.id).toBe(req.id);
    });

    it("queues chat when another chat is active", () => {
      const { scheduler, chatPlayer } = makeScheduler();
      const req1 = makeRequest({ audioClass: "chat" });
      const req2 = makeRequest({ audioClass: "chat" });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);

      expect(chatPlayer.currentRequest?.id).toBe(req1.id);
      expect(scheduler.chatQueueLength).toBe(1);
    });

    it("maintains FIFO order", async () => {
      const { scheduler, chatPlayer } = makeScheduler();
      const req1 = makeRequest({
        audioClass: "chat",
        tts: { text: "first", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req2 = makeRequest({
        audioClass: "chat",
        tts: { text: "second", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req3 = makeRequest({
        audioClass: "chat",
        tts: { text: "third", voiceOverrides: {}, speechSettingsMode: "account" },
      });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);
      scheduler.enqueue(req3);

      chatPlayer.completeNext();
      await flush();
      expect(chatPlayer.currentRequest?.tts.text).toBe("second");

      chatPlayer.completeNext();
      await flush();
      expect(chatPlayer.currentRequest?.tts.text).toBe("third");
    });

    it("drops oldest queued chat on overflow", async () => {
      const { scheduler, chatPlayer } = makeScheduler();
      const req1 = makeRequest({
        audioClass: "chat",
        tts: { text: "first", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req2 = makeRequest({
        audioClass: "chat",
        tts: { text: "second", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req3 = makeRequest({
        audioClass: "chat",
        tts: { text: "third", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req4 = makeRequest({
        audioClass: "chat",
        tts: { text: "fourth", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req5 = makeRequest({
        audioClass: "chat",
        tts: { text: "fifth", voiceOverrides: {}, speechSettingsMode: "account" },
      });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);
      scheduler.enqueue(req3);

      // queue is full (maxChatQueue = 3), req4 drops oldest (req2)
      scheduler.enqueue(req4);
      scheduler.enqueue(req5);

      chatPlayer.completeNext();
      await flush();
      // req1 finishes, should play req3 next (req2 was dropped)
      expect(chatPlayer.currentRequest?.tts.text).toBe("third");
    });

    it("expires stale queued chat", async () => {
      const { scheduler, chatPlayer, advanceTime } = makeScheduler();
      const req1 = makeRequest({
        audioClass: "chat",
        tts: { text: "fresh", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req2 = makeRequest({
        audioClass: "chat",
        tts: { text: "stale", voiceOverrides: {}, speechSettingsMode: "account" },
      });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);
      advanceTime(6000); // exceeds maxChatAgeMs (5000)

      chatPlayer.completeNext();
      await flush();
      // req2 should be expired, nothing left to play
      expect(chatPlayer.currentRequest).toBeNull();
    });

    it("enqueues chat during NPC dialogue session", () => {
      const { scheduler, chatPlayer } = makeScheduler();
      const chatReq = makeRequest({ audioClass: "chat" });
      const dialogueEvent = makeDialogueEvent({
        reason: DialogueEventReason.AddonShown,
      });

      scheduler.handleDialogueEvent(dialogueEvent);
      scheduler.enqueue(chatReq);

      expect(chatPlayer.currentRequest).toBeNull();
      expect(scheduler.chatQueueLength).toBe(1);
    });

    it("interrupts active chat when NPC starts in interrupt mode", () => {
      const { scheduler, chatPlayer } = makeScheduler("interrupt");
      const chatReq = makeRequest({ audioClass: "chat" });
      const npcReq = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(chatReq);
      expect(chatPlayer.currentRequest?.id).toBe(chatReq.id);

      scheduler.enqueue(npcReq);
      expect(chatPlayer.currentRequest).toBeNull();
      expect(scheduler.interruptedChatRequest?.id).toBe(chatReq.id);
    });

    it("resumes interrupted chat after the NPC backlog", async () => {
      const { scheduler, chatPlayer, npcPlayer } = makeScheduler("interrupt");
      const chat1 = makeRequest({
        audioClass: "chat",
        tts: { text: "interrupted", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const chat2 = makeRequest({
        audioClass: "chat",
        tts: { text: "queued", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const npcReq = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(chat1);
      scheduler.enqueue(chat2);
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.enqueue(npcReq);

      // NPC session ends
      scheduler.handleDialogueEvent(
        makeDialogueEvent({ reason: DialogueEventReason.DialogueContextEnded }),
      );
      await flush();

      expect(npcPlayer.currentRequest?.audioClass).toBe("npc");
      npcPlayer.completeNext();
      await flush();
      expect(chatPlayer.currentRequest?.tts.text).toBe("interrupted");
    });

    it("limits interrupted chat resumes to the configured cap", async () => {
      const { scheduler, chatPlayer } = makeScheduler("interrupt");
      const chatReq = makeRequest({ audioClass: "chat" });
      scheduler.enqueue(chatReq);
      for (let attempt = 1; attempt <= 2; attempt++) {
        const sessionId = `resume_${attempt}`;
        scheduler.handleDialogueEvent(
          makeDialogueEvent({
            sessionId,
            reason: DialogueEventReason.AddonShown,
          }),
        );
        expect(chatPlayer.currentRequest).toBeNull();
        scheduler.handleDialogueEvent(
          makeDialogueEvent({
            eventType: IpcEventType.NpcDialogueSessionEnded,
            sessionId,
            reason: DialogueEventReason.DialogueContextEnded,
          }),
        );
        await flush();
        expect(chatPlayer.currentRequest?.id).toBe(chatReq.id);
      }
      scheduler.handleDialogueEvent(
        makeDialogueEvent({
          sessionId: "resume_3",
          reason: DialogueEventReason.AddonShown,
        }),
      );
      expect(chatPlayer.currentRequest).toBeNull();
      scheduler.handleDialogueEvent(
        makeDialogueEvent({
          eventType: IpcEventType.NpcDialogueSessionEnded,
          sessionId: "resume_3",
          reason: DialogueEventReason.DialogueContextEnded,
        }),
      );
      await flush();
      expect(chatPlayer.currentRequest).toBeNull();
    });

    it("discards interrupted chat that expired", async () => {
      const { scheduler, chatPlayer, npcPlayer, advanceTime } = makeScheduler("interrupt");
      const chatReq = makeRequest({ audioClass: "chat" });
      const npcReq = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(chatReq);
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.enqueue(npcReq);

      advanceTime(6000); // exceeds maxChatAgeMs

      scheduler.handleDialogueEvent(
        makeDialogueEvent({ reason: DialogueEventReason.DialogueContextEnded }),
      );
      expect(npcPlayer.currentRequest?.id).toBe(npcReq.id);
      npcPlayer.completeNext();
      await flush();

      expect(chatPlayer.currentRequest).toBeNull();
    });
  });

  describe("Dialogue session events", () => {
    it("AddonShown activates dialogue session", () => {
      const { scheduler } = makeScheduler();
      const event = makeDialogueEvent({
        reason: DialogueEventReason.AddonShown,
      });

      scheduler.handleDialogueEvent(event);

      expect(scheduler.activeDialogueSessionId).toBe("session_1");
    });

    it("DialogueContextStarted activates dialogue session and buffers chat", () => {
      const { scheduler, chatPlayer } = makeScheduler();

      scheduler.handleDialogueEvent(
        makeDialogueEvent({
          reason: DialogueEventReason.DialogueContextStarted,
        }),
      );
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));

      expect(scheduler.activeDialogueSessionId).toBe("session_1");
      expect(chatPlayer.currentRequest).toBeNull();
      expect(scheduler.chatQueueLength).toBe(1);
    });

    it("uses event type instead of reason for session lifecycle", () => {
      const { scheduler, chatPlayer } = makeScheduler();

      scheduler.handleDialogueEvent(
        makeDialogueEvent({
          eventType: IpcEventType.NpcDialogueSessionStarted,
          reason: DialogueEventReason.DialogueContextEnded,
        }),
      );
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));

      expect(scheduler.activeDialogueSessionId).toBe("session_1");
      expect(chatPlayer.currentRequest).toBeNull();
      expect(scheduler.chatQueueLength).toBe(1);
    });

    it("DialogueContextEnded deactivates session", () => {
      const { scheduler } = makeScheduler();
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.handleDialogueEvent(
        makeDialogueEvent({ reason: DialogueEventReason.DialogueContextEnded }),
      );

      expect(scheduler.activeDialogueSessionId).toBeNull();
    });

    it("stale session ID cannot end current session", () => {
      const { scheduler } = makeScheduler();
      scheduler.handleDialogueEvent(
        makeDialogueEvent({
          sessionId: "current",
          reason: DialogueEventReason.AddonShown,
        }),
      );
      scheduler.handleDialogueEvent(
        makeDialogueEvent({
          sessionId: "stale",
          reason: DialogueEventReason.DialogueContextEnded,
        }),
      );

      expect(scheduler.activeDialogueSessionId).toBe("current");
    });

    it("repeated AddonShown for same session is harmless", () => {
      const { scheduler } = makeScheduler();
      const event = makeDialogueEvent({
        sessionId: "s1",
        reason: DialogueEventReason.AddonShown,
      });

      scheduler.handleDialogueEvent(event);
      scheduler.handleDialogueEvent(event);

      expect(scheduler.activeDialogueSessionId).toBe("s1");
    });

    it("repeated end events are harmless", () => {
      const { scheduler } = makeScheduler();
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.handleDialogueEvent(
        makeDialogueEvent({ reason: DialogueEventReason.DialogueContextEnded }),
      );
      scheduler.handleDialogueEvent(
        makeDialogueEvent({ reason: DialogueEventReason.DialogueContextEnded }),
      );

      expect(scheduler.activeDialogueSessionId).toBeNull();
    });

    it("TerritoryChanged ends session", () => {
      const { scheduler } = makeScheduler();
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.handleDialogueEvent(
        makeDialogueEvent({ reason: DialogueEventReason.TerritoryChanged }),
      );

      expect(scheduler.activeDialogueSessionId).toBeNull();
    });

    it("LoggedOut ends session", () => {
      const { scheduler } = makeScheduler();
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.LoggedOut }));

      expect(scheduler.activeDialogueSessionId).toBeNull();
    });
  });

  describe("Flavor lane", () => {
    it("ignores flavor safely when no flavor player is available", () => {
      const scheduler = new AudioScheduler(new FakePlayer(), new FakePlayer(), [], {
        flavorPoolSize: 0,
      });
      expect(() => scheduler.enqueue(makeRequest({ audioClass: "flavor" }))).not.toThrow();
      expect(scheduler.activeFlavorCount).toBe(0);
    });

    it("starts flavor immediately", () => {
      const { scheduler, flavorPlayers } = makeScheduler();
      const req = makeRequest({ audioClass: "flavor" });

      scheduler.enqueue(req);

      expect(flavorPlayers[0].currentRequest?.id).toBe(req.id);
    });

    it("never queues flavor", () => {
      const { scheduler } = makeScheduler();
      const req1 = makeRequest({ audioClass: "flavor" });
      const req2 = makeRequest({ audioClass: "flavor" });
      const req3 = makeRequest({ audioClass: "flavor" });
      const req4 = makeRequest({ audioClass: "flavor" });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);
      scheduler.enqueue(req3);
      scheduler.enqueue(req4);

      // pool of 3, 4th evicts oldest
      expect(scheduler.activeFlavorCount).toBe(3);
    });

    it("evicts oldest flavor when pool is full", () => {
      const { scheduler, flavorPlayers } = makeScheduler();
      const req1 = makeRequest({
        audioClass: "flavor",
        tts: { text: "a", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req2 = makeRequest({
        audioClass: "flavor",
        tts: { text: "b", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req3 = makeRequest({
        audioClass: "flavor",
        tts: { text: "c", voiceOverrides: {}, speechSettingsMode: "account" },
      });
      const req4 = makeRequest({
        audioClass: "flavor",
        tts: { text: "d", voiceOverrides: {}, speechSettingsMode: "account" },
      });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);
      scheduler.enqueue(req3);

      // req4 should evict oldest (req1)
      scheduler.enqueue(req4);

      const texts = new Set([0, 1, 2].map((i) => flavorPlayers[i].currentRequest?.tts.text));
      expect(texts.has("a")).toBe(false);
      expect(texts.has("d")).toBe(true);
    });

    it("discards flavor during dialogue session", () => {
      const { scheduler, flavorPlayers } = makeScheduler();
      const flavorReq = makeRequest({ audioClass: "flavor" });

      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.enqueue(flavorReq);

      expect(flavorPlayers[0].currentRequest).toBeNull();
      expect(scheduler.activeFlavorCount).toBe(0);
    });
  });

  describe("Cancellation", () => {
    it("keeps 100 pending NPC requests and rejects the newest on overflow", () => {
      const npcPlayer = new FakePlayer();
      const chatPlayer = new FakePlayer();
      const scheduler = new AudioScheduler(npcPlayer, chatPlayer, [], { maxNpcQueue: 100 });
      const first = makeRequest({ audioClass: "npc" });
      scheduler.enqueue(first);
      const pending = Array.from({ length: 101 }, () => makeRequest({ audioClass: "npc" }));
      for (const request of pending) scheduler.enqueue(request);
      expect(scheduler.npcQueueLength).toBe(100);
      expect(scheduler.rejectedNpcCountValue).toBe(1);
      expect(npcPlayer.currentRequest?.id).toBe(first.id);
    });

    it("TextToTalk NPC cancellation stops current and discards pending NPC only", () => {
      const { scheduler, npcPlayer, chatPlayer } = makeScheduler();
      const first = makeRequest({ audioClass: "npc" });
      scheduler.enqueue(first);
      scheduler.enqueue(makeRequest({ audioClass: "npc" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      scheduler.cancel("npc");
      expect(npcPlayer.currentRequest).toBeNull();
      expect(scheduler.npcQueueLength).toBe(0);
      expect(chatPlayer.currentRequest).not.toBeNull();
    });

    it("interleave ignores sessions and limits chat to three consecutive jobs while NPC waits", async () => {
      const { scheduler, chatPlayer, npcPlayer } = makeScheduler("interleave");
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      const npc = makeRequest({ audioClass: "npc" });
      scheduler.enqueue(npc);
      for (let i = 0; i < 4; i++) {
        expect(chatPlayer.currentRequest).not.toBeNull();
        chatPlayer.completeNext();
        await flush();
      }
      expect(npcPlayer.currentRequest?.id).toBe(npc.id);
    });

    it("does not count chats started before NPC work began against interleave's allowance", async () => {
      const { scheduler, chatPlayer, npcPlayer } = makeScheduler("interleave");
      const oldChat = makeRequest({ audioClass: "chat" });
      scheduler.enqueue(oldChat);
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      const npc = makeRequest({ audioClass: "npc" });
      scheduler.enqueue(npc);
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));

      // The active chat started before NPC was waiting. Three later chats are allowed.
      for (let i = 0; i < 4; i++) {
        chatPlayer.completeNext();
        await flush();
      }
      expect(npcPlayer.currentRequest?.id).toBe(npc.id);
    });

    it("gives queued chat a turn after each NPC while multiple NPCs wait", async () => {
      const npcPlayer = new FakePlayer();
      const chatPlayer = new FakePlayer();
      const scheduler = new AudioScheduler(npcPlayer, chatPlayer, [], {
        chatDuringDialogue: "interleave",
        maxChatQueue: 10,
      });
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      const chats = Array.from({ length: 5 }, () => makeRequest({ audioClass: "chat" }));
      for (const chat of chats) scheduler.enqueue(chat);
      const npc1 = makeRequest({ audioClass: "npc" });
      const npc2 = makeRequest({ audioClass: "npc" });
      scheduler.enqueue(npc1);
      scheduler.enqueue(npc2);

      // One already-playing chat wasn't started while NPCs waited. Three more may run first.
      for (let i = 0; i < 4; i++) {
        chatPlayer.completeNext();
        await flush();
      }
      expect(npcPlayer.currentRequest?.id).toBe(npc1.id);
      npcPlayer.completeNext();
      await flush();
      expect(chatPlayer.currentRequest?.id).toBe(chats[3].id);
      expect(scheduler.npcQueueLength).toBe(1);
      chatPlayer.completeNext();
      await flush();
      expect(chatPlayer.currentRequest?.id).toBe(chats[4].id);
      chatPlayer.completeNext();
      await flush();
      expect(npcPlayer.currentRequest?.id).toBe(npc2.id);
    });

    it("does not expire queued chat in interleave mode", async () => {
      const { scheduler, chatPlayer, advanceTime } = makeScheduler("interleave");
      const first = makeRequest({ audioClass: "chat" });
      const second = makeRequest({ audioClass: "chat" });
      scheduler.enqueue(first);
      scheduler.enqueue(second);
      advanceTime(6000);
      chatPlayer.completeNext();
      await flush();
      expect(chatPlayer.currentRequest?.id).toBe(second.id);
    });

    it("wakes a blocked queue when switching to interleave and preserves interrupted chat FIFO priority", async () => {
      const { scheduler, chatPlayer, npcPlayer, setMode } = makeScheduler("interrupt");
      const interrupted = makeRequest({ audioClass: "chat" });
      const queued = makeRequest({ audioClass: "chat" });
      scheduler.enqueue(interrupted);
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.enqueue(queued);
      const npc1 = makeRequest({ audioClass: "npc" });
      const npc2 = makeRequest({ audioClass: "npc" });
      scheduler.enqueue(npc1);
      scheduler.enqueue(npc2);
      expect(chatPlayer.currentRequest).toBeNull();
      expect(npcPlayer.currentRequest?.id).toBe(npc1.id);

      setMode("interleave");
      expect(npcPlayer.currentRequest?.id).toBe(npc1.id);
      npcPlayer.completeNext();
      await flush();
      expect(chatPlayer.currentRequest?.id).toBe(interrupted.id);

      // Updating the setting while a clip is active must not preempt that clip.
      setMode("finish-current");
      expect(chatPlayer.currentRequest?.id).toBe(interrupted.id);
      chatPlayer.completeNext();
      await flush();
      expect(npcPlayer.currentRequest?.id).toBe(npc2.id);
      npcPlayer.completeNext();
      await flush();
      scheduler.handleDialogueEvent(
        makeDialogueEvent({
          eventType: IpcEventType.NpcDialogueSessionEnded,
          reason: DialogueEventReason.DialogueContextEnded,
        }),
      );
      await flush();
      expect(chatPlayer.currentRequest?.id).toBe(queued.id);
    });

    it("cancel('npc') stops NPC only", () => {
      const { scheduler, npcPlayer, chatPlayer } = makeScheduler();
      scheduler.enqueue(makeRequest({ audioClass: "npc" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));

      scheduler.cancel("npc");

      expect(npcPlayer.currentRequest).toBeNull();
      expect(chatPlayer.currentRequest).not.toBeNull();
    });

    it("NPC cancellation does not stop chat or flavor", () => {
      const { scheduler, npcPlayer, chatPlayer, flavorPlayers } = makeScheduler();
      scheduler.enqueue(makeRequest({ audioClass: "flavor" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));

      scheduler.cancel("npc");

      expect(npcPlayer.currentRequest).toBeNull();
      expect(chatPlayer.currentRequest).not.toBeNull();
      expect(flavorPlayers[0].currentRequest).not.toBeNull();
      expect(scheduler.activeFlavorCount).toBe(1);
    });

    it("cancel('chat') stops chat and clears queue", () => {
      const { scheduler, chatPlayer, npcPlayer } = makeScheduler();
      scheduler.enqueue(makeRequest({ audioClass: "npc" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));

      scheduler.cancel("chat");

      expect(chatPlayer.currentRequest).toBeNull();
      expect(scheduler.chatQueueLength).toBe(0);
      expect(scheduler.interruptedChatRequest).toBeNull();
      expect(npcPlayer.currentRequest).not.toBeNull();
    });

    it("cancel('flavor') stops all flavor", () => {
      const { scheduler } = makeScheduler();
      scheduler.enqueue(makeRequest({ audioClass: "flavor" }));
      scheduler.enqueue(makeRequest({ audioClass: "flavor" }));

      scheduler.cancel("flavor");

      expect(scheduler.activeFlavorCount).toBe(0);
    });

    it("cancel('all') stops everything", () => {
      const { scheduler, npcPlayer, chatPlayer } = makeScheduler();
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      const protectedSession = scheduler.activeDialogueSessionId;
      scheduler.enqueue(makeRequest({ audioClass: "npc" }));
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));
      scheduler.enqueue(makeRequest({ audioClass: "flavor" }));

      scheduler.cancel("all");

      expect(npcPlayer.currentRequest).toBeNull();
      expect(chatPlayer.currentRequest).toBeNull();
      expect(scheduler.chatQueueLength).toBe(0);
      expect(scheduler.interruptedChatRequest).toBeNull();
      expect(scheduler.activeFlavorCount).toBe(0);
      expect(scheduler.activeDialogueSessionId).toBe(protectedSession);
    });

    it("reset clears dialogue protection after stopping all audio", () => {
      const { scheduler } = makeScheduler();
      scheduler.handleDialogueEvent(makeDialogueEvent({ reason: DialogueEventReason.AddonShown }));
      scheduler.reset();
      expect(scheduler.activeDialogueSessionId).toBeNull();
    });
  });

  describe("Stale callback safety", () => {
    it("stale NPC completion cannot clear replacement", async () => {
      const { scheduler, npcPlayer } = makeScheduler();
      const req1 = makeRequest({ audioClass: "npc" });
      const req2 = makeRequest({ audioClass: "npc" });

      scheduler.enqueue(req1);

      scheduler.enqueue(req2);
      scheduler.skipCurrent();

      // A late completion after actual cancellation cannot clear the replacement.
      npcPlayer.complete(req1.id);
      await flush();

      // NPC should still be active with req2
      expect(npcPlayer.currentRequest?.id).toBe(req2.id);
    });

    it("stale chat completion cannot clear replacement", async () => {
      const { scheduler, chatPlayer } = makeScheduler();
      const req1 = makeRequest({ audioClass: "chat" });
      const req2 = makeRequest({ audioClass: "chat" });

      scheduler.enqueue(req1);
      scheduler.enqueue(req2);
      chatPlayer.completeNext(); // req1 finishes
      await flush();

      expect(chatPlayer.currentRequest?.id).toBe(req2.id);
    });
  });

  describe("Skip current", () => {
    it("skips only the active foreground clip and advances NPC FIFO", async () => {
      const { scheduler, npcPlayer, chatPlayer } = makeScheduler();
      const first = makeRequest({ audioClass: "npc" });
      const second = makeRequest({ audioClass: "npc" });
      scheduler.enqueue(first);
      scheduler.enqueue(second);
      scheduler.enqueue(makeRequest({ audioClass: "chat" }));

      scheduler.skipCurrent();
      await flush();

      expect(npcPlayer.currentRequest?.id).toBe(second.id);
      expect(chatPlayer.currentRequest).toBeNull();
    });
  });
});
