# State Management

Three tools manage different kinds of state:

## Zustand (Client State)

`src/mainview/store.ts` — global app state:

```typescript
interface AppStore {
  speechSettings: SpeechSettingsDocument | null
  speechSettingsAccountId: string | null
  volume: number
  connectionStatus: ConnectionStatus  // "disconnected" | "connecting" | "connected"
  port: number
  startOnStartup: boolean
  logs: LogLine[]
}
```

The layout initializes device settings and connection state via IPC. IPC
listeners update the store when the main process reports changes. The layout
also caches the signed-in account's saved speech settings for the editor and
audio player.

UI localization is not stored in Zustand. The main process owns the effective `I18nState`; the renderer initializes i18next from `getI18nState`, and `LanguageSelector` changes i18next directly before persisting through `app:set-language`. See [Internationalization](i18n.md).

## TanStack React Query (Server State)

Queries for remote application data:

| Query | Hook  | Refresh |
|-------|------|---------|
| Balance | `useBalance` | On mount, after checkout, or manual refresh |
| Account status | `useAccountStatus` | On mount, after checkout, or manual refresh |
| Auto-refresh | `useRefreshBalanceOnStream`| After each TTS stream |

## React Hook Form (Form State)

The Speech Settings editor keeps a local draft for speaking rate (0.5×–2×),
voice changes, and lexicon. A saved revision is separate from the draft so a
background fetch or a concurrent update cannot discard unsaved edits. See
[Speech Settings](speech-settings.md).
