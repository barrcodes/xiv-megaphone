import type { WebContents } from "electron";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type WebSocket from "ws";
import { TtsSocket } from "./tts-socket";

// Mock ws module
const mockWsOn = vi.fn();
const mockWsClose = vi.fn();
const mockWsRemoveAllListeners = vi.fn();
let mockWsOnMessage: ((data: WebSocket.Data) => void) | null = null;
let mockWsOnOpen: (() => void) | null = null;

vi.mock("ws", () => ({
  default: vi.fn(function FakeWebSocket() {
    return {
      on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
        if (event === "message") mockWsOnMessage = handler as (data: WebSocket.Data) => void;
        if (event === "open") mockWsOnOpen = handler as () => void;
        if (event === "close") mockWsOn("close", handler);
        if (event === "error") mockWsOn("error", handler);
      }),
      close: mockWsClose,
      removeAllListeners: mockWsRemoveAllListeners,
    };
  }),
}));

const mockPlaybackIpc = {
  createStream: vi.fn(),
  cancel: vi.fn(),
  sendDialogueEvent: vi.fn(),
};

vi.mock("./playback-ipc", () => ({
  PlaybackIpc: vi.fn(function FakePlaybackIpc() {
    return mockPlaybackIpc;
  }),
}));

function makeWebContents() {
  return { isDestroyed: vi.fn(() => false) };
}

describe("TtsSocket", () => {
  let onConnected: ReturnType<typeof vi.fn>;
  let onDisconnected: ReturnType<typeof vi.fn>;
  let webContents: ReturnType<typeof makeWebContents>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockWsOnMessage = null;
    mockWsOnOpen = null;
    onConnected = vi.fn();
    onDisconnected = vi.fn();
    webContents = makeWebContents();
  });

  function createSocket() {
    const socket = new TtsSocket({
      port: 12345,
      webContents: webContents as unknown as WebContents,
      onConnected: onConnected as () => void,
      onDisconnected: onDisconnected as () => void,
    });
    // Simulate WebSocket open so connection is ready
    // SocketManager constructor calls connect() which calls new WebSocket
    // The mock WebSocket will have registered the "open" handler
    // We need to trigger it
    return socket;
  }

  describe("Say message handling", () => {
    it("classifies AddonTalk as npc", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "AddonTalk",
          Payload: "Hello NPC",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          audioClass: "npc",
          tts: expect.objectContaining({
            text: "Hello NPC",
            audioClass: "npc",
          }),
        }),
      );
    });

    it("classifies Chat as chat", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "Chat",
          Payload: "Hello chat",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          audioClass: "chat",
          tts: expect.objectContaining({ audioClass: "chat" }),
        }),
      );
    });

    it("classifies AddonBattleTalk as npc", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "AddonBattleTalk",
          Payload: "Battle cry!",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          audioClass: "npc",
          tts: expect.objectContaining({ audioClass: "npc" }),
        }),
      );
    });

    it.each([
      ["NPCDialogue", 61],
      ["NPCDialogueAnnouncements", 68],
    ])("classifies ChatType.%s as npc", (_name, chatType) => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "Chat",
          ChatType: chatType,
          Payload: "Game-world speech",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          audioClass: "npc",
          source: "Chat",
          chatType,
          tts: expect.objectContaining({
            audioClass: "npc",
            source: "Chat",
            chatType,
          }),
        }),
      );
    });

    it("discards unclassified sources", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "SomeOtherSource",
          Payload: "ignored",
        }),
      );

      expect(mockPlaybackIpc.createStream).not.toHaveBeenCalled();
    });

    it("generates unique request IDs and receivedAt timestamps", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "AddonTalk",
          Payload: "first",
        }),
      );
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "AddonTalk",
          Payload: "second",
        }),
      );

      const calls = mockPlaybackIpc.createStream.mock.calls;
      expect(calls).toHaveLength(2);
      expect(calls[0][0].id).not.toBe(calls[1][0].id);
      expect(typeof calls[0][0].receivedAt).toBe("number");
      expect(typeof calls[1][0].receivedAt).toBe("number");
    });

    it("forwards the original raw payload separately from normalized text", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "AddonTalk",
          Payload: "What",
          RawPayload: "W-W-What",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          tts: expect.objectContaining({
            text: "What",
            rawPayload: "W-W-What",
          }),
        }),
      );
    });

    it("falls back to the payload when raw payload is unavailable", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "AddonTalk",
          Payload: "Legacy payload",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          tts: expect.objectContaining({ rawPayload: "Legacy payload" }),
        }),
      );
    });

    it("forwards speaker, gender, race, volume, language, and chat metadata", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "Chat",
          ChatType: 10,
          Speaker: "PlayerName",
          SpeakerWorld: "Kraken",
          ModelCharaId: 15,
          Race: "Hyur",
          Gender: "Male",
          Voice: { Name: "en-US-Wavenet-D" },
          Language: "Japanese",
          Volume: 0.8,
          Payload: "Hello with metadata",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          source: "Chat",
          chatType: 10,
          tts: expect.objectContaining({
            text: "Hello with metadata",
            speaker: "playername",
            speakerWorld: "Kraken",
            modelCharaId: 15,
            gender: "male",
            race: "hyur",
            language: "Japanese",
            volume: 0.8,
          }),
        }),
      );
    });

    it("treats None and Unknown character metadata as missing", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "Chat",
          ChatType: 27,
          Speaker: "Walter White",
          SpeakerWorld: "Kraken",
          Race: "Unknown",
          Gender: "None",
          Voice: { Name: "None" },
          Payload: "FISH",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          tts: expect.objectContaining({
            speaker: "walter white",
            speakerWorld: "Kraken",
            race: undefined,
            gender: undefined,
          }),
        }),
      );
    });

    it("uses account settings mode without sending voice overrides", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "AddonTalk",
          Payload: "override test",
        }),
      );

      expect(mockPlaybackIpc.createStream).toHaveBeenCalledWith(
        expect.objectContaining({
          tts: expect.objectContaining({ speechSettingsMode: "account" }),
        }),
      );
      expect(mockPlaybackIpc.createStream.mock.calls[0][0].tts).not.toHaveProperty(
        "voiceOverrides",
      );
    });
  });

  describe("Cancel message handling", () => {
    it("sends cancel with NPC scope", () => {
      createSocket();
      mockWsOnMessage?.(JSON.stringify({ Type: "Cancel" }));

      expect(mockPlaybackIpc.cancel).toHaveBeenCalledWith({ scope: "npc" });
    });
  });

  describe("DialogueEvent message handling", () => {
    it("forwards valid dialogue events", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Event",
          EventType: "NpcDialogueSessionStarted",
          EventSessionId: "s1",
          Source: "AddonTalk",
          EventReason: 1,
        }),
      );

      expect(mockPlaybackIpc.sendDialogueEvent).toHaveBeenCalledWith({
        eventType: "NpcDialogueSessionStarted",
        sessionId: "s1",
        source: "AddonTalk",
        reason: 1,
      });
    });

    it("accepts the plugin Event envelope for dialogue events", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Event",
          EventType: "NpcDialogueSessionStarted",
          EventSessionId: "s1",
          Source: "AddonTalk",
          EventReason: 1,
        }),
      );

      expect(mockPlaybackIpc.sendDialogueEvent).toHaveBeenCalledWith({
        eventType: "NpcDialogueSessionStarted",
        sessionId: "s1",
        source: "AddonTalk",
        reason: 1,
      });
    });

    it("accepts enum value zero for the dialogue event reason", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Event",
          EventType: "NpcDialogueSessionStarted",
          EventSessionId: "s1",
          Source: "AddonTalk",
          EventReason: 0,
        }),
      );

      expect(mockPlaybackIpc.sendDialogueEvent).toHaveBeenCalledWith({
        eventType: "NpcDialogueSessionStarted",
        sessionId: "s1",
        source: "AddonTalk",
        reason: 0,
      });
    });

    it("ignores dialogue events missing required fields", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "DialogueEvent",
          EventType: "event",
          // Missing EventSessionId
          Source: "AddonTalk",
          EventReason: 1,
        }),
      );

      expect(mockPlaybackIpc.sendDialogueEvent).not.toHaveBeenCalled();
    });
  });

  describe("unknown message types", () => {
    it("ignores unknown message types", () => {
      createSocket();
      mockWsOnMessage?.(JSON.stringify({ Type: "UnknownType" }));

      expect(mockPlaybackIpc.createStream).not.toHaveBeenCalled();
      expect(mockPlaybackIpc.cancel).not.toHaveBeenCalled();
      expect(mockPlaybackIpc.sendDialogueEvent).not.toHaveBeenCalled();
    });
  });

  describe("connection callbacks", () => {
    it("calls onConnected when WebSocket opens", () => {
      createSocket();
      mockWsOnOpen?.();

      expect(onConnected).toHaveBeenCalled();
    });
  });

  describe("order preservation", () => {
    it("handles messages in arrival order", () => {
      createSocket();
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "Chat",
          Payload: "first",
        }),
      );
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Cancel",
        }),
      );
      mockWsOnMessage?.(
        JSON.stringify({
          Type: "Say",
          Source: "Chat",
          Payload: "after cancel",
        }),
      );

      expect(mockPlaybackIpc.createStream.mock.calls).toHaveLength(2);
      expect(mockPlaybackIpc.createStream.mock.calls[0][0].tts.text).toBe("first");
      expect(mockPlaybackIpc.createStream.mock.calls[1][0].tts.text).toBe("after cancel");
      expect(mockPlaybackIpc.cancel).toHaveBeenCalledTimes(1);
    });
  });
});
