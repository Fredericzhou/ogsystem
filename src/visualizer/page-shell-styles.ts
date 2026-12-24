export function renderPageShellStyles(): string {
  return `    :root {
      color-scheme: dark;
      --page-background: linear-gradient(180deg, #09101d 0%, #0b1020 42%, #08111c 100%);
      --graph-surface: #0b1220;
      --graph-panel: #0f172a;
      --graph-inset: #111c2e;
      --graph-border: #334155;
      --graph-muted: #8fa1c3;
      --graph-text: #dbeafe;
      --graph-strong-text: #e5eefb;
      --graph-hover: rgba(56, 189, 248, 0.14);
      --graph-hover-border: #38bdf8;
      --graph-shadow: 0 18px 42px rgba(0, 0, 0, 0.42);
      --graph-scroll-track: #111c2e;
      --graph-scroll-thumb: #475569;
      --graph-selection: #38bdf8;
      --panel: rgba(16, 23, 44, 0.92);
      --panel-soft: rgba(23, 31, 57, 0.85);
      --panel-deep: rgba(7, 12, 24, 0.92);
      --surface-panel: var(--panel);
      --surface-section: var(--panel-soft);
      --surface-inset: var(--panel-deep);
      --border: rgba(148, 163, 184, 0.18);
      --text: #e5eefb;
      --muted: #8fa1c3;
      --accent: #38bdf8;
      --accent-soft: rgba(56, 189, 248, 0.12);
      --ok: #34d399;
      --warn: #fbbf24;
      --bad: #f87171;
      --shadow: 0 14px 44px rgba(0, 0, 0, 0.26);
      --control-bg: rgba(255, 255, 255, 0.035);
      --control-bg-strong: rgba(255, 255, 255, 0.055);
      --control-border-strong: rgba(148, 163, 184, 0.24);
      --control-height: 36px;
      --control-radius: 6px;
      --control-focus-ring: rgba(56, 189, 248, 0.2);
      --tab-active-bg: linear-gradient(180deg, rgba(56, 189, 248, 0.18), rgba(56, 189, 248, 0.1));
      --tab-active-border: rgba(56, 189, 248, 0.4);
      --radius: 12px;
      --radius-sm: 8px;
      font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
    }
    :root[data-visualizer-theme="light"] {
      color-scheme: light;
      --page-background: #f2f6f4;
      --panel: #ffffff;
      --panel-soft: #f7faf8;
      --panel-deep: #f1f5f3;
      --border: #dbe5df;
      --text: #243b32;
      --muted: #52665e;
      --accent: #1b7662;
      --accent-soft: rgba(27, 118, 98, 0.1);
      --ok: #18794e;
      --warn: #946b1d;
      --bad: #b34f48;
      --shadow: 0 10px 28px rgba(35, 67, 56, 0.1);
      --control-bg: #ffffff;
      --control-bg-strong: #f7faf8;
      --control-border-strong: #bdccc3;
      --control-focus-ring: rgba(27, 118, 98, 0.18);
      --tab-active-bg: #e7f4ef;
      --tab-active-border: #a9cfbd;
      --graph-surface: #f7faf8;
      --graph-panel: #ffffff;
      --graph-inset: #f3f7f4;
      --graph-border: #dce8e2;
      --graph-muted: #52665e;
      --graph-text: #33483f;
      --graph-strong-text: #243b32;
      --graph-hover: #e7f4ef;
      --graph-hover-border: #a9cfbd;
      --graph-shadow: 0 14px 32px rgba(35, 67, 56, 0.14);
      --graph-scroll-track: #f3f7f4;
      --graph-scroll-thumb: #cbdad2;
      --graph-selection: #1b7662;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--page-background);
      color: var(--text);
    }
    code, pre, input, button, select {
      font: inherit;
    }
    select {
      color-scheme: dark;
      color: var(--text);
      background-color: var(--control-bg);
    }
    :root[data-visualizer-theme="light"] select {
      color-scheme: light;
    }
    :root[data-visualizer-theme="light"] .button {
      background: rgba(0, 0, 0, 0.035);
      border-color: var(--control-border);
      color: var(--text);
    }
    :root[data-visualizer-theme="light"] .button:hover {
      background: rgba(27, 118, 98, 0.08);
      border-color: var(--accent);
    }
    :root[data-visualizer-theme="light"] .button.subtle {
      background: rgba(0, 0, 0, 0.025);
      color: var(--muted);
    }
    :root[data-visualizer-theme="light"] .button.primary {
      background: linear-gradient(180deg, rgba(27, 118, 98, 0.16), rgba(27, 118, 98, 0.08));
      border-color: rgba(27, 118, 98, 0.45);
      color: var(--text);
    }
    :root[data-visualizer-theme="light"] .sidebar {
      background: rgba(255, 255, 255, 0.88);
    }
    :root[data-visualizer-theme="light"] .global-status {
      background: rgba(255, 255, 255, 0.94);
      box-shadow: 0 -4px 18px rgba(35, 67, 56, 0.08);
    }
    select option {
      color: var(--text);
      color: #e5eefb;
      background-color: #0f172a;
      background-color: var(--panel);
    }
    textarea {
      font: 500 14px/1.6 "IBM Plex Mono", "SFMono-Regular", ui-monospace, monospace;
    }
    .app {
      min-height: 100vh;
    }
    .sidebar-overlay {
      position: fixed;
      inset: 0;
      background: rgba(2, 6, 23, 0.62);
      opacity: 0;
      pointer-events: none;
      transition: opacity 160ms ease;
      z-index: 20;
    }
    body.drawer-open .sidebar-overlay {
      opacity: 1;
      pointer-events: auto;
    }
    .sidebar {
      display: none;
      padding: 14px;
      border-right: 1px solid var(--border);
      background: rgba(8, 13, 26, 0.78);
      backdrop-filter: blur(18px);
      min-width: 0;
      overflow-x: hidden;
      overflow-y: auto;
      z-index: 30;
    }
    body.show-run-sidebar .sidebar {
      display: block;
    }
    .pill {
      display: flex;
      align-items: center;
      gap: 5px;
      width: auto;
      padding: 3px 7px;
      border-radius: 999px;
      border: 1px solid var(--border);
      color: var(--muted);
      background: rgba(255, 255, 255, 0.03);
      font-size: 11px;
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
    }
    .pill code {
      display: block;
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .workdir-pill .workdir-action {
      flex: 0 0 26px;
      width: 26px;
      min-width: 26px;
      height: 26px;
      padding: 0;
      line-height: 1;
    }
    .project-name {
      max-width: min(28vw, 320px);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pill-compact {
      gap: 4px;
      padding: 3px 7px;
    }
    .pill-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pill.warn {
      color: var(--warn);
      background: rgba(251, 191, 36, 0.08);
      border-color: rgba(251, 191, 36, 0.24);
    }
    .stack {
      display: grid;
      gap: 6px;
      width: 100%;
      max-width: 100%;
      min-width: 0;
      overflow: hidden;
    }
    body:not(.show-run-sidebar) .stack {
      display: none;
    }
    .search, .select {
      width: 100%;
      min-width: 0;
      min-height: var(--control-height);
      padding: 6px 11px;
      border: 1px solid var(--control-border-strong);
      border-radius: var(--control-radius);
      background: var(--control-bg);
      color: var(--text);
      outline: none;
      transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
    }
    .search:hover, .select:hover,
    .search:focus, .select:focus {
      border-color: rgba(56, 189, 248, 0.48);
      background: var(--control-bg-strong);
    }
    :root[data-visualizer-theme="light"] .search:hover,
    :root[data-visualizer-theme="light"] .select:hover,
    :root[data-visualizer-theme="light"] .search:focus,
    :root[data-visualizer-theme="light"] .select:focus {
      border-color: rgba(27, 118, 98, 0.5);
    }
    select.select,
    .field select,
    .studio-command-form select,
    .studio-graph-toolbar select,
    .studio-bridge-index-controls > select {
      appearance: none;
      box-sizing: border-box;
      height: var(--control-height);
      min-height: var(--control-height);
      border: 1px solid var(--control-border-strong);
      border-radius: var(--control-radius);
      background-color: var(--control-bg);
      color: var(--text);
      padding: 0 32px 0 10px;
      line-height: normal;
      background-image:
        linear-gradient(45deg, transparent 50%, var(--muted) 50%),
        linear-gradient(135deg, var(--muted) 50%, transparent 50%);
      background-position:
        calc(100% - 15px) 50%,
        calc(100% - 10px) 50%;
      background-size: 5px 5px, 5px 5px;
      background-repeat: no-repeat;
    }
    .studio-design-header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: 14px 24px;
      padding: 18px 20px 16px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: linear-gradient(135deg, color-mix(in srgb, var(--surface-section) 94%, var(--accent) 6%), var(--surface-section));
      box-shadow: var(--shadow);
    }
    .studio-design-header-copy { min-width: 0; }
    .studio-design-header-copy .eyebrow {
      color: var(--accent);
      font: 700 10px/1.2 "IBM Plex Mono", ui-monospace, monospace;
      letter-spacing: .08em;
    }
    .studio-design-header-copy h2 { margin: 5px 0 4px; font-size: clamp(19px, 2vw, 27px); line-height: 1.15; color: var(--text); }
    .studio-design-header-copy p { margin: 0; max-width: 650px; color: var(--muted); font-size: 13px; line-height: 1.55; }
    .studio-design-header-actions { grid-column: 2; grid-row: 1; display: flex; align-items: flex-start; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
    .studio-design-revision { display: inline-flex; align-items: center; gap: 7px; min-height: 32px; padding: 4px 8px; border: 1px solid var(--border); border-radius: 8px; color: var(--muted); background: var(--control-bg); font-size: 11px; }
    .studio-design-steps { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; padding-top: 4px; overflow-x: auto; }
    .studio-design-steps span { display: inline-flex; align-items: center; gap: 7px; min-width: max-content; color: var(--muted); font-size: 12px; }
    .studio-design-steps span:not(:last-child)::after { content: ""; width: 22px; height: 1px; margin-left: 4px; background: var(--border); }
    .studio-design-steps b { display: inline-grid; place-items: center; width: 21px; height: 21px; border: 1px solid var(--border); border-radius: 50%; font: 700 11px/1 "IBM Plex Mono", ui-monospace, monospace; }
    .studio-design-steps .is-current { color: var(--text); font-weight: 700; }
    .studio-design-steps .is-current b { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
    .studio-design-metrics { grid-column: 3; grid-row: 1; display: flex; align-items: stretch; gap: 1px; padding-top: 4px; }
    .studio-design-metrics div { display: grid; gap: 2px; min-width: 86px; padding-right: 18px; }
    .studio-design-metrics strong { color: var(--text); font-size: 18px; line-height: 1; }
    .studio-design-metrics span { color: var(--muted); font-size: 11px; }
    .studio-chat-proposal { display: flex; gap: 10px; padding: 11px 12px; border: 1px solid color-mix(in srgb, var(--accent) 34%, var(--border)); border-radius: 8px; background: var(--accent-soft); }
    .studio-chat-proposal-mark { display: grid; place-items: center; width: 22px; height: 22px; flex: 0 0 22px; border-radius: 50%; color: var(--accent); background: color-mix(in srgb, var(--accent) 15%, transparent); }
    .studio-chat-proposal p { margin: 3px 0 0; color: var(--muted); font-size: 12px; line-height: 1.45; }
    .studio-chat-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; min-width: 0; }
    .studio-chat-grid > * { min-width: 0; }
    .studio-chat-user-summary,
    .studio-chat-business-graph,
    .studio-chat-proposal { min-width: 0; overflow-wrap: anywhere; }
    .studio-chat-summary-group ul,
    .studio-chat-business-graph ul { margin: 6px 0 0; padding-left: 18px; }
    .studio-chat-summary-group li,
    .studio-chat-business-graph li { overflow-wrap: anywhere; word-break: break-word; }
    .studio-chat-graph-roles { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; min-width: 0; }
    .studio-chat-graph-roles .status { max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
    .studio-chat-intent-group { min-width: 0; margin-top: 9px; }
    .studio-chat-intent-buttons { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; min-width: 0; }
    .studio-chat-intent-buttons .button { max-width: 100%; min-width: 0; overflow-wrap: anywhere; white-space: normal; }
    .studio-chat-panel .toolbar-row { min-width: 0; flex-wrap: wrap; }
    .studio-chat-panel .toolbar-group { min-width: 0; flex-wrap: wrap; }
    .studio-chat-panel textarea,
    .studio-chat-panel pre { box-sizing: border-box; max-width: 100%; overflow-wrap: anywhere; }
    .studio-chat-panel pre { white-space: pre-wrap; word-break: break-word; }
    .field select,
    .studio-command-form select {
      width: 100%;
    }
    .button:focus-visible,
    .search:focus-visible,
    .select:focus-visible,
    .field input:focus-visible,
    .field select:focus-visible,
    .field textarea:focus-visible,
    #project-create-form input:focus-visible,
    #project-create-form select:focus-visible,
    #project-create-form textarea:focus-visible,
    #action-form input:focus-visible,
    #action-form select:focus-visible,
    #action-form textarea:focus-visible {
      outline: none;
      border-color: rgba(56, 189, 248, 0.72);
      box-shadow: 0 0 0 3px var(--control-focus-ring);
    }
    :root[data-visualizer-theme="light"] .button:focus-visible,
    :root[data-visualizer-theme="light"] .search:focus-visible,
    :root[data-visualizer-theme="light"] .select:focus-visible,
    :root[data-visualizer-theme="light"] .field input:focus-visible,
    :root[data-visualizer-theme="light"] .field select:focus-visible,
    :root[data-visualizer-theme="light"] .field textarea:focus-visible,
    :root[data-visualizer-theme="light"] #project-create-form input:focus-visible,
    :root[data-visualizer-theme="light"] #project-create-form select:focus-visible,
    :root[data-visualizer-theme="light"] #project-create-form textarea:focus-visible,
    :root[data-visualizer-theme="light"] #action-form input:focus-visible,
    :root[data-visualizer-theme="light"] #action-form select:focus-visible,
    :root[data-visualizer-theme="light"] #action-form textarea:focus-visible {
      border-color: rgba(27, 118, 98, 0.72);
    }
    .search::placeholder,
    .select::placeholder,
    input.select::placeholder {
      color: var(--muted);
      opacity: 0.75;
    }
    .truncate {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .run-list {
      display: grid;
      gap: 5px;
      max-height: calc(100dvh - 70px);
      overflow: auto;
      padding-right: 4px;
      min-width: 0;
    }
    .run-card {
      width: 100%;
      min-width: 0;
      padding: 7px 8px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface-section);
      cursor: pointer;
      transition: transform 120ms ease, border-color 120ms ease, background 120ms ease;
      text-align: left;
      overflow: hidden;
    }
    .run-card:hover,
    .run-card.active {
      transform: translateY(-1px);
      border-color: rgba(56, 189, 248, 0.42);
      background: rgba(56, 189, 248, 0.08);
    }
    .run-title, .row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
      min-width: 0;
    }
    .meta {
      color: var(--muted);
      font-size: 12px;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 12px;
      border: 1px solid transparent;
    }
    .status.running, .status.stopping { color: var(--warn); border-color: rgba(251, 191, 36, 0.22); background: rgba(251, 191, 36, 0.08); }
    .status.done, .status.simulation, .status.completed { color: var(--ok); border-color: rgba(52, 211, 153, 0.22); background: rgba(52, 211, 153, 0.08); }
    .status.failed { color: var(--bad); border-color: rgba(248, 113, 113, 0.22); background: rgba(248, 113, 113, 0.08); }
    .status.unknown, .status.stopped, .status.idle { color: var(--muted); border-color: rgba(148, 163, 184, 0.22); background: rgba(148, 163, 184, 0.06); }
    .status.terminated { color: var(--warn); border-color: rgba(245, 158, 11, 0.3); background: rgba(245, 158, 11, 0.08); }
    .status.waiting_review, .status.active { color: var(--accent); border-color: rgba(56, 189, 248, 0.22); background: rgba(56, 189, 248, 0.08); }
    .status.pending, .status.paused, .status.recorded, .status.pending_reconcile { color: var(--warn); border-color: rgba(251, 191, 36, 0.22); background: rgba(251, 191, 36, 0.08); }
    .status.applied { color: var(--ok); border-color: rgba(52, 211, 153, 0.22); background: rgba(52, 211, 153, 0.08); }
    .content {
      padding: 12px;
      display: grid;
      gap: 10px;
      min-width: 0;
    }
    .shell {
      display: grid;
      grid-template-columns: minmax(0, 0) minmax(0, 1fr);
      grid-template-rows: auto auto minmax(0, 1fr) auto;
      min-height: 100dvh;
      height: 100dvh;
      overflow: hidden;
    }
    .shell.content { row-gap: 0; }
    .shell.content > .sidebar {
      grid-column: 1;
      grid-row: 3;
    }
    .shell.content > .top-nav {
      grid-column: 1 / -1;
      grid-row: 1;
      min-width: 0;
    }
    .shell.content > .flash {
      grid-column: 1 / -1;
      grid-row: 2;
      min-width: 0;
    }
    .shell.content > .main-stage {
      grid-column: 2;
      grid-row: 3;
      min-width: 0;
    }
    .shell.content > .status-bar {
      grid-column: 1 / -1;
      grid-row: 4;
      min-width: 0;
    }
    body:not(.show-run-sidebar) .shell.content > .main-stage {
      grid-column: 1 / -1;
    }
    .run-card .meta {
      gap: 3px 8px;
      font-size: 11px;
    }
    .sidebar .run-card {
      min-width: 0;
    }
    .sidebar .run-title {
      align-items: flex-start;
      gap: 5px 7px;
    }
    .sidebar .run-title > .truncate {
      flex: 1 1 110px;
      overflow-wrap: anywhere;
    }
    .sidebar .run-title > .status {
      flex: 0 1 auto;
      max-width: 100%;
      padding: 2px 6px;
      font-size: 10px;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .sidebar .run-card .meta > span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .shell.content > .top-nav { grid-row: 1; }
    .shell.content > .flash { grid-row: 2; }
    .shell.content > .main-stage { grid-row: 3; }
    .shell.content > .status-bar { grid-row: 4; }
    .shell.content > .top-nav,
    .shell.content > .flash,
    .shell.content > .main-stage { margin-bottom: 10px; }
    body.show-run-sidebar .shell.content {
      grid-template-columns: 288px minmax(0, 1fr);
    }
    .flash {
      position: fixed;
      top: calc(env(safe-area-inset-top) + 72px);
      left: 50%;
      z-index: 30;
      /* Status notifications must never block the underlying workflow controls. */
      pointer-events: none;
      transform: translateX(-50%);
      justify-self: center;
      width: max-content;
      max-width: min(560px, calc(100vw - 24px));
      margin: 0;
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.04);
      color: var(--text);
    }
    .flash.hidden {
      display: none;
    }
    .flash.success {
      border-color: rgba(52, 211, 153, 0.25);
      background: rgba(52, 211, 153, 0.08);
    }
    .flash.error {
      border-color: rgba(248, 113, 113, 0.25);
      background: rgba(248, 113, 113, 0.08);
    }
    .flash.warning {
      border-color: rgba(251, 191, 36, 0.25);
      background: rgba(251, 191, 36, 0.08);
    }
    .studio-icon-button,
    [data-studio-selection-collapse],
    [data-contract-remove],
    [data-context-map-remove] {
      box-sizing: border-box;
      display: inline-grid;
      place-items: center;
      width: 30px;
      min-width: 30px;
      height: 30px;
      min-height: 30px;
      flex: 0 0 30px;
      padding: 0;
      line-height: 1;
      border-radius: var(--control-radius);
    }
    @media (max-width: 720px) {
      .flash:not(.hidden) {
        top: auto;
        bottom: calc(env(safe-area-inset-bottom) + 64px);
      }
    }
    .top-nav {
      position: sticky;
      top: 0;
      z-index: 12;
      display: grid;
      gap: 6px;
      padding: 6px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background:
        linear-gradient(180deg, rgba(56, 189, 248, 0.05), rgba(56, 189, 248, 0) 28%),
        linear-gradient(180deg, rgba(7, 12, 24, 0.96), rgba(7, 12, 24, 0.92));
      backdrop-filter: blur(20px);
      box-shadow: var(--shadow);
    }
    .top-nav-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
      align-items: center;
      min-width: 0;
    }
    .top-nav-row-primary {
      display: grid;
      grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto;
      gap: 12px;
      align-items: center;
    }
    .top-nav-brand {
      display: flex;
      align-items: center;
      gap: 8px 12px;
      flex: 0 1 auto;
      flex-wrap: wrap;
      min-width: 0;
    }
    .top-nav-meta {
      display: flex;
      gap: 6px;
      align-items: center;
      flex-wrap: wrap;
    }
    .top-nav-center {
      display: flex;
      justify-content: center;
      align-items: center;
      flex: 1 1 auto;
      min-width: min(100%, 320px);
    }
    .top-nav-meta .pill {
      max-width: min(24vw, 260px);
      padding: 3px 7px;
      flex-wrap: nowrap;
      white-space: nowrap;
      overflow: hidden;
    }
    #workdir {
      display: block;
      max-width: min(20vw, 220px);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #workdir[hidden] {
      display: none;
    }
    .brand-lockup {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex-wrap: wrap;
    }
    .brand-lockup h1 {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      font-weight: 550;
      letter-spacing: 0;
    }
    .brand-lockup span {
      color: var(--muted);
      font-size: 11px;
    }
    .brand-lockup .project-name {
      color: var(--accent);
      font-size: 15px;
      font-weight: 700;
    }
    .top-nav-actions {
      display: flex;
      flex: 0 0 auto;
      flex-wrap: wrap;
      gap: 6px 8px;
      align-items: center;
      justify-content: flex-end;
      margin-left: auto;
      min-width: 0;
    }
    .main-stage {
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      padding: 0;
    }
    .stage-stack {
      display: grid;
      gap: 0;
      align-content: stretch;
      grid-auto-rows: minmax(0, 1fr);
      min-height: 100%;
      height: 100%;
      overflow: auto;
      padding: 0;
      min-width: 0;
    }
    body.show-project-workspace .stage-stack {
      align-content: start;
      grid-auto-rows: max-content;
    }
    body.show-project-workspace #console-panel-project {
      align-content: start;
      height: auto;
    }
    @media (min-width: 721px) {
      .stage-stack {
        scrollbar-gutter: stable both-edges;
      }
    }
    .status-bar {
      margin: 0;
      position: sticky;
      bottom: 0;
      z-index: 14;
    }
    .hero {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 10px;
      align-items: center;
      padding: 12px 14px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0.03));
      box-shadow: var(--shadow);
    }
    .hero h2 {
      margin: 2px 0 4px;
      font-size: clamp(19px, 2.3vw, 27px);
    }
    .hero p {
      margin: 0;
      color: var(--muted);
    }
    .hero-copy {
      display: grid;
      gap: 5px;
      min-width: 0;
    }
    .hero-toolbar {
      display: grid;
      grid-template-columns: auto auto auto;
      gap: 6px;
      align-items: center;
      justify-items: end;
      min-width: 0;
    }
    .hero-actions {
      display: flex;
      gap: 4px;
      align-items: center;
      flex-wrap: wrap;
      justify-content: flex-end;
      min-width: 0;
    }
    .hero-actions-primary {
      grid-column: auto;
    }
    .hero-actions-primary .button {
      height: var(--control-height);
      min-height: var(--control-height);
      padding: 0 10px;
      font-size: 12px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .hero-utilities {
      display: flex;
      gap: 6px;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      min-width: 0;
    }
    .top-nav-utilities {
      justify-self: end;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0;
      border: none;
      background: transparent;
    }
    .top-nav-utilities > .button { height: var(--control-height); min-height: var(--control-height); }
    .top-nav-utilities > .button,
    .top-nav-utilities #refresh,
    .top-nav-utilities .visualizer-theme-toggle,
    .top-nav-utilities .locale-toggle-button {
      height: var(--control-height);
      min-height: var(--control-height);
      min-width: 34px;
      padding: 0 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      border: 1px solid var(--control-border);
      background: var(--control-bg);
      border-radius: var(--control-radius);
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      line-height: 1;
      cursor: pointer;
      transition: background 160ms ease, border-color 160ms ease, color 160ms ease;
    }
    .top-nav-utilities > .button:hover,
    .top-nav-utilities #refresh:hover,
    .top-nav-utilities .visualizer-theme-toggle:hover,
    .top-nav-utilities .locale-toggle-button:hover {
      background: var(--control-bg-hover);
      border-color: var(--control-border-strong);
    }
    .workbench-card-header {
      padding: 10px 14px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.08);
    }
    .operate-toolbar-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      position: sticky;
      top: 0;
      z-index: 11;
      padding: 6px 0;
      background: var(--surface-panel);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .operate-header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .actions {
      display: flex;
      gap: 6px;
      align-items: center;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .button {
      box-sizing: border-box;
      border: 1px solid var(--control-border-strong);
      background: rgba(255, 255, 255, 0.045);
      color: var(--text);
      border-radius: var(--control-radius);
      padding: 0 12px;
      height: var(--control-height);
      min-height: var(--control-height);
      min-width: 0;
      white-space: nowrap;
      cursor: pointer;
      font-size: 12px;
      font-weight: 600;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
    }
    .button:hover {
      border-color: rgba(56, 189, 248, 0.52);
      background: rgba(56, 189, 248, 0.09);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
    }
    .button:active {
      box-shadow: none;
    }
    .button.primary {
      background: linear-gradient(180deg, rgba(56, 189, 248, 0.24), rgba(14, 165, 233, 0.12));
      border-color: rgba(56, 189, 248, 0.45);
    }
    .button.subtle {
      background: rgba(148, 163, 184, 0.055);
      color: var(--muted);
    }
    .button.warn {
      border-color: rgba(251, 191, 36, 0.28);
      background: rgba(251, 191, 36, 0.08);
      color: #fcd34d;
    }
    .button.danger {
      border-color: rgba(248, 113, 113, 0.28);
      background: rgba(248, 113, 113, 0.08);
      color: #fca5a5;
    }
    .button:disabled,
    .run-card:disabled {
      cursor: not-allowed;
      opacity: 0.6;
      box-shadow: none;
    }
    .live {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 9px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid var(--border);
      color: var(--muted);
      font-size: 13px;
    }
    .live::before {
      content: "";
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: var(--muted);
    }
    .live.online { color: var(--ok); }
    .live.online::before { background: var(--ok); }
    .global-status {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      align-items: center;
      flex-wrap: nowrap;
      min-width: 0;
      padding: 5px 9px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: rgba(7, 12, 24, 0.92);
      backdrop-filter: blur(18px);
      box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.22);
    }
    .global-status-primary,
    .global-status-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .global-status-primary {
      flex: 1 1 auto;
      flex-wrap: wrap;
    }
    .global-status-actions {
      flex: 0 1 auto;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .global-status .pill {
      max-width: min(36vw, 420px);
    }
    .global-status-context {
      min-width: 0;
    }
    .global-status-context.mode-toggle {
      display: flex;
      align-items: center;
      padding: 0;
      border: 0;
      background: transparent;
      max-width: none;
      overflow: visible;
    }
    .global-status-context-copy {
      display: block;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .global-status-context .segmented {
      max-width: 100%;
    }
    .global-status-diagnostics {
      flex: 1 1 auto;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .global-status-diagnostics.warn {
      color: #fcd34d;
    }
    .global-status-workbench-status {
      flex: 1 1 auto;
      justify-content: flex-start;
    }
    .global-status-workbench-status[hidden] {
      display: none;
    }
    .global-status-workbench-status .pill {
      max-width: min(100%, 240px);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 12px;
      align-items: start;
    }
    [hidden] {
      display: none !important;
    }
    .card {
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface-panel);
      box-shadow: var(--shadow);
      overflow: hidden;
      transition: border-color 160ms ease, box-shadow 160ms ease;
    }
    .card header {
      padding: 10px 14px 6px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.08);
    }
    .card h3 {
      margin: 0;
      font-size: 12px;
      font-weight: 650;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .card .body {
      padding: 12px 14px 14px;
      display: grid;
      gap: 10px;
      min-width: 0;
    }
    .span-4 { grid-column: span 4; }
    .span-6 { grid-column: span 6; }
    .span-8 { grid-column: span 8; }
    .span-12 { grid-column: span 12; }
    .operate-workspace {
      display: grid;
      gap: 12px;
      min-width: 0;
    }
    .operate-tabs {
      position: sticky;
      top: 0;
      z-index: 11;
      justify-content: flex-start;
      width: 100%;
      max-width: 100%;
      padding: 5px 0;
      background: var(--surface-panel);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .review-pending-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-width: 0;
      padding: 10px 12px;
      border: 1px solid rgba(251, 191, 36, 0.42);
      border-radius: 7px;
      background: rgba(251, 191, 36, 0.09);
      color: var(--text);
    }
    .review-pending-banner > div {
      display: grid;
      gap: 3px;
      min-width: 0;
    }
    .review-pending-banner strong { color: #fbbf24; }
    .review-pending-banner span { color: var(--muted); overflow-wrap: anywhere; }
    #action-form label.field.checkbox {
      display: flex;
      align-items: center;
      gap: 9px;
      min-height: 36px;
    }
    #action-form label.field.checkbox input[type="checkbox"] {
      width: 16px;
      height: 16px;
      min-width: 16px;
      min-height: 16px;
      margin: 0;
      accent-color: var(--accent);
      cursor: pointer;
    }
    #action-form label.field.checkbox span { line-height: 1.4; }
    .operate-main {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(320px, 0.65fr);
      gap: 12px;
      align-items: start;
      min-width: 0;
    }
    .operate-primary,
    .operate-detail-stack,
    .operate-tab-panel {
      display: grid;
      gap: 12px;
      min-width: 0;
    }
    .operate-tab-panel[hidden] {
      display: none !important;
    }
    .operate-evidence-disclosure {
      display: none;
    }
    .run-graph-disclosure > summary,
    .ops-disclosure > summary,
    .operate-evidence-disclosure > summary,
    .run-event-details > summary {
      cursor: pointer;
      color: var(--muted);
      font-size: 0.88rem;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .run-graph-disclosure[open] > summary,
    .ops-disclosure[open] > summary,
    .operate-evidence-disclosure[open] > summary,
    .run-event-details[open] > summary {
      margin-bottom: 10px;
      color: var(--text);
    }
    .ops-summary-layout {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      min-width: 0;
    }
    body.show-operate-workspace .stage-stack {
      align-content: start;
      grid-auto-rows: max-content;
    }
    body.show-operate-workspace:not(.has-selected-run) .operate-overview {
      display: none !important;
    }
    body.show-operate-workspace:not(.has-selected-run) .operate-empty-state:not([hidden]) {
      display: grid;
      grid-column: 1 / -1;
      align-content: center;
      min-height: 88px;
      padding: 14px 16px;
      border: 1px dashed var(--border);
      border-radius: 8px;
      color: var(--muted);
      background: var(--surface-section);
    }
    .ops-group {
      min-width: 0;
      padding: 8px 0;
      border-top: 1px solid var(--border);
    }
    .ops-attention-group {
      grid-column: 1 / -1;
      padding-top: 0;
      border-top: 0;
    }
    .ops-group h4 {
      margin: 0 0 8px;
      color: var(--text);
      font-size: 12px;
    }
    .ops-attention-grid,
    .ops-disclosure-body {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
      align-items: start;
      gap: 8px;
      min-width: 0;
    }
    .ops-failure-list {
      max-height: 420px;
      overflow: auto;
    }
    .flow-role-select {
      min-width: 0;
      border: 0;
      padding: 0;
      color: var(--role-accent);
      background: transparent;
      font: inherit;
      cursor: pointer;
      text-align: left;
    }
    .flow-step {
      border-left-color: var(--role-accent, var(--accent));
      background: linear-gradient(90deg, var(--role-fill, transparent), transparent 42%), var(--panel);
    }
    .flow-step.is-role-focus {
      outline: 2px solid var(--role-accent, var(--accent));
      outline-offset: 1px;
    }
    body.show-operate-workspace:not(.operate-tab-overview) .operate-overview,
    body.show-operate-workspace:not(.operate-tab-operations) .operate-recovery,
    body.show-operate-workspace:not(.operate-tab-operations) .operate-logs,
    body.show-operate-workspace:not(.operate-tab-operations) .operate-reviews,
    body.show-operate-workspace:not(.operate-tab-operations) .operate-artifacts {
      display: none !important;
    }
    body.show-operate-workspace:not(.operate-tab-operations) .operate-evidence-disclosure,
    .operate-evidence-disclosure:not([open]) > .console-panel {
      display: none !important;
    }
    body.show-operate-workspace.operate-tab-operations .operate-evidence-disclosure {
      display: grid;
      gap: 8px;
      min-width: 0;
    }
    body.show-operate-workspace:not(.operate-tab-operations) #console-panel-ops,
    body.show-operate-workspace:not(.operate-tab-operations) #console-panel-logs,
    body.show-operate-workspace:not(.operate-tab-operations) #console-panel-artifacts {
      display: none !important;
    }
    body.show-operate-workspace.operate-tab-operations #console-panel-ops,
    body.show-operate-workspace.operate-tab-operations #console-panel-logs,
    body.show-operate-workspace.operate-tab-operations #console-panel-artifacts {
      display: grid !important;
    }
    body.show-operate-workspace.operate-tab-operations .operate-evidence-disclosure:not([open]) #console-panel-logs,
    body.show-operate-workspace.operate-tab-operations .operate-evidence-disclosure:not([open]) #console-panel-artifacts {
      display: none !important;
    }
    .card-header {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      align-items: center;
    }
    .header-copy {
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    .build-header {
      align-items: flex-start;
    }
    .build-header .header-copy {
      flex: 1 1 240px;
    }
    .stat-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(128px, 1fr));
      gap: 8px;
    }
    .stat {
      --stat-accent: var(--text);
      display: grid;
      align-content: center;
      justify-items: center;
      min-height: 76px;
      padding: 10px;
      border-radius: 9px;
      background: var(--panel-soft);
      border: 1px solid var(--border);
      min-width: 0;
      text-align: center;
    }
    .stat.is-status {
      --stat-accent: var(--accent);
      border-color: rgba(56, 189, 248, 0.24);
      background: rgba(56, 189, 248, 0.055);
    }
    .stat.is-status[data-status="done"],
    .stat.is-status[data-status="completed"] {
      --stat-accent: var(--ok);
      border-color: rgba(52, 211, 153, 0.24);
      background: rgba(52, 211, 153, 0.055);
    }
    .stat.is-status[data-status="failed"] {
      --stat-accent: var(--bad);
      border-color: rgba(248, 113, 113, 0.26);
      background: rgba(248, 113, 113, 0.06);
    }
    .stat.is-status[data-status="running"],
    .stat.is-status[data-status="stopping"],
    .stat.is-status[data-status="pending"],
    .stat.is-status[data-status="paused"] {
      --stat-accent: var(--warn);
      border-color: rgba(251, 191, 36, 0.24);
      background: rgba(251, 191, 36, 0.055);
    }
    .stat.is-status[data-status="waiting_review"],
    .stat.is-status[data-status="active"] {
      --stat-accent: var(--accent);
      border-color: rgba(56, 189, 248, 0.24);
      background: rgba(56, 189, 248, 0.055);
    }
    .stat.is-mode,
    .stat.is-transitions {
      --stat-accent: #7dd3fc;
    }
    .stat.is-active-branches {
      --stat-accent: #5eead4;
    }
    .stat.is-pending-reviews {
      --stat-accent: #fbbf24;
    }
    .stat.is-recent-audits {
      --stat-accent: #86efac;
    }
    .stat strong {
      display: block;
      font-size: 18px;
      margin-bottom: 2px;
      color: var(--stat-accent);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .stat span {
      color: var(--muted);
      font-size: 11px;
      overflow-wrap: anywhere;
      text-align: center;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    .loading-skeleton {
      display: grid;
      gap: 8px;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: 9px;
      background: rgba(255, 255, 255, 0.025);
    }
    .skeleton-line {
      height: 12px;
      border-radius: 999px;
      background: linear-gradient(90deg, rgba(148, 163, 184, 0.12), rgba(56, 189, 248, 0.28), rgba(148, 163, 184, 0.12));
      background-size: 220% 100%;
      animation: skeleton-shimmer 1.2s ease-in-out infinite;
    }
    .skeleton-line-1 { width: 72%; }
    .skeleton-line-2 { width: 92%; }
    .skeleton-line-3 { width: 64%; }
    .skeleton-line-4 { width: 84%; }
    .skeleton-line-5 { width: 52%; }
    .skeleton-line-6 { width: 76%; }
    @keyframes skeleton-shimmer {
      0% { background-position: 120% 0; }
      100% { background-position: -120% 0; }
    }
    pre {
      margin: 0;
      padding: 10px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: rgba(4, 8, 16, 0.8);
      color: #dce7f7;
      overflow: auto;
      max-height: 340px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .editor-shell {
      display: grid;
      gap: 8px;
      min-height: 0;
      height: 100%;
    }
    .workbench-source-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding: 8px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.025);
    }
    .toolbar-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      align-items: center;
      flex-wrap: nowrap;
      min-width: 0;
    }
    .toolbar-group {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      align-items: center;
      min-width: 0;
    }
    .build-control-bar {
      display: grid;
      gap: 8px;
      align-items: start;
      justify-items: stretch;
      min-width: 0;
      flex: 1 1 520px;
    }
    .build-control-primary {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 8px 10px;
      align-items: start;
      min-width: 0;
    }
    .build-ide-shell,
    .build-ide-body,
    .build-nav-stack,
    .build-command-stack {
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    .build-nav-stack {
      align-content: start;
    }
    .build-command-stack {
      justify-items: end;
      align-content: start;
    }
    .build-ide-body {
      height: 100%;
      min-height: 0;
      align-content: stretch;
      grid-auto-rows: minmax(0, 1fr);
      overflow: hidden;
    }
    .build-control-status {
      min-width: 0;
    }
    .build-control-bar #workbench-status {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      width: auto;
      justify-content: flex-end;
      min-width: 0;
    }
    .build-control-bar #workbench-status .pill {
      flex: 0 1 auto;
      max-width: min(100%, 210px);
    }
    .build-control-bar #workbench-status .workbench-status-last-run {
      max-width: min(100%, 260px);
    }
    .build-control-bar #workbench-status .workbench-status-progress {
      color: var(--warn);
      border-color: rgba(251, 191, 36, 0.28);
      background:
        linear-gradient(90deg, rgba(251, 191, 36, 0.16), rgba(56, 189, 248, 0.1), rgba(251, 191, 36, 0.16));
      background-size: 220% 100%;
      animation: workbench-status-scan 1.1s linear infinite;
    }
    .build-control-bar #workbench-status code {
      flex: 0 1 auto;
      max-width: 16ch;
    }
    @keyframes workbench-status-scan {
      from {
        background-position: 200% 0;
      }
      to {
        background-position: 0 0;
      }
    }
    .build-control-bar #workbench-tabs,
    .build-control-bar #workbench-actions {
      min-width: 0;
    }
    .build-control-primary #workbench-actions {
      justify-content: flex-end;
    }
    .build-mode-tabs {
      justify-self: start;
    }
    .workbench-view-tabs {
      justify-content: flex-start;
      margin-bottom: 0;
    }
    .workbench-view-toggle {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 2px;
      min-height: 32px;
      padding: 3px;
      border-radius: 999px;
      color: var(--muted);
      background: var(--control-bg-strong);
      border-color: var(--control-border-strong);
    }
    .workbench-view-toggle .workbench-view-option {
      padding: 4px 9px;
      border-radius: 999px;
      color: var(--muted);
      line-height: 1.1;
      transition: color 120ms ease, background 120ms ease;
    }
    .workbench-view-toggle .workbench-view-option.is-active {
      color: var(--text);
      background: var(--tab-active-bg);
    }
    .workbench-view-toggle .workbench-view-divider {
      color: var(--muted);
      opacity: 0.72;
      user-select: none;
    }
    .workbench-view-toggle:hover .workbench-view-option:not(.is-active) {
      color: var(--text);
    }
    .build-submenu-tabs {
      margin-left: 10px;
    }
    .build-submenu-tabs:empty {
      display: none;
    }
    .segmented {
      display: inline-flex;
      flex-wrap: nowrap;
      gap: 4px;
      padding: 4px;
      border-radius: 12px;
      border: 1px solid rgba(148, 163, 184, 0.16);
      background: rgba(255, 255, 255, 0.025);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03);
      min-width: 0;
      max-width: 100%;
    }
    .segmented .button {
      padding: 5px 9px;
      border-radius: 9px;
      white-space: nowrap;
      width: auto;
      min-height: 30px;
      border-color: transparent;
      background: transparent;
    }
    .segmented .button.active {
      background: var(--tab-active-bg);
      border-color: var(--tab-active-border);
      color: #b5ecff;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
    }
    .console-tabs {
      display: inline-flex;
      align-items: center;
      min-width: 0;
    }
    .lifecycle-tabs {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 9999px;
      border: 1px solid var(--control-border);
      background: var(--control-bg);
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.12);
    }
    .lifecycle-tabs .nav-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      height: 28px;
      min-height: 28px;
      padding: 0 14px;
      border: 1px solid transparent;
      border-radius: 9999px;
      background: transparent;
      color: var(--muted);
      font-size: 13px;
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
      user-select: none;
      outline: none;
      transition: color 150ms ease, background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
    }
    .lifecycle-tabs .nav-tab:hover {
      color: var(--text);
      background: var(--control-bg-hover);
    }
    .lifecycle-tabs .nav-tab.active {
      color: #fff;
      font-weight: 600;
      background: linear-gradient(180deg, rgba(56, 189, 248, 0.28), rgba(14, 165, 233, 0.16));
      border-color: rgba(56, 189, 248, 0.45);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.12);
    }
    .lifecycle-tabs .nav-tab:focus-visible {
      box-shadow: 0 0 0 2px var(--focus-ring, rgba(56, 189, 248, 0.5));
    }
    :root[data-visualizer-theme="light"] .lifecycle-tabs {
      background: rgba(0, 0, 0, 0.04);
      border-color: rgba(0, 0, 0, 0.08);
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.06);
    }
    :root[data-visualizer-theme="light"] .lifecycle-tabs .nav-tab {
      color: var(--muted);
    }
    :root[data-visualizer-theme="light"] .lifecycle-tabs .nav-tab:hover {
      color: var(--text);
      background: rgba(0, 0, 0, 0.04);
    }
    :root[data-visualizer-theme="light"] .lifecycle-tabs .nav-tab.active {
      color: var(--text);
      font-weight: 600;
      background: #ffffff;
      border-color: rgba(0, 0, 0, 0.1);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 1px rgba(0, 0, 0, 0.06);
    }
    .console-panel[hidden] {
      display: none;
    }
    #console-panel-build,
    #console-panel-build > .card,
    #console-panel-build > .card > .body,
    .build-ide-shell,
    .build-ide-body {
      min-height: 0;
    }
    #console-panel-build {
      min-height: 0;
      height: 100%;
      align-content: stretch;
    }
    #console-panel-build > .card {
      min-height: 0;
      height: 100%;
      display: grid;
      grid-template-rows: minmax(0, 1fr);
    }
    #console-panel-build > .card > .body {
      min-height: 0;
      height: 100%;
      display: grid;
      overflow: hidden;
      padding: 0;
    }
    .editor {
      width: 100%;
      min-height: 300px;
      resize: vertical;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--panel-deep);
      color: #dce7f7;
      padding: 12px;
      outline: none;
    }
    .preview {
      min-height: 300px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: linear-gradient(180deg, rgba(8, 13, 26, 0.94), rgba(15, 23, 42, 0.88));
      overflow: auto;
      padding: 12px;
    }
    .project-overview-grid {
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      align-items: stretch;
    }
    .project-home-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(220px, 0.56fr);
      gap: 10px;
      align-items: start;
      min-width: 0;
    }
    .project-home-main,
    .project-side-panel {
      display: grid;
      gap: 10px;
      min-width: 0;
    }
    .project-home-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      min-width: 0;
    }
    .project-home-overview-grid {
      display: grid;
      grid-template-columns: minmax(260px, 0.92fr) minmax(0, 1.25fr);
      gap: 10px;
      min-width: 0;
      align-items: start;
    }
    .project-home-overview-sections {
      display: grid;
      gap: 8px;
      min-width: 0;
    }
    .project-home-info-strip {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      min-width: 0;
    }
    .project-home-identity {
      display: grid;
      gap: 8px;
      min-width: 0;
      margin-bottom: 12px;
    }
    .project-home-identity h2 {
      margin: 0;
      color: var(--text);
      font-size: 24px;
      font-weight: 650;
      line-height: 1.2;
      overflow-wrap: anywhere;
    }
    .project-home-directory {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      color: var(--muted);
    }
    .project-home-directory code {
      flex: 1 1 auto;
      min-width: 0;
      color: var(--text);
      font-size: 12px;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .project-home-directory .workdir-action {
      flex: 0 0 28px;
      width: 28px;
      min-width: 28px;
      height: 28px;
      padding: 0;
      line-height: 1;
    }
    .project-home-info-item {
      display: grid;
      gap: 3px;
      min-width: 0;
      padding: 9px 10px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background:
        linear-gradient(180deg, rgba(56, 189, 248, 0.06), rgba(56, 189, 248, 0.02)),
        rgba(255, 255, 255, 0.02);
    }
    .project-home-info-label {
      color: var(--muted);
      font-size: 11px;
      letter-spacing: 0.02em;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .project-home-info-value {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13px;
      color: var(--text);
    }
    .project-home-info-item.is-primary {
      border-color: rgba(52, 211, 153, 0.3);
      background: rgba(52, 211, 153, 0.07);
    }
    .project-home-info-item.is-primary .project-home-info-value {
      color: var(--ok);
      font-size: 16px;
    }
    .project-home-section {
      display: grid;
      gap: 7px;
      min-width: 0;
      padding: 8px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.025);
    }
    .project-home-section h4 {
      margin: 0;
      color: var(--text);
      font-size: 12px;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }
    .project-home-section .structure-list {
      gap: 6px;
    }
    .project-home-side-note {
      display: grid;
      gap: 4px;
      padding: 8px;
      border-radius: 10px;
      border: 1px solid rgba(56, 189, 248, 0.2);
      background: rgba(56, 189, 248, 0.06);
    }
    .project-home-recent-runs-inline {
      gap: 6px;
      padding-top: 2px;
      border-top: 1px solid rgba(148, 163, 184, 0.12);
    }
    .project-home-recent-runs-inline > .hint {
      margin-top: 2px;
    }
    .project-home-card .event,
    .project-home-section .event,
    .project-home-side-note .event {
      padding: 8px 9px;
      gap: 4px;
    }
    .project-home-card .body {
      min-width: 0;
    }
    .studio-bridge,
    .studio-bridge-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
      align-items: stretch;
      min-width: 0;
      min-height: 0;
      height: 100%;
    }
    .studio-graph-column { grid-column: 1 / -1; }
    .studio-bridge-index {
      min-width: 0;
      height: 100%;
    }
    .studio-index-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(240px, 1fr));
      gap: 12px;
      align-items: start;
      min-width: 0;
    }
    .studio-index-stack {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
      min-width: 0;
    }
    .studio-navigator,
    .studio-graph-column {
      min-width: 0;
    }
    .studio-graph-column {
      display: grid;
      gap: 8px;
      min-height: 0;
      height: 100%;
    }
    .studio-graph-column.has-design-header {
      grid-template-rows: auto minmax(0, 1fr);
    }
    .studio-graph-column.has-design-header > .studio-canvas-shell {
      height: auto;
      min-height: 0;
    }
    .studio-diagnostics {
      min-width: 0;
    }
    .studio-canvas-shell {
      display: grid;
      grid-template-columns:
        minmax(0, 1fr)
        10px
        minmax(300px, min(50%, var(--studio-inspector-width, 340px)));
      grid-template-rows: auto minmax(0, 1fr);
      gap: 0;
      min-width: 0;
      position: relative;
      min-height: 100%;
      height: 100%;
      align-items: stretch;
      overflow: hidden;
    }
    .studio-canvas-shell.has-docked-selection {
      grid-template-columns:
        minmax(0, 1fr)
        10px
        minmax(300px, min(50%, var(--studio-inspector-width, 340px)));
    }
    .studio-canvas-shell.has-docked-selection.has-collapsed-selection {
      grid-template-columns: minmax(0, 1fr) 0 0;
    }
    .studio-canvas-shell.has-collapsed-selection {
      grid-template-columns: minmax(0, 1fr) 0 0;
    }
    .studio-canvas-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      border-bottom: 1px solid var(--border);
      background: rgba(7, 12, 24, 0.9);
      position: sticky;
      top: 0;
      z-index: 3;
      min-width: 0;
      grid-column: 1 / -1;
      grid-row: 1;
    }
    .studio-canvas-toolbar > div {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .studio-graph-selection-label {
      font-size: 11px;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: min(100%, 42ch);
    }
    .studio-graph-root,
    .studio-selection-overlay {
      min-width: 0;
      min-height: 0;
      height: 100%;
    }
    .studio-outline-panel {
      display: grid;
      align-content: start;
      gap: 8px;
      height: 100%;
      padding: 10px;
      border: 1px solid rgba(148, 163, 184, 0.18);
      border-radius: 12px;
      background: linear-gradient(180deg, rgba(8, 13, 26, 0.94), rgba(12, 20, 38, 0.92));
      overflow: auto;
    }
    .studio-canvas-toolbar-slot {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      min-width: 0;
      flex: 0 1 auto;
    }
    .studio-canvas-toolbar-slot .workbench-view-tabs {
      margin-left: 0;
      padding-left: 3px;
      background: rgba(148, 163, 184, 0.08);
    }
    .build-footer {
      display: flex;
      justify-content: flex-end;
      padding-top: 8px;
      min-width: 0;
    }
    .studio-canvas-shell.is-fullscreen {
      position: fixed;
      inset: 12px;
      z-index: 90;
      background: var(--panel);
      border: 1px solid var(--border);
      padding: 12px;
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.52);
    }
    .studio-canvas-shell.is-fullscreen .studio-graph-root,
    .studio-canvas-shell.is-fullscreen .studio-graph-island,
    .studio-canvas-shell.is-fullscreen .studio-selection-overlay {
      min-height: calc(100dvh - 108px);
    }
    .studio-graph-root {
      grid-column: 1 / 2;
      grid-row: 2;
      align-self: stretch;
      padding: 8px 10px;
      overflow: hidden;
    }
    .studio-selection-resize-handle {
      grid-column: 2 / 3;
      grid-row: 2;
      position: relative;
      cursor: col-resize;
      touch-action: none;
      z-index: 2;
    }
    .studio-selection-resize-handle::before {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, transparent, rgba(56, 189, 248, 0.12), transparent);
      opacity: 0;
      transition: opacity 140ms ease;
    }
    .studio-selection-resize-handle::after {
      content: "";
      position: absolute;
      top: 10px;
      bottom: 10px;
      left: 50%;
      width: 2px;
      transform: translateX(-50%);
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.2);
      transition: background 140ms ease;
    }
    .studio-canvas-shell:not(.has-collapsed-selection) .studio-selection-resize-handle:hover::before,
    .studio-canvas-shell.is-resizing-inspector .studio-selection-resize-handle::before {
      opacity: 1;
    }
    .studio-canvas-shell:not(.has-collapsed-selection) .studio-selection-resize-handle:hover::after,
    .studio-canvas-shell.is-resizing-inspector .studio-selection-resize-handle::after {
      background: rgba(56, 189, 248, 0.55);
    }
    .studio-canvas-shell.has-collapsed-selection .studio-selection-resize-handle {
      pointer-events: none;
    }
    .studio-source-root {
      display: grid;
      min-height: 0;
      height: 100%;
    }
    .studio-source-panel {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: 8px;
      min-height: 0;
      height: 100%;
      padding: 10px;
      border: 1px solid rgba(148, 163, 184, 0.18);
      background: linear-gradient(180deg, rgba(8, 13, 26, 0.94), rgba(15, 23, 42, 0.88));
    }
    .studio-source-panel .editor {
      min-height: 0;
      height: 100%;
      resize: none;
    }
    .studio-canvas-shell.has-docked-selection .studio-graph-root {
      grid-column: 1 / 2;
      grid-row: 2;
    }
    .studio-selection-overlay[hidden] {
      display: none;
    }
    .studio-selection-overlay {
      grid-column: 3 / 4;
      grid-row: 2;
      position: relative;
      z-index: 1;
      display: grid;
      justify-items: stretch;
      align-items: stretch;
      pointer-events: auto;
      padding: 8px 0 8px 8px;
      border-left: 1px solid rgba(148, 163, 184, 0.12);
      overflow: hidden;
    }
    .studio-selection-overlay.is-open {
      pointer-events: auto;
    }
    .studio-selection-overlay.is-docked {
      pointer-events: auto;
    }
    .studio-selection-overlay.is-docked .studio-selection-dialog {
      pointer-events: auto;
    }
    .studio-canvas-shell.has-docked-selection .studio-selection-overlay.is-docked .studio-selection-dialog {
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100%;
      min-height: 100%;
      box-shadow: none;
      align-self: stretch;
    }
    .studio-selection-backdrop {
      display: none;
    }
    .studio-selection-dialog {
      position: relative;
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100%;
      min-height: 0;
      border: 1px solid rgba(148, 163, 184, 0.18);
      border-left: 1px solid rgba(148, 163, 184, 0.18);
      border-radius: 12px;
      background: var(--surface-panel);
      box-shadow: 0 16px 36px rgba(0, 0, 0, 0.24);
      display: grid;
      grid-template-rows: auto auto minmax(0, 1fr);
      pointer-events: auto;
      overflow: hidden;
    }
    .studio-selection-overlay.is-collapsed .studio-selection-dialog {
      display: none;
    }
    .studio-canvas-shell.has-collapsed-selection .studio-selection-overlay { display: none; }
    .studio-selection-expand {
      position: absolute;
      z-index: 5;
      right: 8px;
      top: 8px;
      min-width: 34px;
      width: 34px;
      min-height: 40px;
      box-shadow: var(--shadow);
    }
    .studio-selection-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 8px 4px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.2);
      background: var(--surface-section);
    }
    .studio-selection-body {
      padding: 4px 8px 8px;
      min-height: 0;
      height: 100%;
      overflow-y: auto;
      overflow-x: hidden;
      display: block;
      gap: 8px;
      scrollbar-gutter: stable;
      overscroll-behavior: contain;
    }
    .studio-selection-tabstrip {
      margin: 0 8px;
      width: fit-content;
      max-width: calc(100% - 16px);
    }
    .studio-selection-panels {
      min-height: 0;
    }
    .studio-selection-panel {
      min-height: 0;
      overflow: visible;
      display: grid;
      align-content: start;
      align-self: stretch;
      gap: 8px;
    }
    .studio-selection-inline-editor {
      display: grid;
      align-content: start;
      gap: 8px;
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    .studio-selection-inline-editor[hidden] {
      display: none;
    }
    .studio-selection-title-wrap strong {
      display: block;
      font-size: 12px;
      line-height: 1.25;
    }
    .studio-system-settings > summary,
    .studio-contract-editor > summary {
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      line-height: 1.35;
    }
    .studio-system-settings .field > span {
      color: var(--muted);
      font-size: 11px;
      font-weight: 500;
      line-height: 1.35;
    }
    .studio-system-settings .form-grid {
      gap: 6px;
      margin-top: 8px;
    }
    .studio-system-settings .field {
      gap: 4px;
    }
    .studio-system-settings .field input,
    .studio-system-settings .field select {
      box-sizing: border-box;
      min-height: 32px;
      padding: 5px 8px;
      font-size: 13px;
      line-height: 1.35;
    }
    .studio-selection-dialog .studio-system-settings [data-system-settings-save] {
      min-height: 32px;
      margin-top: 6px;
      justify-self: start;
    }
    .studio-graph-island .field.checkbox,
    .studio-selection-panel .field.checkbox,
    .studio-command-form-check {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      min-height: 32px;
      line-height: 1.35;
    }
    .studio-graph-island input[type="checkbox"],
    .studio-selection-panel input[type="checkbox"],
    .studio-command-form-check input[type="checkbox"] {
      box-sizing: border-box;
      width: 16px;
      height: 16px;
      min-width: 16px;
      min-height: 16px;
      margin: 0;
      padding: 0;
      accent-color: #38bdf8;
      cursor: pointer;
    }
    .studio-graph-island input[type="checkbox"]:disabled,
    .studio-selection-panel input[type="checkbox"]:disabled,
    .studio-command-form-check input[type="checkbox"]:disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }
    .studio-selection-debug-panel {
      grid-auto-rows: max-content;
    }
    .studio-selection-title-wrap {
      min-width: 0;
    }
    .studio-selection-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .studio-selection-dialog .button {
      min-height: 26px;
      padding: 3px 7px;
    }
    .studio-selection-tabstrip .button {
      min-height: 26px;
      padding: 3px 7px;
      font-size: 11px;
    }
    .studio-bridge-index-controls {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
      padding-bottom: 2px;
    }
    .studio-bridge-index-controls > input,
    .studio-bridge-index-controls > select {
      width: 100%;
      min-width: 0;
    }
    .studio-index-section-heading {
      display: flex;
      width: 100%;
      min-height: 36px;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 8px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface-section);
      cursor: pointer;
      list-style: disclosure-closed inside;
      transition: border-color 120ms ease, background 120ms ease;
    }
    .studio-index-section-heading:hover,
    .studio-index-section-heading:focus-visible {
      border-color: var(--tab-active-border);
      background: var(--control-bg-strong);
      outline: none;
    }
    .studio-index-section[open] > .studio-index-section-heading {
      list-style: disclosure-open inside;
      border-color: var(--tab-active-border);
    }
    .studio-index-section-heading strong {
      flex: 1;
    }
    .studio-index-section {
      display: grid;
      gap: 6px;
      min-width: 0;
    }
    .studio-index-section-heading strong {
      font-size: 11px;
      letter-spacing: 0.02em;
      text-transform: uppercase;
      color: #c9d6ec;
    }
    .studio-index-section-heading .hint {
      font-size: 11px;
    }
    .studio-bridge-index {
      --flow-accent: #f59e0b;
      --flow-fill: rgba(245, 158, 11, 0.09);
    }
    .studio-index-section[data-studio-role-list-section] > .studio-index-section-heading {
      border-left: 3px solid var(--accent);
    }
    .studio-index-section[data-studio-flow-list-section] > .studio-index-section-heading {
      border-left: 3px solid var(--flow-accent, #f59e0b);
    }
    .run-card.studio-role-seat {
      border-left: 3px solid var(--role-accent, var(--accent));
      background: linear-gradient(90deg, var(--role-fill, transparent), transparent 55%), var(--surface-section);
    }
    .run-card.studio-role-seat.active,
    .run-card.studio-role-seat:hover {
      border-color: var(--role-accent, var(--accent));
      background: linear-gradient(90deg, var(--role-fill, transparent), rgba(255, 255, 255, 0.04)), var(--surface-section);
    }
    .studio-role-seat-identity {
      align-items: center;
      display: flex;
      gap: 8px;
      min-width: 0;
    }
    .studio-role-list-avatar {
      border: 1px solid color-mix(in srgb, var(--role-accent, var(--accent)) 32%, transparent);
      border-radius: 8px;
      flex: 0 0 32px;
      height: 32px;
      object-fit: cover;
      width: 32px;
    }
    .studio-role-seat-identity > span {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .studio-role-seat-identity strong {
      color: var(--role-accent, var(--text));
      font-size: 12px;
    }
    .studio-role-seat-identity > span {
      color: var(--muted);
      font-size: 11px;
    }
    .run-card.studio-flow-contract {
      border-left: 3px solid var(--flow-accent, #f59e0b);
      background: linear-gradient(90deg, var(--flow-fill, rgba(245, 158, 11, 0.09)), transparent 52%), var(--surface-section);
    }
    .studio-flow-contract-route,
    .studio-flow-contract-event {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .studio-flow-contract-route {
      margin-bottom: 5px;
      color: var(--flow-accent, #f59e0b);
    }
    .studio-flow-contract-route code {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .studio-flow-contract-route span {
      flex: 0 0 auto;
    }
    .studio-flow-contract-event {
      justify-content: space-between;
      margin-bottom: 5px;
      flex-wrap: wrap;
    }
    .studio-flow-contract-event > span {
      color: var(--flow-accent, #f59e0b);
      font: 600 11px/1.35 "IBM Plex Mono", ui-monospace, monospace;
    }
    .studio-flow-contract-event > strong {
      min-width: 0;
      font-size: 12px;
      overflow-wrap: anywhere;
    }
    .studio-selection-panel .event,
    .studio-selection-panel .run-card,
    .studio-selection-panel .compact-list-item {
      padding: 7px 8px;
    }
    .studio-flow-projection-grid {
      display: grid;
      gap: 8px;
      grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
    }
    .studio-projection-card .compact-list {
      display: grid;
      gap: 6px;
      margin-top: 8px;
    }
    .studio-selection-role-package:empty {
      display: none;
    }
    .studio-selection-structure-panel .studio-index-grid {
      grid-template-columns: 1fr;
    }
    .studio-outline-panel .studio-bridge-index,
    .studio-selection-structure-panel .studio-bridge-index {
      height: 100%;
    }
    .studio-outline-panel .studio-index-grid,
    .studio-selection-structure-panel .studio-index-grid {
      grid-template-columns: 1fr;
      align-content: start;
    }
    .studio-outline-panel .studio-navigator,
    .studio-outline-panel .studio-flow-list,
    .studio-selection-structure-panel .studio-navigator,
    .studio-selection-structure-panel .studio-flow-list {
      max-height: none;
    }
    .studio-selection-role-package .form-grid {
      max-height: none;
      overflow: visible;
      padding-right: 0;
    }
    .studio-execution-config-editor textarea {
      min-height: 96px;
    }
    .studio-flow-config-editor .field.checkbox {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 38px;
    }
    .studio-flow-config-editor .field.checkbox input {
      width: auto;
      margin: 0;
    }
    .studio-flow-config-diagnostics {
      display: grid;
      gap: 4px;
    }
    .studio-execution-config-editor .field input[readonly] {
      opacity: 0.9;
      cursor: default;
    }
    .studio-selection-command-host {
      position: relative;
      min-height: 0;
    }
    .studio-selection-command-host .studio-command-dialog {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      z-index: 8;
      max-height: min(58vh, 520px);
      overflow: auto;
      box-shadow: none;
      border-color: rgba(148, 163, 184, 0.2);
      border-radius: 12px;
      background: linear-gradient(180deg, rgba(5, 10, 23, 0.98), rgba(10, 18, 36, 0.97));
    }
    .studio-selection-overlay.is-collapsed .studio-selection-title-wrap,
    .studio-selection-overlay.is-collapsed .studio-selection-body,
    .studio-selection-overlay.is-collapsed [data-studio-selection-pin],
    .studio-selection-overlay.is-collapsed [data-studio-selection-close] {
      display: none;
    }
    .studio-selection-overlay.is-collapsed .studio-selection-header {
      padding: 8px 6px;
      border-bottom: 0;
    }
    .studio-selection-overlay.is-collapsed .studio-selection-actions {
      width: 100%;
      justify-content: center;
    }
    .log-toolbar {
      display: grid;
      grid-template-columns: minmax(160px, 1fr) minmax(110px, 140px) minmax(90px, 120px) minmax(160px, 1fr);
      gap: 8px;
      align-items: center;
    }
    .log-stream-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 8px;
    }
    .artifact-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .artifact-section {
      display: grid;
      gap: 8px;
    }
    .artifact-section-collapsed {
      gap: 6px;
    }
    .preview svg {
      display: block;
      width: 100%;
      height: auto;
    }
    .structure-list {
      display: grid;
      gap: 8px;
      min-width: 0;
    }
    .release-checklist {
      display: grid;
      gap: 8px;
      min-width: 0;
    }
    .release-group {
      display: grid;
      gap: 6px;
      min-width: 0;
    }
    .release-group h4 {
      margin: 0;
      color: #dbeafe;
      font-size: 12px;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }
    .release-checklist .event,
    .release-checklist .compact-list-item {
      padding: 8px 9px;
    }
    .release-checklist .disclosure-summary {
      padding: 8px 9px;
    }
    .release-checklist .disclosure-hint,
    .release-checklist .disclosure-body,
    .release-checklist .compact-list {
      padding-left: 9px;
      padding-right: 9px;
      padding-bottom: 9px;
    }
    .debug-graph-body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: 10px;
      min-width: 0;
    }
    .operate-graph-main,
    .operate-graph-sidebar,
    .operate-graph-view,
    .operate-graph-state {
      min-width: 0;
    }
    .operate-graph-main,
    .operate-graph-sidebar {
      display: grid;
      gap: 8px;
      align-content: start;
    }
    .operate-graph-sidebar {
      position: relative;
    }
    .operate-graph-state {
      gap: 10px;
    }
    .run-graph-root {
      min-height: 520px;
    }

    .studio-context-map-row {
      grid-template-columns: minmax(100px, 0.7fr) minmax(160px, 1.3fr) minmax(82px, auto) 36px;
      align-items: end;
      gap: 8px;
      margin: 8px 0;
    }

    .studio-context-map-preview {
      max-height: 180px;
      overflow: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    @media (max-width: 620px) {
      .studio-context-map-row {
        grid-template-columns: minmax(0, 1fr) 36px;
      }
      .studio-context-map-row .field:first-child,
      .studio-context-map-row .field:nth-child(2),
      .studio-context-map-row .field:nth-child(3) {
        grid-column: 1 / -1;
      }
    }
    .run-graph-root .studio-graph-island {
      min-height: 320px;
    }
    .run-graph-root .studio-graph-stage,
    .run-graph-root .studio-graph-canvas {
      min-height: 260px;
    }
    .run-graph-summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 8px;
      min-width: 0;
    }
    .run-role-matrix {
      display: grid;
      gap: 0;
      min-width: 0;
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      background: rgba(4, 8, 16, 0.42);
    }
    .run-role-matrix-head,
    .run-role-matrix-row {
      display: grid;
      grid-template-columns: minmax(120px, 0.78fr) minmax(120px, 0.72fr) minmax(0, 1.15fr) minmax(0, 1.15fr);
      min-width: 0;
    }
    .run-role-matrix-head {
      background: rgba(255, 255, 255, 0.04);
      color: #dbeafe;
      font-size: 11px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .run-role-matrix-row + .run-role-matrix-row {
      border-top: 1px solid var(--border);
    }
    .run-role-cell {
      display: grid;
      gap: 6px;
      min-width: 0;
      padding: 10px;
      border-right: 1px solid rgba(148, 163, 184, 0.12);
      align-content: start;
    }
    .run-role-matrix-head .run-role-cell {
      padding-top: 8px;
      padding-bottom: 8px;
    }
    .run-role-matrix-head .run-role-cell:last-child,
    .run-role-matrix-row .run-role-cell:last-child {
      border-right: 0;
    }
    .run-role-cell strong,
    .run-role-cell code {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .run-role-cell-summary {
      color: var(--text);
      font-size: 12px;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    .run-role-cell .hint {
      font-size: 11px;
    }
    .run-role-cell details {
      margin-top: 2px;
    }
    .run-role-cell summary {
      cursor: pointer;
      color: var(--muted);
      font-size: 11px;
    }
    .state-panel {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 8px;
      min-width: 0;
    }
    .state-panel > .state-card-grid-primary,
    .state-panel > .run-graph-summary-rail,
    .state-panel > .disclosure,
    .state-panel > .state-group[data-state-group="execution"] {
      grid-column: 1 / -1;
    }
    .state-panel > .state-group[data-state-group="branch-review"],
    .state-panel > .state-group[data-state-group="control"],
    .state-panel > .state-group[data-state-group="additional"] {
      grid-column: span 6;
    }
    .operate-graph-state .run-role-matrix-row {
      grid-template-columns: minmax(120px, 0.7fr) minmax(100px, 0.5fr) minmax(0, 1.4fr) minmax(0, 1.4fr);
    }
    .state-card-grid-primary {
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    }
    .state-card-grid-primary > .event {
      align-content: center;
      justify-items: center;
      min-height: 112px;
      text-align: center;
    }
    .state-card-grid-primary > .event .event-top {
      flex-direction: column;
      gap: 4px;
      justify-content: center;
    }
    .state-card-grid-primary > .event .hint {
      max-width: 44ch;
    }
    .state-status-card[data-status="done"],
    .state-status-card[data-status="completed"] {
      border-color: rgba(52, 211, 153, 0.24);
      background: rgba(52, 211, 153, 0.055);
    }
    .state-status-card[data-status="failed"] {
      border-color: rgba(248, 113, 113, 0.26);
      background: rgba(248, 113, 113, 0.06);
    }
    .state-status-card[data-status="running"],
    .state-status-card[data-status="stopping"],
    .state-status-card[data-status="pending"],
    .state-status-card[data-status="paused"] {
      border-color: rgba(251, 191, 36, 0.24);
      background: rgba(251, 191, 36, 0.055);
    }
    .state-status-card[data-status="waiting_review"],
    .state-status-card[data-status="active"] {
      border-color: rgba(56, 189, 248, 0.24);
      background: rgba(56, 189, 248, 0.055);
    }
    .state-group {
      display: grid;
      gap: 8px;
      min-width: 0;
    }
    .state-group-title {
      margin: 2px 0 0;
      color: var(--muted);
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    .studio-debug-panel-stack {
      gap: 6px;
    }
    .studio-debug-results-section {
      display: grid;
      gap: 8px;
      margin-top: 2px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }
    .studio-result-summary-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }
    .studio-selection-debug-panel .studio-result-summary-grid .event {
      padding: 7px 8px;
    }
    .studio-debug-review {
      display: grid;
      gap: 7px;
      padding: 8px 9px;
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent);
      border-radius: var(--radius-sm);
      background: var(--surface-section);
    }
    .studio-debug-review.is-pending {
      border-left-color: var(--warn);
      background: rgba(251, 191, 36, 0.07);
    }
    .studio-debug-review-heading,
    .studio-debug-review-item > div:first-child {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .studio-debug-review-heading > div {
      display: grid;
      gap: 2px;
      min-width: 0;
      margin-right: auto;
    }
    .studio-debug-review-indicator {
      display: grid;
      place-items: center;
      width: 22px;
      height: 22px;
      flex: 0 0 22px;
      border: 1px solid rgba(251, 191, 36, 0.5);
      border-radius: 50%;
      color: var(--warn);
      font-weight: 700;
    }
    .studio-debug-review-item {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 4px 8px;
      padding-top: 7px;
      border-top: 1px solid var(--border);
    }
    .studio-debug-review-item .hint {
      overflow-wrap: anywhere;
    }
    .studio-debug-review-item > button {
      grid-column: 2;
      grid-row: 1 / span 2;
      align-self: center;
    }
    .studio-debug-summary {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 6px;
      min-width: 0;
    }
    .studio-debug-metric {
      display: grid;
      min-width: 0;
      min-height: 34px;
      align-content: center;
      justify-items: center;
      gap: 3px;
      padding: 5px 7px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface-section);
      font-size: 11px;
      text-align: center;
    }
    .studio-debug-metric > span {
      min-width: 0;
      color: var(--muted);
      overflow-wrap: anywhere;
    }
    .studio-debug-metric > strong {
      min-width: 0;
      text-align: center;
      overflow-wrap: anywhere;
    }
    .studio-debug-metric.is-status {
      border-color: var(--tab-active-border);
    }
    .studio-debug-metric.is-transitions > strong { color: #7dd3fc; }
    .studio-debug-metric.is-flows > strong { color: #5eead4; }
    .studio-debug-metric.is-reviews > strong { color: #fbbf24; }
    .studio-debug-handoff-list,
    .studio-debug-trace-list {
      display: grid;
      gap: 5px;
      min-width: 0;
    }
    .studio-debug-handoff {
      display: flex;
      min-width: 0;
      min-height: 30px;
      align-items: center;
      gap: 5px;
      padding: 4px 7px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface-inset);
      color: var(--text);
      text-align: left;
      cursor: pointer;
    }
    .studio-debug-handoff:hover,
    .studio-debug-handoff.active {
      border-color: var(--tab-active-border);
      background: var(--accent-soft);
    }
    .studio-debug-handoff code {
      overflow-wrap: anywhere;
    }
    .studio-debug-handoff-arrow {
      color: var(--accent);
      font-weight: 700;
    }
    .studio-debug-handoff-label {
      margin-left: 0;
      color: var(--muted);
      font-size: 11px;
    }
    .studio-debug-trace-event {
      gap: 4px;
      padding: 7px 8px;
    }
    .studio-debug-trace-role,
    .studio-debug-trace-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 0;
    }
    .studio-debug-trace-footer .hint {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .studio-debug-trace-footer .button {
      flex: 0 0 auto;
    }
    @media (max-width: 520px) {
      .studio-debug-summary {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .studio-debug-handoff {
        flex-wrap: wrap;
      }
      .studio-debug-handoff-label {
        flex-basis: 100%;
        margin-left: 0;
      }
    }
    .studio-debug-launch-panel {
      margin-bottom: -2px;
    }
    .studio-debug-form-grid {
      gap: 6px;
    }
    .studio-selection-debug-panel .field textarea {
      min-height: 88px;
    }
    .studio-selection-debug-panel .event,
    .studio-selection-debug-panel .compact-list-item {
      padding: 8px 9px;
    }
    .studio-selection-result-panel .disclosure-body {
      max-height: min(58vh, calc(100dvh - 320px));
      overflow: auto;
      padding-right: 4px;
    }
    .studio-result-summary-grid {
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    }
    .state-card-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 8px;
      min-width: 0;
    }
    .run-graph-summary-rail {
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    }
    .disclosure {
      gap: 0;
      padding: 0;
      overflow: hidden;
    }
    .disclosure-summary {
      list-style: none;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 10px;
      cursor: pointer;
    }
    .disclosure-summary::-webkit-details-marker {
      display: none;
    }
    .disclosure-summary-copy {
      display: grid;
      gap: 4px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .disclosure-kicker {
      color: var(--muted);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    .disclosure-meta {
      flex: 0 0 auto;
      color: var(--muted);
      font-size: 12px;
      white-space: nowrap;
    }
    .disclosure-hint,
    .disclosure-body {
      padding: 0 10px 10px;
    }
    .disclosure-body {
      display: grid;
      gap: 8px;
    }
    .compact-list {
      display: grid;
      gap: 6px;
      padding: 0 10px 10px;
    }
    .compact-list-item {
      display: grid;
      gap: 4px;
      padding: 7px 8px;
      border-radius: 8px;
      background: var(--surface-section);
      border: 1px solid rgba(148, 163, 184, 0.14);
      min-width: 0;
    }
    .compact-list-title {
      font-size: 13px;
      color: var(--text);
      overflow-wrap: anywhere;
    }
    .compact-list-meta {
      color: var(--muted);
      font-size: 12px;
    }
    .form-shell {
      display: grid;
      gap: 8px;
    }
    #action-form-section {
      position: fixed;
      inset: 0;
      z-index: 115;
      display: grid;
      place-items: center;
      padding: 18px;
      background: rgba(2, 6, 23, 0.38);
      backdrop-filter: blur(8px);
    }
    #action-form-section[hidden] {
      display: none;
    }
    #action-form-section .card {
      width: min(640px, calc(100vw - 36px));
      max-height: min(78vh, 760px);
      overflow: hidden;
      box-shadow: 0 24px 72px rgba(0, 0, 0, 0.42);
    }
    #action-form-section .card .body {
      max-height: calc(min(78vh, 760px) - 58px);
      overflow: auto;
    }
    #action-form-section textarea {
      min-height: 92px;
      max-height: 180px;
      resize: vertical;
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .review-decision-preview {
      grid-template-columns: minmax(96px, auto) minmax(0, 1fr);
      align-items: start;
      margin: 12px 0;
    }
    .review-decision-preview dt {
      color: var(--muted);
    }
    .review-decision-preview dd {
      min-width: 0;
      margin: 0;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }
    .field {
      display: grid;
      gap: 6px;
      min-width: 0;
    }
    .field span {
      color: var(--muted);
      font-size: 12px;
    }
    .field input,
    #project-create-form input,
    #action-form input:not([type="checkbox"]):not([type="radio"]) {
      width: 100%;
      min-width: 0;
      height: var(--control-height);
      min-height: var(--control-height);
      padding: 0 10px;
      font-size: 13px;
      line-height: normal;
      border: 1px solid var(--control-border-strong);
      border-radius: var(--control-radius);
      background: var(--control-bg);
      color: var(--text);
      outline: none;
      box-sizing: border-box;
      transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
    }
    .field textarea,
    #action-form textarea {
      width: 100%;
      min-width: 0;
      min-height: 80px;
      padding: 8px 10px;
      font-size: 13px;
      line-height: 1.5;
      border: 1px solid var(--control-border-strong);
      border-radius: var(--control-radius);
      background: var(--control-bg);
      color: var(--text);
      outline: none;
      box-sizing: border-box;
      resize: vertical;
      transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
    }
    .field textarea:hover,
    .field input:hover,
    #project-create-form input:hover,
    #action-form input:not([type="checkbox"]):not([type="radio"]):hover,
    #action-form textarea:hover {
      border-color: rgba(56, 189, 248, 0.48);
      background: var(--control-bg-strong);
    }
    #project-create-form label {
      display: grid;
      gap: 6px;
      min-width: 0;
    }
    #project-create-form label > span,
    #action-form label:not(.checkbox) > span {
      color: var(--muted);
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0.01em;
    }
    #project-create-form select,
    #action-form select {
      appearance: none;
      box-sizing: border-box;
      width: 100%;
      height: var(--control-height);
      min-height: var(--control-height);
      border: 1px solid var(--control-border-strong);
      border-radius: var(--control-radius);
      background-color: var(--control-bg);
      color: var(--text);
      font-size: 13px;
      padding: 0 32px 0 10px;
      line-height: normal;
      background-image:
        linear-gradient(45deg, transparent 50%, var(--muted) 50%),
        linear-gradient(135deg, var(--muted) 50%, transparent 50%);
      background-position:
        calc(100% - 15px) 50%,
        calc(100% - 10px) 50%;
      background-size: 5px 5px, 5px 5px;
      background-repeat: no-repeat;
      cursor: pointer;
      outline: none;
      transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
    }
    #project-create-form select:hover,
    #action-form select:hover {
      border-color: rgba(56, 189, 248, 0.48);
      background-color: var(--control-bg-strong);
    }
    #project-create-form select:focus,
    #action-form select:focus {
      outline: none;
      border-color: rgba(56, 189, 248, 0.72);
      box-shadow: 0 0 0 3px var(--control-focus-ring);
    }
    #project-create-form .hint,
    .field .hint {
      margin-top: 2px;
      font-size: 12px;
      line-height: 1.45;
      color: var(--muted);
    }
    .select,
    .field select,
    .studio-command-form select,
    .studio-graph-toolbar select,
    .studio-bridge-index-controls > select {
      color-scheme: dark;
      cursor: pointer;
    }
    .field [aria-invalid="true"] {
      border-color: rgba(248, 113, 113, 0.78);
      box-shadow: 0 0 0 2px rgba(248, 113, 113, 0.14);
    }
    .field-error {
      min-height: 14px;
      color: #fca5a5;
      font-size: 12px;
    }
    .field textarea {
      min-height: 120px;
      resize: vertical;
    }
    .field.full {
      grid-column: 1 / -1;
    }
    .studio-chat-panel[hidden] {
      display: none;
    }
    .studio-chat-panel.is-open {
      position: fixed;
      right: 24px;
      bottom: 24px;
      z-index: 80;
      width: min(860px, calc(100vw - 48px));
      max-height: min(760px, calc(100vh - 48px));
      overflow: auto;
      border: 1px solid rgba(148, 163, 184, 0.28);
      background: rgba(7, 12, 24, 0.96);
      box-shadow: 0 22px 70px rgba(0, 0, 0, 0.42);
      padding: 12px;
    }
    @media (max-width: 720px) {
      .studio-chat-panel.is-open {
        inset: max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
        width: auto;
        max-height: none;
        padding: 10px;
        border-radius: 12px;
      }
      .studio-chat-grid { grid-template-columns: minmax(0, 1fr); gap: 10px; }
      .studio-chat-panel .toolbar-group { width: 100%; }
      .studio-chat-panel .toolbar-group .button { flex: 1 1 132px; min-width: 0; }
      .studio-chat-panel .studio-chat-proposal { align-items: flex-start; }
    }
    @media (max-width: 380px) {
      .studio-chat-panel.is-open { padding: 8px; }
      .studio-chat-panel .toolbar-group .button { flex-basis: 100%; width: 100%; }
      .studio-chat-panel .field textarea { min-height: 96px; }
      .studio-chat-panel .studio-chat-summary-group,
      .studio-chat-panel .studio-chat-business-graph { font-size: 12px; }
    }
    @media (min-width: 721px) and (max-width: 980px) {
      .studio-chat-grid { grid-template-columns: minmax(0, 1fr); }
      }
    }
    .timeline {
      display: grid;
      gap: 8px;
      max-height: 430px;
      overflow: auto;
      padding-right: 4px;
    }
    .flow-trace {
      display: grid;
      gap: 6px;
      min-width: 0;
    }
    .flow-step {
      min-width: 0;
      overflow: hidden;
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent);
      border-radius: 6px;
      --role-accent: var(--flow-role-accent-light, var(--accent));
      --role-fill: var(--flow-role-fill-light, transparent);
      background: linear-gradient(90deg, var(--role-fill), transparent 52%), var(--panel);
    }
    :root[data-visualizer-theme="dark"] .flow-step {
      --role-accent: var(--flow-role-accent-dark, var(--accent));
      --role-fill: var(--flow-role-fill-dark, transparent);
      border-color: rgba(148, 163, 184, 0.2);
      border-left-color: var(--role-accent);
      background: linear-gradient(90deg, var(--role-fill), transparent 58%), var(--panel);
    }
    :root[data-visualizer-theme="dark"] .flow-step-head {
      border-bottom-color: rgba(148, 163, 184, 0.22);
    }
    :root[data-visualizer-theme="dark"] .flow-step-index,
    :root[data-visualizer-theme="dark"] .flow-step-meta,
    :root[data-visualizer-theme="dark"] .flow-step-route,
    :root[data-visualizer-theme="dark"] .flow-message-meta {
      color: #b7c5dc;
    }
    :root[data-visualizer-theme="dark"] .flow-step-io h4,
    :root[data-visualizer-theme="dark"] .flow-step-detail > summary,
    :root[data-visualizer-theme="dark"] .flow-step-detail-grid h4 {
      color: #aebdd4;
    }
    :root[data-visualizer-theme="dark"] .flow-step-route {
      border-top-color: rgba(148, 163, 184, 0.22);
      background: rgba(4, 10, 20, 0.34);
    }
    .flow-step.is-loop-step {
      margin-left: 14px;
      border-left-width: 2px;
      border-left-color: var(--role-accent, var(--accent));
      box-shadow: inset 2px 0 0 var(--role-fill, transparent);
    }
    .flow-step-loop {
      color: var(--role-accent, var(--muted));
      font-size: 11px;
      white-space: nowrap;
    }
    .flow-step-head,
    .flow-step-route {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      min-width: 0;
      padding: 7px 10px;
    }
    .flow-step-head > div,
    .flow-step-meta,
    .flow-step-route > span,
    .flow-step-route > time {
      min-width: 0;
    }
    .flow-step-head code,
    .flow-step-route code {
      overflow-wrap: anywhere;
    }
    .flow-step-head {
      border-bottom: 1px solid var(--border);
    }
    .flow-step-head > div,
    .flow-step-meta {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }
    .flow-step-index {
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      font-size: 0.82rem;
    }
    .flow-step-io {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0;
    }
    .flow-step-io section {
      min-width: 0;
      padding: 8px 10px;
    }
    .flow-step-io section + section {
      border-left: 1px solid var(--border);
    }
    .flow-step-detail {
      border-top: 1px solid var(--border);
      padding: 0 10px;
    }
    .flow-step-detail > summary {
      padding: 6px 0;
      color: var(--muted);
      cursor: pointer;
      font-size: 11px;
      font-weight: 600;
    }
    .flow-step-detail[open] > summary {
      color: var(--role-accent, var(--text));
    }
    .flow-step-detail-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      padding-bottom: 8px;
    }
    .flow-step-detail-grid section {
      min-width: 0;
    }
    .flow-step-detail-grid h4 {
      margin: 0 0 4px;
      color: var(--muted);
      font-size: 11px;
    }
    .flow-step-detail-grid pre {
      max-height: 360px;
      margin: 0 0 6px;
      overflow: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .flow-step-io h4 {
      margin: 0 0 5px;
      color: var(--muted);
      font-size: 0.78rem;
      font-weight: 650;
      text-transform: uppercase;
    }
    .flow-message {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .flow-message + .flow-message {
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }
    .flow-message-meta {
      margin-bottom: 5px;
      color: var(--muted);
      font-size: 0.78rem;
    }
    .flow-message p {
      margin: 0;
      white-space: pre-wrap;
      line-height: 1.42;
    }
    .flow-step-route {
      flex-wrap: wrap;
      border-top: 1px solid var(--border);
      background: var(--panel-soft);
      color: var(--muted);
      font-size: 0.8rem;
    }
    .flow-step-route > span:nth-child(2) {
      flex: 1 1 240px;
      overflow-wrap: anywhere;
    }
    .flow-step-route time {
      margin-left: auto;
      font-variant-numeric: tabular-nums;
    }
    @media (max-width: 920px) {
      .flow-step-io {
        grid-template-columns: minmax(0, 1fr);
      }
      .flow-step-detail-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .flow-step-io section + section {
        border-top: 1px solid var(--border);
        border-left: 0;
      }
      .flow-step-head {
        align-items: flex-start;
        flex-wrap: wrap;
      }
      .flow-step-head > div,
      .flow-step-meta {
        flex-wrap: wrap;
      }
    }
    .run-event-details > summary {
      cursor: pointer;
      color: var(--muted);
      font-size: 0.88rem;
    }
    .run-event-details[open] > summary {
      margin-bottom: 12px;
    }
    .studio-debug-trace-list {
      gap: 6px;
      max-height: 460px;
    }
    .studio-debug-trace-event {
      min-width: 0;
      padding: 9px 11px;
    }
    .studio-debug-trace-event .event-top time {
      color: var(--muted);
      font-size: 0.82em;
      white-space: nowrap;
    }
    .studio-debug-trace-event strong {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .studio-debug-trace-event code {
      overflow-wrap: anywhere;
    }
    .studio-role-io-modal-root {
      position: fixed;
      inset: 0;
      z-index: 120;
      display: grid;
      place-items: center;
      padding: 16px;
    }
    .studio-role-io-backdrop {
      position: absolute;
      inset: 0;
      border: 0;
      background: rgba(2, 6, 23, 0.48);
      cursor: pointer;
    }
    .studio-role-io-dialog {
      position: relative;
      z-index: 1;
      width: min(760px, calc(100vw - 32px));
      max-height: min(74vh, 760px);
      overflow: hidden;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      border-radius: 14px;
      border: 1px solid rgba(148, 163, 184, 0.22);
      background: linear-gradient(180deg, rgba(5, 10, 23, 0.98), rgba(10, 18, 36, 0.98));
      box-shadow: 0 24px 72px rgba(0, 0, 0, 0.44);
    }
    .studio-role-io-header {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-start;
      padding: 10px 12px 8px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    }
    .studio-role-io-body {
      display: grid;
      gap: 12px;
      overflow: auto;
      padding: 10px 12px 12px;
    }
    .studio-role-io-body pre {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(2, 6, 23, 0.66);
      border: 1px solid rgba(148, 163, 184, 0.14);
      max-height: 180px;
      overflow: auto;
    }
    .event {
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--surface-section);
      padding: 9px 10px;
      display: grid;
      gap: 5px;
      min-width: 0;
    }
    .event.warn,
    .event.warning {
      border-color: rgba(251, 191, 36, 0.24);
      background: rgba(251, 191, 36, 0.08);
    }
    .event.blocker,
    .event.critical {
      border-color: rgba(248, 113, 113, 0.28);
      background: rgba(248, 113, 113, 0.1);
    }
    .event.notice {
      border-color: rgba(56, 189, 248, 0.24);
      background: rgba(56, 189, 248, 0.08);
    }
    .event-top {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      align-items: center;
      font-size: 12px;
      color: var(--muted);
      min-width: 0;
    }
    .event-top > *,
    .event strong,
    .hint {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .event strong {
      font-size: 14px;
    }
    .event strong.severity-critical {
      color: #fecaca;
    }
    .event strong.severity-warning {
      color: #fde68a;
    }
    .event strong.severity-info {
      color: #bae6fd;
    }
    .event code {
      color: #9be7ff;
    }
    .hint {
      color: var(--muted);
      font-size: 12px;
    }
    .event-top .severity-critical,
    .hint.severity-critical {
      color: #fca5a5;
      font-weight: 600;
    }
    .event-top .severity-warning,
    .hint.severity-warning {
      color: #fcd34d;
      font-weight: 600;
    }
    .event-top .severity-info,
    .hint.severity-info {
      color: #7dd3fc;
      font-weight: 600;
    }
    .project-create-stage-list {
      display: grid;
      gap: 8px;
      margin-top: 10px;
    }
    .project-create-stage-item {
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid rgba(148, 163, 184, 0.14);
      background: rgba(255, 255, 255, 0.03);
    }
    .project-create-stage-item.active {
      border-color: rgba(56, 189, 248, 0.3);
      background: rgba(56, 189, 248, 0.1);
    }
    .project-create-stage-item.done {
      border-color: rgba(52, 211, 153, 0.2);
      background: rgba(52, 211, 153, 0.08);
    }
    .project-create-stage-item.pending {
      opacity: 0.8;
    }
    .project-create-stage-item .event-top {
      margin-bottom: 4px;
    }
    .timeline-controls {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(128px, 1fr));
      align-items: stretch;
    }
    .timeline-controls .button {
      width: 100%;
    }
    .split-inline {
      display: flex;
      gap: 12px;
      align-items: center;
      flex-wrap: wrap;
      min-width: 0;
    }
    .sidebar-toggle {
      display: none;
    }
    @media (min-width: 1181px) and (max-width: 1400px) {
      .top-nav-row-primary {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .top-nav-center {
        grid-column: 1 / -1;
        grid-row: 2;
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (max-width: 1180px) {
      body.show-run-sidebar .shell.content,
      .shell.content { grid-template-columns: 1fr; }
      .shell.content > .top-nav,
      .shell.content > .flash,
      .shell.content > .main-stage,
      .shell.content > .status-bar {
        grid-column: 1;
      }
      .top-nav-row-primary {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .top-nav-center {
        grid-column: 1 / -1;
        grid-row: 2;
        flex: 1 1 100%;
        min-width: 0;
      }
      .sidebar {
        display: block;
        position: fixed;
        left: 0;
        top: 0;
        bottom: 0;
        width: min(360px, calc(100vw - 36px));
        border-right: 1px solid var(--border);
        border-bottom: 0;
        transform: translateX(-102%);
        transition: transform 180ms ease;
      }
      body:not(.show-run-sidebar) .sidebar {
        display: none;
      }
      body.drawer-open .sidebar {
        transform: translateX(0);
      }
      .run-list { max-height: 280px; }
      .span-4, .span-6, .span-8, .span-12 { grid-column: span 12; }
      .operate-main {
        grid-template-columns: 1fr;
      }
      .operate-tabs {
        width: 100%;
      }
      .review-pending-banner { align-items: flex-start; flex-direction: column; }
      .studio-bridge-layout { grid-template-columns: 1fr; }
      .studio-design-header { grid-template-columns: minmax(0, 1fr); }
      .studio-design-header-actions { justify-content: flex-start; }
      .studio-design-header-actions,
      .studio-design-metrics { grid-column: 1; grid-row: auto; }
      .studio-design-metrics { border-top: 1px solid var(--border); padding-top: 10px; }
      .studio-index-grid { grid-template-columns: 1fr; }
      .studio-canvas-shell.has-docked-selection {
        grid-template-columns: 1fr;
      }
      .studio-canvas-shell {
        grid-template-columns: 1fr;
        grid-template-rows: auto minmax(360px, 1fr) minmax(260px, auto);
      }
      .studio-canvas-shell.has-collapsed-selection {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(360px, 1fr) 0;
      }
      .studio-selection-resize-handle {
        display: none;
      }
      .studio-canvas-shell.has-docked-selection .studio-canvas-toolbar,
      .studio-canvas-shell.has-docked-selection .studio-graph-root,
      .studio-canvas-shell.has-docked-selection .studio-selection-overlay.is-docked {
        grid-column: 1 / -1;
      }
      .studio-graph-root {
        grid-column: 1 / -1;
        grid-row: 2;
        padding: 8px 0;
      }
      .studio-navigator { order: 3; }
      .studio-flow-list {
        order: 4;
        max-height: 520px;
        overflow: auto;
        padding-right: 2px;
      }
      .studio-diagnostics { order: 5; }
      .studio-selection-overlay {
        grid-column: 1 / -1;
        grid-row: 3;
        padding: 8px 0 0;
        border-left: 0;
        border-top: 1px solid rgba(148, 163, 184, 0.12);
      }
      .studio-canvas-shell.has-docked-selection .studio-selection-overlay.is-docked {
        position: relative;
        inset: auto;
        height: 100%;
      }
      .studio-selection-dialog {
        width: 100%;
        max-width: 100%;
        max-height: 100%;
        height: 100%;
        border-left: 1px solid rgba(148, 163, 184, 0.18);
        border-top: 1px solid rgba(148, 163, 184, 0.18);
        box-shadow: none;
      }
      .top-nav-row {
        align-items: flex-start;
      }
      .top-nav-brand {
        flex: 1 1 auto;
      }
      .top-nav-center {
        flex: 1 1 100%;
      }
      .top-nav-actions {
        margin-left: auto;
      }
      .hero-toolbar {
        width: 100%;
        grid-template-columns: 1fr;
        justify-items: stretch;
      }
      .hero-actions,
      .hero-utilities {
        justify-content: flex-start;
        flex-wrap: wrap;
      }
      .hero-actions, .hero-utilities, .actions { justify-content: flex-start; }
      .sidebar-toggle {
        display: inline-flex;
      }
      .project-home-layout,
      .project-home-grid,
      .project-home-overview-grid {
        grid-template-columns: 1fr;
      }
      .project-home-info-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .project-home-info-item.is-primary {
        grid-column: span 2;
      }
      .run-role-matrix-head,
      .run-role-matrix-row {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .global-status {
        flex-wrap: wrap;
      }
      .global-status-primary,
      .global-status-actions {
        width: 100%;
      }
    }
    @media (max-width: 960px) {
      .content { padding: 12px; }
      .top-nav {
        padding: 10px 12px;
      }
      .hero-toolbar {
        grid-template-columns: 1fr;
      }
      .workbench-source-actions,
      .row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: stretch;
      }
      .workbench-source-actions > *,
      .row > * {
        min-width: 0;
      }
      .run-role-matrix-head {
        display: none;
      }
      .run-role-matrix-row {
        grid-template-columns: 1fr;
      }
      .run-role-cell {
        border-right: 0;
      }
      .run-role-cell + .run-role-cell {
        border-top: 1px solid rgba(148, 163, 184, 0.12);
      }
      .button {
        width: 100%;
      }
      .top-nav .button,
      .console-tabs .button,
      .segmented .button,
      .build-control-bar .actions .button,
      .hero-toolbar .button {
        width: auto;
      }
      .hero-toolbar .button {
        width: auto;
      }
      .top-nav-actions {
        justify-content: flex-start;
        margin-left: 0;
      }
      .build-header {
        align-items: flex-start;
      }
      .timeline-controls {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .log-toolbar {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .debug-graph-body {
        grid-template-columns: 1fr;
      }
      .state-panel {
        grid-template-columns: minmax(0, 1fr);
      }
      .state-panel > .state-group[data-state-group="branch-review"],
      .state-panel > .state-group[data-state-group="control"],
      .state-panel > .state-group[data-state-group="additional"] {
        grid-column: 1 / -1;
      }
      .operate-graph-state .run-role-matrix-row {
        grid-template-columns: 1fr;
      }
      .studio-graph-root {
        min-height: clamp(320px, 48vh, 460px);
      }
      .project-home-info-strip {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 768px) {
      .content { padding: 10px; }
      .ops-summary-layout { grid-template-columns: minmax(0, 1fr); }
      .ops-attention-group { grid-column: auto; }
      .ops-attention-grid,
      .ops-disclosure-body { grid-template-columns: minmax(0, 1fr); }
      .top-nav {
        padding: 9px 10px;
      }
      .hero-actions,
      .hero-utilities {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        width: 100%;
      }
      .hero-toolbar .button,
      .hero-utilities .field,
      .hero-utilities .live {
        width: 100%;
      }
      .top-nav-row,
      .toolbar-row,
      .workbench-source-actions,
      .row {
        display: grid;
        grid-template-columns: 1fr;
      }
      .top-nav-brand,
      .top-nav-center,
      .top-nav-actions,
      .build-header,
      .build-control-primary,
      .build-control-bar {
        display: grid;
        grid-template-columns: 1fr;
      }
      .top-nav-utilities {
        justify-self: stretch;
        grid-template-columns: auto auto minmax(0, 1fr);
      }
      .top-nav-actions,
      .build-control-bar #workbench-status,
      .build-control-bar #workbench-actions {
        justify-content: flex-start;
      }
      .build-command-stack {
        justify-items: stretch;
      }
      .console-tabs {
        min-width: 0;
      }
      .top-nav-meta .pill,
      .build-control-bar #workbench-status .pill {
        max-width: 100%;
      }
      .timeline-controls {
        grid-template-columns: 1fr;
      }
      .operate-tabs {
        top: 0;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .operate-tabs > .button {
        min-width: 0;
        white-space: normal;
      }
      .flow-step-io {
        grid-template-columns: minmax(0, 1fr);
      }
      .flow-step-io section + section {
        border-top: 1px solid var(--border);
        border-left: 0;
      }
      .flow-step-head {
        align-items: flex-start;
        flex-wrap: wrap;
      }
      .flow-step-head > div,
      .flow-step-meta {
        flex-wrap: wrap;
      }
      .flow-step-route > span {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .form-grid {
        grid-template-columns: 1fr;
      }
      .log-toolbar {
        grid-template-columns: 1fr;
      }
      .preview,
      .editor {
        min-height: 280px;
      }
      .disclosure-summary {
        display: grid;
        grid-template-columns: 1fr;
      }
      pre,
      .timeline {
        max-height: 320px;
      }
      .global-status {
        gap: 6px;
      }
      .global-status-primary,
      .global-status-actions {
        flex-wrap: wrap;
      }
    }
    @media (max-width: 480px) {
      .content { padding: 8px; }
      .studio-design-header { padding: 15px; gap: 12px; }
      .studio-design-header-copy h2 { font-size: 20px; }
      .studio-design-header-copy p,
      .studio-design-steps { display: none; }
      .studio-design-metrics { display: none; }
      .studio-design-header {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 9px;
      }
      .studio-design-header-actions { grid-column: 2; grid-row: 1; flex-wrap: nowrap; }
      .studio-design-header-actions .button { width: auto; }
      .studio-design-header-actions { align-items: center; }
      .studio-design-steps span:not(:last-child)::after { width: 10px; }
      .studio-design-metrics div { min-width: 70px; padding-right: 12px; }
      .top-nav {
        padding: 8px;
      }
      .sidebar {
        width: calc(100vw - 18px);
      }
      .button {
        min-width: 0;
        padding: 8px 10px;
      }
      .top-nav-actions,
      .hero-actions,
      .hero-utilities,
      .build-control-bar #workbench-actions {
        display: grid;
        grid-template-columns: 1fr;
      }
      .top-nav-row-primary { gap: 5px; }
      .top-nav-brand {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .top-nav-meta .pill {
        display: flex;
        flex: 1 1 100%;
        max-width: 100%;
      }
      .top-nav-brand,
      .top-nav-meta,
      .workdir-pill {
        width: 100%;
        min-width: 0;
      }
      .workdir-pill #workdir { flex: 1 1 0; }
      #workdir { max-width: none; }
      .project-name { max-width: 55vw; }
      .top-nav-center { min-width: 0; gap: 5px; }
      .top-nav-center .console-tabs { overflow-x: auto; }
      .top-nav-utilities {
        display: flex;
        width: auto;
        justify-self: stretch;
      }
      .top-nav-actions .hero-actions { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .studio-canvas-shell,
      .studio-canvas-shell.has-docked-selection {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr);
        height: 100%;
        min-height: 0;
        position: relative;
      }
      .studio-canvas-shell.has-collapsed-selection,
      .studio-canvas-shell.has-docked-selection.has-collapsed-selection {
        grid-template-rows: auto minmax(0, 1fr);
      }
      .studio-graph-column.has-design-header {
        grid-template-rows: auto minmax(0, 1fr);
        min-height: 0;
      }
      .studio-canvas-shell .studio-graph-root,
      .studio-canvas-shell.has-docked-selection .studio-graph-root {
        grid-column: 1;
        grid-row: 2;
        height: 100%;
        min-height: 0;
        padding: 0;
      }
      .studio-canvas-shell .studio-selection-resize-handle {
        display: none;
      }
      .studio-canvas-shell .studio-selection-expand {
        width: 44px;
        min-width: 44px;
        min-height: 44px;
        right: 8px;
        top: 8px;
      }
      .studio-selection-overlay,
      .studio-canvas-shell.has-docked-selection .studio-selection-overlay.is-docked {
        position: absolute;
        inset: auto 0 0;
        z-index: 6;
        width: 100%;
        height: min(30dvh, 300px);
        max-height: 36dvh;
        padding: 8px;
        border: 0;
        overflow: hidden;
        background: linear-gradient(180deg, rgba(7, 12, 24, 0.74), rgba(7, 12, 24, 0.96) 24%);
      }
      .studio-selection-overlay .studio-selection-dialog,
      .studio-canvas-shell.has-docked-selection .studio-selection-overlay.is-docked .studio-selection-dialog {
        width: 100%;
        height: 100%;
        min-height: 0;
        max-height: 100%;
        border-radius: 12px 12px 8px 8px;
      }
      .studio-selection-overlay .studio-selection-body {
        min-height: 0;
        overflow: auto;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
      }
      .studio-selection-overlay .studio-selection-header,
      .studio-selection-overlay .studio-selection-tabstrip {
        flex: 0 0 auto;
      }
      .studio-selection-overlay .studio-selection-actions .button {
        min-width: 40px;
        min-height: 40px;
      }
      .run-card,
      .event,
      pre,
      .preview,
      .editor {
        border-radius: 9px;
      }
      .top-nav {
        gap: 4px;
        padding: 6px;
      }
      .top-nav-row-primary {
        grid-template-columns: minmax(0, 1fr);
        gap: 4px;
      }
      .top-nav-brand {
        align-items: center;
        flex-wrap: nowrap;
        min-height: 28px;
      }
      .brand-lockup {
        flex-wrap: nowrap;
        gap: 6px;
      }
      .brand-lockup h1 {
        display: none;
      }
      .brand-lockup .project-name {
        max-width: min(65vw, 260px);
        font-size: 13px;
      }
      .top-nav-center {
        grid-template-columns: minmax(0, 1fr);
        width: 100%;
      }
      .top-nav-center .console-tabs {
        display: flex;
        flex-wrap: nowrap;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
      .top-nav-actions {
        display: flex;
        align-items: center;
        flex-wrap: nowrap;
        justify-content: space-between;
        gap: 4px;
        width: 100%;
        margin: 0;
      }
      .top-nav-utilities {
        flex: 0 0 auto;
        gap: 3px;
        padding: 0;
        border: 0;
        background: transparent;
      }
      .top-nav-utilities .locale-field span {
        display: none;
      }
      .top-nav-utilities .locale-field .select {
        min-width: 78px;
        min-height: 36px;
      }
      .top-nav .top-nav-actions > .hero-actions {
        display: flex;
        flex: 1 1 auto;
        flex-wrap: nowrap;
        justify-content: flex-end;
        gap: 4px;
        width: auto;
      }
      .top-nav .top-nav-actions > .hero-actions .button {
        min-height: 36px;
        padding: 5px 8px;
        white-space: nowrap;
      }
      .global-status {
        min-height: 38px;
        max-height: 42px;
        flex-wrap: nowrap;
        overflow-x: auto;
        overflow-y: hidden;
        padding: 3px 6px;
        -webkit-overflow-scrolling: touch;
      }
      .global-status-primary,
      .global-status-actions {
        flex: 0 0 auto;
        width: auto;
        flex-wrap: nowrap;
      }
      .global-status .pill {
        max-width: 180px;
        white-space: nowrap;
      }
      .studio-design-header {
        grid-template-columns: minmax(0, 1fr) auto;
        min-height: 58px;
        padding: 8px 10px;
      }
      .studio-design-header-copy .eyebrow {
        display: none;
      }
      .studio-design-header-copy h2 {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 15px;
      }
      .studio-design-header-actions .studio-design-revision {
        display: none;
      }
    }
    @media (min-width: 721px) and (max-height: 760px) {
      .studio-design-header {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px;
        padding: 12px 16px;
      }
      .studio-design-header-copy p,
      .studio-design-steps,
      .studio-design-metrics { display: none; }
      .studio-design-header-actions { grid-column: 2; grid-row: 1; flex-wrap: nowrap; align-items: center; }
      .studio-design-header-actions .button { width: auto; }
    }
    @media (max-width: 1000px) and (max-height: 520px) and (orientation: landscape) {
      .shell.content {
        grid-template-rows: auto 0 minmax(0, 1fr) auto;
        min-height: 100dvh;
        height: 100dvh;
        padding: 5px 8px;
      }
      .top-nav {
        padding: 4px 7px;
      }
      .top-nav-row-primary {
        grid-template-columns: minmax(118px, 0.7fr) minmax(260px, 1.25fr) auto;
        align-items: center;
        gap: 6px;
      }
      .top-nav-brand,
      .top-nav-center,
      .top-nav-actions {
        width: auto;
        min-width: 0;
      }
      .top-nav-brand {
        display: flex;
        align-items: center;
        flex-wrap: nowrap;
        min-height: 28px;
      }
      .brand-lockup {
        flex-wrap: nowrap;
      }
      .brand-lockup .project-name {
        max-width: 18ch;
        font-size: 12px;
      }
      .top-nav-center {
        grid-column: 2;
        grid-row: 1;
        flex: 0 1 auto;
      }
      .top-nav-actions {
        grid-column: 3;
        grid-row: 1;
      }
      .brand-lockup h1,
      .top-nav-utilities .locale-field span {
        display: none;
      }
      .top-nav-center .console-tabs {
        display: flex;
        flex-wrap: nowrap;
        overflow-x: auto;
      }
      .top-nav-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        flex-wrap: nowrap;
        gap: 4px;
      }
      .top-nav-utilities {
        padding: 0;
        border: 0;
        background: transparent;
      }
      .top-nav-utilities .locale-field .select {
        min-width: 72px;
      }
      .top-nav .top-nav-actions > .hero-actions {
        display: flex;
        flex-wrap: nowrap;
        width: auto;
      }
      .top-nav .top-nav-actions > .hero-actions .button {
        min-height: 34px;
        padding: 4px 7px;
      }
      .studio-design-header {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 5px;
        min-height: 48px;
        padding: 4px 8px;
      }
      .studio-design-header-copy .eyebrow,
      .studio-design-header-copy p,
      .studio-design-steps,
      .studio-design-metrics,
      .studio-design-header-actions .studio-design-revision {
        display: none;
      }
      .studio-design-header-actions {
        grid-column: 2;
        grid-row: 1;
        justify-content: flex-end;
      }
      .studio-design-header-copy h2 {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 14px;
      }
      .studio-graph-column.has-design-header {
        grid-template-rows: auto minmax(0, 1fr);
        min-height: 0;
      }
      .studio-canvas-shell,
      .studio-canvas-shell.has-docked-selection {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr);
        min-height: 0;
        height: 100%;
      }
      .studio-canvas-shell.has-collapsed-selection,
      .studio-canvas-shell.has-docked-selection.has-collapsed-selection {
        grid-template-rows: auto minmax(0, 1fr);
      }
      .studio-canvas-shell .studio-graph-root,
      .studio-canvas-shell.has-docked-selection .studio-graph-root {
        grid-column: 1;
        grid-row: 2;
        min-height: 0;
        padding: 0;
      }
      .studio-graph-island,
      .studio-graph-stage,
      .studio-graph-canvas {
        min-height: 0;
      }
      .studio-canvas-shell .studio-selection-resize-handle {
        display: none;
      }
      .studio-canvas-shell .studio-selection-expand {
        width: 40px;
        min-width: 40px;
        min-height: 40px;
        right: 6px;
        top: 6px;
      }
      .studio-selection-overlay,
      .studio-canvas-shell.has-docked-selection .studio-selection-overlay.is-docked {
        position: absolute;
        inset: auto 0 0;
        width: 100%;
        height: min(52dvh, 220px);
        max-height: 62dvh;
        padding: 6px;
      }
      .studio-selection-overlay .studio-selection-dialog,
      .studio-canvas-shell.has-docked-selection .studio-selection-overlay.is-docked .studio-selection-dialog {
        height: 100%;
        max-height: 100%;
        min-height: 0;
      }
      .global-status {
        min-height: 28px;
        max-height: 30px;
        flex-wrap: nowrap;
        overflow-x: auto;
        overflow-y: hidden;
        padding: 2px 6px;
      }
      .global-status-primary,
      .global-status-actions {
        flex: 0 0 auto;
        width: auto;
        flex-wrap: nowrap;
      }
    }
    .button:focus-visible,
    .run-card:focus-visible,
    .search:focus-visible,
    .select:focus-visible,
    .segmented .button:focus-visible,
    .console-tabs .button:focus-visible {
      outline: 2px solid rgba(56, 189, 248, 0.7);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
      }
    }
    :root[data-visualizer-theme="light"] body { background: var(--page-background); }
    :root[data-visualizer-theme="light"] select,
    :root[data-visualizer-theme="light"] .select,
    :root[data-visualizer-theme="light"] .field select { color-scheme: light; }
    :root[data-visualizer-theme="light"] select option { color: var(--text); background: #fff; }
    :root[data-visualizer-theme="light"] .sidebar { background: #f8fbf9; backdrop-filter: none; }
    :root[data-visualizer-theme="light"] .top-nav {
      background: #fff;
      backdrop-filter: none;
    }
    :root[data-visualizer-theme="light"] .pill,
    :root[data-visualizer-theme="light"] .live,
    :root[data-visualizer-theme="light"] .console-tabs,
    :root[data-visualizer-theme="light"] .global-status {
      background: #fff;
      box-shadow: none;
    }
    :root[data-visualizer-theme="light"] .card h3 { color: var(--text); }
    :root[data-visualizer-theme="light"] .event code { color: #165f50; }
    :root[data-visualizer-theme="light"] .event strong.severity-critical { color: #a8423b; }
    :root[data-visualizer-theme="light"] .event strong.severity-warning { color: #805d16; }
    :root[data-visualizer-theme="light"] .event strong.severity-info { color: #245f78; }
    :root[data-visualizer-theme="light"] .event-top .severity-critical,
    :root[data-visualizer-theme="light"] .hint.severity-critical { color: #a8423b; }
    :root[data-visualizer-theme="light"] .event-top .severity-warning,
    :root[data-visualizer-theme="light"] .hint.severity-warning { color: #805d16; }
    :root[data-visualizer-theme="light"] .event-top .severity-info,
    :root[data-visualizer-theme="light"] .hint.severity-info { color: #245f78; }
    :root[data-visualizer-theme="light"] .stat.is-mode,
    :root[data-visualizer-theme="light"] .stat.is-transitions,
    :root[data-visualizer-theme="light"] .studio-debug-metric.is-transitions > strong { color: #17637b; }
    :root[data-visualizer-theme="light"] .stat.is-active-branches,
    :root[data-visualizer-theme="light"] .studio-debug-metric.is-flows > strong { color: #177267; }
    :root[data-visualizer-theme="light"] .stat.is-pending-reviews,
    :root[data-visualizer-theme="light"] .studio-debug-metric.is-reviews > strong { color: #806018; }
    :root[data-visualizer-theme="light"] .stat.is-recent-audits { --stat-accent: #287044; }
    :root[data-visualizer-theme="light"] .studio-debug-metric > span,
    :root[data-visualizer-theme="light"] .stat span { color: #53685e; }
    :root[data-visualizer-theme="light"] .global-status { backdrop-filter: none; }
    :root[data-visualizer-theme="light"] .button { background: #fff; }
    :root[data-visualizer-theme="light"] .button:hover { border-color: #84b9a0; background: #eef7f2; box-shadow: 0 2px 8px rgba(35, 67, 56, 0.1); }
    :root[data-visualizer-theme="light"] .button.primary { border-color: #8dc4aa; background: #e1f2e9; color: #145b47; }
    :root[data-visualizer-theme="light"] .button.subtle { background: #f7faf8; color: #53685e; }
    :root[data-visualizer-theme="light"] .workbench-view-toggle { background: #f1f6f3; border-color: #bdccc3; color: #486257; }
    :root[data-visualizer-theme="light"] .workbench-view-toggle .workbench-view-option { color: #5a7065; }
    :root[data-visualizer-theme="light"] .workbench-view-toggle .workbench-view-option.is-active { color: #164f40; background: #dcefe7; }
    :root[data-visualizer-theme="light"] .workbench-view-toggle .workbench-view-divider { color: #789087; }
    :root[data-visualizer-theme="light"] .button.warn { color: #805d16; }
    :root[data-visualizer-theme="light"] .button.danger { color: #9e423c; }
    :root[data-visualizer-theme="light"] .segmented,
    :root[data-visualizer-theme="light"] .top-nav-utilities {
      border-color: var(--border);
      background: #f7faf8;
      box-shadow: none;
    }
    :root[data-visualizer-theme="light"] .segmented .button.active,
    :root[data-visualizer-theme="light"] .console-tabs .button.active {
      color: #165f50;
      box-shadow: none;
    }
    :root[data-visualizer-theme="light"] .editor,
    :root[data-visualizer-theme="light"] pre { color: var(--text); background: #f5f8f6; }
    :root[data-visualizer-theme="light"] .preview,
    :root[data-visualizer-theme="light"] .workbench-source-actions,
    :root[data-visualizer-theme="light"] .studio-system-settings,
    :root[data-visualizer-theme="light"] .studio-contract-editor,
    :root[data-visualizer-theme="light"] .studio-role-package-editor,
    :root[data-visualizer-theme="light"] .studio-flow-config-editor,
    :root[data-visualizer-theme="light"] .studio-execution-config-editor,
    :root[data-visualizer-theme="light"] .studio-role-config-editor,
    :root[data-visualizer-theme="light"] .studio-selection-dialog,
    :root[data-visualizer-theme="light"] .studio-selection-header,
    :root[data-visualizer-theme="light"] .studio-canvas-toolbar,
    :root[data-visualizer-theme="light"] .studio-outline-panel,
    :root[data-visualizer-theme="light"] .studio-source-panel,
    :root[data-visualizer-theme="light"] .studio-chat-panel.is-open,
    :root[data-visualizer-theme="light"] .studio-graph-toolbar {
      color: var(--text);
      background: #fff;
      border-color: var(--border);
      box-shadow: var(--shadow);
      backdrop-filter: none;
    }
    :root[data-visualizer-theme="light"] .studio-selection-overlay { border-color: var(--border); }
    :root[data-visualizer-theme="light"] .field-error { color: #a8423b; }
    :root[data-visualizer-theme="light"] .flash { background: #fff; color: var(--text); box-shadow: var(--shadow); }
    :root[data-visualizer-theme="light"] .button:focus-visible,
    :root[data-visualizer-theme="light"] .run-card:focus-visible,
    :root[data-visualizer-theme="light"] .search:focus-visible,
    :root[data-visualizer-theme="light"] .select:focus-visible,
    :root[data-visualizer-theme="light"] .segmented .button:focus-visible,
    :root[data-visualizer-theme="light"] .console-tabs .button:focus-visible {
      outline-color: rgba(27, 118, 98, 0.72);
    }
    .visualizer-theme-toggle {
      display: inline-grid;
      place-items: center;
      flex: 0 0 36px;
      width: 36px;
      height: 36px;
      padding: 0;
      color: var(--accent);
    }
    .visualizer-theme-toggle svg {
      display: none;
      width: 19px;
      height: 19px;
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-width: 1.8;
    }
    :root[data-visualizer-theme="light"] .visualizer-theme-toggle [data-theme-icon="moon"],
    :root[data-visualizer-theme="dark"] .visualizer-theme-toggle [data-theme-icon="sun"] { display: block; }
    :root[data-visualizer-theme="light"] .visualizer-theme-toggle { color: #146c5b; }
    :root[data-visualizer-theme="dark"] .button:not(.primary):not(.warn):not(.danger) {
      border-color: #334155;
      background: #172337;
      color: #dbeafe;
    }
    :root[data-visualizer-theme="dark"] .top-nav-utilities #refresh {
      border-color: #334155;
      background: #172337;
      color: #dbeafe;
    }
    :root[data-visualizer-theme="dark"] .button:not(.primary):not(.warn):not(.danger):hover {
      border-color: #38bdf8;
      background: rgba(56, 189, 248, 0.14);
      color: #e0f2fe;
    }
    :root[data-visualizer-theme="dark"] .button.primary {
      border-color: #0e7490;
      background: #12354b;
      color: #d7f3ff;
    }
    :root[data-visualizer-theme="dark"] .workbench-view-toggle { background: #0f1b2d; border-color: #334155; }
    :root[data-visualizer-theme="dark"] .workbench-view-toggle .workbench-view-option.is-active { color: #e0f2fe; background: #12354b; }
    :root[data-visualizer-theme="dark"] .button.warn { color: #fcd34d; }
    :root[data-visualizer-theme="dark"] .button.danger { color: #fca5a5; }
    :root[data-visualizer-theme="dark"] .button.visualizer-theme-toggle:not(.primary):not(.warn):not(.danger) {
      border-color: #236b7f;
      background: #12354b;
      color: #7dd3fc;
    }
    :root[data-visualizer-theme="dark"] .button.visualizer-theme-toggle:not(.primary):not(.warn):not(.danger):hover {
      border-color: #38bdf8;
      background: #17435a;
      color: #bae6fd;
    }
    :root[data-visualizer-theme="dark"] .segmented,
    :root[data-visualizer-theme="dark"] .console-tabs,
    :root[data-visualizer-theme="dark"] .top-nav-utilities {
      border-color: #334155;
      background: #0f172a;
      box-shadow: none;
    }
    :root[data-visualizer-theme="dark"] .segmented .button.active,
    :root[data-visualizer-theme="dark"] .console-tabs .button.active {
      border-color: #0e7490;
      background: #12354b;
      color: #d7f3ff;
    }
    :root[data-visualizer-theme="dark"] select,
    :root[data-visualizer-theme="dark"] select option { color-scheme: dark; color: var(--text); background-color: #111c2e; }
    :root[data-visualizer-theme="dark"] .sidebar,
    :root[data-visualizer-theme="dark"] .top-nav,
    :root[data-visualizer-theme="dark"] .card,
    :root[data-visualizer-theme="dark"] .pill,
    :root[data-visualizer-theme="dark"] .live,
    :root[data-visualizer-theme="dark"] .global-status,
    :root[data-visualizer-theme="dark"] .console-tabs,
    :root[data-visualizer-theme="dark"] .editor,
    :root[data-visualizer-theme="dark"] pre,
    :root[data-visualizer-theme="dark"] .preview,
    :root[data-visualizer-theme="dark"] .workbench-source-actions,
    :root[data-visualizer-theme="dark"] .studio-system-settings,
    :root[data-visualizer-theme="dark"] .studio-contract-editor,
    :root[data-visualizer-theme="dark"] .studio-role-package-editor,
    :root[data-visualizer-theme="dark"] .studio-flow-config-editor,
    :root[data-visualizer-theme="dark"] .studio-execution-config-editor,
    :root[data-visualizer-theme="dark"] .studio-role-config-editor,
    :root[data-visualizer-theme="dark"] .studio-selection-dialog,
    :root[data-visualizer-theme="dark"] .studio-selection-header,
    :root[data-visualizer-theme="dark"] .studio-canvas-toolbar,
    :root[data-visualizer-theme="dark"] .studio-outline-panel,
    :root[data-visualizer-theme="dark"] .studio-source-panel,
    :root[data-visualizer-theme="dark"] .studio-chat-panel.is-open,
    :root[data-visualizer-theme="dark"] .studio-graph-toolbar,
    :root[data-visualizer-theme="dark"] .studio-graph-island,
    :root[data-visualizer-theme="dark"] .studio-graph-diagnostic-card,
    :root[data-visualizer-theme="dark"] .studio-graph-minimap,
    :root[data-visualizer-theme="dark"] .studio-graph-context-menu,
    :root[data-visualizer-theme="dark"] .studio-graph-quick-open-panel,
    :root[data-visualizer-theme="dark"] .studio-graph-quick-debug-panel,
    :root[data-visualizer-theme="dark"] .studio-command-dialog {
      color: var(--text);
      background-color: #111c2e;
      border-color: var(--border);
      box-shadow: var(--shadow);
      backdrop-filter: none;
    }
    :root[data-visualizer-theme="dark"] .editor,
    :root[data-visualizer-theme="dark"] pre,
    :root[data-visualizer-theme="dark"] .preview,
    :root[data-visualizer-theme="dark"] .studio-system-settings,
    :root[data-visualizer-theme="dark"] .studio-contract-editor,
    :root[data-visualizer-theme="dark"] .studio-role-package-editor,
    :root[data-visualizer-theme="dark"] .studio-flow-config-editor,
    :root[data-visualizer-theme="dark"] .studio-execution-config-editor,
    :root[data-visualizer-theme="dark"] .studio-role-config-editor { background-color: #0b1220; }
    :root[data-visualizer-theme="dark"] .flash { color: var(--text); background: #111c2e; border-color: var(--border); }
    :root[data-visualizer-theme="dark"] .event code { color: #7dd3fc; }
    :root[data-visualizer-theme="dark"] .event strong.severity-critical,
    :root[data-visualizer-theme="dark"] .event-top .severity-critical,
    :root[data-visualizer-theme="dark"] .hint.severity-critical { color: #fca5a5; }
    :root[data-visualizer-theme="dark"] .event strong.severity-warning,
    :root[data-visualizer-theme="dark"] .event-top .severity-warning,
    :root[data-visualizer-theme="dark"] .hint.severity-warning { color: #fcd34d; }
    :root[data-visualizer-theme="dark"] .event strong.severity-info,
    :root[data-visualizer-theme="dark"] .event-top .severity-info,
    :root[data-visualizer-theme="dark"] .hint.severity-info { color: #7dd3fc; }
    :root[data-visualizer-theme="dark"] .field-error { color: #fca5a5; }
    :root[data-visualizer-theme="dark"] .hint,
    :root[data-visualizer-theme="dark"] .field > span,
    :root[data-visualizer-theme="dark"] .field > label,
    :root[data-visualizer-theme="dark"] .studio-design-header-copy p,
    :root[data-visualizer-theme="dark"] .studio-selection-title-wrap .hint,
    :root[data-visualizer-theme="dark"] .studio-index-section-heading span,
    :root[data-visualizer-theme="dark"] .studio-index-item small,
    :root[data-visualizer-theme="dark"] .studio-index-item p { color: #b8c6d8; }
    :root[data-visualizer-theme="dark"] input::placeholder,
    :root[data-visualizer-theme="dark"] textarea::placeholder,
    :root[data-visualizer-theme="dark"] .search::placeholder { color: #9eafc5; opacity: 1; }
    :root[data-visualizer-theme="dark"] input,
    :root[data-visualizer-theme="dark"] textarea,
    :root[data-visualizer-theme="dark"] select,
    :root[data-visualizer-theme="dark"] .field select,
    :root[data-visualizer-theme="dark"] .studio-command-form select {
      color: var(--text);
      background-color: #111c2e;
      border-color: #52657d;
    }
    :root[data-visualizer-theme="dark"] select option { color: #e5eefb; background-color: #111c2e; }
    :root[data-visualizer-theme="dark"] .button:disabled,
    :root[data-visualizer-theme="dark"] .run-card:disabled {
      color: #aab8cb;
      background-color: #263449;
      border-color: #52657d;
      opacity: 1;
    }
    :root[data-visualizer-theme="dark"] .studio-selection-tabstrip .button,
    :root[data-visualizer-theme="dark"] .segmented .button,
    :root[data-visualizer-theme="dark"] .console-tabs .button { color: #c7d3e3; }
    :root[data-visualizer-theme="dark"] .studio-selection-tabstrip .button.active,
    :root[data-visualizer-theme="dark"] .segmented .button.active,
    :root[data-visualizer-theme="dark"] .console-tabs .button.active {
      color: #e8f7ff;
      border-color: #3285a1;
      background: #12354b;
    }
    :root[data-visualizer-theme="dark"] .button:focus-visible,
    :root[data-visualizer-theme="dark"] input:focus-visible,
    :root[data-visualizer-theme="dark"] textarea:focus-visible,
    :root[data-visualizer-theme="dark"] select:focus-visible {
      outline: 2px solid #67d5ed;
      outline-offset: 2px;
    }
    :root .studio-index-section-heading strong { color: var(--text); }

    /* Workbench layout baseline: keep the page frame stable while each editing
       surface owns its own scroll region. These rules intentionally sit last so
       they provide one consistent contract across the older panel variants. */
    .shell.content {
      grid-template-rows: auto auto minmax(0, 1fr) auto;
      gap: 0;
    }
    .shell.content > .top-nav,
    .shell.content > .flash,
    .shell.content > .main-stage { margin-bottom: 0; }
    .top-nav {
      border-radius: 0 0 var(--radius) var(--radius);
      padding: 10px 14px;
    }
    .top-nav-row-primary {
      grid-template-columns: minmax(180px, 0.34fr) minmax(0, 1fr) auto;
      align-items: center;
    }
    .top-nav-brand,
    .top-nav-center,
    .top-nav-actions { min-width: 0; }
    .top-nav-actions { align-self: stretch; align-items: center; }
    .console-tabs { align-items: stretch; }
    .console-tabs .button { min-height: 32px; }
    .main-stage { overflow: auto; }
    .stage-stack {
      height: auto;
      min-height: 100%;
      padding: 14px;
      gap: 14px;
      align-content: start;
      grid-auto-rows: max-content;
      overflow: visible;
    }
    .card { min-width: 0; border-radius: 10px; }
    .card > header,
    .card > .body { min-width: 0; }
    #console-panel-build,
    #console-panel-build > .card,
    #console-panel-build > .card > .body,
    #console-panel-build .build-ide-shell,
    #console-panel-build .build-ide-body { min-height: 0; }
    #console-panel-build > .card > .body { overflow: visible; }
    .build-ide-body { overflow: visible; }
    .build-control-primary {
      grid-template-columns: minmax(0, 1fr) minmax(220px, auto);
      align-items: center;
    }
    .studio-bridge-layout { gap: 14px; }
    .studio-design-header {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-rows: auto auto auto;
      gap: 12px 18px;
      padding: 16px 18px;
      align-items: start;
    }
    .studio-design-header-copy { grid-column: 1; grid-row: 1; }
    .studio-design-header-actions {
      grid-column: 2;
      grid-row: 1;
      align-items: center;
      justify-content: flex-end;
    }
    .studio-design-steps {
      grid-column: 1 / -1;
      grid-row: 2;
      min-width: 0;
    }
    .studio-design-metrics {
      grid-column: 1 / -1;
      grid-row: 3;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      gap: 0;
    }
    .studio-design-metrics div { flex: 0 1 120px; min-width: 0; }
    .studio-canvas-shell {
      min-height: clamp(500px, 66dvh, 780px);
      height: clamp(500px, 66dvh, 780px);
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface-inset);
    }
    .studio-canvas-toolbar {
      padding: 8px 10px;
      background: var(--surface-section);
    }
    .studio-canvas-toolbar > div { min-width: 0; }
    .studio-graph-root { padding: 10px; min-width: 0; }
    .studio-selection-overlay { padding: 8px 8px 8px 8px; }
    .studio-selection-dialog { border-radius: 10px; }
    .studio-selection-header { min-height: 48px; align-items: center; padding: 8px 10px; }
    .studio-selection-tabstrip { margin: 8px 10px 0; }
    .studio-selection-body { padding: 8px 10px 10px; }

    @media (max-width: 1180px) {
      .top-nav-row-primary { grid-template-columns: minmax(0, 1fr) auto; }
      .top-nav-center { grid-column: 1 / -1; grid-row: 2; }
      .stage-stack { padding: 12px; }
      .studio-canvas-shell { height: auto; min-height: 700px; }
    }
    @media (max-width: 720px) {
      .top-nav { border-radius: 0 0 10px 10px; }
      .top-nav-row-primary { grid-template-columns: minmax(0, 1fr); }
      .top-nav-center,
      .top-nav-actions { grid-column: 1; }
      .top-nav-center { grid-row: 2; }
      .top-nav-actions { grid-row: 3; }
      .stage-stack { padding: 10px; gap: 10px; }
      .build-control-primary { grid-template-columns: 1fr; }
      .studio-design-header {
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 10px 12px;
        padding: 14px;
      }
      .studio-design-header-actions { grid-column: 2; grid-row: 1; }
      .studio-design-steps { grid-column: 1 / -1; grid-row: 2; overflow-x: auto; padding-bottom: 2px; }
      .studio-design-metrics { grid-column: 1 / -1; grid-row: 3; }
      .studio-canvas-shell {
        height: min(760px, calc(100dvh - 220px));
        min-height: 520px;
      }
      .studio-graph-root { padding: 6px; }
      .studio-selection-overlay { padding: 8px; }
    }
    @media (max-width: 480px) {
      .stage-stack { padding: 8px; gap: 8px; }
      .studio-design-header-copy h2 { font-size: 19px; }
      .studio-design-header-copy p { display: block; font-size: 12px; }
      .studio-design-header-actions { gap: 4px; }
      .studio-design-header-actions .studio-design-revision { max-width: 44vw; }
      .studio-design-header-actions .studio-design-revision small { display: none; }
      .studio-design-metrics div { flex-basis: 0; padding-right: 10px; }
      .studio-canvas-shell {
        height: min(700px, calc(100dvh - 190px));
        min-height: 480px;
      }
      .studio-canvas-toolbar { padding: 6px; }
      .studio-graph-selection-label { max-width: 70vw; }
      .brand-lockup .project-name { font-size: 16px; max-width: 58vw; }
    }
    @media (max-width: 900px) and (orientation: landscape) {
      .top-nav { padding: 7px 10px; }
      .stage-stack { padding: 8px 10px; }
      .studio-design-header { padding: 10px 12px; }
      .studio-design-header-copy p { display: none; }
      .studio-design-steps { padding-top: 0; }
      .studio-design-metrics { padding-top: 7px; }
      .studio-canvas-shell { height: calc(100dvh - 178px); min-height: 360px; }
      .studio-selection-overlay { padding: 6px; }
    }
    @media (max-width: 720px) {
      .studio-graph-toolbar-main {
        flex: 1 1 auto;
        flex-wrap: nowrap;
        max-width: calc(100% - 20px);
        overflow-x: auto;
        overscroll-behavior-x: contain;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        width: auto;
      }
      .studio-graph-toolbar-group {
        flex: 0 0 auto;
        flex-wrap: nowrap;
        max-width: none;
      }
    }
    @media (max-width: 900px) and (orientation: landscape) {
      .studio-graph-toolbar-main {
        flex-wrap: wrap;
        overflow: hidden;
        align-content: flex-start;
      }
      .studio-graph-toolbar-group {
        flex: 1 1 auto;
        flex-wrap: wrap;
        max-width: 100%;
      }
    }
    /* The design header rule above intentionally resets the shell height for
       auto-sized cards. Restore a real canvas height after that rule, including
       the collapsed-inspector variant used on first load. */
    .studio-graph-column.has-design-header > .studio-canvas-shell,
    .studio-graph-column.has-design-header > .studio-canvas-shell.has-collapsed-selection {
      height: clamp(500px, 66dvh, 780px);
      min-height: clamp(500px, 66dvh, 780px);
    }
    @media (max-width: 720px) {
      .studio-graph-column.has-design-header > .studio-canvas-shell,
      .studio-graph-column.has-design-header > .studio-canvas-shell.has-collapsed-selection {
        height: min(760px, calc(100dvh - 220px));
        min-height: 520px;
      }
    }
    @media (max-width: 480px) {
      .studio-graph-column.has-design-header > .studio-canvas-shell,
      .studio-graph-column.has-design-header > .studio-canvas-shell.has-collapsed-selection {
        height: min(700px, calc(100dvh - 190px));
        min-height: 480px;
      }
    }
    @media (max-width: 900px) and (orientation: landscape) {
      .studio-graph-column.has-design-header > .studio-canvas-shell,
      .studio-graph-column.has-design-header > .studio-canvas-shell.has-collapsed-selection {
        height: calc(100dvh - 178px);
        min-height: 360px;
      }
    }
    /* Let each design workspace row shrink to the status bar boundary. */
    body.show-build-workspace .main-stage,
    body.show-build-workspace .stage-stack,
    body.show-build-workspace #console-panel-build,
    body.show-build-workspace #console-panel-build > article,
    body.show-build-workspace #console-panel-build > article > .body,
    body.show-build-workspace .build-ide-shell,
    body.show-build-workspace .build-ide-body {
      min-height: 0;
      height: 100%;
    }
    body.show-build-workspace .stage-stack {
      grid-template-rows: minmax(0, 1fr);
      padding: 0;
      overflow: hidden;
    }
    @media (min-width: 901px) {
      body.show-build-workspace .stage-stack { padding-inline: 15px; }
    }
    body.show-build-workspace .main-stage { overflow: hidden; }
    body.show-build-workspace #console-panel-build,
    body.show-build-workspace #console-panel-build > article,
    body.show-build-workspace #console-panel-build > article > .body {
      display: grid;
      grid-template-rows: minmax(0, 1fr);
    }
    body.show-build-workspace #console-panel-build > article {
      grid-template-rows: auto minmax(0, 1fr);
      border-radius: 0;
    }
    body.show-build-workspace #console-panel-build > article > .body {
      overflow: hidden;
      padding: 0;
    }
    body.show-build-workspace .build-ide-body { overflow: hidden; }
    body.show-build-workspace .studio-graph-column:not(.has-design-header) {
      grid-template-rows: minmax(0, 1fr);
    }
    body.show-build-workspace .studio-graph-column > .studio-canvas-shell {
      height: 100%;
      min-height: 0;
    }
    body.show-build-workspace .studio-graph-column.has-design-header { gap: 4px; }
    body.show-build-workspace .studio-graph-column.has-design-header > .studio-canvas-shell,
    body.show-build-workspace .studio-graph-column.has-design-header > .studio-canvas-shell.has-collapsed-selection {
      height: 100%;
      min-height: 0;
    }
    .sidebar-toggle { display: none; }
    @media (max-width: 1180px) {
      .sidebar-toggle {
        display: inline-grid;
        place-items: center;
        position: absolute;
        z-index: 2;
        top: 14px;
        right: -22px;
        width: 28px;
        min-width: 28px;
        height: 36px;
        min-height: 36px;
        padding: 0;
        border-radius: 0 7px 7px 0;
        font-size: 20px;
        line-height: 1;
      }
      .sidebar {
        display: block;
        transform: translateX(calc(-100% + 22px));
        transition: transform 180ms ease;
      }
      body.drawer-open .sidebar { transform: translateX(0); }
      body:not(.show-run-sidebar) .sidebar { display: none; }
    }
    @media (max-width: 720px) {
      body.show-build-workspace .studio-graph-column.has-design-header > .studio-canvas-shell,
      body.show-build-workspace .studio-graph-column.has-design-header > .studio-canvas-shell.has-collapsed-selection {
        min-height: 360px;
      }
      body.show-build-workspace .studio-graph-column.has-design-header > .studio-canvas-shell,
      body.show-build-workspace .studio-graph-column.has-design-header > .studio-canvas-shell.has-collapsed-selection {
        height: 100%;
      }
    }

    /* Window Drag Region for Electron */
    .window-drag-region {
      -webkit-app-region: drag;
    }
    .window-drag-region button,
    .window-drag-region a,
    .window-drag-region input,
    .window-drag-region select,
    .window-drag-region [role="tab"],
    .window-drag-region [role="button"] {
      -webkit-app-region: no-drag;
    }

    /* Studio Inspector Drawer */
    .studio-inspector-drawer {
      position: fixed;
      top: 56px;
      right: 0;
      bottom: 36px;
      width: min(460px, 92vw);
      background: var(--surface-panel);
      border-left: 1px solid var(--border);
      box-shadow: -8px 0 32px rgba(0, 0, 0, 0.28);
      z-index: 100;
      display: flex;
      flex-direction: column;
      transform: translateX(0);
      transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease;
    }
    .studio-inspector-drawer[hidden] {
      display: none !important;
      transform: translateX(100%);
      opacity: 0;
    }
    .studio-replay-controls {
      position: absolute;
      z-index: 8;
      left: 50%;
      bottom: 12px;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 6px;
      max-width: calc(100% - 24px);
      padding: 6px 8px;
      background: var(--surface-panel);
      border: 1px solid var(--border);
      border-radius: 6px;
      box-shadow: 0 3px 12px rgba(0, 0, 0, 0.18);
    }
    .studio-replay-controls input[type="range"] { width: clamp(90px, 20vw, 240px); min-width: 0; }
    .studio-replay-controls output { min-width: 56px; text-align: right; font: 11px monospace; color: var(--muted); }
    .inspector-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--surface-section);
    }
    .inspector-header-info {
      display: flex;
      align-items: center;
      gap: 8px;
      overflow: hidden;
    }
    .inspector-badge {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 2px 6px;
      border-radius: 4px;
      background: var(--accent-soft);
      color: var(--accent);
      border: 1px solid var(--accent);
    }
    .inspector-title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .inspector-tabs {
      display: flex;
      padding: 8px 16px;
      gap: 6px;
      background: var(--surface-inset);
      border-bottom: 1px solid var(--border);
    }
    .inspector-tabs button {
      flex: 1;
      padding: 4px 8px;
      font-size: 12px;
      border-radius: var(--radius-sm);
    }
    .inspector-body {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .inspector-section-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 6px;
    }
    .inspector-dependency-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 12px;
      background: var(--surface-section);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      cursor: pointer;
      transition: background 120ms ease, border-color 120ms ease;
    }
    .inspector-dependency-card:hover {
      background: var(--accent-soft);
      border-color: var(--accent);
    }

    /* Multi-Agent Conversation Bubbles */
    .conversation-chat-stream {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 12px 8px;
    }
    .chat-bubble-row {
      display: flex;
      gap: 10px;
      max-width: 92%;
      animation: chat-bubble-in 180ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes chat-bubble-in {
      from { opacity: 0; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .chat-bubble-row.is-agent {
      align-self: flex-start;
    }
    .chat-bubble-row.is-user {
      align-self: flex-end;
      flex-direction: row-reverse;
    }
    .chat-bubble-row.is-system {
      align-self: center;
      max-width: 96%;
    }
    .chat-avatar {
      width: 32px;
      height: 32px;
      min-width: 32px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 700;
      color: #ffffff;
      object-fit: cover;
      background: var(--accent-soft);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.16);
      user-select: none;
    }
    .chat-avatar.is-user {
      background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
    }
    .chat-bubble-card {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--surface-section);
      border: 1px solid var(--border);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
      position: relative;
    }
    .chat-bubble-row.is-agent .chat-bubble-card {
      border-left: 3.5px solid var(--role-accent, var(--accent));
      background: var(--surface-section);
    }
    .chat-bubble-row.is-user .chat-bubble-card {
      background: var(--accent-soft);
      border-color: var(--accent);
      border-top-right-radius: 4px;
    }
    .chat-bubble-row.is-system .chat-bubble-card {
      background: var(--surface-inset);
      border-style: dashed;
      padding: 6px 16px;
      border-radius: 20px;
      text-align: center;
    }
    .chat-bubble-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }
    .chat-bubble-sender {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
      color: var(--text);
    }
    .chat-bubble-time {
      font-size: 11px;
      color: var(--muted);
    }
    .bubble-focus-btn {
      background: transparent;
      border: none;
      cursor: pointer;
      font-size: 13px;
      padding: 2px 4px;
      border-radius: 4px;
      opacity: 0.7;
      transition: opacity 120ms ease, transform 120ms ease;
    }
    .bubble-focus-btn:hover {
      opacity: 1;
      transform: scale(1.15);
    }
    .agent-thought-block {
      border: 1px solid rgba(148, 163, 184, 0.18);
      border-radius: 8px;
      background: var(--surface-inset);
      padding: 6px 10px;
      margin: 4px 0;
      font-size: 12px;
    }
    .agent-thought-block summary {
      cursor: pointer;
      font-weight: 600;
      color: var(--muted);
      display: flex;
      align-items: center;
      gap: 6px;
      user-select: none;
    }
    .agent-thought-block summary:hover {
      color: var(--accent);
    }
    .agent-thought-block .thought-sparkle {
      color: #f59e0b;
    }
    .agent-thought-block .thought-time {
      font-size: 11px;
      font-weight: normal;
      color: var(--muted);
      margin-left: auto;
    }
    .agent-thought-block .thought-body {
      padding-top: 6px;
      color: var(--muted);
      white-space: pre-wrap;
      line-height: 1.5;
    }
    .agent-tool-call {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--surface-inset);
      border: 1px solid var(--border);
      font-size: 12px;
      margin: 4px 0;
    }
    .agent-tool-call .tool-call-header {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
    }
    .agent-tool-call .tool-call-status {
      margin-left: auto;
      font-size: 11px;
      color: var(--ok);
    }
    .agent-tool-call pre {
      margin: 0;
      padding: 6px;
      border-radius: 4px;
      background: rgba(0, 0, 0, 0.2);
      font-size: 11px;
      overflow-x: auto;
    }
    .chat-bubble-content {
      font-size: 13px;
      line-height: 1.6;
      word-break: break-word;
      white-space: pre-wrap;
    }
    .chat-bubble-meta {
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }

    /* Runtime Node Metric Pill & Animations */
    .studio-node-metric-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid rgba(56, 189, 248, 0.35);
      color: #38bdf8;
      font-size: 10px;
      font-family: monospace;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
    }
    :root[data-visualizer-theme="light"] .studio-node-metric-pill {
      background: rgba(255, 255, 255, 0.92);
      border-color: rgba(27, 118, 98, 0.3);
      color: #1b7662;
    }
    @keyframes studio-pulse-ring {
      0% { box-shadow: 0 0 0 0 rgba(56, 189, 248, 0.6); }
      70% { box-shadow: 0 0 0 10px rgba(56, 189, 248, 0); }
      100% { box-shadow: 0 0 0 0 rgba(56, 189, 248, 0); }
    }
    .is-runtime-active .studio-node-body {
      animation: studio-pulse-ring 2s infinite cubic-bezier(0.4, 0, 0.6, 1);
    }
    @media (prefers-reduced-motion: reduce) {
      .chat-bubble-row { animation: none; }
      .is-runtime-active .studio-node-body { animation: none; }
      .studio-inspector-drawer { transition: none; }
    }
`;
}
