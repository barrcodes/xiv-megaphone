# TTS Streaming

## Client Flow

```
FFXIV Plugin (TextToTalk)
    │
    │ WebSocket
    ▼
Main Process (TtsSocket → PlaybackIpc)
    │
    │ IPC (createStream / dialogueEvent / cancelStream)
    ▼
Renderer (AudioPlayer)
    │
    └─ AudioScheduler (classification, queuing, interruption)
         │
          ├─ npc → StreamPlayer (replacement)
          ├─ chat → StreamPlayer (FIFO + interruption + resume)
          └─ flavor → StreamPlayer[n] (concurrent pool + eviction)
```

## Step-by-Step

1. **FFXIV plugin** sends `IpcMessage` with type `"Say"` (dialogue line), `"Cancel"` (stop NPC playback), or `"Event"` (session lifecycle) over WebSocket
2. **Main process** `TtsSocket` receives the message:
   - `"Say"` → classifies game-world speech (`AddonTalk`, `AddonBattleTalk`, and `ChatType.NPCDialogue`/`NPCDialogueAnnouncements`) as `npc`; other `Chat` messages as `chat`; unsupported sources are dropped. It preserves `Payload` and `RawPayload` and forwards a `PlaybackRequest` via `PlaybackIpc.createStream()`. The IPC `Language` value is preserved in the TTS request.
   - `"Cancel"` → sends `CancelScopePayload` with `{ scope: "npc" }` via `PlaybackIpc.cancel()`; plugin cancellation never stops chat or flavor
    - `"Event"` → validates and forwards via `PlaybackIpc.sendDialogueEvent()`; the renderer uses `EventType` (`NpcDialogueSessionStarted` or `NpcDialogueSessionEnded`) as the session lifecycle discriminator and does not infer lifecycle from numeric `EventReason` values
3. **Renderer** `AudioPlayer` component receives the IPC events and forwards them to `AudioScheduler`
4. **AudioScheduler** applies class-specific policies:
    - **npc**: replaces any active NPC playback immediately, cancels active flavor, suppresses incoming flavor while active, and interrupts chat if active
   - **chat**: maintains a FIFO queue; active chat is interrupted during NPC dialogue sessions and resumed when the session ends; respects queue size (10) and age (30s) limits with up to 3 resume attempts
    - **flavor**: maintains a concurrent pool (default 3) using the oldest-first eviction strategy when at capacity; flavor is discarded during NPC playback or dialogue sessions
   - Dialogue session events (`NpcDialogueSessionStarted` and `NpcDialogueSessionEnded`) control chat suppression during NPC interactions
5. **StreamPlayer** handles the actual audio lifecycle:
     - Requests an audio stream in account settings mode and reads MP3 data via `ReadableStreamDefaultReader`. The request preserves the raw `source`, normalized `audioClass`, and dialogue language metadata. The backend applies the account's lexicon and voice changes; the player applies the saved speaking rate locally.
   - Feeds chunks into a `MediaSource` with `audio/mpeg` source buffer
   - Plays through `AudioContext` with a `GainNode` for volume and mute control
   - Includes stale-generation protection: old `play()` calls are ignored after a replacement
   - Tracks cleanup via a swappable cleanup function (upgraded when `AudioContext` and object URL are created)

## Direct POST Streaming Rollout

The direct-delivery path reuses the existing `MediaSource` playback pipeline. The desktop client sends the TTS request as `POST /tts/stream` with `Accept: audio/mpeg`; `X-Audio-Gain` carries the playback gain and the response's `X-Stream-Id` is read into `tts.stream_id` for trace correlation. The backend response is an incrementally delivered MP3 body. The desktop trace marks this path with `tts.delivery=direct`.

Roll out backend-first: deploy and verify the backend response contract before enabling direct delivery in the desktop client. Keep the existing JSON `POST /tts/stream` followed by `GET /tts/stream/:streamId` flow available for older clients. Do not remove that compatibility route as part of enabling direct delivery.

### Verification

- Confirm the direct POST returns `audio/mpeg`, a usable `X-Stream-Id`, and the requested gain behavior via `X-Audio-Gain`.
- Observe progressive playback while the response is still arriving; verify MP3 chunks append through `MediaSource` rather than waiting for a complete file.
- Cancel during generation and during playback. Confirm fetch abort and player cleanup, and distinguish a client disconnect from a successfully completed stream.
- Check billing at its existing commit boundary: cancellation before billing must not charge; cancellation after the spend must not be treated as a refund. Verify backend billing records rather than inferring from playback cancellation.
- Compare backend generation spans with desktop playback spans for direct POST and legacy POST/GET requests. Direct delivery uses a single POST request; legacy request counts and behavior remain unchanged.

### Metrics and Deferred Cleanup

Track direct and legacy deliveries separately using `tts.delivery`, request route/status, stream ID correlation, time to first audio, total response duration, cancellation/error counts, and billing outcomes. Do not expose raw user text, voice settings, or audio in logs. The stream ID is an operational correlation identifier, not user content.

Removing legacy JSON/GET support, deleting old client compatibility code, and any broader stream lifecycle cleanup are deferred until old-client usage is measured and the direct path is stable. Keep those cleanup tasks separate from rollout and preserve cancellation and billing semantics during any later removal.

## Audio Classes

| Class | Policy | Concurrency | Interruption |
|-------|--------|-------------|-------------|
| `npc` | Replacement | 1 | Replaces old NPC; interrupts chat |
| `chat` | FIFO queue | 1 | Interrupted during dialogue; auto-resumed |
| `flavor` | Pool + eviction | Pool size (3) | Oldest evicted when pool full |

Classification currently has no approved flavor source. Optional auditory texture should be added explicitly rather than treating unknown sources as flavor.

## Dialogue Session Events

| Event type | Action |
|--------|--------|
| `NpcDialogueSessionStarted` | Start dialogue session, interrupt active chat |
| `NpcDialogueSessionEnded` | End session, resume interrupted chat |

## Scoped Cancellation

The `cancel()` API supports scope filtering: `"npc"`, `"chat"`, `"flavor"`, or `"all"`. WebSocket plugin `Cancel` messages use only the `"npc"` scope. Chat and flavor scopes remain available to internal callers, while renderer teardown may use `"all"`. Cancelling chat also clears the queue and interrupted job. Cancelling flavor evicts all active slots. NPC startup independently cancels active flavor as part of its priority policy.

## Stale Playback Protection

Each `StreamPlayer.play()` call increments a generation counter (`gen`). Async callbacks check `gen !== this.gen` before acting, preventing stale completions from cleaning up a replaced playback. The scheduler additionally checks `playback.jobId` and playback object identity in completion watchers.

## Stream Lifecycle

- **Start**: `StreamPlayer` requests an audio stream and initializes the playback pipeline.
- **Stream**: MP3 data is read incrementally and appended to the `MediaSource` buffer.
- **Completion**: Reader EOF calls `MediaSource.endOfStream()`, but playback completes only after the audio element emits `ended`; buffered audio is not discarded at network EOF
- **Cancel**: AbortController aborts the HTTP fetch; cleanup removes the audio element, revokes the object URL, and closes the AudioContext
- **Error**: On failure, resolves as `{ kind: "errored", error }` or `{ kind: "cancelled" }` for AbortError
- **Cleanup**: Audio element is paused, detached from the DOM, and its source is cleared; AudioContext is closed; Blob URL is revoked; OpenTelemetry trace is finalized
