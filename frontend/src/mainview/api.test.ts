import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "./lib/supabase";

vi.mock("./lib/supabase", () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}));

vi.mock("./telemetry", () => ({
  context: { active: vi.fn() },
  propagation: { inject: vi.fn() },
  tracer: {
    startActiveSpan: vi.fn((_name, _options, callback) =>
      callback({
        setAttributes: vi.fn(),
        setAttribute: vi.fn(),
        setStatus: vi.fn(),
        recordException: vi.fn(),
        end: vi.fn(),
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
            voiceOverrides: {},
            lexicon: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    const { patchSpeechSettings } = await import("./api");
    const draft = { speakingRate: 1.25, voiceOverrides: {}, lexicon: [] };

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
