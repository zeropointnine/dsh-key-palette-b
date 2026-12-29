window.__ModuleLoader__.load({
	id: "dsh-key-palette-b",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		const React = require("react");

		// Palette title glyph: a rounded keycap with a slash, identifying the
		// palette's fixed Mod+/ shortcut. DSH's icon set has no keycap artwork,
		// so this local drawing is the only source; its 16px seat matches the
		// settings nav rows' icon slot.
		function KeycapIcon({ size = 16, className }) {
			return React.createElement("svg", {
				width: size, height: size, className, viewBox: "0 0 16 16", fill: "none",
				"aria-hidden": "true", xmlns: "http://www.w3.org/2000/svg",
			},
			React.createElement("rect", { x: 1.25, y: 1.75, width: 13.5, height: 12.5, rx: 2.25, stroke: "currentColor", strokeWidth: 1.3 }),
			React.createElement("path", { d: "M9.75 4.5L6.25 11.5", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round" }));
		}

		// Shared UI primitives ride the shell's frozen module table
		// (PLATFORM_MODULES in dsh-client-web/src/platform.ts): the same module
		// identity the app itself renders, styles included — the hashed CSS
		// module classes Modal renders are already styled by the app bundle, so
		// the palette chrome is standardized by construction and cannot drift.
		// Guarded: if the table ever lacks the row, the palette falls back to
		// its own token-level chrome below.
		let Modal = null;
		let IconClose = null;
		// DSH's own "close the foreground dialog" command (useModalLayer): it
		// calls the top registered dialog's own onClose — Settings, this
		// palette, and every Modal-based dialog — and refuses when a menu or
		// an unregistered dialog is in front. DSH's settings.open, shortcuts
		// reference and right-sidebar commands close dialogs the same way.
		let closeTopModal = null;
		try {
			const primitives = require("@deepseek-ai/dsh-client-ui-primitives");
			Modal = primitives.Modal;
			// The same close glyph Modal's own header button renders, at the
			// same 14px seat.
			IconClose = primitives.IconCloseOutlineRegular || null;
			closeTopModal = typeof primitives.closeTopModal === "function" ? primitives.closeTopModal : null;
		} catch { Modal = null; }

		// Hard dependencies ensure apply() waits until the current DSH Client
		// services used by the palette and its built-in actions are mounted.
		// Without this gate the bundle can load before `slots`, permanently skip
		// both UI registrations, and leave Ctrl+/ toggling invisible state.
		// `timer` is deliberately NOT gated on: its service key was renamed
		// `timer` -> `std:timer` in DSH 0.4.0-alpha.2, so gating on either key
		// would block activation on the other line. The palette's only timer
		// use (the 100 ms leave animation) resolves whichever key exists at
		// call time via resolveTimer() below, and hides immediately without one.
		const inject = ["layout", "locale", "sessions", "slots", "theme", "uiWorkspace", "workspaces"];

		/**
		 * dsh-key-palette-b — client half.
		 *
		 * Public extension surface (documented in README.md):
		 *   const keys = ctx.get('keys.actions')
		 *   keys.register({ id, label, description?, run }) => disposer
		 *   keys.list() / keys.subscribe(fn)
		 *
		 * Any web plugin (or dynamic plugin) in the same app can register
		 * bindable behaviors; users bind shortcuts to them in the Cmd+/
		 * palette or in Settings → Key palette. Bindings persist per browser
		 * profile in localStorage (`dsh.key-palette-b.v2`).
		 */

		// ================= pure helpers =================
		const IS_MAC = (() => {
			try {
				return String(navigator.platform || "").toLowerCase().includes("mac");
			} catch {
				return false;
			}
		})();

		// ================= key bindings: one canonical form =================
		// A binding is a physical key (KeyboardEvent.code, so it is stable across
		// keyboard layouts and Shift) plus the exact set of physical modifiers.
		// Its canonical string, e.g. "Ctrl+Shift+KeyK", is the ONLY form that is
		// stored, compared, indexed, and matched. Authored defaults and v1 data
		// are parsed into it once (parseBinding); key presses are converted with
		// eventBinding; display is derived from it (bindingParts). Two bindings
		// are the same shortcut exactly when their canonical strings are equal.
		const MODIFIERS = ["Ctrl", "Alt", "Shift", "Meta"];
		const MODIFIER_CODES = new Set(["ControlLeft", "ControlRight", "AltLeft", "AltRight",
			"ShiftLeft", "ShiftRight", "MetaLeft", "MetaRight", "OSLeft", "OSRight"]);
		const CODE_NAME = /^(Key[A-Z]|Digit\d|Numpad\w+|F\d{1,2}|Arrow(Up|Down|Left|Right)|Bracket(Left|Right)|Backquote|Minus|Equal|Backslash|Semicolon|Quote|Comma|Period|Slash|Space|Enter|Tab|Escape|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Intl\w+)$/;

		// US-layout characters → physical key. Used only to read authored
		// defaults and v1 bindings, which were stored by character.
		const CHAR_CODES = (() => {
			const map = { " ": { code: "Space" }, "／": { code: "Slash" } };
			for (const [plain, shifted, code] of [["`", "~", "Backquote"], ["-", "_", "Minus"], ["=", "+", "Equal"],
				["[", "{", "BracketLeft"], ["]", "}", "BracketRight"], ["\\", "|", "Backslash"], [";", ":", "Semicolon"],
				["'", "\"", "Quote"], [",", "<", "Comma"], [".", ">", "Period"], ["/", "?", "Slash"]]) {
				map[plain] = { code };
				map[shifted] = { code, shift: true };
			}
			const digits = "1234567890", shiftedDigits = "!@#$%^&*()";
			for (let i = 0; i < digits.length; i++) {
				map[digits[i]] = { code: "Digit" + digits[i] };
				map[shiftedDigits[i]] = { code: "Digit" + digits[i], shift: true };
			}
			for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
				map[letter] = map[letter.toLowerCase()] = { code: "Key" + letter };
			}
			return map;
		})();
		const NAMED_KEYS = { Esc: "Escape", Up: "ArrowUp", Down: "ArrowDown", Left: "ArrowLeft", Right: "ArrowRight" };

		function keyToCode(name) {
			if (typeof name !== "string" || !name) return null;
			if (CODE_NAME.test(name)) return { code: name };
			if (NAMED_KEYS[name]) return { code: NAMED_KEYS[name] };
			return CHAR_CODES[name] || null;
		}

		/** Parse authored ("Mod+Shift+K"), v1 ("Mod+,"), or canonical text. */
		function parseBinding(text) {
			if (typeof text !== "string" || !text) return null;
			// A "+" key ("Mod+Shift++") would otherwise split into an empty part.
			const parts = text.endsWith("++") ? [...text.slice(0, -2).split("+"), "+"] : text.split("+");
			const key = keyToCode(parts.pop());
			if (!key) return null;
			const b = { code: key.code, ctrl: false, alt: false, shift: !!key.shift, meta: false };
			for (const p of parts) {
				if (p === "Mod") b[IS_MAC ? "meta" : "ctrl"] = true;
				else if (p === "Ctrl" || p === "Control") b.ctrl = true;
				else if (p === "Meta" || p === "Cmd" || p === "Win") b.meta = true;
				else if (p === "Alt" || p === "Option") b.alt = true;
				else if (p === "Shift") b.shift = true;
				else return null;
			}
			return b;
		}

		/** Binding for a key press, or null for a lone modifier / unknown key. */
		function eventBinding(e) {
			let code = typeof e.code === "string" && e.code && e.code !== "Unidentified" ? e.code : null;
			if (code === null) {
				const fallback = keyToCode(e.key);
				code = fallback && fallback.code;
			}
			if (!code || MODIFIER_CODES.has(code)) return null;
			return { code, ctrl: !!e.ctrlKey, alt: !!e.altKey, shift: !!e.shiftKey, meta: !!e.metaKey };
		}

		function bindingKey(b) {
			return [...MODIFIERS.filter(m => b[m.toLowerCase()]), b.code].join("+");
		}

		/** Canonical string for any accepted text, or null. */
		function canonical(text) {
			const b = parseBinding(text);
			return b ? bindingKey(b) : null;
		}

		// Shift alone would swallow ordinary typing, so every binding needs
		// Ctrl, Alt, or Meta.
		function isBindable(b) {
			return b.ctrl || b.alt || b.meta;
		}

		function isAltGraph(e) {
			return typeof e.getModifierState === "function" && e.getModifierState("AltGraph");
		}

		// The palette trigger is Mod+/ by physical key; layouts that type "/"
		// elsewhere (or a full-width "／") are also accepted by character.
		const TRIGGER_KEY = canonical("Mod+Slash");

		function isTrigger(e) {
			const b = eventBinding(e);
			if (!b || b.alt || b.shift || (IS_MAC ? !b.meta || b.ctrl : !b.ctrl || b.meta)) return false;
			return bindingKey(b) === TRIGGER_KEY || e.key === "/" || e.key === "／";
		}

		// Display: key names are always spelled out as text (no icon glyphs).
		const DISPLAY_MODIFIERS = IS_MAC ? [["meta", "Cmd"], ["ctrl", "Ctrl"], ["alt", "Alt"], ["shift", "Shift"]]
			: [["ctrl", "Ctrl"], ["meta", "Win"], ["alt", "Alt"], ["shift", "Shift"]];
		const CODE_LABELS = (() => {
			const labels = { Space: "Space", Escape: "Esc", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right" };
			for (const [char, entry] of Object.entries(CHAR_CODES)) {
				if (!entry.shift && char.length === 1 && char !== " " && char !== "／" && !/[a-z0-9]/i.test(char)) labels[entry.code] = char;
			}
			return labels;
		})();

		function keyLabel(code) {
			if (CODE_LABELS[code]) return CODE_LABELS[code];
			if (/^Key[A-Z]$/.test(code)) return code.slice(3);
			if (/^Digit\d$/.test(code)) return code.slice(5);
			if (/^Numpad/.test(code)) return "Num " + code.slice(6);
			return code;
		}

		function bindingParts(key) {
			const b = parseBinding(key);
			if (!b) return [String(key)];
			return [...DISPLAY_MODIFIERS.filter(([m]) => b[m]).map(([, label]) => label), keyLabel(b.code)];
		}

		// ================= i18n (zh / en, follows DSH locale) =================
		const I18N = {
			zh: {
				paletteTitle: "快捷键面板",
				settingsPageTitle: "快捷键面板",
				ariaClose: "关闭",
				unbound: "未绑定",
				btnRecord: "录制",
				btnClear: "清除",
				btnCancel: "取消",
				btnReset: "恢复默认",
				recording: "请按下组合键…（Esc 取消）",
				errNoMod: "组合键必须包含 Cmd / Ctrl / Alt 至少一个",
				errReserved: "该组合是面板触发键，不可绑定",
				errConflict: "与「{name}」冲突",
				footerNote: "绑定保存在本浏览器（localStorage），刷新后仍有效；被浏览器占用的组合（如 Cmd+S）不会触发。其他插件可通过 keys.actions 注册更多行为。",
				settingsNote: "为 DSH 行为绑定自定义快捷键。绑定保存在本浏览器（localStorage）。面板触发键固定为 {combo}（macOS Cmd+/，其他平台 Ctrl+/）。",
				settingsFooter: "行为列表包含本插件内置动作，以及通过 keys.actions 注册的其他插件动作。",
				actToggleSidebar: "切换侧边栏",
				actToggleSidebarDesc: "开合左侧工作区栏",
				actShowConversation: "显示会话面板",
				actShowConversationDesc: "返回会话视图：关闭所有弹窗（如设置、本面板），关闭整页面板，并切回 Chat 标签页",
				actToggleRightSidebar: "切换右侧边栏",
				actToggleRightSidebarDesc: "展开或收起右侧边栏（DSH 现行界面术语；旧称“详情栏”）",
				actOpenSettings: "打开设置",
				actOpenSettingsDesc: "打开设置弹窗（触发 DSH 自带的 settings.open 命令）",
				actFocusSearch: "聚焦会话搜索",
				actFocusSearchDesc: "展开侧边栏并聚焦会话搜索框（触发 DSH 自带的 session.search 命令）",
				actFocusComposer: "聚焦消息输入框",
				actFocusComposerDesc: "关闭所有弹窗（如设置、本面板），然后将焦点移到消息输入框（无公开服务，直接聚焦编辑器元素）",
				actNewSession: "新建会话",
				actNewSessionDesc: "在当前或最近的工作区开启新会话",
				actPrevSession: "上一会话",
				actPrevSessionDesc: "按最近使用顺序打开上一个会话（连续切换时顺序冻结 5 秒）",
				actNextSession: "下一会话",
				actNextSessionDesc: "按最近使用顺序打开下一个会话（连续切换时顺序冻结 5 秒）",
				actOpenWorkspace: "打开工作区",
				actOpenWorkspaceDesc: "选择目录，注册为工作区并打开",
				actCycleTheme: "切换明暗主题",
				actCycleThemeDesc: "light → dark → system 循环",
				actCycleLocale: "切换界面语言",
				actCycleLocaleDesc: "在已安装的语言间循环",
			},
			en: {
				paletteTitle: "Key palette",
				settingsPageTitle: "Key palette",
				ariaClose: "Close",
				unbound: "Unbound",
				btnRecord: "Record",
				btnClear: "Clear",
				btnCancel: "Cancel",
				btnReset: "Reset defaults",
				recording: "Press a key combo… (Esc to cancel)",
				errNoMod: "Combo must include at least one of Cmd / Ctrl / Alt",
				errReserved: "This combo is the palette trigger and is reserved",
				errConflict: "Conflicts with {name}",
				footerNote: "Bindings are saved in this browser (localStorage) and survive refreshes; combos reserved by the browser (e.g. Cmd+S) won't fire. Other plugins can register more actions via keys.actions.",
				settingsNote: "Bind custom shortcuts to DSH behaviors. Bindings are saved in this browser (localStorage). The palette trigger is fixed at {combo} (Cmd+/ on macOS, Ctrl+/ elsewhere).",
				settingsFooter: "The list includes built-in actions plus actions registered by other plugins via keys.actions.",
				actToggleSidebar: "Toggle Sidebar",
				actToggleSidebarDesc: "Show or hide the left workspace bar",
				actShowConversation: "Show Conversation",
				actShowConversationDesc: "Return to the Conversation: closes open dialogs (e.g. Settings, this palette), closes a full-pane panel, and switches back to the Chat tab",
				actToggleRightSidebar: "Toggle Right Sidebar",
				actToggleRightSidebarDesc: "Expand or collapse the right sidebar (current DSH nomenclature; formerly \"Details\")",
				actOpenSettings: "Open Settings",
				actOpenSettingsDesc: "Open the settings dialog (fires DSH's own settings.open command)",
				actFocusSearch: "Focus Session Search",
				actFocusSearchDesc: "Expand the sidebar and focus the session search box (runs DSH's own session.search command)",
				actFocusComposer: "Focus message input",
				actFocusComposerDesc: "Close open dialogs (e.g. Settings, this palette), then move focus to the message input (no public service; focuses the editor element directly)",
				actNewSession: "New Session",
				actNewSessionDesc: "Start a new session in the current or most recent workspace",
				actPrevSession: "Previous Session",
				actPrevSessionDesc: "Open the previous session in recently-touched order (the order freezes for 5s while you keep switching)",
				actNextSession: "Next Session",
				actNextSessionDesc: "Open the next session in recently-touched order (the order freezes for 5s while you keep switching)",
				actOpenWorkspace: "Open Workspace",
				actOpenWorkspaceDesc: "Choose a directory, register it as a workspace, and open it",
				actCycleTheme: "Cycle Theme",
				actCycleThemeDesc: "Cycle light → dark → system",
				actCycleLocale: "Cycle UI Language",
				actCycleLocaleDesc: "Cycle through installed languages",
			},
		};

		// ================= styles (DSH design language, settings-modal chrome) =================
		// The settings modal (ui-settings-general SettingsRoot.module.css) is a
		// CSS Module - its class names are hashed at build time and cannot be
		// imported or matched from plugin CSS. Its LOOK, however, is expressed
		// entirely in the global --dsw-* design tokens declared on body by
		// ui-theme, which any injected stylesheet in the same document may
		// consume. The rules below copy the modal's chrome verbatim from
		// SettingsRoot.module.css, token for token: full-viewport mask with
		// backdrop blur, r32 panel on bg-layer-2 with elevation-prominent, and
		// the l2 elevation scrollbar rebinding. Font is inherited from the app
		// (the modal sets no font of its own either).
		const CSS = `
.kpal-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;pointer-events:auto;animation:kpal-in .1s ease-out}
.kpal-overlay.kpal-out{animation:kpal-out .08s ease-in forwards}
@keyframes kpal-in{from{opacity:0}to{opacity:1}}
@keyframes kpal-out{to{opacity:0}}
@media (prefers-reduced-motion:reduce){.kpal-overlay,.kpal-overlay.kpal-out{animation-duration:.01ms}}
.kpal-mask{position:absolute;inset:0;background:var(--dsw-alias-bg-mask-1);backdrop-filter:var(--dsw-mask-blur)}
.kpal-panel{position:relative;z-index:1;display:flex;flex-direction:column;width:600px;max-width:calc(100vw - 48px);max-height:min(800px,calc(100vh - 48px));overflow:hidden;box-sizing:border-box;border-radius:32px;background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.5;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}
.kpal-header{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:22px 14px 12px 24px;box-sizing:border-box}
.kpal-title{display:inline-flex;align-items:center;gap:8px;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary);flex:1;min-width:0}
.kpal-close{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:28px;background:transparent;cursor:pointer;color:var(--dsw-alias-label-primary);font-size:14px}
.kpal-close:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kpal-body{flex:1;min-height:0;overflow-y:auto;padding:0 24px 24px}
.kpal-modal-card.kpal-modal-card{width:600px;max-width:100%;max-height:100%;gap:0;padding-bottom:0;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}
.kpal-kbd{display:inline-block;min-width:24px;text-align:center;padding:2px 8px;border:1px solid var(--dsw-alias-border-l2);border-bottom-width:2px;border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;white-space:nowrap}
.kpal-desc{flex:1;font-size:12px;font-weight:400;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.kpal-action-name{flex:1;font-size:14px;font-weight:400;line-height:22px;color:var(--dsw-alias-label-primary)}
.kpal-action{display:flex;align-items:center;gap:10px;padding:8px 0}
.kpal-action-source{font-size:11px;color:var(--dsw-alias-label-secondary);font-weight:400;margin-left:6px}
.kpal-action-btns{display:inline-flex;gap:6px}
.kpal-btn{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);border-radius:6px;padding:4px 12px;font-size:13px;cursor:pointer}
.kpal-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.kpal-btn:disabled{opacity:.45;cursor:default}
.kpal-recording{color:var(--dsw-alias-brand-primary);font-size:13px;display:inline-flex;align-items:center;gap:8px}
.kpal-error{color:var(--dsw-alias-state-error-primary);font-size:13px;padding:2px 0 6px}
.kpal-combo{display:inline-flex;align-items:center;gap:3px;margin-right:10px}
.kpal-unbound{color:var(--dsw-alias-label-secondary);font-size:13px;font-style:italic;margin-right:10px}
.kpal-footer{margin-top:12px;padding-top:10px;border-top:0.5px solid var(--dsw-alias-border-l2);font-size:12px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:10px}
.kpal-footer-note{flex:1}
.kpal-page{padding:2px 0 12px}
.kpal-page-title{margin:0 0 12px;color:var(--dsw-alias-label-primary);font-size:18px;font-weight:600}
.kpal-page-note{font-size:12px;color:var(--dsw-alias-label-secondary);margin-bottom:10px;line-height:1.6}
`;

		// ================= built-in action definitions =================
		function cycleTheme(ctx) {
			const theme = ctx.get("theme");
			if (!theme) return;
			const order = ["light", "dark", "system"];
			const current = theme.getTheme().preference;
			const next = order[(order.indexOf(current) + 1) % order.length];
			theme.setTheme(next);
		}

		function cycleLocale(ctx) {
			const locale = ctx.get("locale");
			if (!locale) return;
			let snap;
			try { snap = locale.getSnapshot(); } catch { return; }
			if (!snap || !Array.isArray(snap.locales) || !snap.locales.length) return;
			const ids = snap.locales.map(l => (l && typeof l.id === "string") ? l.id : null).filter(Boolean);
			if (!ids.length) return;
			const idx = ids.indexOf(snap.active);
			const next = ids[(idx + 1 + ids.length) % ids.length];
			locale.setLocale(next);
		}

		async function openWorkspace(ctx) {
			const uiWorkspace = ctx.get("uiWorkspace");
			const workspaces = ctx.get("workspaces");
			if (!uiWorkspace || !workspaces) return;
			const path = await uiWorkspace.pickDirectory();
			if (!path) return;
			const workspace = await workspaces.create({ path });
			await uiWorkspace.openWorkspace(workspace.workspaceId);
		}

		// ================= session recency walk (prev / next) =================
		// Pure service-driven: candidates come from the Session list snapshot
		// (minus archived, blank, subagent, and side-conversation rows — the
		// rows the sidebar hides) sorted by updatedAt — the same "recently
		// touched" field the sidebar orders by. Opening a
		// session does NOT bump its updatedAt (only durable messages do), so
		// the walk is stable by construction; the freeze below only guards
		// against background sessions emitting messages mid-walk.
		const SESSION_WALK_FREEZE_MS = 5000;
		const sessionWalk = { ids: null, pos: 0, at: 0 };

		// The Session list snapshot carries no "current" field. The session
		// the main view displays is the row the main view retains — the same
		// test DSH's own workspace commands use.
		function mainSessionId(byId) {
			for (const id of Object.keys(byId)) {
				const row = byId[id];
				if (row && row.retainedBy && (row.retainedBy.mainView || 0) > 0) return id;
			}
			return undefined;
		}

		function sessionWalkSnapshot(ctx) {
			const now = Date.now();
			if (sessionWalk.ids && now - sessionWalk.at < SESSION_WALK_FREEZE_MS) return sessionWalk.ids;
			const sessions = ctx.get("sessions");
			const workspaces = ctx.get("workspaces");
			if (!sessions || !workspaces) return null;
			let list = null;
			try { list = sessions.list.getSnapshot(); } catch { /* not ready */ }
			if (!list || !Array.isArray(list.ids) || !list.byId) return null;
			let archived = new Set();
			try {
				const snap = workspaces.list.getSnapshot();
				if (snap && Array.isArray(snap.archivedSessionIds)) {
					archived = new Set(snap.archivedSessionIds);
				}
			} catch { /* keep the empty set */ }
			const rows = [];
			for (const id of list.ids) {
				if (!id) continue;
				const summary = list.byId[id];
				// Side conversations (`/side` forks, origin "side" since DSH
				// 0.2.3-alpha.3) open from their source Session's right sidebar
				// and are hidden from the left one, like subagent children.
				if (!summary || summary.blank || summary.origin === "subagent" || summary.origin === "side" || archived.has(id)) continue;
				// The id IS the map key — never trust a sessionId field on
				// the row (some snapshot lifecycle stages carry partial rows).
				rows.push({ id, updatedAt: summary.updatedAt || 0 });
			}
			rows.sort((a, b) => b.updatedAt - a.updatedAt);
			sessionWalk.ids = rows.map(row => row.id);
			// Position from the session shown in the main view; when it is not
			// a walkable row (subagent route, archived, …) fall back to its
			// recency insertion point, or the top of the list when unknown.
			const currentId = mainSessionId(list.byId);
			let pos = currentId === undefined ? -1 : sessionWalk.ids.indexOf(currentId);
			if (pos === -1) {
				const current = currentId !== undefined ? list.byId[currentId] : undefined;
				const stamp = current ? (current.updatedAt || 0) : Number.POSITIVE_INFINITY;
				pos = rows.reduce((count, row) => count + (row.updatedAt > stamp ? 1 : 0), 0);
			}
			sessionWalk.pos = pos;
			return sessionWalk.ids;
		}

		function stepSession(ctx, delta) {
			const ids = sessionWalkSnapshot(ctx);
			if (!ids || !ids.length) {
				// Distinguish "nothing to walk" from "services not reachable"
				// (e.g. the profile's boot graph predates this plugin's
				// session-controller inject declaration — restart dsh).
				if (!ctx.get("sessions") || !ctx.get("workspaces")) {
					console.warn("[keys-palette] session walk unavailable: sessions/workspaces service not reachable (restart dsh to recompose the boot graph)");
				}
				return;
			}
			// Every walk command refreshes the freeze window, so a burst of
			// prev/next presses keeps walking one fixed ordering.
			sessionWalk.at = Date.now();
			const pos = Math.min(Math.max(sessionWalk.pos + delta, 0), ids.length - 1);
			if (pos === sessionWalk.pos) return; // clamped at either end — a no-op
			const uiWorkspace = ctx.get("uiWorkspace");
			if (!uiWorkspace) return;
			sessionWalk.pos = pos;
			try { uiWorkspace.openSession(ids[pos]); } catch (err) {
				console.error("[keys-palette] session walk failed:", err);
			}
		}

		// hooks.closePalette: set by apply() once the palette store exists.
		function builtinDefs(ctx, hooks) {
			return [
				{ id: "new-session", labelKey: "actNewSession", descriptionKey: "actNewSessionDesc", run: () => { const s = ctx.get("uiWorkspace"); if (s) s.startSession(); } },
				{ id: "session-prev", labelKey: "actPrevSession", descriptionKey: "actPrevSessionDesc", run: () => stepSession(ctx, -1) },
				{ id: "session-next", labelKey: "actNextSession", descriptionKey: "actNextSessionDesc", run: () => stepSession(ctx, 1) },
				{ id: "toggle-sidebar", labelKey: "actToggleSidebar", descriptionKey: "actToggleSidebarDesc", run: () => { const s = ctx.get("layout"); if (s) s.toggleSidebar(); } },
				// Full-pane main panels (Plugins, Schedules, plugin pages such as
				// Token Usage) offer no close control; selecting no panel returns
				// the main area to the Conversation, which keeps its session.
				// Conversation view tabs (Chat, Trajectory, a plugin's Usage tab)
				// are state the layout store never holds: with the Conversation
				// selected, activePanelId is already null, so selectPanel(null)
				// alone is a no-op there. The per-session view preference lives in
				// ui-conversation's session store with no public service or command
				// reaching it, so when the tab strip is up and Chat is not the
				// selected tab, click the strip's first tab — DSH's own selectView
				// path. The strip's ordering always seats Chat first and it renders
				// only with two or more tabs, so anchor and no-op are both safe.
				// Overlay dialogs come down first (this palette through its own
				// store, which also covers its non-Modal fallback chrome; every
				// other dialog through closeOpenDialogs), so the action lands on
				// the plain Conversation from whatever the view state was. The
				// view switch runs even when a menu or unregistered dialog stops
				// the close loop — it is harmless underneath one.
				{ id: "show-conversation", labelKey: "actShowConversation", descriptionKey: "actShowConversationDesc", run: async () => {
					await closeOverlays(hooks);
					const s = ctx.get("layout");
					if (s) s.selectPanel(null);
					const strip = document.querySelector("[data-conversation-tabs]");
					if (!strip) return;
					const chatTab = strip.querySelector('button[role="tab"]');
					if (!chatTab || chatTab.getAttribute("aria-selected") === "true") return;
					try { chatTab.click(); } catch (err) {
						console.error("[keys-palette] show-conversation tab switch failed:", err);
					}
				} },
				// Named for the CURRENT DSH UI nomenclature: the column DSH
				// itself calls the "right sidebar" (chrome.expandAria: "Open
				// right sidebar") — "Details" was the pre-rework name and
				// appears nowhere in the current tree.
				// The right-hand Sidebar owns its own presentation state; the
				// layout store is only a downstream sync target (the shell's
				// syncPresentation overwrites any direct layout.openRightbar/
				// closeRightbar write), so drive ctx.sidebarRight instead.
				{ id: "toggle-right-sidebar", labelKey: "actToggleRightSidebar", descriptionKey: "actToggleRightSidebarDesc", run: () => {
					const s = ctx.get("sidebarRight");
					if (!s || typeof s.toggleExpanded !== "function") return;
					try { s.toggleExpanded(); } catch (err) { console.error("[keys-palette] toggle-right-sidebar failed:", err); }
				} },
				// NECESSARY DOM REACH-OUT (minimal): the Conversation's composer
				// (user-facing name: "message input") is a
				// Lexical editor whose focus path is internal to
				// ui-conversation (InputBar focuses the root element on
				// unlock; the input contract is types-only) — no service or
				// event reaches it. The cleanest anchor of all DOM actions
				// here: the contenteditable root carries a purpose-built
				// data-composer-input attribute, and a plain .focus() is
				// exactly what DSH itself does (Lexical's editor.focus()
				// bottoms out in a native focus on that element; its
				// native-focus listener restores the selection). No timing,
				// no state reads, no locale-dependent selectors. A disabled
				// or absent composer (locked submit, no session) is a
				// harmless no-op / warning.
				// Overlay dialogs close first, like show-conversation; each
				// close restores the focus its dialog took, so the composer is
				// focused only after the loop. When a dialog is still open (the
				// loop stopped at an unregistered one), focus stays put rather
				// than moving behind a modal the keyboard cannot reach past.
				{ id: "focus-composer", labelKey: "actFocusComposer", descriptionKey: "actFocusComposerDesc", run: async () => {
					await closeOverlays(hooks);
					if (document.querySelector(DIALOG_SELECTOR)) {
						console.warn("[keys-palette] focus-composer: a dialog is still open; not moving focus behind it");
						return;
					}
					const el = document.querySelector("[data-composer-input]");
					if (!el) {
						console.warn("[keys-palette] composer not found (no session or DSH markup changed)");
						return;
					}
					el.focus({ preventScroll: true });
				} },
				// Runs DSH's own `session.search` command — the same one DSH's
				// Keyboard shortcuts reference lists — through the command
				// ladder below. ui-workspace's WorkspaceBrowser owns the
				// expand / slide / focus sequence, so the action is
				// locale-independent and carries no markup guessing. Like
				// `settings.open`, it has no web:linux default binding, so
				// invoke-by-id is the primary lever. clickSearchFallback is a
				// last resort for shells
				// without the command.
				{ id: "focus-search", labelKey: "actFocusSearch", descriptionKey: "actFocusSearchDesc", run: () => {
					if (invokeShortcutCommand(ctx, "session.search") || replayShortcutCommand(ctx, "session.search")) return;
					clickSearchFallback(ctx);
				} },
				{ id: "open-workspace", labelKey: "actOpenWorkspace", descriptionKey: "actOpenWorkspaceDesc", run: () => openWorkspace(ctx) },
				// No public openSettings() exists: the modal's open state lives
				// in ui-settings-general's private shell store, reachable only
				// through DSH's own `settings.open` shortcut command. On web
				// Linux the command has no default binding. Levers, most
				// robust first (see invokeShortcutCommand/replayShortcutCommand):
				//  1. Run the command by id through the shortcuts registry,
				//     independent of any key binding. Note: invoke() silently
				//     no-ops when the command's modal guard blocks it (only
				//     'settings' is allowed), mirroring DSH's own key — so
				//     levers 2-3 only run when the registry or the command is
				//     absent, never on a blocked press.
				//  2. Replay its current binding as a synthetic keydown.
				//  3. Click the legacy trigger (older shells only: current
				//     shells render no Settings button once the account plugin
				//     occupies `settings.launcher`), found by
				//     aria-haspopup="dialog" plus the localized name.
				{ id: "open-settings", labelKey: "actOpenSettings", descriptionKey: "actOpenSettingsDesc", run: () => {
					if (invokeShortcutCommand(ctx, "settings.open") || replayShortcutCommand(ctx, "settings.open")) return;
					const labels = ["Settings", "设置"];
					const buttons = [...document.querySelectorAll('button[aria-haspopup="dialog"]')];
					const trigger = buttons.find(b => labels.includes(b.getAttribute("aria-label")));
					if (!trigger) {
						console.warn("[keys-palette] could not open settings (settings.open blocked or unregistered, and no legacy trigger)");
						return;
					}
					trigger.click();
				} },
				{ id: "cycle-theme", labelKey: "actCycleTheme", descriptionKey: "actCycleThemeDesc", run: () => cycleTheme(ctx) },
				{ id: "cycle-locale", labelKey: "actCycleLocale", descriptionKey: "actCycleLocaleDesc", run: () => cycleLocale(ctx) },
			];
		}

		// Set while replaying a DSH command keystroke so the palette's own
		// capture listener ignores it. Otherwise a user binding equal to the
		// replayed one would re-run the action, or preventDefault() it before
		// DSH's dispatcher (which skips prevented events) could see it.
		let replayingKeystroke = false;

		const MODIFIER_INIT = { control: "ctrlKey", alt: "altKey", shift: "shiftKey", meta: "metaKey" };

		// Same selector DSH's keyboard adapter uses to find the top modal
		// (ui-primitives modalSelector).
		// Menu popups carry [data-menu-popup] in addition to [role="menu"];
		// matching the upstream selector exactly keeps a popup in front from
		// looking like "no modal" to the invoke modal-context check.
		const MODAL_SELECTOR = '[role="dialog"][aria-modal="true"], [data-menu-popup], [role="menu"]';
		const DIALOG_SELECTOR = '[role="dialog"][aria-modal="true"]';

		// Close every open modal dialog, foreground first, by sending DSH's
		// closeTopModal once per dialog. Each close is the dialog's own
		// onClose (a React state change), so the next one waits until the
		// dialog count drops; when it does not drop within the frame budget —
		// a menu or an unregistered dialog is in front, which closeTopModal
		// refuses to dismiss — the loop stops and leaves the rest as they are.
		// Open menus are deliberately not closed: the Menu primitive has no
		// close API, only synthesized Escape / outside-pointer input, and a
		// synthetic Escape also reaches every other Escape listener.
		const DIALOG_CLOSE_FRAMES = 20;
		const DIALOG_CLOSE_MAX = 16;
		function closeOpenDialogs() {
			const count = () => document.querySelectorAll(DIALOG_SELECTOR).length;
			return new Promise(resolve => {
				if (!closeTopModal || count() === 0) { resolve(); return; }
				let closes = 0;
				const closeNext = () => {
					const before = count();
					if (before === 0 || closes++ >= DIALOG_CLOSE_MAX) { resolve(); return; }
					// A menu in front blocks closeTopModal; stop now rather
					// than spend the frame budget on a refused close.
					const layers = document.querySelectorAll(MODAL_SELECTOR);
					if (!layers[layers.length - 1].matches(DIALOG_SELECTOR)) { resolve(); return; }
					try { closeTopModal(document); } catch (err) {
						console.error("[keys-palette] closing a dialog failed:", err);
						resolve();
						return;
					}
					let frames = 0;
					const settle = () => {
						if (count() < before) closeNext();
						else if (++frames >= DIALOG_CLOSE_FRAMES) resolve();
						else requestAnimationFrame(settle);
					};
					requestAnimationFrame(settle);
				};
				closeNext();
			});
		}

		// The palette (through its own store, which also covers its non-Modal
		// fallback chrome), then every other dialog.
		function closeOverlays(hooks) {
			if (hooks && typeof hooks.closePalette === "function") hooks.closePalette();
			return closeOpenDialogs();
		}

		function shortcutCommandRegistered(shortcuts, id) {
			try {
				return shortcuts.catalog.getSnapshot().some(row => row.id === id);
			} catch { return false; }
		}

		// Run a command by id through the shortcuts registry: the path DSH
		// Desktop's native menu uses (ShortcutRegistry.invoke). It ignores key
		// bindings, so it works when the command is unbound (`settings.open`
		// and `session.search` have no web:linux default) and on Desktop.
		// `registry` is a TypeScript-private field of the shortcuts service,
		// not public API, so every step is feature-checked and anything
		// unexpected falls through to the next lever. The modal context mirrors
		// DSH's keyboard adapter, so each command's own modal guard applies
		// exactly like the real key: `settings.open` toggles Settings closed
		// when it is on top and refuses to stack over a foreign modal;
		// `session.search` likewise allows only 'sidebar'. invoke() silently
		// no-ops on a blocked press, so this returns true even then —
		// deliberate, because a fallback must not override DSH's modal policy.
		function invokeShortcutCommand(ctx, id) {
			const shortcuts = ctx.get("shortcuts");
			const registry = shortcuts && shortcuts.registry;
			if (!registry || typeof registry.invoke !== "function" || !shortcutCommandRegistered(shortcuts, id)) return false;
			const dialogs = document.querySelectorAll(MODAL_SELECTOR);
			const top = dialogs[dialogs.length - 1];
			const modal = top === undefined ? null : (top.dataset.shortcutModal ?? "other");
			try {
				registry.invoke(id, { region: "page", modal, target: document.activeElement });
				return true;
			} catch (err) {
				console.error("[keys-palette] " + id + " invoke failed:", err);
				return false;
			}
		}

		// Fire a DSH command via its current binding. Returns true when DSH's
		// dispatcher consumed the press (preventDefault). That includes a
		// "blocked" press under another modal, which is deliberate: DSH refuses
		// to stack settings over a foreign modal, and a fallback should not
		// override that.
		function replayShortcutCommand(ctx, id) {
			const shortcuts = ctx.get("shortcuts");
			if (!shortcuts || !shortcuts.catalog || typeof shortcuts.catalog.getSnapshot !== "function") return false;
			let entry;
			try {
				entry = shortcuts.catalog.getSnapshot().find(row => row.id === id);
			} catch { return false; }
			const binding = entry && entry.binding;
			// Two-key chords only arrive through the native bridge; skip them.
			if (!binding || typeof binding.code !== "string" || binding.secondCode) return false;
			const init = { code: binding.code, bubbles: true, cancelable: true };
			for (const m of binding.modifiers || []) if (MODIFIER_INIT[m]) init[MODIFIER_INIT[m]] = true;
			const event = new KeyboardEvent("keydown", init);
			replayingKeystroke = true;
			try {
				window.dispatchEvent(event);
			} finally {
				replayingKeystroke = false;
			}
			return event.defaultPrevented;
		}

		// Last-resort DOM path for shells without the `session.search` command:
		// expand the sidebar when collapsed (the frame's data-sidebar-collapsed
		// attribute, asserted by DSH's own e2e suite), then click the wide-mode
		// search button after the column slide (EXPAND_SLIDE_MS = 300 in
		// WorkspaceBrowser). The button is located by its localized accessible
		// name in all eight DSH locales.
		const SEARCH_BUTTON_LABELS = ["Search sessions", "搜索会话", "セッションを検索", "Buscar sesiones",
			"Rechercher des sessions", "Sitzungen suchen", "Поиск сессий", "Buscar sessões"];
		function clickSearchFallback(ctx) {
			const clickSearch = () => {
				const buttons = [...document.querySelectorAll("button")];
				const target = buttons.find(b => SEARCH_BUTTON_LABELS.includes(b.getAttribute("aria-label")));
				if (!target) {
					console.warn("[keys-palette] search button not found (sidebar hidden or DSH markup changed)");
					return;
				}
				target.click();
			};
			const frame = document.querySelector("[data-sidebar-collapsed]");
			if (frame) {
				const layout = ctx.get("layout");
				if (!layout) return;
				try { layout.toggleSidebar(); } catch (err) {
					console.error("[keys-palette] focus-search expand failed:", err);
					return;
				}
				setTimeout(clickSearch, 300);
			} else {
				clickSearch();
			}
		}

		function localeFamily(id) {
			return String(id || "").toLowerCase().startsWith("zh") ? "zh" : "en";
		}

		// Resolve the current UI language: follow the DSH locale service, fall
		// back to the browser language.
		function detectLocale(ctx) {
			const locale = ctx.get("locale");
			if (locale && typeof locale.getSnapshot === "function") {
				try {
					const snap = locale.getSnapshot();
					if (snap && typeof snap.active === "string") return localeFamily(snap.active);
				} catch { /* fall through */ }
			}
			try {
				return localeFamily(navigator.language || "en");
			} catch {
				return "en";
			}
		}

		// ================= public extension service =================
		// keys.actions — provided app-wide via the current Context service
		// publication API (`ctx.provide`).
		// `translate` resolves labelKey/descriptionKey at read time so action
		// names follow the DSH locale on the fly.
		function createRegistry(ctx, translate) {
			const actions = new Map();
			const listeners = new Set();
			const selfName = (ctx.fiber && ctx.fiber.name) || "";
			const source = selfName || "unknown";
			const labelOf = (a) => (a.labelKey ? translate(a.labelKey) : a.label);
			const descriptionOf = (a) => (a.descriptionKey ? translate(a.descriptionKey) : a.description);
			const registry = {
				register(def) {
					if (!def || typeof def.id !== "string" || !def.id || typeof def.run !== "function") {
						console.error("[keys-palette] keys.actions.register requires { id: string, run: fn, label?: string }");
						return () => {};
					}
					if (actions.has(def.id)) {
						console.error("[keys-palette] action id already registered: " + def.id);
						return () => {};
					}
					const entry = {
						id: def.id,
						label: def.label || def.id,
						description: def.description || "",
						labelKey: def.labelKey || null,
						descriptionKey: def.descriptionKey || null,
						source: def.source || source,
						run: def.run,
					};
					actions.set(def.id, entry);
					for (const fn of listeners) fn();
					return () => {
						if (actions.delete(def.id)) {
							for (const fn of listeners) fn();
						}
					};
				},
				list() {
					return [...actions.values()].map(a => ({ id: a.id, label: labelOf(a), description: descriptionOf(a), source: a.source }));
				},
				subscribe(fn) {
					listeners.add(fn);
					return () => listeners.delete(fn);
				},
			};
			return { registry, actions, selfName, labelOf };
		}

		function apply(ctx) {
			// Double-mount guard: switching install channels (install.sh vs
			// dsh plugin bundles) can mount two instances; only one may own the
			// keydown listener, the registry, and the style tag.
			if (window.__dshKeysPaletteMounted) {
				console.warn("[keys-palette] already mounted — skipping duplicate instance (check for two install channels).");
				return;
			}
			window.__dshKeysPaletteMounted = true;
			ctx.effect(() => () => { window.__dshKeysPaletteMounted = false; });

			// Own style tag first, so a failure later in apply can never leak it.
			const styleEl = document.createElement("style");
			styleEl.textContent = CSS;
			document.head.appendChild(styleEl);
			ctx.effect(() => () => styleEl.remove());

			// ---------------- i18n: follow the DSH locale ----------------
			let currentLocale = detectLocale(ctx);
			function translate(key, vars) {
				const dict = I18N[currentLocale] || I18N.en;
				let text = dict[key] !== undefined ? dict[key] : (I18N.en[key] !== undefined ? I18N.en[key] : key);
				if (vars) {
					for (const k of Object.keys(vars)) {
						text = String(text).split("{" + k + "}").join(String(vars[k]));
					}
				}
				return text;
			}

			const { registry, actions, selfName, labelOf } = createRegistry(ctx, translate);

			// Publish the public service for the whole app (other plugins can
			// ctx.get('keys.actions') and register their own behaviors). Current
			// Cordis clients expose service publication directly on the Context.
			// A duplicate provide must not kill the instance.
			try {
				ctx.effect(() => ctx.provide("keys.actions", registry));
			} catch (err) {
				console.warn("[keys-palette] keys.actions could not be provided:", err);
			}

			// Register our own built-ins through the same public API.
			const builtinHooks = { closePalette: null };
			const builtinDisposers = builtinDefs(ctx, builtinHooks).map(d => registry.register(d));
			ctx.effect(() => () => { for (const d of builtinDisposers) d(); });

			// ================= store + persistence =================
			// v2 stores canonical bindings. v1 (character-based text) is read
			// once, converted, and left in place untouched.
			const STORAGE_KEY = "dsh.key-palette-b.v2";
			const LEGACY_STORAGE_KEY = "dsh.key-palette-b.v1";
			// Authored in the readable "Mod+…" notation; canonicalized below.
			const AUTHORED_DEFAULTS = {
				"new-session": "Mod+Shift+Enter",
				"session-prev": "Mod+Shift+[",
				"session-next": "Mod+Shift+]",
				"toggle-sidebar": "Mod+Shift+E",
				"show-conversation": null,
				"toggle-right-sidebar": null,
				"focus-composer": null,
				"focus-search": "Mod+Shift+F",
				"open-workspace": null,
				"open-settings": "Mod+,",
				"cycle-theme": "Mod+Shift+K",
				"cycle-locale": null,
			};
			const DEFAULTS = {};
			for (const [id, text] of Object.entries(AUTHORED_DEFAULTS)) {
				DEFAULTS[id] = text === null ? null : canonical(text);
				if (text !== null && DEFAULTS[id] === null) console.error("[keys-palette] unreadable default for " + id + ": " + text);
			}

			// Bring any binding map to the invariant: every value is a canonical,
			// bindable, non-trigger key or null, and no key is held twice.
			// Built-ins claim first (in DEFAULTS order), then other ids in order.
			function normalizeBindings(src) {
				const ids = [...Object.keys(DEFAULTS), ...Object.keys(src).filter(id => !(id in DEFAULTS))];
				const out = {};
				const owner = new Map();
				for (const id of ids) {
					const value = src[id];
					if (value === null || value === undefined) { out[id] = null; continue; }
					const b = parseBinding(value);
					const key = b && isBindable(b) ? bindingKey(b) : null;
					if (key === null || key === TRIGGER_KEY) {
						console.warn("[keys-palette] unbinding " + id + ": unusable binding " + JSON.stringify(value));
						out[id] = null;
					} else if (owner.has(key)) {
						console.warn("[keys-palette] unbinding " + id + ": " + key + " is already bound to " + owner.get(key));
						out[id] = null;
					} else {
						owner.set(key, id);
						out[id] = key;
					}
				}
				return out;
			}

			function readStored(storageKey, version) {
				const raw = localStorage.getItem(storageKey);
				if (!raw) return null;
				const parsed = JSON.parse(raw);
				if (!parsed || parsed.v !== version || !parsed.bindings || typeof parsed.bindings !== "object") return null;
				return parsed.bindings;
			}

			function loadStored() {
				try {
					const current = readStored(STORAGE_KEY, 2);
					if (current) return current;
					return readStored(LEGACY_STORAGE_KEY, 1);
				} catch { /* storage unavailable or malformed */ }
				return null;
			}

			function saveStored(bindings) {
				try {
					localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 2, bindings }));
				} catch (err) {
					console.warn("[keys-palette] failed to persist bindings:", err);
				}
			}

			const stored = loadStored();
			const initialBindings = normalizeBindings(Object.assign({}, DEFAULTS, stored || {}));
			// Persist migrations and repairs once, so storage holds the invariant.
			if (stored && JSON.stringify(initialBindings) !== JSON.stringify(stored)) saveStored(initialBindings);

			const listeners = new Set();
			let version = 0;
			let snapshotCache = null;
			const state = {
				open: false,
				recording: null,
				error: null,
				bindings: initialBindings,
			};

			// Canonical key → action id, rebuilt whenever the bindings object
			// changes. Unique by the invariant above.
			let indexedBindings = null;
			let index = new Map();
			function bindingIndex() {
				if (indexedBindings !== state.bindings) {
					index = new Map();
					for (const [id, key] of Object.entries(state.bindings)) if (key) index.set(key, id);
					indexedBindings = state.bindings;
				}
				return index;
			}

			const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
			const getSnapshot = () => {
				if (snapshotCache === null) {
					snapshotCache = {
						version,
						open: state.open,
						recording: state.recording,
						error: state.error,
						bindings: state.bindings,
						actions: registry.list(),
					};
				}
				return snapshotCache;
			};
			const emit = () => {
				version += 1;
				snapshotCache = null;
				for (const fn of [...listeners]) fn();
			};
			const set = (patch) => {
				if (patch.bindings && patch.bindings !== state.bindings) {
					saveStored(patch.bindings);
				}
				Object.assign(state, patch);
				emit();
			};
			ctx.effect(() => registry.subscribe(emit));
			builtinHooks.closePalette = () => {
				if (state.open) set({ open: false, recording: null, error: null });
			};

			// Follow the DSH locale: when the UI language switches, refresh the
			// translation state, remount slots (their labels localize too), and
			// re-render. No locale service → stays on the browser language.
			ctx.effect(() => {
				const locale = ctx.get("locale");
				if (!locale || typeof locale.subscribe !== "function") return;
				return locale.subscribe(() => {
					currentLocale = detectLocale(ctx);
					for (const d of slotCleanups) d();
					slotCleanups = [];
					mountSlots();
					emit();
				});
			});

			// ================= keydown dispatcher =================
			function handleKeydown(e) {
				if (replayingKeystroke) return;
				if (e.isComposing || e.keyCode === 229) return;
				if (e.repeat) return;

				if (state.recording) {
					e.preventDefault();
					// Capture-phase stop: the Modal primitive listens for Escape on
					// document (bubble); without this, canceling a recording would
					// also close the palette in the same keystroke.
					e.stopPropagation();
					if (e.key === "Escape") { set({ recording: null, error: null }); return; }
					if (isAltGraph(e)) return; // AltGr types characters; never record it
					const b = eventBinding(e);
					if (!b) return; // lone modifier: keep waiting
					if (!isBindable(b)) {
						set({ error: { actionId: state.recording, message: translate("errNoMod") } });
						return;
					}
					if (isTrigger(e)) {
						set({ error: { actionId: state.recording, message: translate("errReserved") } });
						return;
					}
					const key = bindingKey(b);
					const holder = bindingIndex().get(key);
					const taken = holder !== undefined && holder !== state.recording;
					if (taken && actions.has(holder)) {
						set({ error: { actionId: state.recording, message: translate("errConflict", { name: labelOf(actions.get(holder)) }) } });
						return;
					}
					// A holder that is not registered now has no visible row and
					// cannot fire, so the action being recorded takes the key over.
					const bindings = Object.assign({}, state.bindings, { [state.recording]: key });
					if (taken) bindings[holder] = null;
					set({ bindings, recording: null, error: null });
					return;
				}

				if (isAltGraph(e)) return;
				if (isTrigger(e)) { e.preventDefault(); set({ open: !state.open }); return; }
				if (state.open && e.key === "Escape") { set({ open: false }); return; }

				// Exact lookup: the press matches a binding iff their canonical
				// keys are equal. Every binding needs Ctrl/Alt/Meta, so plain
				// typing (including Shift+letter) never reaches the index.
				const b = eventBinding(e);
				if (!b || !isBindable(b)) return;
				const id = bindingIndex().get(bindingKey(b));
				const action = id === undefined ? undefined : actions.get(id);
				if (!action) return;
				e.preventDefault();
				try {
					const result = action.run();
					if (result && typeof result.then === "function") {
						result.catch(err => console.error("[keys-palette] binding failed for " + action.id + ":", err));
					}
				} catch (err) {
					console.error("[keys-palette] binding failed for " + action.id + ":", err);
				}
			}

			ctx.effect(() => {
				window.addEventListener("keydown", handleKeydown, true);
				return () => window.removeEventListener("keydown", handleKeydown, true);
			});

			// ================= shared binding rows UI =================
			function comboChips(combo, key) {
				if (!combo) return React.createElement("span", { className: "kpal-unbound", key }, translate("unbound"));
				return React.createElement("span", { className: "kpal-combo", key },
					bindingParts(combo).map((p, i) => React.createElement("span", { className: "kpal-kbd", key: i }, p)));
			}

			function bindingRows(stateSnap) {
				const rows = [];
				for (const action of stateSnap.actions) {
					const combo = stateSnap.bindings[action.id];
					const isRecording = stateSnap.recording === action.id;
					const error = stateSnap.error && stateSnap.error.actionId === action.id ? stateSnap.error.message : null;
					const showSource = action.source && action.source !== selfName && action.source !== "unknown";
					const row = React.createElement("div", { className: "kpal-action", key: action.id },
						React.createElement("span", { className: "kpal-action-name", key: "n" },
							action.label,
							showSource ? React.createElement("span", { className: "kpal-action-source", key: "s" }, action.source) : null),
						comboChips(combo, "c"),
						isRecording
							? React.createElement("span", { className: "kpal-recording", key: "b" },
								translate("recording"),
								React.createElement("button", { type: "button", className: "kpal-btn", onClick: () => set({ recording: null, error: null }) }, translate("btnCancel")))
							: React.createElement("span", { className: "kpal-action-btns", key: "b" },
								React.createElement("button", { type: "button", className: "kpal-btn", disabled: stateSnap.recording !== null, onClick: () => set({ recording: action.id, error: null }) }, translate("btnRecord")),
								React.createElement("button", { type: "button", className: "kpal-btn", disabled: stateSnap.recording !== null || !combo, onClick: () => set({ bindings: Object.assign({}, stateSnap.bindings, { [action.id]: null }), error: null }) }, translate("btnClear"))));
					rows.push(row);
					if (error) {
						rows.push(React.createElement("div", { className: "kpal-error", key: action.id + "-err" }, error));
					}
				}
				return rows;
			}

			// Reset the built-in actions to their defaults. Bindings for actions
			// registered by other plugins are preserved, except where a restored
			// default reclaims the same key: those are unbound, so the reset
			// never leaves one key on two actions.
			function resetBindings(bindings) {
				const next = Object.assign({}, bindings, DEFAULTS);
				const restored = new Set(Object.values(DEFAULTS).filter(Boolean));
				for (const id of Object.keys(next)) {
					if (!(id in DEFAULTS) && next[id] && restored.has(next[id])) next[id] = null;
				}
				return next;
			}

			// ================= floating palette (shell.overlay) =================
			// The timer service key differs by DSH line: `timer` through 0.3.x,
			// `std:timer` from 0.4.0-alpha.2. Prefer the current key, fall back
			// to the legacy one, and feature-check the one method used.
			function resolveTimer() {
				const std = ctx.get("std:timer");
				const timer = std && typeof std.timeout === "function" ? std : ctx.get("timer");
				return timer && typeof timer.timeout === "function" ? timer : null;
			}

			function Palette() {
				const stateSnap = React.useSyncExternalStore(subscribe, getSnapshot);
				const [phase, setPhase] = React.useState("hidden");
				const phaseRef = React.useRef(phase);
				phaseRef.current = phase;

				React.useEffect(() => {
					if (stateSnap.open) {
						if (phaseRef.current !== "shown") setPhase("shown");
					} else if (phaseRef.current === "shown") {
						setPhase("leaving");
						const timer = resolveTimer();
						if (timer) return timer.timeout(() => setPhase("hidden"), 100);
						setPhase("hidden");
					}
				}, [stateSnap.open]);

				const close = () => set({ open: false, recording: null, error: null });

				// Title row shared by both chrome paths: the rounded keycap at the
				// settings nav rows' 16px icon seat, the modal title spec, and the
				// settings dialog's 14px close glyph.
				const header = React.createElement("div", { className: "kpal-header", key: "h" },
					React.createElement("span", { className: "kpal-title" },
						React.createElement(KeycapIcon, { size: 16, key: "i" }),
						translate("paletteTitle")),
					React.createElement("button", { type: "button", className: "kpal-close", "aria-label": translate("ariaClose"), onClick: close },
						IconClose ? React.createElement(IconClose, { size: 14 }) : "✕"));

				const sections = [
					...bindingRows(stateSnap),
					React.createElement("div", { className: "kpal-footer", key: "f" },
						React.createElement("span", { className: "kpal-footer-note" }, translate("footerNote")),
						React.createElement("button", { type: "button", className: "kpal-btn", disabled: stateSnap.recording !== null, onClick: () => set({ bindings: resetBindings(stateSnap.bindings), error: null, recording: null }) }, translate("btnReset"))),
				];

				// Preferred chrome: the shared Modal primitive. It ports to
				// document.body over its own blurred mask, renders its own title /
				// close header, handles Escape and mask-click close, and carries
				// the app's hashed CSS — nothing here restyles it except geometry
				// (the primitive's card is 380px wide; the palette rows need 600px
				// and a scroll cap). The className/contentClassName hooks are the
				// primitive's sanctioned extension points for exactly this.
				// The card rule is a doubled class (.kpal-modal-card.kpal-modal-card)
				// so it outranks Modal's single-class .dialog regardless of
				// stylesheet order: since DSH 0.3 the renderer owns module styles
				// in <head> and may place them after our <style> tag, which made
				// the equal-specificity override lose (380px card). Height caps at
				// max-height:100% of Modal's padded layer (the primitive's stated
				// contract), not a viewport calc, so the card stays clear of the
				// frame's published overlay inset (--dsh-frame-overlay-top).
				if (Modal) {
					// headless keeps mask, card, Escape, mask-click close, and
					// the aria-label (title), while the title row above rides
					// inside the card — the primitive's title prop is a plain
					// string seat, so an icon must live in our own header.
					return React.createElement(Modal, {
						open: stateSnap.open,
						onClose: close,
						title: translate("paletteTitle"),
						headless: true,
						className: "kpal-modal-card",
					},
						header,
						React.createElement("div", { className: "kpal-body", key: "b" }, ...sections));
				}

				// Fallback chrome (primitives row absent from the module table):
				// token-level copy of the settings modal chrome. Structure mirrors
					// SettingsRoot: full-viewport overlay with a click-to-close mask,
					// and the dialog panel raised above it.
				if (phase === "hidden") return null;
				return React.createElement("div", { className: "kpal-overlay" + (phase === "leaving" ? " kpal-out" : "") },
					React.createElement("div", { className: "kpal-mask", key: "m", onClick: close }),
					React.createElement("div", { className: "kpal-panel", key: "p", role: "dialog", "aria-label": translate("paletteTitle") },
						header,
						React.createElement("div", { className: "kpal-body" },
							...sections)));
			}
			// ================= settings page (settings.section) =================
			function SettingsPage() {
				const stateSnap = React.useSyncExternalStore(subscribe, getSnapshot);
				return React.createElement("div", { className: "kpal-page" },
					// Section-body heading, styled like the Agent presets
					// settings page's in-body <h2> (18px, weight 600,
					// label-primary, 12px gap to the intro copy).
					React.createElement("h2", { className: "kpal-page-title" }, translate("settingsPageTitle")),
					React.createElement("div", { className: "kpal-page-note" },
						translate("settingsNote", { combo: bindingParts(TRIGGER_KEY).join("+") })),
					...bindingRows(stateSnap),
					React.createElement("div", { className: "kpal-footer" },
						React.createElement("span", { className: "kpal-footer-note" }, translate("settingsFooter")),
						React.createElement("button", { type: "button", className: "kpal-btn", disabled: stateSnap.recording !== null, onClick: () => set({ bindings: resetBindings(stateSnap.bindings), error: null, recording: null }) }, translate("btnReset"))));
			}

			// ================= slots =================
			let slotCleanups = [];
			function mountSlots() {
				const slots = ctx.get("slots");
				if (slots === undefined) return;
				slotCleanups = [
					slots.inject("shell.overlay", () => slots.register(
						{ name: "shell.overlay", id: "keys-palette", order: 100, label: translate("paletteTitle") },
						() => React.createElement(Palette))),
					slots.inject("settings.section", () => slots.register(
						{ name: "settings.section", id: "keys-palette", order: 30, label: translate("settingsPageTitle") },
						() => React.createElement(SettingsPage))),
					// Nav glyph for this plugin's settings row. The shell renders
					// one icon per section row from this slot (owner props:
					// { size, active }) and falls back to a generic gear when a
					// row contributes none — so without this entry the row shows
					// the fallback instead of the palette's keycap. The glyph is
					// monochrome current-color line art like the other nav icons.
					slots.inject("settings.section.icon", () => slots.register(
						{ name: "settings.section.icon", id: "keys-palette", order: 0 },
						(props) => React.createElement(KeycapIcon, { size: (props && props.size) || 16 }))),
				];
			}
			mountSlots();
			ctx.effect(() => () => { for (const d of slotCleanups) d(); });
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
