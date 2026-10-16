# Hotkeys

The palette opens with **`Mod+/`**, meaning `Cmd+/` on macOS and `Ctrl+/`
elsewhere. The equivalent full-width slash form, `Mod+／`, is also accepted.
Every registered action can be bound, rebound, or cleared in the palette or
under **Settings → Shortcuts**.

Built-ins fall into two groups by mechanism: actions that use public DSH client
services and actions that must interact with the DOM because DSH does not expose
a service, event, or route for the behavior. DOM-based actions depend on markup
anchors and should be reverified after relevant DSH UI changes.

## Defaults

| Action | Default |
|---|---|
| `new-session` | `Mod+Shift+Enter` |
| `session-prev` | `Mod+Shift+[` |
| `session-next` | `Mod+Shift+]` |
| `toggle-sidebar` | `Mod+Shift+E` |
| `show-conversation` | Unbound |
| `toggle-right-sidebar` | Unbound |
| `focus-composer` | Unbound |
| `focus-search` | `Mod+Shift+F` |
| `open-workspace` | Unbound |
| `open-settings` | `Mod+,` |
| `cycle-theme` | `Mod+Shift+K` |
| `cycle-locale` | Unbound |

Defaults are written in readable `Mod+…` notation and converted once to the
canonical stored form: physical key plus exact modifiers, e.g. `Mod+,` becomes
`Ctrl+Comma` (`Meta+Comma` on macOS) and `Mod+Shift+[` becomes
`Ctrl+Shift+BracketLeft`. Matching therefore uses physical keys across keyboard
layouts. Browser- or OS-reserved combinations may not reach the page.

## Service-based actions

| Action | Mechanism |
|---|---|
| `new-session` | `uiWorkspace.startSession()` starts a session in the current or most recent workspace. |
| `session-prev` / `session-next` | `uiWorkspace.openSession(id)` opens a neighbor in a snapshot ordered through the `sessions` and `workspaces` services. The order remains frozen for five seconds while switching. |
| `toggle-sidebar` | `layout.toggleSidebar()` collapses or expands the left workspace column. |
| `show-conversation` | `layout.selectPanel(null)` closes a full-pane main panel (Plugins, Schedules, or a plugin page such as Token Usage) and returns to the Conversation, which keeps its session. These panels have no close control of their own. |
| `toggle-right-sidebar` | `sidebarRight.toggleExpanded()` expands or collapses the right sidebar. The sidebar owns its presentation state; the layout store is only a downstream synchronization target. |
| `open-workspace` | `uiWorkspace.pickDirectory()`, `workspaces.create()`, and `uiWorkspace.openWorkspace()` implement the directory-picker, registration, and open flow. |
| `cycle-theme` | The theme service cycles `light → dark → system`. |
| `cycle-locale` | The locale service cycles through all installed locales. |

## DOM-based actions

These actions target component-local UI state that current DSH services cannot
reach:

| Action | Mechanism |
|---|---|
| `focus-composer` | Focuses the Lexical editor root identified by the purpose-built `[data-composer-input]` attribute. |
| `focus-search` | Reads `data-sidebar-collapsed`, expands through `layout.toggleSidebar()` when needed, waits for the 300 ms column transition, then clicks the session-search button identified by its English or Chinese accessible name. |
| `open-settings` | Runs DSH's `settings.open` command by id via `ctx.get('shortcuts').registry.invoke()`, the path DSH Desktop's native menu uses. This ignores key bindings, so it works when `settings.open` is unbound (web Linux has no default). The modal context mirrors DSH's keyboard adapter, so the action toggles Settings closed when it is on top and is blocked under another modal. `registry` is not public API, so the call is feature-checked. Fallbacks: replay the command's binding from `shortcuts.catalog` as a synthetic `keydown` (the palette ignores its own replay), then click the legacy `button[aria-haspopup="dialog"]` Settings trigger by its English or Chinese accessible name. |

If a target is absent because the relevant UI is unavailable or its markup has
changed, the action logs a `[keys-palette]` warning and performs no destructive
operation. If DSH adds public service methods for these behaviors, replace the
DOM interaction in `lib/client.js` with those methods.
