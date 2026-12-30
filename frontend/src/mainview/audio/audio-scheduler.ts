import { env } from "../../shared/env";
import type { CancelScope, DialogueEvent, PlaybackRequest } from "../../shared/playback";
import { IpcEventType } from "../../shared/playback";
import type { ChatDuringDialogue } from "../../shared/types";

export type StreamPlayerResult =
  | { kind: "completed" }
  | { kind: "cancelled" }
  | { kind: "errored"; error: Error };

export interface StreamPlayback {
  jobId: string;
  finished: Promise<StreamPlayerResult>;
  cancel(): void;
}

export interface IPlayer {
  play(request: PlaybackRequest): StreamPlayback;
  cancel(): void;
}

interface ActiveJob {
  request: PlaybackRequest;
  playback: StreamPlayback;
  resumeAttempts: number;
}

interface QueuedChat {
  request: PlaybackRequest;
  enteredAt: number;
  resumeAttempts: number;
}

interface FlavorSlot {
  request: PlaybackRequest;
  playback: StreamPlayback;
  player: IPlayer;
  startedAt: number;
}

export interface SchedulerOptions {
  maxChatQueue: number;
  maxChatAgeMs: number;
  maxChatResumeAttempts: number;
  flavorPoolSize: number;
  maxNpcQueue: number;
  now?: () => number;
  chatDuringDialogue?: ChatDuringDialogue;
  onChange?: () => void;
}

const DEFAULT_OPTIONS: SchedulerOptions = {
  maxChatQueue: 10,
  maxChatAgeMs: 30_000,
  maxChatResumeAttempts: 3,
  flavorPoolSize: 3,
  maxNpcQueue: 100,
  chatDuringDialogue: "finish-current",
  now: () => Date.now(),
};

export class AudioScheduler {
  private npcPlayer: IPlayer;
  private chatPlayer: IPlayer;
  private flavorPlayers: IPlayer[];
  private opts: Required<SchedulerOptions>;
  private activeNpc: ActiveJob | null = null;
  private activeDialogueSession: { sessionId: string; source: string } | null = null;
  private activeChat: ActiveJob | null = null;
  private interruptedChat: {
    request: PlaybackRequest;
    resumeAttempts: number;
    enteredAt: number;
  } | null = null;
  private chatQueue: QueuedChat[] = [];
  private npcQueue: PlaybackRequest[] = [];
  private activeFlavor: FlavorSlot[] = [];
  private interleaveChatsWhileNpcWaiting = 0;
  private rejectedNpcCount = 0;
  private lastUiSignature = "";
  private chatDuringDialogue: ChatDuringDialogue;

  constructor(
    npcPlayer: IPlayer,
    chatPlayer: IPlayer,
    flavorPlayers: IPlayer[],
    opts?: Partial<SchedulerOptions>,
  ) {
    this.npcPlayer = npcPlayer;
    this.chatPlayer = chatPlayer;
    this.flavorPlayers = flavorPlayers;
    this.opts = { ...DEFAULT_OPTIONS, ...opts } as Required<SchedulerOptions>;
    this.chatDuringDialogue = this.opts.chatDuringDialogue;
  }

  get activeDialogueSessionId(): string | null {
    return this.activeDialogueSession?.sessionId ?? null;
  }
  get chatQueueLength(): number {
    return this.chatQueue.length;
  }
  get npcQueueLength(): number {
    return this.npcQueue.length;
  }
  get rejectedNpcCountValue(): number {
    return this.rejectedNpcCount;
  }
  get npcQueueFull(): boolean {
    return this.npcQueue.length >= this.opts.maxNpcQueue && this.rejectedNpcCount > 0;
  }
  get activeFlavorCount(): number {
    return this.activeFlavor.length;
  }
  get currentRequest(): PlaybackRequest | null {
    return this.activeNpc?.request ?? this.activeChat?.request ?? null;
  }
  get hasActiveNpc(): boolean {
    return this.activeNpc !== null;
  }
  get interruptedChatRequest(): PlaybackRequest | null {
    return this.interruptedChat?.request ?? null;
  }

  enqueue(request: PlaybackRequest): void {
    if (request.audioClass === "npc") {
      if (
        this.activeNpc?.request.id !== request.id &&
        !this.npcQueue.some((r) => r.id === request.id)
      ) {
        if (this.npcQueue.length < this.opts.maxNpcQueue) this.npcQueue.push(request);
        else this.rejectedNpcCount += 1;
      }
      this.cancelFlavor();
      if (this.chatDuringDialogue === "interrupt" && this.activeChat) this.interruptActiveChat();
      this.pump();
    } else if (request.audioClass === "chat") {
      if (
        this.activeChat?.request.id !== request.id &&
        !this.chatQueue.some((r) => r.request.id === request.id)
      ) {
        if (this.chatQueue.length >= this.opts.maxChatQueue) this.chatQueue.shift();
        this.chatQueue.push({ request, enteredAt: this.opts.now(), resumeAttempts: 0 });
      }
      this.pump();
    } else {
      this.enqueueFlavor(request);
    }
    this.changed();
  }

  handleDialogueEvent(event: DialogueEvent): void {
    if (event.eventType === IpcEventType.NpcDialogueSessionStarted) {
      if (event.sessionId && this.activeDialogueSession?.sessionId !== event.sessionId) {
        this.activeDialogueSession = { sessionId: event.sessionId, source: event.source };
        if (this.chatDuringDialogue === "interrupt" && this.activeChat) this.interruptActiveChat();
      }
    } else if (
      event.eventType === IpcEventType.NpcDialogueSessionEnded &&
      this.activeDialogueSession?.sessionId === event.sessionId
    ) {
      this.activeDialogueSession = null;
    }
    this.pump();
    this.changed();
  }

  setChatDuringDialogue(mode: ChatDuringDialogue): void {
    // pump() is a no-op while a clip is playing, so a setting edit only affects idle scheduling.
    this.chatDuringDialogue = mode;
    this.pump();
    this.changed();
  }

  transportDisconnected(): void {
    if (!this.activeDialogueSession) return;
    this.activeDialogueSession = null;
    this.pump();
    this.changed();
  }

  cancel(scope: CancelScope): void {
    if (scope === "npc" || scope === "all") this.clearNpc();
    if (scope === "chat" || scope === "all") {
      this.cancelActiveChat();
      this.interruptedChat = null;
      this.chatQueue = [];
    }
    if (scope === "flavor" || scope === "all") this.cancelFlavor();
    this.pump();
    this.changed();
  }

  reset(): void {
    this.activeDialogueSession = null;
    this.cancel("all");
  }

  skipCurrent(): void {
    if (this.activeNpc) {
      this.activeNpc.playback.cancel();
      this.activeNpc = null;
    } else if (this.activeChat) {
      this.activeChat.playback.cancel();
      this.activeChat = null;
    }
    this.pump();
    this.clearRejectedNpcIfIdle();
    this.changed();
  }

  private clearNpc(): void {
    this.activeNpc?.playback.cancel();
    this.activeNpc = null;
    this.npcQueue = [];
    this.interleaveChatsWhileNpcWaiting = 0;
    this.rejectedNpcCount = 0;
  }

  private clearRejectedNpcIfIdle(): void {
    if (!this.activeNpc && this.npcQueue.length === 0) this.rejectedNpcCount = 0;
  }

  private cancelActiveChat(): void {
    this.activeChat?.playback.cancel();
    this.activeChat = null;
  }

  private interruptActiveChat(): void {
    const active = this.activeChat;
    if (!active) return;
    this.activeChat = null;
    if (active.resumeAttempts < this.opts.maxChatResumeAttempts) {
      this.interruptedChat = {
        request: active.request,
        resumeAttempts: active.resumeAttempts,
        enteredAt: this.opts.now(),
      };
    }
    active.playback.cancel();
  }

  private pump(): void {
    if (this.activeChat || this.activeNpc) return;
    const mode = this.chatDuringDialogue;
    if (mode === "interleave" && this.interruptedChat) {
      const interrupted = this.interruptedChat;
      this.interruptedChat = null;
      if (this.opts.maxChatQueue > 0) {
        if (this.chatQueue.length >= this.opts.maxChatQueue) this.chatQueue.pop();
        this.chatQueue.unshift({
          request: interrupted.request,
          enteredAt: interrupted.enteredAt,
          resumeAttempts: interrupted.resumeAttempts + 1,
        });
      }
    }
    if (mode !== "interleave") {
      const now = this.opts.now();
      this.chatQueue = this.chatQueue.filter(
        (entry) => now - entry.enteredAt <= this.opts.maxChatAgeMs,
      );
    }
    if (mode === "interleave") {
      if (
        this.chatQueue.length &&
        (this.npcQueue.length === 0 || this.interleaveChatsWhileNpcWaiting < 3)
      ) {
        const nextChat = this.chatQueue.shift();
        if (nextChat) {
          this.startChat(nextChat.request, nextChat.resumeAttempts);
          if (this.npcQueue.length > 0) this.interleaveChatsWhileNpcWaiting += 1;
        }
        return;
      }
      if (this.npcQueue.length) {
        this.startNextNpc();
        return;
      }
      return;
    }

    if (this.npcQueue.length) {
      this.startNextNpc();
      return;
    }
    if (this.activeDialogueSession) return;
    if (this.interruptedChat) {
      const interrupted = this.interruptedChat;
      this.interruptedChat = null;
      if (
        this.opts.now() - interrupted.enteredAt <= this.opts.maxChatAgeMs &&
        interrupted.resumeAttempts < this.opts.maxChatResumeAttempts
      ) {
        this.startChat(interrupted.request, interrupted.resumeAttempts + 1);
        return;
      }
    }
    const next = this.chatQueue.shift();
    if (next) this.startChat(next.request, 0);
  }

  private startNpc(request: PlaybackRequest): void {
    this.interleaveChatsWhileNpcWaiting = 0;
    const playback = this.npcPlayer.play(request);
    this.activeNpc = { request, playback, resumeAttempts: 0 };
    playback.finished.then(() => {
      if (this.activeNpc?.playback !== playback) return;
      this.activeNpc = null;
      this.pump();
      this.clearRejectedNpcIfIdle();
      this.changed();
    });
  }

  private startNextNpc(): void {
    const nextNpc = this.npcQueue.shift();
    if (nextNpc) this.startNpc(nextNpc);
  }

  private startChat(request: PlaybackRequest, resumeAttempts: number): void {
    const playback = this.chatPlayer.play(request);
    this.activeChat = { request, playback, resumeAttempts };
    playback.finished.then(() => {
      if (this.activeChat?.playback !== playback) return;
      this.activeChat = null;
      this.pump();
      this.changed();
    });
  }

  private enqueueFlavor(request: PlaybackRequest): void {
    if (this.activeNpc || this.npcQueue.length || this.activeDialogueSession) return;
    if (this.activeFlavor.some((s) => s.request.id === request.id)) return;
    const player =
      this.activeFlavor.length < this.opts.flavorPoolSize
        ? this.flavorPlayers.find(
            (candidate) => !this.activeFlavor.some((s) => s.player === candidate),
          )
        : null;
    if (!player) {
      if (this.activeFlavor.length === 0) return;
      const oldest = this.activeFlavor.reduce((a, b) => (a.startedAt <= b.startedAt ? a : b));
      oldest.playback.cancel();
      this.activeFlavor = this.activeFlavor.filter((s) => s !== oldest);
      this.startFlavor(request, oldest.player);
      return;
    }
    this.startFlavor(request, player);
  }

  private startFlavor(request: PlaybackRequest, player: IPlayer): void {
    const playback = player.play(request);
    const slot = { request, playback, player, startedAt: this.opts.now() };
    this.activeFlavor.push(slot);
    playback.finished.then(() => {
      this.activeFlavor = this.activeFlavor.filter((s) => s.playback !== playback);
      this.changed();
    });
  }

  private cancelFlavor(): void {
    for (const slot of this.activeFlavor) slot.playback.cancel();
    this.activeFlavor = [];
  }

  private changed(): void {
    const current = this.currentRequest;
    const signature = [
      this.npcQueue.length,
      this.rejectedNpcCount,
      current?.id ?? "",
      current?.audioClass ?? "",
      this.activeNpc !== null,
    ].join(":");
    if (signature !== this.lastUiSignature) {
      this.lastUiSignature = signature;
      this.opts.onChange?.();
    }
    if (env.VITE_DEBUG) {
      const ids = [
        this.activeNpc?.request.id,
        this.activeChat?.request.id,
        ...this.npcQueue.map((r) => r.id),
        ...this.chatQueue.map((r) => r.request.id),
      ].filter(Boolean);
      if (new Set(ids).size !== ids.length)
        console.warn("Invariant violation: duplicate scheduled playback IDs");
    }
  }
}
