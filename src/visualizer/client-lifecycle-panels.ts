type Translator = (key: string, vars?: Record<string, unknown>, fallback?: string) => string;
type RoleAvatarDataUri = (teamKey: string, roleId: string, attempt?: number, avatarSet?: string) => string;
import { roleColorForId } from "./role-color.js";

export function renderLoadingSkeletonHtml(args: {
  label: string;
  rows?: number;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { label, rows = 3, t, escapeText } = args;
  const safeRows = Math.max(1, Math.min(Number.isFinite(rows) ? Math.floor(rows) : 3, 6));
  return [
    '<div class="loading-skeleton" role="status" aria-live="polite" aria-busy="true">',
    '<span class="sr-only">' + escapeText(label || t("state.loading", undefined, "Loading")) + '</span>',
    ...Array.from({ length: safeRows }, (_item, index) =>
      '<div class="skeleton-line skeleton-line-' + String(index + 1) + '"></div>'
    ),
    '</div>'
  ].join("");
}

export function renderWorkspaceEmptyStateHtml(args: {
  kind: string;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { kind, t, escapeText } = args;
  const title = kind === "validate"
    ? t("workspace.validateUnavailableTitle", undefined, "Initialize the current directory before validating a release.")
    : kind === "operate"
      ? t("workspace.operateUnavailableTitle", undefined, "No project or runs are available yet.")
      : kind === "build"
        ? t("workspace.buildUnavailableTitle", undefined, "This directory is not initialized as an OGSystem project yet.")
        : t("workspace.projectUnavailableTitle", undefined, "This directory is not initialized as an OGSystem project.");
  const hint = t("workspace.createOrLoadHint", undefined, "Open Project and initialize this directory to start building.");
  return '<div class="event"><div class="event-top"><span>' + escapeText(t("common.empty", undefined, "empty")) +
    '</span><span>' + escapeText(t("nav.lifecycle.project", undefined, "Project")) + '</span></div><strong>' +
    escapeText(title) + '</strong><div class="hint">' + escapeText(hint) + '</div></div>';
}

export function renderOperateTabsHtml(args: {
  operateTab: string;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { operateTab, t, escapeText } = args;
  const tabs = [
    ["overview", "operate-tabpanel-overview", t("operate.tab.flow", undefined, "Flow"), t("operate.tabHint.flow", undefined, "Step inputs, outputs, and handoffs")],
    ["operations", "operate-tabpanel-recovery operate-tabpanel-reviews console-panel-ops console-panel-logs console-panel-artifacts", t("operate.tab.operations", undefined, "Operations"), t("operate.tabHint.operations", undefined, "Reviews, recovery, logs, and artifacts")]
  ];
  return tabs.map(([id, panelId, label, hint]) =>
    '<button class="button subtle ' + (operateTab === id ? "active" : "") +
    '" id="operate-tab-' + escapeText(id) +
    '" data-operate-tab="' + escapeText(id) +
    '" role="tab" aria-controls="' + escapeText(panelId) +
    '" aria-selected="' + escapeText(String(operateTab === id)) +
    '" aria-pressed="' + escapeText(String(operateTab === id)) +
    '" tabindex="' + escapeText(operateTab === id ? "0" : "-1") +
    '" title="' + escapeText(hint) +
    '">' + escapeText(label) + '</button>'
  ).join("");
}

export function renderPendingReviewBannerHtml(args: {
  count: number;
  roleId?: string;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { count, roleId, t, escapeText } = args;
  if (count <= 0) return "";
  return [
    '<div class="review-pending-banner" role="status">',
    '<div><strong>' + escapeText(t("review.pendingBannerTitle", { count: String(count) }, "{count} pending human review(s)")) + '</strong>',
    roleId ? '<span>' + escapeText(t("review.pendingBannerRole", { roleId }, "Role {roleId} is waiting for review.")) + '</span>' : "",
    '</div>',
    '<button type="button" class="button warn compact" id="banner-jump-review">' + escapeText(t("review.pendingBannerAction", undefined, "Review now")) + '</button>',
    '</div>'
  ].join("");
}

export function renderFlowTraceHtml(args: {
  projection: Record<string, any> | null | undefined;
  graph: Record<string, any> | null | undefined;
  t: Translator;
  escapeText: (value: unknown) => string;
  statusClass: (value: string) => string;
  displayUiToken: (value: unknown, t: Translator) => string;
  formatTime: (value: unknown) => string;
  selectedRoleId?: string;
}): string {
  const { projection, graph, t, escapeText, statusClass, displayUiToken, formatTime } = args;
  const items = Array.isArray(projection?.items) ? projection.items : [];
  const edges = Array.isArray(graph?.graph?.edges) ? graph.graph.edges : [];
  const executions = items
    .filter((item: Record<string, any>) => item.roleId && item.kind === "role_message" && item.type === "audit")
    .sort((left: Record<string, any>, right: Record<string, any>) => (left.source?.cursor ?? 0) - (right.source?.cursor ?? 0));
  const contentOf = (item: Record<string, any>): string => {
    const text = String(item.content?.text ?? "");
    const match = text.match(/^event=[^|]+\|\s*content=([\s\S]*?)(?:\s*\|\s*data=|$)/);
    return match ? match[1].trim() : text;
  };
  const inputSources = (item: Record<string, any>, index: number): Array<{ roleId: string; event: string; text: string }> => {
    const incoming = edges.filter((edge: Record<string, any>) => edge.target === item.roleId);
    if (incoming.some((edge: Record<string, any>) => edge.source === "__system_start__") && index === 0) {
      return [{ roleId: t("flow.start", undefined, "Start"), event: "", text: String(projection?.input?.text ?? "") }].filter((source) => source.text);
    }
    return incoming
      .filter((edge: Record<string, any>) => edge.source !== "__system_start__")
      .map((edge: Record<string, any>) => {
        const candidates = executions.slice(0, index).filter((candidate: Record<string, any>) =>
          candidate.roleId === edge.source && (!edge.eventType || candidate.event === edge.eventType)
        );
        const source = candidates.at(-1) ?? executions.slice(0, index).filter((candidate: Record<string, any>) => candidate.roleId === edge.source).at(-1);
        return source ? { roleId: source.roleId, event: source.event || edge.eventType || "", text: contentOf(source) } : null;
      })
      .filter((source: { roleId: string; event: string; text: string } | null): source is { roleId: string; event: string; text: string } => Boolean(source?.text));
  };
  if (!executions.length) {
    return '<div class="hint">' + escapeText(projection
      ? t("flow.noSteps", undefined, "No role execution details are available for this run.")
      : t("flow.unavailable", undefined, "Flow details are unavailable.")) + '</div>';
  }
  const steps = executions.map((item: Record<string, any>, index: number) => {
    const sources = inputSources(item, index);
    const targets = edges.filter((edge: Record<string, any>) => edge.source === item.roleId && (!item.event || edge.eventType === item.event));
    const inputHtml = sources.length
      ? sources.map((source) => '<div class="flow-message"><div class="flow-message-meta"><code>' + escapeText(source.roleId) + '</code>' + (source.event ? ' · <code>' + escapeText(source.event) + '</code>' : '') + '</div><p>' + escapeText(source.text) + '</p></div>').join("")
      : '<div class="hint">' + escapeText(t("flow.inputUnavailable", undefined, "Upstream input was not captured.")) + '</div>';
    const output = contentOf(item);
    const route = targets.map((edge: Record<string, any>) => '<code>' + escapeText(edge.eventType || item.event || "") + '</code> → <span>' + escapeText(edge.target === "__system_end__" ? t("flow.end", undefined, "End") : edge.target) + '</span>').join(" · ");
    const branch = item.branchId ? '<code>' + escapeText(item.branchId) + '</code>' : "";
    const duration = Number.isFinite(item.durationMs) ? Math.round(item.durationMs) + " ms" : "";
    const loopIteration = Number(item.loopIteration);
    const inLoop = Number.isFinite(loopIteration) && loopIteration > 0;
    const roleColor = roleColorForId(String(item.roleId));
    const darkRoleColor = roleColorForId(String(item.roleId), "dark");
    const selected = args.selectedRoleId === item.roleId;
    return '<article class="flow-step' + (selected ? ' is-role-focus' : '') + (inLoop ? ' is-loop-step' : '') + '" data-flow-role="' + escapeText(item.roleId) + '"' + (inLoop ? ' data-loop-iteration="' + escapeText(loopIteration) + '"' : '') + ' style="--flow-role-accent-light:' + roleColor.accent + ';--flow-role-fill-light:' + roleColor.fill + ';--flow-role-accent-dark:' + darkRoleColor.accent + ';--flow-role-fill-dark:' + darkRoleColor.fill + '">' +
      '<header class="flow-step-head"><div><span class="flow-step-index">' + String(index + 1).padStart(2, "0") + '</span><button type="button" class="flow-role-select" data-flow-role-focus="' + escapeText(item.roleId) + '"><code>' + escapeText(item.roleId) + '</code></button></div><div class="flow-step-meta">' + (inLoop ? '<span class="flow-step-loop">' + escapeText(t("flow.loopRound", { count: String(loopIteration) }, "loop {count}")) + '</span>' : '') + '<span class="status ' + escapeText(statusClass(String(item.status || "unknown"))) + '">' + escapeText(displayUiToken(item.status || "unknown", t)) + '</span><span>' + escapeText(duration) + '</span></div></header>' +
      '<div class="flow-step-io"><section><h4>' + escapeText(t("flow.input", undefined, "Input")) + '</h4>' + inputHtml + '</section><section><h4>' + escapeText(t("flow.output", undefined, "Output")) + '</h4><div class="flow-message"><p>' + escapeText(output || t("flow.outputUnavailable", undefined, "Output was not captured.")) + '</p></div></section></div>' +
      '<details class="flow-step-detail" data-flow-role-io="' + escapeText(item.roleId) + '"' + (item.branchId ? ' data-flow-branch-id="' + escapeText(item.branchId) + '"' : '') + (inLoop ? ' data-flow-loop-iteration="' + escapeText(loopIteration) + '"' : '') + '><summary>' + escapeText(t("flow.fullIo", undefined, "Full captured input and output")) + '</summary><div class="flow-step-detail-body"><div class="hint">' + escapeText(t("flow.fullIoHint", undefined, "Load the complete captured Role I/O and structured result.")) + '</div></div></details>' +
      '<footer class="flow-step-route"><span>' + escapeText(t("flow.handoff", undefined, "Handoff")) + '</span><span>' + (route || '<code>' + escapeText(item.event || "") + '</code> → <code>' + escapeText(t("flow.terminal", undefined, "terminal")) + '</code>') + '</span><span>' + escapeText(branch) + '</span><time>' + escapeText(formatTime(item.at)) + '</time></footer>' +
      '</article>';
  }).join("");
  return '<div class="flow-trace">' + steps + '</div>';
}

export function renderWorkbenchStructureHtml(args: {
  structure: Record<string, any> | null | undefined;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { structure, t, escapeText } = args;
  if (!structure) {
    return '<div class="hint">' + escapeText(t("workbench.structurePending")) + '</div>';
  }
  return [
    '<div class="structure-list">',
    '<div class="event"><div class="event-top"><span>' + escapeText(t("common.system")) + '</span><span>' + escapeText(structure.systemVersion || "n/a") + '</span></div><strong>' + escapeText(structure.systemId || t("common.unknown")) + '</strong><div class="hint">' + escapeText(t("common.entry")) + ' ' + escapeText((structure.entryRoleIds || []).join(", ") || "n/a") + ' · ' + escapeText(t("common.roles")) + ' ' + escapeText(structure.roleCount || 0) + ' · ' + escapeText(t("studio.flows")) + ' ' + escapeText(structure.flowCount || 0) + '</div></div>',
    ...(structure.roles || []).map((role: Record<string, any>) =>
      '<div class="event"><div class="event-top"><span><code>' + escapeText(role.roleId) + '</code></span><span>' + escapeText(role.bindingKind) + '</span></div><strong>'
      + escapeText(role.reviewMode || role.joinMode || role.routingMode || t("project.standardRole"))
      + '</strong><div class="hint">'
      + escapeText([role.routingMode ? t("common.route") + " " + role.routingMode : "", role.joinMode ? t("common.join") + " " + role.joinMode : "", role.reviewMode ? t("common.review") + " " + role.reviewMode : ""].filter(Boolean).join(" · ") || t("project.noSpecialGraphMetadata"))
      + '</div></div>'
    ),
    ...(structure.flows || []).map((flow: Record<string, any>) =>
      '<div class="event"><div class="event-top"><span>' + escapeText(flow.fromRoleId === "__system_start__" ? t("flow.start", undefined, "Start") : flow.fromRoleId) + ' → ' + escapeText(flow.toRoleId === "__system_end__" ? t("flow.end", undefined, "End") : flow.toRoleId) + '</span><span>' + escapeText(flow.eventType) + '</span></div><strong>' + escapeText(flow.label || flow.eventType) + '</strong></div>'
    ),
    '</div>'
  ].join("");
}

export function renderWorkbenchStatusHtml(args: {
  dirty: boolean;
  entryRoleIds: string[];
  lastDryRunId: string;
  validation: Record<string, any> | null | undefined;
  diagnostics: Array<unknown>;
  hasDraft: boolean;
  authoringDraftStatus?: string;
  validating: boolean;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { dirty, entryRoleIds, lastDryRunId, validation, diagnostics, hasDraft, authoringDraftStatus, validating, t, escapeText } = args;
  const renderPill = (label: string, options?: { code?: string; warn?: boolean; className?: string; title?: string }): string => {
    const className = ["pill", "pill-compact", options?.warn ? "warn" : "", options?.className || ""]
      .filter(Boolean)
      .join(" ");
    const title = options?.title ? ' title="' + escapeText(options.title) + '"' : "";
    return '<span class="' + className + '"' + title + '><span class="pill-label">' + escapeText(label) + '</span>' +
      (options?.code ? '<code>' + escapeText(options.code) + '</code>' : "") +
      '</span>';
  };
  const validationPill = validating
    ? renderPill(t("workbench.validating"), {
        warn: true,
        className: "workbench-status-progress"
      })
    : validation
      ? renderPill(validation.ok ? t("workbench.validationOk") : t("workbench.diagnostics", { count: diagnostics.length }), {
          warn: Boolean(!validation.ok),
          className: "workbench-status-validation"
        })
      : renderPill(t("workbench.validationPending"), {
          className: "workbench-status-validation"
        });
  return [
    renderPill(dirty ? t("workbench.systemUnsaved") : t("workbench.systemSaved"), {
      warn: dirty,
      className: "workbench-status-sync"
    }),
    renderPill(t(`studio.graph.authoringDraft.${authoringDraftStatus || "unsaved"}`), {
      warn: authoringDraftStatus !== "saved",
      className: "workbench-status-authoring-draft"
    }),
    authoringDraftStatus === "stale"
      ? '<button type="button" class="button subtle" id="workbench-restore-authoring-draft">' + escapeText(t("studio.graph.restoreDraft", undefined, "Restore saved Studio draft")) + '</button>'
      : "",
    renderPill(t("workbench.entryRole", undefined, "entry"), {
      code: entryRoleIds.join(", ") || "n/a",
      className: "workbench-status-entry",
      title: t("workbench.entryRole", undefined, "entry") + " " + (entryRoleIds.join(", ") || "n/a")
    }),
    validationPill,
    hasDraft ? renderPill(t("workbench.draftCached"), {
      warn: true,
      className: "workbench-status-draft"
    }) : "",
    lastDryRunId ? renderPill(t("build.lastDryRun", undefined, "Last dry run"), {
      code: lastDryRunId,
      className: "workbench-status-last-run",
      title: t("build.lastDryRun", undefined, "Last dry run") + " " + lastDryRunId
    }) : ""
  ].filter(Boolean).join("");
}

export function renderWorkbenchModeTabsHtml(args: {
  buildMode: string;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  void args;
  return "";
}

export function renderWorkbenchViewTabsHtml(args: {
  buildMode: string;
  workbenchView: string;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { workbenchView, t, escapeText } = args;
  const currentView = workbenchView === "source" ? "source" : "bridge";
  const nextView = currentView === "source" ? "bridge" : "source";
  const currentLabel = currentView === "source"
    ? t("workbench.source", undefined, "Source")
    : t("workbench.graph", undefined, "Graph");
  const nextLabel = nextView === "source"
    ? t("workbench.source", undefined, "Source")
    : t("workbench.graph", undefined, "Graph");
  const switchLabel = nextView === "source"
    ? t("workbench.switchToSource", undefined, "Switch to Source")
    : t("workbench.switchToGraph", undefined, "Switch to Graph");
  return '<button type="button" class="button subtle workbench-view-toggle" data-workbench-view-toggle data-workbench-view="' + escapeText(currentView) + '" aria-pressed="' + escapeText(String(currentView === "source")) + '" aria-label="' + escapeText(switchLabel) + '" title="' + escapeText(switchLabel) + '"><span class="workbench-view-option is-active">' + escapeText(currentLabel) + '</span><span class="workbench-view-divider" aria-hidden="true">/</span><span class="workbench-view-option">' + escapeText(nextLabel) + '</span></button>';
}

export function renderWorkbenchActionsHtml(args: {
  dirty: boolean;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { dirty, t, escapeText } = args;
  return [
    '<button class="button" id="build-validate">' + escapeText(t("action.validate", undefined, "Validate")) + '</button>',
    '<button class="button primary" id="build-save"' + (dirty ? "" : " disabled") + '>' + escapeText(t("action.save", undefined, "Save")) + '</button>'
  ].join("");
}

export function renderWorkbenchSourceActionControlsHtml(args: {
  dirty: boolean;
  hasDraft: boolean;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const { dirty, hasDraft, t, escapeText } = args;
  return [
    renderWorkbenchActionsHtml({ dirty, t, escapeText }),
    '<button class="button subtle" id="workbench-new-draft">' + escapeText(t("action.newDraft")) + '</button>',
    hasDraft ? '<button class="button subtle" id="workbench-recover-draft">' + escapeText(t("action.recoverDraft")) + '</button>' : "",
    dirty ? '<button class="button subtle" id="workbench-revert">' + escapeText(t("action.revertToDisk")) + '</button>' : ""
  ].filter(Boolean).join("");
}

export function renderWorkbenchModeBodyHtml(args: {
  buildMode: string;
  workbenchView: string;
  dirty: boolean;
  workbenchSavedPath: string;
  lastDryRunId: string;
  hasDraft: boolean;
  workbenchSource: string;
  workbenchRunDraft?: Record<string, any> | null | undefined;
  workbenchRunDraftErrors?: Record<string, any> | null | undefined;
  actionBusy?: boolean;
  t: Translator;
  escapeText: (value: unknown) => string;
}): string {
  const {
    workbenchView,
    dirty,
    hasDraft,
    workbenchSource,
    t,
    escapeText
  } = args;
  if (workbenchView === "source") {
    return [
      '<div class="studio-source-panel">',
      '<div class="workbench-source-actions">',
      '<div class="hint">' + escapeText(t("workbench.sourceActionsHint", undefined, "Draft actions only affect the current graph source until you save.")) + '</div>',
      '<div id="workbench-source-actions-controls" class="toolbar-group">',
      renderWorkbenchSourceActionControlsHtml({ dirty, hasDraft, t, escapeText }),
      '</div>',
      '</div>',
      '<textarea id="workbench-editor" class="editor" spellcheck="false" aria-label="' + escapeText(t("workbench.editorAriaLabel", undefined, "Graph source editor")) + '">' + escapeText(workbenchSource || "") + '</textarea>',
      '</div>'
    ].join("");
  }
  return "";
}

export function renderRunStatsHtml(args: {
  header: Record<string, any> | null | undefined;
  graphPayload: Record<string, any> | null | undefined;
  t: Translator;
  escapeText: (value: unknown) => string;
  displayUiToken: (value: unknown, t: Translator) => string;
}): string {
  const { header, graphPayload, t, escapeText, displayUiToken } = args;
  if (!header) {
    return "";
  }
  const status = header.hasWaitingHumanReview === true ? "waiting_review" : header.status;
  const statusKey = String(status || "unknown").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const cards = [
    ["status", t("stats.status"), displayUiToken(status, t)],
    ["mode", t("stats.mode"), displayUiToken(graphPayload?.simulation?.mode || header.runMode || "runtime", t)],
    ["transitions", t("stats.transitions"), header.transitionCount],
    ["active-branches", t("stats.activeBranches"), header.activeBranches],
    ["pending-reviews", t("stats.pendingReviews"), header.pendingReviewCount],
    ["recent-audits", t("stats.recentAudits"), header.recentAudits]
  ];
  return cards
    .map(([kind, label, value]) => `
      <div class="stat is-${kind}"${kind === "status" ? ` data-status="${escapeText(statusKey)}"` : ""}>
        <strong>${escapeText(value)}</strong>
        <span>${escapeText(label)}</span>
      </div>
    `)
    .join("");
}

export function renderTimelineEventHtml(args: {
  entry: Record<string, any>;
  escapeText: (value: unknown) => string;
  statusClass: (value: string) => string;
  displayUiToken: (value: unknown, t: Translator) => string;
  formatTime: (value: unknown) => string;
  t: Translator;
}): string {
  const { entry, escapeText, statusClass, displayUiToken, formatTime, t } = args;
  const record = entry.record || {};
  const type = record.type || "event";
  const role = record.roleId ? `<code>${escapeText(record.roleId)}</code>` : "";
  const branch = record.branchId ? `<code>${escapeText(record.branchId)}</code>` : "";
  const review = record.reviewId ? `<code>${escapeText(record.reviewId)}</code>` : "";
  const event = record.event ? `<code>${escapeText(record.event)}</code>` : "";
  const status = record.status ? `<span class="status ${statusClass(record.status)}">${escapeText(displayUiToken(record.status, t))}</span>` : "";
  return `<div class="event"><div class="event-top"><span>#${escapeText(entry.cursor)} ${escapeText(displayUiToken(type, t))}</span><span>${escapeText(formatTime(record.at))}</span></div><strong>${role} ${event} ${status}</strong><div class="hint">${branch} ${review}</div></div>`;
}

export function renderConversationHtml(args: {
  projection: Record<string, any> | null | undefined;
  t: Translator;
  escapeText: (value: unknown) => string;
  statusClass: (value: string) => string;
  displayUiToken: (value: unknown, t: Translator) => string;
  formatTime: (value: unknown) => string;
  teamKey?: string;
  roleAvatarDataUri?: RoleAvatarDataUri;
  avatarSet?: string;
}): string {
  const { projection, t, escapeText, statusClass, displayUiToken, formatTime, teamKey = "ogs", roleAvatarDataUri, avatarSet = "" } = args;
  const items = Array.isArray(projection?.items) ? projection.items : [];
  if (!items.length) {
    return '<div class="hint">' + escapeText(t("timeline.conversationEmpty", undefined, "No conversation items captured yet.")) + '</div>';
  }
  const rowsHtml = items.slice().reverse().map((item: Record<string, any>) => {
    const source = item.source || {};
    const sourceLocator = source.file === "state.json"
      ? "state.json@" + String(source.snapshotVersion ?? "?")
      : String(source.file || "event") + "#" + String(source.cursor ?? "?");
    const route = item.route || {};
    const routeLabel = route.channel ? String(route.channel) + " -> " + String(route.presentationChannel || "") : "";
    const routeDecision = item.kind === "route_decision"
      ? (item.status === "failed" ? "failed " + String(item.errorCode || "route selection") : "selected " + String(route.selectedFlowId || "") + " -> " + String(route.targetRoleId || "")) + (route.candidates?.length ? " / " + route.candidates.map((candidate: Record<string, any>) => String(candidate.flowId) + " p" + String(candidate.priority) + (candidate.matched === true ? " matched" : candidate.matched === false ? " not matched" : " not evaluated")).join(", ") : "")
      : "";
    const identity = [item.branchId, item.lineageId, item.loopIteration === undefined ? "" : "loop " + item.loopIteration]
      .filter(Boolean).join(" · ");
    const review = item.review ? "review " + String(item.review.reviewId) + " / " + String(item.review.reviewStatus) + (item.review.decision ? " / " + String(item.review.decision) : "") : "";
    const join = item.join ? "scope " + String(item.join.scopeId || item.join.joinRoleId) + " · " + String(item.join.mode) + (item.join.requiredCount === undefined ? "" : " threshold " + String(item.join.requiredCount)) + " · expected " + (item.join.expected || []).join(", ") + " · ready " + (item.join.ready || []).join(", ") + " · missing " + (item.join.missing || []).join(", ") + (item.join.timedOut ? " · timed out" : "") + (item.join.arrivedFromRoleId ? " · arrived from " + String(item.join.arrivedFromRoleId) : "") + (item.join.finalAction ? " · action " + String(item.join.finalAction) : "") + (item.join.reason ? " · reason " + String(item.join.reason) : "") + (item.join.failurePolicy ? " · failure policy " + String(item.join.failurePolicy) : "") : "";
    const meta = [identity, routeLabel, routeDecision, review, join, sourceLocator].filter(Boolean).join(" · ");

    const isUser = item.roleId === "user" || item.kind === "user_message";
    const isSystem = item.kind === "route_decision" || item.kind === "join_status" || item.kind === "join" || (!item.roleId && !item.content?.text);
    const bubbleType = isUser ? "is-user" : isSystem ? "is-system" : "is-agent";

    const roleId = String(item.roleId || "");
    const roleColors = roleId ? roleColorForId(roleId, "dark") : null;
    const monogram = roleId ? roleId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() : "";

    let rawText = String(item.content?.text || "");
    let thoughtText = "";
    const thoughtMatch = rawText.match(/<(?:thought|think)>([\s\S]*?)<\/(?:thought|think)>/i);
    if (thoughtMatch) {
      thoughtText = thoughtMatch[1].trim();
      rawText = rawText.replace(/<(?:thought|think)>[\s\S]*?<\/(?:thought|think)>/i, "").trim();
    } else if (item.thought) {
      thoughtText = String(item.thought).trim();
    }

    const thoughtHtml = thoughtText
      ? '<details class="agent-thought-block">' +
          '<summary><span class="thought-sparkle">✦</span> ' + escapeText(t("studio.chat.thought", undefined, "Thinking Process")) +
          (item.durationMs ? ' <span class="thought-time">' + escapeText(String(item.durationMs)) + 'ms</span>' : "") + '</summary>' +
          '<div class="thought-body">' + escapeText(thoughtText) + '</div>' +
        '</details>'
      : "";

    const toolCallHtml = item.toolCall || item.audit?.toolRef
      ? '<div class="agent-tool-call">' +
          '<div class="tool-call-header"><span>⚙</span> <span>' + escapeText(String(item.toolCall?.name || item.audit?.toolRef || "tool")) + '</span>' +
          (item.status ? '<span class="tool-call-status">' + escapeText(displayUiToken(item.status, t)) + '</span>' : '') + '</div>' +
          (item.toolCall?.args ? '<pre><code>' + escapeText(typeof item.toolCall.args === "string" ? item.toolCall.args : JSON.stringify(item.toolCall.args, null, 2)) + '</code></pre>' : '') +
        '</div>'
      : "";

    const contentHtml = rawText
      ? '<div class="chat-bubble-content conversation-content">' + escapeText(rawText) + (item.content?.truncated ? "..." : "") + '</div>'
      : "";

    const avatarSrc = roleAvatarDataUri && !isSystem
      ? roleAvatarDataUri(teamKey, roleId || (isUser ? "user" : "assistant"), 0, avatarSet)
      : "";
    const avatarHtml = isSystem
      ? ''
      : avatarSrc
        ? '<img class="chat-avatar' + (isUser ? ' is-user' : '') + '" src="' + escapeText(avatarSrc) + '" alt="" aria-hidden="true">'
        : isUser
          ? '<div class="chat-avatar is-user" aria-hidden="true">U</div>'
          : '<div class="chat-avatar" style="background: ' + (roleColors ? roleColors.accent : "var(--accent)") + ';" aria-hidden="true">' + escapeText(monogram || "A") + '</div>';

    const focusBtnHtml = roleId && !isUser
      ? '<button type="button" class="bubble-focus-btn" data-focus-role-id="' + escapeText(roleId) + '" title="' + escapeText(t("action.focusRole", undefined, "Focus role in graph")) + '">📍</button>'
      : "";

    return '<div class="event conversation-item chat-bubble-row ' + bubbleType + '" data-conversation-item-id="' + escapeText(item.itemId) + '">' +
      avatarHtml +
      '<div class="chat-bubble-card"' + (roleColors ? ' style="--role-accent: ' + roleColors.accent + ';"' : "") + '>' +
        '<div class="chat-bubble-header event-top">' +
          '<div class="chat-bubble-sender">' +
            (roleId ? '<code>' + escapeText(roleId) + '</code>' : '<span>' + escapeText(item.kind || "system") + '</span>') +
            (item.event ? ' <code>' + escapeText(item.event) + '</code>' : '') +
            focusBtnHtml +
          '</div>' +
          '<div class="chat-bubble-time">' +
            '<span class="status ' + escapeText(statusClass(String(item.status || "unknown"))) + '">' + escapeText(displayUiToken(item.status || "unknown", t)) + '</span> ' +
            '<span>' + escapeText(formatTime(item.at)) + '</span>' +
          '</div>' +
        '</div>' +
        thoughtHtml +
        toolCallHtml +
        contentHtml +
        (meta ? '<div class="hint chat-bubble-meta">' + escapeText(meta) + '</div>' : "") +
      '</div></div>';
  }).join("");

  return '<div class="conversation-chat-stream">' + rowsHtml + '</div>';
}

export function renderTimelineHtml(args: {
  events: Array<Record<string, any>>;
  filters: Record<string, string>;
  t: Translator;
  escapeText: (value: unknown) => string;
  statusClass: (value: string) => string;
  displayUiToken: (value: unknown, t: Translator) => string;
  formatTime: (value: unknown) => string;
}): string {
  const { events, filters, t, escapeText, statusClass, displayUiToken, formatTime } = args;
  const activeFilters = [
    filters.roleId ? "role=" + filters.roleId : "",
    filters.type ? "type=" + filters.type : "",
    filters.status ? "status=" + filters.status : "",
    filters.branchId ? "branch=" + filters.branchId : "",
    filters.reviewId ? "review=" + filters.reviewId : "",
    filters.errorCode ? "error=" + filters.errorCode : "",
    filters.channel ? "channel=" + filters.channel : ""
  ].filter(Boolean);
  if (!events.length) {
    return activeFilters.length
      ? '<div class="hint">' + escapeText(t("timeline.noEventsMatchFilters", { filters: activeFilters.join(" · ") })) + '</div>'
      : '<div class="hint">' + escapeText(t("timeline.noEventsCaptured")) + '</div>';
  }
  return [
    activeFilters.length
      ? '<div class="hint">' + escapeText(t("timeline.filteredBy", { filters: activeFilters.join(" · ") })) + "</div>"
      : "",
    ...events
      .slice()
      .reverse()
      .map((entry) => {
        const record = entry.record || {};
        const type = record.type || "event";
        const role = record.roleId ? `<code>${escapeText(record.roleId)}</code>` : "";
        const branch = record.branchId ? `<code>${escapeText(record.branchId)}</code>` : "";
        const review = record.reviewId ? `<code>${escapeText(record.reviewId)}</code>` : "";
        const event = record.event ? `<code>${escapeText(record.event)}</code>` : "";
        const status = record.status ? `<span class="status ${statusClass(record.status)}">${escapeText(displayUiToken(record.status, t))}</span>` : "";
        return `
          <div class="event">
            <div class="event-top">
              <span>#${escapeText(entry.cursor)} ${escapeText(displayUiToken(type, t))}</span>
              <span>${escapeText(formatTime(record.at))}</span>
            </div>
            <strong>${role} ${event} ${status}</strong>
            <div class="hint">${branch} ${review}</div>
          </div>
        `;
      })
  ].join("");
}
