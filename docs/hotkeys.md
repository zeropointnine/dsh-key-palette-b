# Hotkeys

The palette opens with **`Mod+/`**, meaning `Cmd+/` on macOS and `Ctrl+/`
elsewhere. The equivalent full-width slash form, `Mod+／`, is also accepted.
Every registered action can be bound, rebound, or cleared in the palette or
under **Settings → Key palette**.

Built-ins fall into three groups by mechanism: actions that use public DSH client
services, actions that run DSH's own shortcut commands by id, and actions that
must interact with the DOM because DSH does not expose a service, event, or
route for the behavior. DOM-based actions depend on markup anchors and should be
reverified after relevant DSH UI changes.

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
| `show-conversation` | First closes open overlay dialogs: the palette through its own store, then every other modal dialog (Settings, Modal-based dialogs) one at a time through ui-primitives' `closeTopModal(document)` — DSH's own foreground-close path, which calls each dialog's own `onClose`. The loop waits for each close to land (dialog count over `[role="dialog"][aria-modal="true"]`) and stops when a menu or an unregistered dialog is in front, since `closeTopModal` refuses those (the foreground check uses ui-primitives' `modalSelector`, including `[data-menu-popup]` popups); open menus are left alone because the Menu primitive has no close API, only synthesized Escape or outside-pointer input. Then `layout.selectPanel(null)` closes a full-pane main panel (Plugins, Schedules, or a plugin page such as Token Usage) and returns to the Conversation, which keeps its session. These panels have no close control of their own. A conversation view tab (Trajectory, a plugin's Usage tab) is separate state the layout store never holds, so the action also switches a non-Chat tab back to Chat — see DOM-based actions below. |
| `toggle-right-sidebar` | `sidebarRight.toggleExpanded()` expands or collapses the right sidebar. The sidebar owns its presentation state; the layout store is only a downstream synchronization target. |
| `open-workspace` | `uiWorkspace.pickDirectory()`, `workspaces.create()`, and `uiWorkspace.openWorkspace()` implement the directory-picker, registration, and open flow. |
| `cycle-theme` | The theme service cycles `light → dark → system`. |
| `cycle-locale` | The locale service cycles through all installed locales. |

## Command-based actions

These run DSH's own shortcut commands by id through `ctx.get('shortcuts').registry.invoke()`,
the path DSH Desktop's native menu uses. That ignores key bindings, so the actions work
when the command is unbound — web Linux has no default binding for either command. The modal
context mirrors DSH's keyboard adapter, so each command's own modal guard applies exactly
like the real key, and a blocked press is deliberately not overridden by a fallback.
`registry` is not public API, so the call is feature-checked. Both actions fall back to
replaying the command's binding from `shortcuts.catalog` as a synthetic `keydown` (the
palette ignores its own replay).

| Action | Mechanism |
|---|---|
| `open-settings` | Runs `settings.open`, which toggles Settings closed when it is the top modal and is blocked under another modal. Last resort for older shells: click the legacy `button[aria-haspopup="dialog"]` Settings trigger by its English or Chinese accessible name. Current shells render no such button — the account plugin occupies `settings.launcher`. |
| `focus-search` | Runs `session.search`; ui-workspace's WorkspaceBrowser owns the expand / slide / focus sequence, so the action is locale-independent. Last resort for shells without the command: read `data-sidebar-collapsed`, expand through `layout.toggleSidebar()` when needed, wait for the 300 ms column transition, then click the session-search button by its accessible name in all eight DSH locales. |

## DOM-based actions

These target component-local UI state that current DSH services cannot reach:

| Action | Mechanism |
|---|---|
| `focus-composer` | First closes open overlay dialogs exactly like `show-conversation` (palette store, then `closeTopModal` per dialog; menus are left alone). Each close restores the focus its dialog took, so focusing waits for the loop. If a dialog is still open afterwards, focus is not moved behind it and a `[keys-palette]` warning is logged. Otherwise focuses the Lexical editor root identified by the purpose-built `[data-composer-input]` attribute. |
| `show-conversation` | After closing a full-pane panel, if the conversation tab strip (`[data-conversation-tabs]`) is rendered and Chat is not the selected tab, clicks the strip's first `button[role="tab"]` — DSH's own `selectView` path. The strip's ordering always seats Chat first, and it renders only with two or more tabs, so the anchor and the no-op are both safe. The per-session view preference lives in ui-conversation's session store, which no public service or shortcut command reaches. |

If a target is absent because the relevant UI is unavailable or its markup has
changed, the action logs a `[keys-palette]` warning and performs no destructive
operation. If DSH adds public service methods for these behaviors, replace the
DOM interaction in `lib/client.js` with those methods.
