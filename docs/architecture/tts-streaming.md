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
          ├─ npc → StreamPlayer (FIFO, 1 active + up to 100 pending)
          ├─ chat → StreamPlayer (bounded FIFO + finish / interrupt / interleave policy)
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
    - **npc**: plays one NPC line at a time, queues up to 100 pending lines FIFO (newest is rejected on overflow), and cancels active flavor
    - **chat**: maintains a bounded FIFO queue (10). `finish-current` (default) finishes active chat before NPC and holds queued chat until the matching dialogue session ends and NPC backlog drains; `interrupt` restarts interrupted chat with the existing resume cap; `interleave` ignores dialogue sessions and alternates queued chat with NPC, allowing at most 3 consecutive chats while NPC work is waiting. Interleave chat has no age expiry.
    - **flavor**: maintains a concurrent pool (default 3) using the oldest-first eviction strategy when at capacity; flavor is discarded during NPC playback or dialogue sessions
    - Dialogue session start/end events use matching session IDs; a transport disconnect clears stale session protection without dropping queued NPC lines. Playback controls provide Skip current, Clear NPC queue, Stop all, and pending NPC count.
5. **StreamPlayer** handles the actual audio lifecycle:
     - Requests an audio stream in account settings mode and reads MP3 data via `ReadableStreamDefaultReader`. The request preserves the raw `source`, normalized `audioClass`, and dialogue language metadata. The backend applies the account's lexicon and voice changes; the player applies the saved speaking rate locally.
   - Feeds chunks into a `MediaSource` with `audio/mpeg` source buffer
   - Plays through `AudioContext` with a `GainNode` for volume and mute control
   - Includes stale-generation protection: old `play()` calls are ignored after a replacement
   - Tracks cleanup via a swappable cleanup function (upgraded when `AudioContext` and object URL are created)

## Direct POST Streaming Rollout

The direct-delivery path reuses the existing `MediaSource` playback pipeline. The desktop client sends the TTS request as `POST /tts/stream` with `Accept: audio/mpeg`; `X-Audio-Gain` carries the playback gain and the response's `X-Stream-Id` is read into `tts.stream_id` for trace and billing correlation. The backend response is an incrementally delivered MP3 body. The desktop trace marks this path with `tts.delivery=direct`.

The backend accepts only requests explicitly accepting MP3 with positive quality; missing, wildcard-only, or unsupported Accept values return 406 before TTS preparation or billing. The JSON POST plus GET compatibility flow and GET route have been removed. Production traffic cutover is a deployment gate: deploy and verify compatible desktop clients before relying on this backend behavior.

### Verification

- Confirm the direct POST returns `audio/mpeg`, a usable `X-Stream-Id`, and the requested gain behavior via `X-Audio-Gain`.
- Observe progressive playback while the response is still arriving; verify MP3 chunks append through `MediaSource` rather than waiting for a complete file.
- Cancel during generation and during playback. Confirm fetch abort and player cleanup, and distinguish a client disconnect from a successfully completed stream.
- Check billing at its existing commit boundary: cancellation before billing must not charge; cancellation after the spend must not be treated as a refund. Verify backend billing records rather than inferring from playback cancellation.
- Compare backend generation spans with desktop playback spans for direct POST requests. Historical legacy POST/GET spans remain supported by the trace investigation script.

### Metrics and Deferred Cleanup

Track direct deliveries using `tts.delivery`, request route/status, stream ID correlation, time to first audio, total response duration, cancellation/error counts, and billing outcomes. The trace investigation script can still interpret historical legacy traces. Do not expose raw user text, voice settings, or audio in logs. The stream ID is an operational correlation identifier, not user content.

The frontend direct path retains the existing cancellation and billing semantics.

## Audio Classes

| Class | Policy | Concurrency | Interruption |
|-------|--------|-------------|-------------|
| `npc` | FIFO | 1 active + up to 100 pending | Incoming TextToTalk `Cancel` stops active NPC and clears pending NPC |
| `chat` | Policy-controlled FIFO (10 max; 30s age except in interleave mode) | 1 foreground | Finish-current, interrupt/resume (capped), or fair interleave |
| `flavor` | Pool + eviction | Pool size (3) | Oldest evicted when pool full |

Classification currently has no approved flavor source. Optional auditory texture should be added explicitly rather than treating unknown sources as flavor.

## Dialogue Session Events

| Event type | Action |
|--------|--------|
| `NpcDialogueSessionStarted` | Start dialogue session; interruption behavior follows chat policy |
| `NpcDialogueSessionEnded` | Only the matching session ID ends the session; chat policy resumes scheduling |

TextToTalk uses unique session IDs and emits start/end events for the same session. Wire `Cancel` messages are untargeted (no request or session ID). The renderer applies messages in receive order: a `Cancel` clears the active and pending NPC lane, and a later `Say` is handled as new NPC work. This receive-order behavior is the contract; the client adds no timing or reordering workaround. A dropped transport clears session suppression on disconnect without dropping queued NPC lines.

## Scoped Cancellation

The `cancel()` API supports scope filtering: `"npc"`, `"chat"`, `"flavor"`, or `"all"`. WebSocket plugin `Cancel` messages use only the `"npc"` scope, stopping the active NPC and discarding pending NPC lines without ending a dialogue session. The Stop all control uses `"all"` and preserves dialogue-session protection; chat cancellation also clears the queue and interrupted job, while flavor cancellation evicts all active slots. Renderer teardown and account changes use the separate `reset()` operation, which also clears session protection. NPC arrival independently cancels active flavor.

## Stale Playback Protection

Each `StreamPlayer.play()` call increments a generation counter (`gen`). Async callbacks check `gen !== this.gen` before acting, preventing stale completions from cleaning up a replaced playback. The scheduler additionally checks `playback.jobId` and playback object identity in completion watchers.

## Stream Lifecycle

- **Start**: `StreamPlayer` requests an audio stream and initializes the playback pipeline.
- **Stream**: MP3 data is read incrementally and appended to the `MediaSource` buffer.
- **Completion**: Reader EOF calls `MediaSource.endOfStream()`, but playback completes only after the audio element emits `ended`; buffered audio is not discarded at network EOF
- **Cancel**: AbortController aborts the HTTP fetch; cleanup removes the audio element, revokes the object URL, and closes the AudioContext
- **Error**: A rejected `HTMLAudioElement.play()` or media-element error settles the job as `{ kind: "errored", error }`, aborts the stream, and lets the scheduler advance; intentional cancellation settles as `{ kind: "cancelled" }`
- **Cleanup**: Audio element is paused, detached from the DOM, and its source is cleared; AudioContext is closed; Blob URL is revoked; OpenTelemetry trace is finalized
