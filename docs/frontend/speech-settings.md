# Speech Settings

The desktop home page has three tabs for the signed-in account: **General**
(speaking rate and chat handling during dialogue), **Voice Changes**, and
**Lexicon**. Add new entries below the list on either list tab. All three tabs
share one draft that saves automatically.
Volume, plugin port, and startup behavior remain device-local. The starting
speaking rate is 1.25×; voice changes and lexicon entries start empty.
Chat during dialogue defaults to finishing the active chat message before giving
NPC dialogue priority.

## Sync and save

After sign-in, the application waits for policy acceptance before requesting
settings or the voice catalog. It refreshes settings when the window regains
focus. A refresh does not replace unsaved edits. After a brief pause in
editing, the app submits the valid draft and the revision the user edited.
Incomplete entries stay in the draft. If another computer has saved a newer
revision, the application keeps the draft and asks the user to review before
retrying. Playback requests send the dialogue and speaker metadata;
the server uses the account's saved voice changes and lexicon. Speaking rate
controls local audio playback. The account-level **Chat during dialogue**
preference follows the account across devices and has three policies:

- **Finish current chat message** lets an active chat message finish, then
  prioritizes NPC dialogue and holds remaining chat until the NPC dialogue ends.
- **Interleave messages** allows queued chat to play before or between NPC lines
  without interrupting them.
- **Interrupt chat immediately** lets NPC dialogue immediately cut off chat;
  remaining chat waits until the NPC dialogue ends.

Choose a voice by its display name, such as Sparda or Victoria. The server
maps that name to the provider's voice ID when preparing audio. Use the play
button beside a voice to hear “Pray return to the Waking Sands at your earliest
convenience.” Samples use a shared R2 cache, are free, and do not modify the
draft. Playback stops when you change the voice, leave the Voice Changes tab,
or navigate away from Speech Settings.

Lexicon terms are case-sensitive and unique per account. Playback matches text
from left to right. If several terms match at the same position, the longest
one wins. Replacements are never scanned again. For example, a rule for
`Thancred` wins over `Than` at the start of `Thancred`, and a rule for
`Thank` cannot change the resulting `Thank-red`. Entry order has no effect.

## First load after upgrading

If the account has saved settings, the app uses them, even if their values
match the starting values. Otherwise, the app checks the old `active.json`
selection and reads only that preset. If the selected file contains custom
settings, the app uploads them in the background as a create-only save.
Neither the preset name nor its ID is imported. If another computer creates
settings first, the app fetches and uses that version.

An untouched Default, missing selection, or unreadable file does not create an
account row. Signing in on a clean computer therefore does not prevent an
import from another computer later. The app leaves the old files untouched
and can retry a failed upload on a later load. Inactive presets are not imported.
Older versions applied rules sequentially. A pronunciation that relied on
another rule changing its output may need to be edited after the upgrade.
If a legacy voice cannot be mapped to a current voice, the import leaves the
server unchanged and preserves the original files.
