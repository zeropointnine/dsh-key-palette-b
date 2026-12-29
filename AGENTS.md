# AGENTS.md

dsh-key-palette-b is a DSH web plugin: a `Mod+/` floating shortcut palette with
a public `keys.actions` registry (other plugins register bindable behaviors) and
durable per-user bindings in localStorage.

## Build model: no build step

`lib/client.js` is the entire browser half, hand-authored directly in the
browser bundle form (`window.__ModuleLoader__.load({ id, factory })`, plain
`React.createElement`, no JSX, no transpile). Edit it in place. There is no
`src/`, no bundler, no scripts in package.json.

- `lib/index.js` — host half; an intentional no-op so the package mounts as a
  regular loader entry. The feature lives entirely in the client half.
- `lib/types/` — hand-maintained `.d.ts` for the public surface
  (`keys.actions`, action definitions). Update these whenever the public API
  changes.
- Verify after every client.js edit: `node --check lib/client.js`. There are no
  tests, no linter, and no type-check pipeline; review the diff manually.

## DSH terminology map (do not conflate these)

DSH uses these words at different levels; actions and docs must match:

- **Conversation** — the whole central area (session-scoped shell: header, tab
  ring, scrollport, composer; the `ui-conversation` package). The reserved
  state of the layout store's `panelInfo.activePanelId === null`.
- **Chat** — one view *tab inside* the Conversation: the `conversation.view`
  slot entry with id `chat` (`DEFAULT_VIEW_ID`/`FIXED_VIEW_ID`), beside
  Trajectory and plugin Usage tabs.
- **Global main panel** — a full-pane page registered under the root-scoped
  keyed `main` slot with a matching `sidebar.panellist` entry (Plugins
  `plugins`, Schedules `schedules`, Token Usage page `token-usage`). Selecting
  one *replaces* the Conversation in the central pane; these pages have no
  close control, which is what `show-conversation` exists for.
- **Conversation view tab** — a `conversation.view` slot entry (Trajectory,
  Usage). The active tab is per-session state in ui-conversation's private
  session store (`ConversationStoreState.view`), written only by its own
  slot-injected actions. No public service, shortcut command, or event reaches
  it — only a DOM click on the tab button (the strip is
  `[data-conversation-tabs]`, Chat is always the first `button[role="tab"]`,
  and the strip renders only with ≥2 tabs).
- **Composer** — the message input at the bottom of the Conversation (not of
  the Chat tab; it stays whichever view tab is open). "Composer" in code,
  comments, and mechanism docs (`focus-composer`, `[data-composer-input]`);
  "message input" / 消息输入框 in user-facing strings, matching DSH's own
  shortcut reference ("Message input" / 消息输入). Never "chat input box".

State-location rule of thumb: `layout.selectPanel(id|null)` touches ONLY the
main-panel selection. It is a no-op when the Conversation is already selected
(including when a non-Chat view tab is open).

## Services and the inject gate

`apply()` is gated on `inject = ["layout", "locale", "sessions", "slots",
"theme", "uiWorkspace", "workspaces"]` (top of client.js). The timer service
is deliberately NOT in the gate: its key was renamed `timer` -> `std:timer`
in DSH 0.4.0-alpha.2, so gating on either key would block activation on the
other line; the palette's one timer use resolves whichever key exists at call
time (`resolveTimer()`, feature-checked, immediate hide without one). Services
outside that list (e.g. `shortcuts`, `sidebarRight`, `keys.actions` from other
plugins) are reached at call time with `ctx.get(...)` and feature-checked —
never assume they exist. A missing `layout`/`uiWorkspace` is a silent no-op by
design; `session-prev/next` warn because their boot-graph failure mode is
distinct.

Reference for DSH internals: the harness checkout at
`/d/p/dsh/deepseek-harness` (client packages under `packages/client/*`;
`ui-layout` for panel selection, `ui-conversation` for view tabs,
`ui-sidebar-right` for the right column).

## DOM reach-outs (last resort, documented pattern)

Some behaviors have no service, event, or route; those actions click or focus
DOM directly. Current anchors, all re-verified against DSH 0.4.0-rc.1
(0.3-line anchors unchanged; `MODAL_SELECTOR` now also matches
`[data-menu-popup]`, and the Russian `SEARCH_BUTTON_LABELS` entry tracks the
current `Поиск сессий`):

- `[data-composer-input]` — Lexical editor root (`focus-composer`).
- `[data-conversation-tabs]` + `button[role="tab"]` — tab strip (`show-conversation`).
- `[role="dialog"][aria-modal="true"]` (ui-primitives `modalSelector`) — counted
  only, to pace the dialog-close loop (`closeOverlays`, used by
  `show-conversation` and `focus-composer`); the closing itself is
  ui-primitives' `closeTopModal(document)`, never a DOM click or synthetic key.
- `[data-sidebar-collapsed]` — frame sidebar state (`focus-search` expand).
- `button[aria-haspopup="dialog"]` + localized name — legacy settings trigger
  (`open-settings` last resort; current shells render none).
- `SEARCH_BUTTON_LABELS` — session-search button by accessible name in all
  eight DSH locales (`focus-search` last resort).

Prefer public services (or DSH shortcut commands run by id via
`shortcuts.registry.invoke`, see `invokeShortcutCommand`) over DOM. When DSH
markup changes, re-verify these anchors and update `docs/hotkeys.md`'s
DOM-based-actions table. Every DOM action must degrade to a logged
`[keys-palette]` warning or a clean no-op — never a destructive operation.

## i18n

- The palette's en/zh dictionaries are embedded in `lib/client.js` (`I18N`);
  action descriptions (`act*Desc` keys) live there too.
- `locale/en.json` / `locale/zh.json` are Plugin Manager metadata ONLY
  (`meta.title`/`meta.description`); they are not the UI strings.
- Keep both in sync when action labels or behavior change.

## Bindings and storage

- Canonical binding form: physical key (`KeyboardEvent.code`) + exact modifier
  set, e.g. `Ctrl+Shift+KeyK`. Storage, comparison, indexing, dispatch, and
  display all go through it.
- localStorage: `dsh.key-palette-b.v2` (current); `dsh.key-palette-b.v1` is
  read once and migrated. Never break the `normalizeBindings` invariants
  (canonical, bindable, non-trigger, no key held twice).
- `show-conversation`, `toggle-right-sidebar`, `focus-composer`,
  `open-workspace`, `cycle-locale` are unbound by default; the others have
  authored defaults in `AUTHORED_DEFAULTS`. Keep README and docs/hotkeys.md
  default tables matching.

## Installation channels

- Dev: the plugin is symlinked into the profile
  (`~/.dsh/profiles/web/node_modules/dsh-key-palette-b -> /d/p/dsh/dsh-key-palette-b`)
  and listed in that profile's `dsh.profile.bundles`. A GUI page refresh picks
  up client.js changes; no rebuild exists.
- Official: `dsh plugin --profile <name> add dsh-key-palette-b@<version>`
  reconciles the bundle stack using `cordis.patch.yml` (a single `insert` of
  the plugin row). Takes effect on next `dsh` start.
- Double-mount guard: `window.__dshKeysPaletteMounted` — two install channels
  at once log a warning and skip the duplicate.
- `engines.dsh` is capped at `>=0.2.0 <=0.4.0`. Raise the cap only after
  verifying against the newer DSH (especially the DOM anchors above).

## Docs and commits

- `README.md` (overview, defaults table, keys.actions API),
  `docs/hotkeys.md` (mechanism tables per action class),
  `docs/keys-actions.md` (integration guide for other plugins). When an
  action's behavior changes, update the matching table row.
- Commit style: conventional commits with a scope — `feat(ui):`,
  `fix(actions):`, `fix(bindings):`, `refactor(actions):`, `chore(bundle):`,
  `fix(i18n):`. One logical change per commit; messages explain the why.
- Do not bump `package.json` version or run any release flow unless the user
  explicitly asks.
