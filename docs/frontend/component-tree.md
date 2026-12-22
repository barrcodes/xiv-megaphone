# Component Tree

## Routing

Hash-based routing with React Router 7:

| Route | Page | Auth Required |
|-------|------|---------------|
| `/login` | LoginPage | No |
| `/reset-password` | ResetPasswordPage | No |
| `/` | App (layout) | Yes |
| `/` | SpeechSettingsEditor in App layout | Yes |
| `/settings` | SettingsPage | Yes |
| `/logs` | LogsPage (debug only) | Yes |
| `/account` | AccountPage | Yes |

## Component Hierarchy

```
<StrictMode>
  <AuthProvider>                            ← authentication context
    <RouterProvider>                        ← HashRouter
      <LoginPage />                         ← /login
      <ResetPasswordPage />                 ← /reset-password
      <RequireAuth>                         ← Route guard → /login
        <App>                               ← / (root layout)
          <QueryClientProvider>             ← TanStack React Query
            <TooltipProvider>
              <AudioPlayer />               ← Hidden <audio> element
              <Sidebar />                   ← Nav + connection status + user
              <SpeechSettingsEditor />      ← App-persistent; visible at /, retained while other routes are open
              <Outlet>                      ← rendered only away from /
                <SettingsPage />            ← /settings
                <RequireDebug>
                  <LogsPage />              ← /logs
                </RequireDebug>
                <AccountPage />             ← /account
              </Outlet>
            </TooltipProvider>
          </QueryClientProvider>
        </App>
      </RequireAuth>
    </RouterProvider>
    <PolicyAcceptanceDialog />              ← Modal overlay
  </AuthProvider>
</StrictMode>
```

## Key Components

- **Sidebar**: Navigation links, connection indicator (connected/connecting/disconnected), user info, system tray icon integration
- **Speech Settings**: Edit speaking rate, voice changes, and pronunciation rules for the signed-in account. Valid dirty drafts autosave after a short debounce; writes are serialized against acknowledged revisions, and the page shows unsaved, saving, saved, or retry/conflict status. The editor stays mounted across authenticated route changes. Sign-out or app teardown cancels a pending debounce and queued follow-up write; there is no durable outbox, so unacknowledged edits at teardown are not guaranteed to persist.
- **AudioPlayer**: Hidden component managing TTS audio streaming and playback via `MediaSource` + `AudioContext`
- **PolicyAcceptanceDialog**: Enforces TOS/Privacy policy acceptance before app use
- **LoginPage**: Email/password login, signup, social auth buttons (Google, Discord, Twitch)
