import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "./lib/supabase";

const telemetrySpan = vi.hoisted(() => ({
  setAttributes: vi.fn(),
  setAttribute: vi.fn(),
  setStatus: vi.fn(),
  recordException: vi.fn(),
  end: vi.fn(),
}));

vi.mock("./lib/supabase", () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}));

vi.mock("./telemetry", () => ({
  context: { active: vi.fn() },
  propagation: { inject: vi.fn() },
  tracer: {
    startActiveSpan: vi.fn((_name, _options, callback) =>
      callback({
        ...telemetrySpan,
      }),
    ),
  },
}));

describe("policy API", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("gets a policy at the language and policy ID path", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ content: "Terms", version: "1", versionId: "v1", language: "en" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    const { getPolicy } = await import("./api");

    await getPolicy("en", "privacy-policy");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/policies\/en\/privacy-policy$/),
    );
  });

  it("accepts both policy version IDs in the request body", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    const { acceptPolicies } = await import("./api");

    await acceptPolicies("tos-v1", "privacy-v2");

    const [, init] = fetchMock.mock.calls[0];
    expect(init).toMatchObject({
      method: "POST",
      body: JSON.stringify({ tosVersionId: "tos-v1", privacyPolicyVersionId: "privacy-v2" }),
    });
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
  });
});

describe("plan portal action API", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a typed error for the known stale scheduled-plan response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ code: "SCHEDULED_PLAN_CHANGE_STALE", error: "refresh account" }),
        {
          status: 409,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    const { createPlanPortalAction, StaleScheduledPlanChangeError } = await import("./api");

    await expect(createPlanPortalAction("cancel")).rejects.toBeInstanceOf(
      StaleScheduledPlanChangeError,
    );
  });

  it("does not expose arbitrary server errors for other portal-action failures", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ code: "INTERNAL_ERROR", error: "private server detail" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const { createPlanPortalAction } = await import("./api");

    await expect(createPlanPortalAction("cancel")).rejects.toThrow(
      "Failed to open plan confirmation: 409",
    );
    await expect(createPlanPortalAction("cancel")).rejects.not.toThrow("private server detail");
  });
});

describe("speech settings API", () => {
  it("defaults the chat mode when reading a document from an older backend", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          revision: 2,
          speakingRate: 1.25,
          voiceOverrides: {},
          lexicon: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const { getSpeechSettings } = await import("./api");
    await expect(getSpeechSettings("user-1")).resolves.toMatchObject({
      revision: 2,
      chatDuringDialogue: "finish-current",
    });
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: {
        session: {
          user: { id: "user-1" },
          access_token: "token",
        },
      },
    } as never);
  });

  it("loads friendly voice names from the authenticated TTS endpoint", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ voices: ["Sparda", "Victoria"] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const { getSpeechVoices } = await import("./api");

    await expect(getSpeechVoices("user-1")).resolves.toEqual(["Sparda", "Victoria"]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/tts\/voices$/),
      expect.objectContaining({ headers: expect.any(Headers) }),
    );
  });

  it("loads a selected voice sample from the authenticated TTS endpoint", async () => {
    const sample = new Blob([Uint8Array.from([1, 2, 3])], { type: "audio/mpeg" });
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(sample, { status: 200, headers: { "Content-Type": "audio/mpeg" } }),
      );
    const { getSpeechVoiceSample } = await import("./api");
    const controller = new AbortController();

    await expect(
      getSpeechVoiceSample("Sparda", "user-1", controller.signal),
    ).resolves.toMatchObject({
      type: "audio/mpeg",
      size: 3,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/tts\/voices\/sample\?voice=Sparda$/),
      expect.objectContaining({
        signal: controller.signal,
        headers: expect.any(Headers),
      }),
    );
  });

  it("sends the legacyImport marker only when explicitly requested", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            revision: 1,
            speakingRate: 1.25,
            chatDuringDialogue: "finish-current",
            voiceOverrides: {},
            lexicon: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    const { patchSpeechSettings } = await import("./api");
    const draft = {
      speakingRate: 1.25,
      chatDuringDialogue: "finish-current" as const,
      voiceOverrides: {},
      lexicon: [],
    };

    await patchSpeechSettings(draft, null, "user-1");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      ...draft,
      revision: null,
    });

    await patchSpeechSettings(draft, null, "user-1", true);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      ...draft,
      revision: null,
      legacyImport: true,
    });
  });
});

describe("direct TTS stream API", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: {
        session: {
          user: { id: "user-1" },
          access_token: "token",
        },
      },
    } as never);
  });

  it("starts the audio stream with one authenticated POST and returns its reader and gain", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([1, 2]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg", "X-Audio-Gain": "0.75", "X-Stream-Id": "s1" },
      }),
    );
    const { createStream } = await import("./api");
    const controller = new AbortController();
    const request = { text: "Hello", speechSettingsMode: "account" as const };
    const result = await createStream(request, "user-1", controller.signal);

    expect(result.gain).toBe(0.75);
    expect(result.reader).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/tts\/stream$/),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(request),
        signal: controller.signal,
        headers: expect.any(Headers),
      }),
    );
    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init?.headers).get("Accept")).toBe("audio/mpeg");
  });

  it("rejects invalid media or gain headers without retrying", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("not audio", {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Audio-Gain": "1" },
      }),
    );
    const { createStream } = await import("./api");

    await expect(
      createStream({ text: "Hello", speechSettingsMode: "account" }, "user-1"),
    ).rejects.toThrow("Invalid audio stream content type");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a blank gain header but accepts a numeric zero", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const { createStream } = await import("./api");
    const request = { text: "Hello", speechSettingsMode: "account" as const };
    fetchMock.mockResolvedValueOnce(
      new Response(new Uint8Array([1]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg", "X-Audio-Gain": " " },
      }),
    );
    await expect(createStream(request, "user-1")).rejects.toThrow("Invalid audio stream gain");

    fetchMock.mockResolvedValueOnce(
      new Response(new Uint8Array([1]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg", "X-Audio-Gain": "0" },
      }),
    );
    const result = await createStream(request, "user-1");
    expect(result.gain).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("records an intentional signal abort as cancellation, not an error", async () => {
    telemetrySpan.setAttribute.mockClear();
    telemetrySpan.recordException.mockClear();
    telemetrySpan.setStatus.mockClear();
    const controller = new AbortController();
    controller.abort();
    const abortError = new DOMException("The operation was aborted", "AbortError");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(abortError);
    const { createStream } = await import("./api");

    await expect(
      createStream({ text: "Hello", speechSettingsMode: "account" }, "user-1", controller.signal),
    ).rejects.toBe(abortError);

    expect(telemetrySpan.setAttribute).toHaveBeenCalledWith("tts.outcome", "cancelled");
    expect(telemetrySpan.recordException).not.toHaveBeenCalled();
    expect(telemetrySpan.setStatus).not.toHaveBeenCalled();
  });
});
