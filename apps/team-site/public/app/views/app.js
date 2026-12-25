import { state, beginPageRequest, isCurrentRequest, isAbort, setDirty, clearDirty, isDirty } from "../state.js";
import { pageFetch } from "../api.js";
import { $, $$, esc, icon } from "../components/dom.js";
import { pageFrame, frameExistingPage } from "../components/page-frame.js";
import { bindDirtyForm, confirmAction, lockBodyScroll, trapFocus } from "../components/interaction.js";
import { createRunPoller, isTerminalRunStatus } from "../components/run-poll.js";
import { labelEvent as localizedEventLabel, taskExample, text } from "../i18n.js";
import { createRouter } from "../router.js";
import { renderSharedResourcePage } from "./shared-resources.js";
import { renderPlatformRoleSources } from "./platform-role-sources.js";
import { createFloatingPanelController } from "../components/floating-panel.js";
import { renderBackendIcon, formatBackendStatusBadge, resolveBackendIconEntry } from "../components/backend-icon.js";
import { studioRoleAvatarDataUri } from "../components/studio-role-avatar.js";
import { createStudioTranscriptTools } from "../components/studio-transcript.js";
import { renderStudioMarkdown } from "../components/markdown-renderer.bundle.js";
import {
  computeRunProgress,
  defaultTaskRunMode,
  detectOutputPreviewKind,
  formatBytesCompact,
  humanizeRunEvent,
  partitionCollaborationOutputFiles,
  pickDefaultOutputFile,
  projectLastUpdatedAt
} from "../components/project-ux-helpers.js";
import { calculateSafeTransitionBudget } from "../safe-transition-budget.js";
document.addEventListener("error", (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.matches("[data-backend-icon-image]")) return;
  image.hidden = true;
  const fallback = image.nextElementSibling;
  if (fallback) fallback.hidden = false;
}, true);
let studioGraphLoad;
const mountedStudioGraphs = new Set();
let fallbackUuidCounter = 0;
const COMPACT_PANEL_BREAKPOINT_FALLBACK_PX = 768;
function compactPanelBreakpointPx() {
  const token = getComputedStyle(document.documentElement).getPropertyValue("--ogs-compact-panel-breakpoint");
  const value = Number.parseFloat(token);
  return Number.isFinite(value) ? value : COMPACT_PANEL_BREAKPOINT_FALLBACK_PX;
}
function isCompactPanelViewport() {
  return window.matchMedia?.(`(max-width: ${compactPanelBreakpointPx()}px)`).matches === true;
}
function createUuid() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues === "function") {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return [...bytes].map((byte, index) => `${[4, 6, 8, 10].includes(index) ? "-" : ""}${byte.toString(16).padStart(2, "0")}`).join("");
  }
  fallbackUuidCounter += 1;
  return `fallback-${Date.now().toString(36)}-${fallbackUuidCounter.toString(36)}-${Math.random().toString(36).slice(2)}`;
}
function ensureStudioGraphBundle() {
  if (window.OGSStudioGraphBundle?.mountStudioX6Bridge) return Promise.resolve();
  if (!studioGraphLoad) studioGraphLoad = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/assets/ogs-studio-graph.js";
    script.onload = () => resolve();
    script.onerror = () => { studioGraphLoad = null; reject(new Error("Studio graph engine could not be loaded.")); };
    document.head.append(script);
  });
  return studioGraphLoad;
}
function mountStudioGraph(root, options) {
  const mount = window.OGSStudioGraphBundle?.mountStudioX6Bridge;
  if (!mount) return undefined;
  const withTeamFlowPresentation = (value, previousAuthoring = value.authoring, previousViewModel = value.viewModel) => {
    if (value.mode !== "product-edit" || !value.authoring) return value;
    const previousEdges = previousViewModel?.edges || [];
    const previousEdgeById = new Map(previousEdges.map((edge) => [edge.id, edge]));
    const previousLabelByEvent = new Map();
    for (const edge of previousEdges) {
      if (edge.label && edge.label !== edge.eventType && !previousLabelByEvent.has(edge.eventType)) {
        previousLabelByEvent.set(edge.eventType, edge.label);
      }
    }
    const edgeLabels = Object.fromEntries(Object.values(value.authoring.flows || {}).flatMap((flow) => {
      const flowId = typeof flow.flowId === "string" ? flow.flowId : "";
      if (!flowId) return [];
      const previous = previousEdgeById.get(flowId);
      const isSameEvent = previous ? previous.eventType === flow.eventType : true;
      const previousPresentationLabel = isSameEvent ? value.presentation?.edgeLabels?.[flowId] : "";
      const label = flow.label?.trim()
        || (isSameEvent ? previous?.label : "")
        || previousPresentationLabel
        || (isSameEvent ? previousLabelByEvent.get(flow.eventType) : "")
        || localizedEventLabel(flow.eventType, copy);
      return [[flowId, label]];
    }));
    return { ...value, presentation: { ...value.presentation, edgeLabels } };
  };
  let currentOptions = withTeamFlowPresentation({ ...options });
  mount(root, currentOptions);
  mountedStudioGraphs.add(root);
  return Object.freeze({
    update(changes) {
      const previousOptions = currentOptions;
      currentOptions = withTeamFlowPresentation(
        { ...previousOptions, ...changes },
        previousOptions.authoring,
        previousOptions.viewModel
      );
      mount(root, currentOptions);
    },
    setRuntimeProgress(events) {
      window.OGSStudioGraphBundle?.setStudioX6RuntimeProgress?.(root, events);
    },
    focusRuntimeHandoff(handoffId) {
      window.OGSStudioGraphBundle?.focusStudioX6RuntimeHandoff?.(root, handoffId);
    },
    focusRoleNode(roleId) {
      return window.OGSStudioGraphBundle?.focusStudioX6Node?.(root, roleId);
    },
    fitViewport() {
      return window.OGSStudioGraphBundle?.fitStudioX6Viewport?.(root);
    }
  });
}
function disposeStudioGraphs() {
  const dispose = window.OGSStudioGraphBundle?.disposeStudioX6Bridge;
  for (const stage of mountedStudioGraphs) {
    dispose?.(stage);
    const graphRegion = stage.closest(".project-graph-preview, .detail-graph-section");
    if (graphRegion) graphRegion.remove();
    else stage.remove();
  }
  mountedStudioGraphs.clear();
}
function trackStudioGraphRoot(root) { if (root) mountedStudioGraphs.add(root); }
function professionalWorkspaceUrl(projectId, runId = "") {
  if (!projectId || !runId) return "";
  return `/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(runId)}`;
}
function restoreDeepLinkedRunFocus(detail, runId, shouldFocus = document.activeElement === document.body) {
  if (!detail || !runId || !shouldFocus) return;
  const match = location.pathname.match(/^\/projects\/([a-z0-9-]+)\/runs\/([A-Za-z0-9._-]+)$/);
  if (!match || match[1] !== detail.dataset.projectId || match[2] !== runId) return;
  detail.setAttribute("tabindex", "-1");
  queueMicrotask(() => {
    if (!detail.isConnected || location.pathname !== professionalWorkspaceUrl(match[1], runId)) return;
    detail.focus({ preventScroll: true });
    detail.scrollIntoView({ block: "center" });
  });
}
function isStudioEvidenceEntryVisible(entry) {
  if (!entry || entry.kind !== "file") return false;
  const path = String(entry.path || "");
  return entry.materialized === true || path.startsWith("materialization/")
    || /^roles\/[^/]+\/(?:outbox\.md|result\.json)$/.test(path)
    || /^roles\/[^/]+\/executions\/[^/]+\/execution-outcome\.json$/.test(path);
}
function studioEvidenceVisibility(entry) {
  return entry?.materialized === true || String(entry?.path || "").startsWith("materialization/") ? "shared" : "private";
}
function studioEvidenceIsText(entry) {
  const mediaType = String(entry?.mediaType || "").toLowerCase();
  if (mediaType.startsWith("text/") || /^(application\/json|application\/xml|application\/javascript|application\/graphql)/.test(mediaType)) return true;
  return /\.(?:md|txt|log|mmd|json|jsonl|ndjson|csv|xml|html|svg)$/i.test(String(entry?.path || ""));
}
const themeStorageKey = "ogs.visualizer.theme";
const navStorageKey = "ogs.team-site.nav-state";
let navPreferenceStored = false;
let mobileNavReleaseTrap;
let mobileNavReleaseScroll;
const copy = { "zh-CN": {}, en: {} };
let copyLoad;
async function loadCopy() {
  if (!copyLoad) {
    copyLoad = pageFetch("/app/i18n.json").then(async (response) => {
      if (!response.ok) throw new Error("Unable to load the application language dictionary.");
      const payload = await response.json();
      Object.assign(copy["zh-CN"], payload["zh-CN"] || {});
      Object.assign(copy.en, payload.en || {});
    });
  }
  await copyLoad;
}
function syncThemeControls(theme = document.documentElement.dataset.visualizerTheme || "light") {
  const labels = state.locale === "zh-CN" ? { light: "浅色模式", dark: "深色模式" } : { light: "Light mode", dark: "Dark mode" };
  const toggle = $("#site-theme-toggle");
  if (toggle) {
    const target = theme === "dark" ? "light" : "dark";
    const label = state.locale === "zh-CN" ? `切换到${labels[target]}模式` : `Switch to ${labels[target].toLowerCase()} mode`;
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("title", label);
    toggle.setAttribute("aria-pressed", String(theme === "dark"));
  }
  $$(".theme-switch").forEach((group) => group.setAttribute("aria-label", state.locale === "zh-CN" ? "显示模式" : "Display mode"));
  $$("[data-site-theme-choice]").forEach((button) => {
    const choice = button.dataset.siteThemeChoice;
    const active = choice === theme;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    button.setAttribute("aria-label", labels[choice]);
    button.setAttribute("title", labels[choice]);
  });
}
function applySiteTheme(theme, persist = true) {
  const nextTheme = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.visualizerTheme = nextTheme;
  if (persist) {
    try { localStorage.setItem(themeStorageKey, nextTheme); } catch {}
  }
  syncThemeControls(nextTheme);
  document.dispatchEvent(new CustomEvent("ogs-visualizer-theme-change", { detail: { theme: nextTheme } }));
}

function labelEvent(event) { return localizedEventLabel(event, copy); }

function renderPageFrame(root, template, renderPromise) {
  const route = location.pathname;
  const isStudioCreate = route === "/studio/new";
  const studioWorkspace = route.match(/^\/studio\/teams\/([a-z0-9-]+)\/(info|design|run|train)(?:\/[a-z0-9-]+)?$/);
  const workspaceTabs = studioWorkspace ? `<div class="studio-workspace-tabs">${studioWorkspaceNav(studioWorkspace[1], studioWorkspace[2])}</div>` : "";
  const projectWorkspaceTabs = root.id === "project-workspace-view" && /^\/projects\/[a-z0-9-]+(?:\/runs\/[A-Za-z0-9._-]+)?$/.test(route)
    ? `<div class="project-workspace-tabs"><a href="#project-info-panel" data-project-workspace-tab="overview">概况</a><a href="#project-resources-panel" data-project-workspace-tab="materials">资料</a><a href="#project-run-panel" data-project-workspace-tab="tasks">任务与运行</a><a href="#project-team-heading" data-project-workspace-tab="teams">团队</a></div>`
    : "";
  const tabs = workspaceTabs || projectWorkspaceTabs;
  const aside = template === "E" ? (isStudioCreate
    ? ""
    : '<aside class="page-frame-aside"><h2>创建项目</h2><ol><li>填写项目名称和协作目标</li><li>选择项目可使用的已练成团队</li><li>创建后添加资料并安排协作任务</li></ol></aside>') : "";
  frameExistingPage(root, template, aside, tabs);
  if (isStudioCreate) {
    const firstStep = root.querySelector(".page-frame-aside li");
    if (firstStep) firstStep.textContent = state.locale === "en" ? "Describe the team goal" : "描述团队目标";
  }
  Promise.resolve(renderPromise).then(() => {
    if (location.pathname === route && !root.classList.contains("hidden")) {
      frameExistingPage(root, template, aside, tabs);
      root.querySelectorAll("[data-project-workspace-tab]").forEach((link) => link.addEventListener("click", (event) => {
        event.preventDefault();
        const target = root.querySelector(link.getAttribute("href"));
        if (!target) return;
        target.scrollIntoView({ block: "start", behavior: "smooth" });
        root.querySelectorAll("[data-project-workspace-tab]").forEach((item) => item.removeAttribute("aria-current"));
        link.setAttribute("aria-current", "page");
      }));
    }
  }, () => {});
  return renderPromise;
}

function caseIcon(item) { return `<span class="case-icon case-icon-${esc(item.icon)}" aria-hidden="true">${icon[item.icon] || "✦"}</span>`; }
function caseCatalogMarkup(item) {
  const catalog = item.catalog || {};
  const english = state.locale === "en";
  return `<div class="case-card-labels"><span class="case-card-category">${esc(text(item.category))}</span><span class="case-tier-chip">${esc(text(catalog.tier) || (english ? "Template" : "模板"))}</span></div>`;
}
function renderCases() {
  const library = $("#library-grid");
  if (library) library.innerHTML = state.cases.map((item) => `<article class="library-card" data-accent="${esc(item.accent)}"><a class="case-card-link" href="/cases/${esc(item.id)}" data-route="/cases/${esc(item.id)}">${caseIcon(item)}${caseCatalogMarkup(item)}<h3>${esc(text(item.title))}</h3><p class="case-fit">${esc(text(item.catalog?.fit) || text(item.short))}</p><div class="case-card-meta"><span>${state.locale === "en" ? "Delivery" : "交付"}</span><strong>${esc(text(item.catalog?.delivery))}</strong></div><span class="case-more">${esc(copy[state.locale].openCase)}</span></a></article>`).join("");
  const landingGrid = $("#landing-case-grid");
  if (landingGrid) landingGrid.innerHTML = state.cases.map((item) => `<article class="landing-case-card" data-accent="${esc(item.accent)}"><a class="case-card-link" href="/cases/${esc(item.id)}" data-route="/cases/${esc(item.id)}">${caseIcon(item)}${caseCatalogMarkup(item)}<h3>${esc(text(item.title))}</h3><p class="case-fit">${esc(text(item.catalog?.fit) || text(item.short))}</p><div class="case-card-meta"><span>${state.locale === "en" ? "Delivery" : "交付"}</span><strong>${esc(text(item.catalog?.delivery))}</strong></div><div class="case-mini-graph" aria-hidden="true"><span></span><i></i><i></i><i></i><b></b></div><span class="case-more">${esc(copy[state.locale].openCase)}</span></a></article>`).join("");
  const caseGrid = $("#case-grid");
  if (caseGrid) caseGrid.innerHTML = state.cases.map((item) => `<button class="case-card ${item.id === state.selected ? "selected" : ""}" data-case="${esc(item.id)}" data-accent="${esc(item.accent)}" type="button">${caseIcon(item)}<span class="case-selected">${item.id === state.selected ? esc(copy[state.locale].selected) : esc(text(item.category))}</span><h3>${esc(text(item.title))}</h3><p>${esc(text(item.short))}</p><span class="case-card-foot">${esc(text(item.duration))}</span></button>`).join("");
  $$('[data-case]').forEach((button) => button.addEventListener("click", () => selectCase(button.dataset.case)));
  if ($("#examples-view")) frameExistingPage($("#examples-view"), "A");
}
function renderSelected(item) {
  if (!item) return;
  $("#selected-case-title").textContent = text(item.title);
  $("#selected-case-description").textContent = text(item.short);
  $("#role-count").textContent = item.roles.length;
  $("#member-list").innerHTML = item.roles.map((role, index) => `<div class="member-row"><span class="member-avatar member-avatar-${index % 3}">${esc(icon[item.icon] || "✦")}</span><div><div class="member-name">${esc(text(role.label))}</div><div class="member-role">${esc(text(role.description))}</div></div><span class="member-status">${esc(copy[state.locale].roleReady)}</span></div>`).join("");
  renderGraph(item);
}
async function renderGraph(item) {
  const stage = $("#graph-stage");
  if (!stage) return;
  trackStudioGraphRoot(stage);
  stage.dataset.case = item.id;
  stage.setAttribute("aria-label", state.locale === "zh-CN" ? `${text(item.title)}协作关系图` : `${text(item.title)} team relationship diagram`);
  $(".graph-foot span[data-i18n='splitNote']").textContent = text(item.detail.relationship);
  try {
    await ensureStudioGraphBundle();
    const response = await pageFetch(`/api/v2/cases/${encodeURIComponent(item.id)}/graph?locale=${encodeURIComponent(state.locale)}`);
    const viewModel = await response.json();
    if (!response.ok) throw new Error(viewModel.error || "Unable to load the team graph.");
    if (state.selected !== item.id) return;
    mountStudioGraph(stage, {
      viewModel,
      readOnly: true,
      showTopologyOrder: false,
      showTechnicalDetails: false,
      initialLayoutMode: "flow",
      defaultAutoLayout: true,
      defaultAutoLayoutRequestId: 1,
      labels: graphLabels[state.locale],
      onToggleFullscreen: async () => {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await stage.requestFullscreen();
      }
    });
  } catch (error) { if (isAbort(error)) return;
    stage.textContent = error.message || "Unable to load the team graph.";
  }
}

const graphLabels = {
  "zh-CN": {
    viewportGroup: "图谱视图", editGroup: "编辑图谱", teamConfiguration: "配置", connectFromSelectedRole: "从已选角色的输出链接桩拖到目标角色，创建关系。", zoomOut: "缩小", zoomIn: "放大", resetView: "重置缩放", fullscreen: "全屏", fitView: "适应画布", autoLayout: "自动布局", layoutModeFlow: "流程布局", layoutModeCompact: "紧凑布局", layoutModeStacked: "分层布局", topologyOrder: "流转顺序", enabled: "开启", disabled: "关闭", layoutSwitched: "已切换为{layout}布局", generate: "AI构建", debugRun: "调试", close: "关闭", debugRunShort: "调试", quickOpen: "快速定位", quickOpenPlaceholder: "搜索角色或协作关系", quickOpenEmpty: "没有匹配的角色或协作关系。", quickOpenRole: "角色", quickOpenFlow: "协作关系", contextEditRole: "编辑角色", contextEditFlow: "编辑关系", contextInsertRole: "插入角色", contextDelete: "删除", minimap: "图谱导航", addRole: "新增角色", addEdge: "新增关系", editSelection: "编辑所选", editRole: "编辑角色", editEdge: "编辑关系", deleteSelection: "删除所选", undo: "撤销", redo: "重做", validateWorkbench: "校验", saveWorkbench: "保存", ready: "就绪", graphUnavailable: "图谱不可用", graphReady: "图谱已载入", fixMermaidBeforeGraphEditing: "请先修复结构诊断，再编辑图谱。", noRolesAvailable: "请先选择角色，再新增关系。", selectRoleBeforeAddingEdge: "请先选择角色，再新增关系。", invalidConnection: "无效的团队关系。", entryRoleDeletionBlocked: "不能删除入口角色。", invalidEdgeEndpoints: "关系端点无效。", duplicateRoleId: "角色 ID 已存在。", invalidRoleId: "角色 ID 必须以字母开头，只能使用字母、数字、下划线或连字符。", duplicateEdge: "该关系已存在。", invalidEventType: "事件类型必须使用大写字母。", deleteRoleConfirm: "确定删除角色 {roleId} 吗？", editBlocked: "结构校验通过后才能编辑图谱。", exportPng: "导出 PNG", boundaryEntry: "开始", boundaryEnd: "结束"
  },
  en: {
    viewportGroup: "Graph view", editGroup: "Edit graph", teamConfiguration: "Configuration", connectFromSelectedRole: "Drag from the selected role’s output port to a target role to create a relationship.", zoomOut: "Zoom out", zoomIn: "Zoom in", resetView: "Reset zoom", fullscreen: "Fullscreen", fitView: "Fit graph", autoLayout: "Auto layout", layoutModeFlow: "Flow layout", layoutModeCompact: "Compact layout", layoutModeStacked: "Layered layout", topologyOrder: "Flow order", enabled: "On", disabled: "Off", layoutSwitched: "Switched to {layout} layout", generate: "AI Build", debugRun: "Debug", close: "Close", debugRunShort: "Debug", quickOpen: "Quick locate", quickOpenPlaceholder: "Search roles or relationships", quickOpenEmpty: "No matching roles or relationships.", quickOpenRole: "Role", quickOpenFlow: "Relationship", contextEditRole: "Edit role", contextEditFlow: "Edit relationship", contextInsertRole: "Insert role", contextDelete: "Delete", minimap: "Graph navigator", addRole: "Add role", addEdge: "Add relationship", editSelection: "Edit selected", editRole: "Edit role", editEdge: "Edit relationship", deleteSelection: "Delete selected", undo: "Undo", redo: "Undo", validateWorkbench: "Validate", saveWorkbench: "Save", ready: "Ready", graphUnavailable: "Graph unavailable", graphReady: "Graph loaded", fixMermaidBeforeGraphEditing: "Fix the structure diagnostics before editing the graph.", noRolesAvailable: "Select a role before adding a relationship.", selectRoleBeforeAddingEdge: "Select a role before adding a relationship.", invalidConnection: "Invalid team relationship.", entryRoleDeletionBlocked: "The entry role cannot be deleted.", invalidEdgeEndpoints: "Relationship endpoints are invalid.", duplicateRoleId: "Role ID already exists.", invalidEventType: "Event type must use uppercase letters.", deleteRoleConfirm: "Delete role {roleId}?", editBlocked: "Pass structure validation before editing the graph.", exportPng: "Export PNG", boundaryEntry: "Start", boundaryEnd: "End"
  }
};
graphLabels.en.redo = "Redo";
graphLabels.en.entryRoleDeletionBlocked = "Remove this role's connection from Start before deleting it.";
graphLabels["zh-CN"].entryRoleDeletionBlocked = "请先移除此角色与开始节点的连线，再删除角色。";
graphLabels.en.quickOpenPlaceholder = "Search roles or transitions";
graphLabels.en.quickOpenEmpty = "No matching roles or transitions.";
graphLabels.en.quickOpenFlow = "Transition";
graphLabels.en.contextEditFlow = "Edit transition";
graphLabels.en.addEdge = "Add transition";
graphLabels.en.editEdge = "Edit transition";
graphLabels.en.connectFromSelectedRole = "Drag from a role's output port to another role to create a transition.";
graphLabels["zh-CN"].quickOpenPlaceholder = "搜索角色或流转";
graphLabels["zh-CN"].quickOpenEmpty = "没有匹配的角色或流转。";
graphLabels["zh-CN"].quickOpenFlow = "流转";
graphLabels["zh-CN"].contextEditFlow = "编辑流转";
graphLabels["zh-CN"].addEdge = "新增流转";
graphLabels["zh-CN"].editEdge = "编辑流转";
graphLabels["zh-CN"].connectFromSelectedRole = "从已选角色的输出端口拖到目标角色，创建流转。";
graphLabels["zh-CN"].technicalDetails = "流转编号";
graphLabels.en.technicalDetails = "Flow number";
const graphFormLabels = {
  "zh-CN": {
    roleDialogTitle: "新增角色", edgeDialogTitle: "新增关系", editRoleDialogTitle: "编辑角色", editEdgeDialogTitle: "编辑关系", repositoryRole: "角色库", customRole: "自定义角色", rolePackage: "角色包", rolePackageSource: "从已安装的角色库导入", roleId: "角色 ID", title: "显示名称", harnessTemplate: "Harness 模板", modelRef: "模型", sourceRole: "起始角色", targetRole: "目标角色", flowLabel: "关系名称", eventType: "事件类型", runtimeOnlyErrorFlow: "运行时错误关系", participatesInJoin: "参与汇总", cancel: "取消", create: "创建", save: "保存", noRepositoryRoles: "暂无角色库角色", noModels: "暂无模型", outputTarget: "成果"
  },
  en: {
    roleDialogTitle: "Add role", edgeDialogTitle: "Add relationship", editRoleDialogTitle: "Edit role", editEdgeDialogTitle: "Edit relationship", repositoryRole: "Role library", customRole: "Custom role", rolePackage: "Role package", rolePackageSource: "Import from the installed role library", roleId: "Role ID", title: "Display name", harnessTemplate: "Harness template", modelRef: "Model", sourceRole: "Source role", targetRole: "Target role", flowLabel: "Relationship name", eventType: "Event type", runtimeOnlyErrorFlow: "Runtime error relationship", participatesInJoin: "Participates in join", cancel: "Cancel", create: "Create", save: "Save", noRepositoryRoles: "No role library entries", noModels: "No models", outputTarget: "Outcome"
  }
};
graphFormLabels.en.edgeDialogTitle = "Add transition";
graphFormLabels.en.editEdgeDialogTitle = "Edit transition";
graphFormLabels.en.flowLabel = "Transition name";
graphFormLabels["zh-CN"].edgeDialogTitle = "新增流转";
graphFormLabels["zh-CN"].editEdgeDialogTitle = "编辑流转";
graphFormLabels["zh-CN"].flowLabel = "流转名称";
function selectCase(caseId) {
  const item = state.cases.find((entry) => entry.id === caseId);
  if (!item) return;
  state.selected = caseId;
  renderSelected(item);
  renderCases();
  const input = $("#task-input");
  if (!input.value.trim()) input.value = taskExample(item);
  updateCount();
}
function renderDetail(item) {
  const details = item.detail;
  $("#case-detail-view").innerHTML = `
    <a class="detail-back" href="/teams" data-route="/teams">← ${esc(copy[state.locale].backCases)}</a>
    <header class="detail-heading" data-accent="${esc(item.accent)}">
      <div>${caseIcon(item)}<span class="eyebrow">${esc(copy[state.locale].detailEyebrow)} · ${esc(text(item.category))}</span></div>
      <h1>${esc(text(item.title))}</h1><p>${esc(text(item.short))}</p>
      <div class="detail-meta-row"><span class="case-tier-chip">${esc(text(item.catalog?.tier) || (state.locale === "en" ? "Template" : "模板"))}</span><span>${esc(text(item.catalog?.fit))}</span><span>${state.locale === "en" ? "Delivery" : "交付"}：${esc(text(item.catalog?.delivery))}</span><span class="case-api-status">${esc(text(item.catalog?.api) || (state.locale === "en" ? "API runnable" : "可通过 API 运行"))}</span></div>
      <a class="primary-button" href="/teams?team=${esc(item.id)}" data-use-case="${esc(item.id)}">${esc(copy[state.locale].useCase)}</a>
    </header>
    <aside class="detail-scenario"><span>${esc(copy[state.locale].caseScenario)}</span><p>${esc(text(details.scenario))}</p></aside>
    <div class="detail-content">
      <section><span class="detail-index">01</span><div><h2>${esc(copy[state.locale].caseBackground)}</h2><p>${esc(text(details.background))}</p></div></section>
      <section><span class="detail-index">02</span><div><h2>${esc(copy[state.locale].caseProblem)}</h2><p>${esc(text(details.problem))}</p></div></section>
      <section><span class="detail-index">03</span><div><h2>${esc(copy[state.locale].caseCollaboration)}</h2><p>${esc(text(details.collaboration))}</p></div></section>
      <section><span class="detail-index">04</span><div><h2>${esc(copy[state.locale].caseDeliverable)}</h2><p>${esc(text(details.deliverable))}</p></div></section>
      <section class="detail-roles"><span class="detail-index">05</span><div><h2>${esc(copy[state.locale].caseRoles)}</h2><div class="detail-role-grid">${item.roles.map((role, index) => `<article><span class="member-avatar member-avatar-${index % 3}">${esc(icon[item.icon] || "✦")}</span><div><h3>${esc(text(role.label))}</h3><p>${esc(text(role.description))}</p></div></article>`).join("")}</div></div></section>
    </div>`;
  $("#breadcrumb-current").textContent = text(item.title);
  const detailRoot = $("#case-detail-view");
  const useLink = detailRoot.querySelector("[data-use-case]");
  if (useLink) {
    useLink.removeAttribute("data-use-case");
    useLink.dataset.caseAction = "use";
    useLink.dataset.caseId = item.id;
    useLink.href = "#";
    useLink.textContent = state.locale === "en" ? "Review and use this team" : "审核后使用这个团队";
    useLink.insertAdjacentHTML("afterend", "<button class=\"secondary-button\" type=\"button\" data-case-action=\"template\" data-case-id=\"" + esc(item.id) + "\">使用模板，创建新团队</button>");
  }
  detailRoot.querySelector(".detail-content")?.insertAdjacentHTML("beforebegin", "<section class=\"detail-graph-section\"><div class=\"detail-section-heading\"><div><span class=\"section-kicker\">团队协作结构</span><h2>团队协作结构</h2><p>先查看角色和交接关系，再决定直接使用，或复制为新团队进行微调。</p></div><span class=\"status-chip\">只读预览</span></div><div id=\"detail-graph-stage\" class=\"graph-stage detail-graph-stage\" role=\"img\" aria-label=\"Team collaboration graph\"></div></section>");
  detailRoot.querySelectorAll("[data-case-action]").forEach((element) => element.addEventListener("click", (event) => {
    event.preventDefault();
    void createProjectFromCase(element.dataset.caseId, element.dataset.caseAction, element);
  }));
  void renderDetailGraph(item);
}

async function renderDetailGraph(item) {
  const stage = $("#detail-graph-stage");
  if (stage) trackStudioGraphRoot(stage);
  try {
    await ensureStudioGraphBundle();
    if (!stage?.isConnected || !window.OGSStudioGraphBundle?.mountStudioX6Bridge) return;
    const response = await pageFetch("/api/v2/cases/" + encodeURIComponent(item.id) + "/graph?locale=" + encodeURIComponent(state.locale));
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Unable to load the team graph.");
    if (!stage.isConnected) return;
    mountStudioGraph(stage, {
      viewModel: payload,
      readOnly: true,
      showTopologyOrder: false,
      showTechnicalDetails: false,
      initialLayoutMode: "flow",
      defaultAutoLayout: true,
      defaultAutoLayoutRequestId: 1,
      labels: graphLabels[state.locale],
      onToggleFullscreen: async () => {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await stage.requestFullscreen();
      }
    });
  } catch (error) { if (isAbort(error)) return;
    stage.textContent = error.message || "Unable to load the team graph.";
  }
}

async function createProjectFromCase(caseId, action, button) {
  if (button) button.disabled = true;
  try {
    const response = await pageFetch("/api/v2/cases/" + encodeURIComponent(caseId) + "/" + action, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "无法创建团队。");
    if (action === "use") {
      navigate(payload.teamVersionStatus === "trained"
        ? "/projects/new?team=" + encodeURIComponent(payload.projectId)
        : "/studio/teams/" + encodeURIComponent(payload.projectId) + "/train");
    } else {
      navigate("/studio/teams/" + encodeURIComponent(payload.projectId) + "/design");
    }
  } catch (error) { if (isAbort(error)) return;
    if (button) button.disabled = false;
    showToast(error.message || "无法创建团队。");
  }
}
function applyLocale() {
  document.documentElement.lang = state.locale;
  $$('[data-i18n]').forEach((element) => { const value = copy[state.locale][element.dataset.i18n]; if (value) element.innerHTML = value; });
  $$('[data-i18n-placeholder]').forEach((element) => { const value = copy[state.locale][element.dataset.i18nPlaceholder]; if (value) element.placeholder = value; });
  $("#locale-toggle").textContent = state.locale === "zh-CN" ? "中" : "EN";
  $("#locale-toggle")?.setAttribute("aria-label", state.locale === "zh-CN" ? "切换到英文" : "Switch to Chinese");
  $("#locale-toggle")?.setAttribute("title", state.locale === "zh-CN" ? "切换到英文" : "Switch to Chinese");
  $("#landing-locale")?.replaceChildren(document.createTextNode(state.locale === "zh-CN" ? "EN" : "中文"));
  syncNavigationLabels();
  syncThemeControls();
  setProductMode(document.documentElement.dataset.productMode || "normal", false);
  const projectRoute = isProjectRoute();
  if (!projectRoute) {
    renderCases();
    if ($("#graph-stage")) renderSelected(state.cases.find((item) => item.id === state.selected));
  }
  renderHistory();
  syncRoute();
}
function updateCount() {
  const input = $("#task-input");
  const count = $("#input-count");
  if (input && count) count.textContent = input.value.length;
}
function isProjectRoute() {
  const path = location.pathname.replace(/\/$/, "") || "/";
  if (path === "/") return false;
  return path === "/teams"
    || path === "/studio"
    || path === "/studio/roles"
    || /^\/studio\/teams\/[a-z0-9-]+\/(info|run|train|design)$/.test(path)
    || /^\/studio\/teams\/[a-z0-9-]+\/run\/[a-z0-9-]+\/evidence$/.test(path)
    || /^\/studio\/teams\/[a-z0-9-]+\/run\/[a-z0-9-]+$/.test(path)
    || /^\/studio\/teams\/[a-z0-9-]+\/train$/.test(path)
    || /^\/studio\/teams\/[a-z0-9-]+\/design$/.test(path)
    || path === "/projects"
    || path === "/platform"
    || path === "/platform/models"
    || path === "/platform/harnesses"
    || path === "/platform/role-sources"
    || path === "/projects/new"
    || path === "/studio/new"
    || /^\/projects\/[a-z0-9-]+\/runs\/[A-Za-z0-9._-]+$/.test(path)
    || /^\/projects\/[a-z0-9-]+(?:\/teams)?$/.test(path);
}

const viewShells = {
  "workspace-view": "",
  "case-detail-view": "",
  "new-project-view": "",
  "project-workspace-view": "",
  "history-view": '<section class="page-frame" data-template="A" data-fit><header class="page-frame-header project-library-toolbar page-heading"><div class="repository-heading"><h1 data-i18n="historyTitle">项目运行历史</h1><p data-i18n="historyIntro">按项目轮次查看团队执行记录与审计证据。</p></div><div class="project-library-filters repository-actions"><button class="secondary-button" id="clear-history" type="button" data-i18n="clearHistory">清理本机记录</button></div></header><div class="page-frame-body" data-layout-scroll><div id="history-list" class="history-list"></div></div></section>',
  "examples-view": '<div class="page-heading"><div><div class="eyebrow" data-i18n="libraryEyebrow">典型团队协作案例</div><h1 data-i18n="libraryTitle">团队协作案例</h1><p data-i18n="libraryIntro">浏览不同协作场景的背景、分工和预期成果。</p></div></div><div id="library-grid" class="library-grid"></div>',
  "studio-view": "",
  "projects-view": "",
  "platform-view": ""
};

function ensureViewElements() {
  const main = document.querySelector(".main-area");
  if (!main) return;
  for (const [id, html] of Object.entries(viewShells)) {
    if (document.getElementById(id)) continue;
    const view = document.createElement("div");
    view.id = id;
    view.className = "page-content alternate-view hidden";
    if (id === "history-view") view.dataset.template = "A";
    if (html) view.innerHTML = html;
    main.append(view);
  }
}

function setView(view) {
  state.view = view;
  const viewMap = { projects: "projects-view", workspace: "workspace-view", studio: "studio-view", platform: "platform-view", examples: "examples-view", history: "history-view", "new-project": "new-project-view", "project-workspace": "project-workspace-view" };
  Object.entries(viewMap).forEach(([key, id]) => document.getElementById(id)?.classList.toggle("hidden", key !== view));
  $("#case-detail-view")?.classList.add("hidden");
  const activeView = state.studioRoute ? (location.pathname === "/studio/new" ? "studio-create" : location.pathname === "/studio/roles" ? "studio-roles" : "studio") : view;
  $$(".nav-item[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === activeView && !(activeView === "platform" && button.getAttribute("href") !== location.pathname)));
  $("#breadcrumb-current").textContent = primaryNavigationLabel(location.pathname);
}

function primaryNavigationLabel(path = location.pathname) {
  const labels = state.locale === "en"
    ? { home: "Home", collaboration: "Business collaboration", engineering: "Team engineering", platform: "Platform settings" }
    : { home: "首页", collaboration: "业务协作", engineering: "团队工程", platform: "平台配置" };
  const normalized = String(path || "/").replace(/\/$/, "") || "/";
  if (normalized === "/") return labels.home;
  if (normalized === "/platform" || normalized.startsWith("/platform/")) return labels.platform;
  if (normalized === "/studio" || normalized.startsWith("/studio/") || normalized === "/teams") return labels.engineering;
  if (normalized === "/projects" || normalized.startsWith("/projects/") || normalized === "/history") return labels.collaboration;
  return labels.collaboration;
}
const router = createRouter({ syncRoute, canLeave: confirmRouteLeave, onRouteChange: closeActiveDialogs });
function navigate(path) { router.navigate(path); }
function withCurrentSearch(path) { return `${path}${location.search}`; }

async function confirmRouteLeave() {
  if (!isDirty()) return true;
  const confirmed = await confirmAction({
    title: state.locale === "en" ? "Unsaved changes" : "尚有未保存的修改",
    message: state.locale === "en" ? "Stay here and use Save changes, or discard them and leave." : "留在当前页面，点击“保存微调”保存；也可以放弃修改并离开。",
    confirmLabel: state.locale === "en" ? "Discard and leave" : "放弃并离开",
    cancelLabel: state.locale === "en" ? "Stay" : "留在当前页面"
  });
  if (confirmed) clearDirty();
  return confirmed;
}
function teamStatusMeta(status) {
  const labels = state.locale === "en"
    ? { draft: ["In design", "Continue editing"], invalid: ["Needs fixes", "Review structure"], validated: ["Structure validated", "Ready to train"], confirmed: ["Trained", "Ready to use in a project"], archived: ["Inactive", "View only"] }
    : { draft: ["设计中", "可继续编辑"], invalid: ["需要修复", "请检查结构"], validated: ["结构已验证", "可以练成版本"], confirmed: ["已练成", "可以创建项目"], archived: ["已停用", "仅供查看"] };
  const value = labels[status] || labels.draft;
  return { label: value[0], hint: value[1] };
}
function materialStatusLabel(status) {
  if (state.locale === "en") return ({ indexed: "Ready", pending: "Processing", failed: "Needs attention" })[status] || status || "Ready";
  return ({ indexed: "已就绪", pending: "处理中", failed: "需要处理" })[status] || status || "已就绪";
}
async function renderProjectCreate() {
  const root = $("#new-project-view");
  const en = state.locale === "en";
  const t = (english, chinese) => (en ? english : chinese);
  root.innerHTML = `<section class="page-heading project-create-heading"><div><a class="detail-back" href="/projects" data-route="/projects">← ${t("Collaboration projects", "协作项目")}</a><div class="eyebrow">${t("OGS Projects · Collaboration", "OGS Projects · 普适协作")}</div><h1>${t("Create collaboration project", "创建协作项目")}</h1><p>${t("Give the project a name, choose a trained team, and start working.", "填写项目名称，选择已练成团队，即可开始工作。")}</p></div></section><section class="project-builder project-create-builder"><form id="collaboration-project-form" class="project-form"><div class="new-team-form-heading"><span class="section-kicker">${t("Project basics", "项目基础信息")}</span><h2>${t("Name and team", "项目名称与团队")}</h2><p>${t("The selected team is ready to run tasks. You can add more teams later.", "所选团队已可运行任务，创建后仍可继续添加团队。")}</p></div><label>${t("Project name", "项目名称")}<input name="name" required maxlength="120" autocomplete="organization" placeholder="${t("For example: New product launch", "例如：新产品上市项目")}"></label><label>${t("Overview (optional)", "项目概述（选填）")}<textarea name="overview" rows="3" maxlength="4000" placeholder="${t("What should this project deliver?", "这个项目要交付什么？")}"></textarea></label><fieldset class="builder-choice-group"><legend>${t("Trained team", "已练成团队")} <span>${t("Choose at least one", "至少选择一个")}</span></legend><div id="project-team-options" class="builder-choice-grid"><span class="project-loading">${t("Loading team repository...", "正在读取团队仓库...")}</span></div></fieldset><div class="new-team-form-footer"><p class="form-hint">${t("You can change the team after the project is created.", "项目创建后仍可更换团队。")}</p><div class="form-actions"><a class="secondary-button" href="/projects" data-route="/projects">${t("Cancel", "取消")}</a><button class="primary-button" type="submit">${t("Create project", "创建项目")}</button></div></div><p class="form-status" id="collaboration-project-status" role="status" aria-live="polite"></p></form></section>`;
  const options = $("#project-team-options");
  options.insertAdjacentHTML("beforebegin", `<div class="team-picker-toolbar"><label class="team-picker-search"><span class="sr-only">${t("Search teams", "搜索团队")}</span><input id="project-team-search" type="search" placeholder="${t("Search team name or goal", "搜索团队名称或目标")}" autocomplete="off"></label><span id="project-team-count" class="team-picker-count">${t("0 selected", "已选 0 个")}</span></div>`);
  try {
    const response = await pageFetch("/api/v2/team-repository"); const payload = await response.json(); if (!isCurrentRequest(state.activeRequest)) return; if (!response.ok) throw new Error(payload.error || t("Unable to load team repository.", "无法读取团队仓库"));
    const teams = payload.teams || [];
    const selectableTeams = teams.filter((team) => team.teamVersionStatus === "trained");
    options.innerHTML = selectableTeams.length ? selectableTeams.map((team) => `<label class="builder-choice"><input type="checkbox" name="teamVersionIds" value="${esc(team.projectId)}"><strong>${esc(team.name)} · v${team.teamVersionNumber || 1}${team.builtIn ? (en ? " · Built-in" : " · 内置") : ""}</strong><span>${esc((team.overview || "").slice(0, 120))}</span></label>`).join("") : `<p class="empty-note">${t("No trained teams yet. Create, debug, and train a team version in OGS Studio first.", "暂无已练成团队。请先到 OGS Studio 创建、调试并练成版本。")}</p>`;
    const search = $("#project-team-search"); const count = $("#project-team-count");
    const preselectedTeam = new URLSearchParams(location.search).get("team");
    const preselectedCard = preselectedTeam ? options.querySelector(`input[value="${CSS.escape(preselectedTeam)}"]`)?.closest(".builder-choice") : null;
    let pickerExpanded = !preselectedCard;
    if (preselectedCard) {
      preselectedCard.querySelector("input")?.setAttribute("checked", "checked");
      const teamName = preselectedCard.querySelector("strong")?.textContent?.replace(/\s+·\s+v\d+.*$/, "").trim();
      const nameInput = $("#collaboration-project-form input[name=name]");
      if (nameInput && !nameInput.value && teamName) nameInput.value = `${teamName}${en ? " project" : "项目"}`;
      options.insertAdjacentHTML("beforebegin", `<p class="selected-team-hint" role="status">${t("Using the team selected from the repository.", "已使用团队仓库中选定的团队。")}</p><button type="button" class="text-button team-picker-change" id="project-team-change">${t("Change team", "更换团队")}</button>`);
      if (search?.parentElement) search.parentElement.hidden = true;
      $("#project-team-change")?.addEventListener("click", () => {
        pickerExpanded = true;
        if (search?.parentElement) search.parentElement.hidden = false;
        $("#project-team-change")?.setAttribute("hidden", "hidden");
        refreshTeamPicker();
      });
    }
    const refreshTeamPicker = () => { const query = String(search?.value || "").trim().toLocaleLowerCase(); let selectedCount = 0; options.querySelectorAll(".builder-choice").forEach((card) => { const input = card.querySelector("input"); const matches = !query || card.textContent.toLocaleLowerCase().includes(query); const isSelected = Boolean(input?.checked); card.hidden = !matches || (!pickerExpanded && !isSelected); card.classList.toggle("selected", isSelected); if (isSelected) selectedCount += 1; }); if (count) count.textContent = en ? `${selectedCount} selected` : `已选 ${selectedCount} 个`; };
    search?.addEventListener("input", refreshTeamPicker); options.querySelectorAll("input[type=checkbox]").forEach((input) => input.addEventListener("change", refreshTeamPicker));
    refreshTeamPicker();
    const collaborationProjectForm = $("#collaboration-project-form");
    bindDirtyForm(collaborationProjectForm, () => setDirty("collaboration-project-form"));
    collaborationProjectForm.addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const teamVersionIds = form.getAll("teamVersionIds").map(String); const status = $("#collaboration-project-status"); const submit = event.currentTarget.querySelector("button[type=submit]"); if (!teamVersionIds.length) { status.textContent = t("Choose a trained team to continue.", "请选择一个已练成团队后继续。"); status.setAttribute("role", "alert"); return; } submit.disabled = true; submit.setAttribute("aria-busy", "true"); status.textContent = t("Creating project...", "正在创建项目..."); try { const createResponse = await pageFetch("/api/v2/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: form.get("name"), overview: form.get("overview"), teamVersionIds }) }); const project = await createResponse.json(); if (!createResponse.ok) throw new Error(project.error || t("Project creation failed.", "项目创建失败")); clearDirty("collaboration-project-form"); navigate(`/projects/${encodeURIComponent(project.projectId)}`); } catch (error) { if (isAbort(error)) return; status.textContent = error.message || t("Project creation failed.", "项目创建失败"); status.setAttribute("role", "alert"); submit.disabled = false; submit.removeAttribute("aria-busy"); } });
  } catch (error) { if (isAbort(error)) return; if (error?.name !== "AbortError") options.innerHTML = `<p class="run-error">${esc(error.message || t("Unable to load team repository.", "无法读取团队仓库"))}</p>`; }
}
async function renderNewProject() {
  const root = $("#new-project-view");
  const english = state.locale === "en";
  const t = (en, zh) => english ? en : zh;
  root.innerHTML = `<section class="page-heading new-team-heading"><div><a class="detail-back" href="/teams" data-route="/teams">← ${t("Team repository", "团队仓库")}</a><div class="eyebrow">Team Studio · ${t("Team Coach", "团队教练")}</div><h1>${t("Describe the team’s goal", "先说清团队要完成什么")}</h1><p>${t("Start with one sentence. Team Coach will ask only what it needs and build the design with you.", "只要说一句目标。团队教练会在对话中补充必要信息，并和你一起完善团队设计。")}</p></div></section><section class="project-builder new-team-builder"><form id="new-project-form" class="project-form"><div class="new-team-form-heading"><span class="section-kicker">${t("Team Coach", "团队教练")}</span><h2>${t("What should this team accomplish?", "你希望团队完成什么？")}</h2><p>${t("You can refine the name, roles, workflow, and outputs in the same conversation. The team name will be suggested automatically.", "名称、角色、流程和交付物都可以在同一段对话中调整，团队名称会由系统根据目标自动建议。")}</p></div><label>${t("Your goal", "团队目标")}<textarea name="overview" required maxlength="4000" rows="7" autofocus placeholder="${t("For example: build a customer research team that turns interviews into a reviewed insight report.", "例如：建立一个客户调研团队，把访谈整理成经过审核的洞察报告。")}"></textarea><small class="field-hint">${esc(copy[state.locale].targetHint)}</small></label><div class="new-team-form-footer"><p class="form-hint">${t("You will review the generated design before it becomes a usable team.", "生成的团队设计会先展示给你确认，确认后才进入团队草案。")}</p><div class="form-actions"><button class="primary-button" type="submit">${t("Start with Team Coach", "开始和团队教练对话")} <span aria-hidden="true">→</span></button></div></div><p class="form-status" id="new-project-status" role="status" aria-live="polite"></p></form></section>`;
  const studioCreateBack = root.querySelector(".new-team-heading .detail-back");
  const createIntro = root.querySelector(".new-team-heading p");
  if (createIntro) createIntro.textContent = t("Describe the goal, then refine the team design until it is ready for use.", "描述团队目标，再完善设计，直到团队可以稳定协作。");
  const createSectionLabel = root.querySelector(".new-team-form-heading .section-kicker");
  if (createSectionLabel) createSectionLabel.textContent = t("Team design", "团队设计");
  if (studioCreateBack) {
    studioCreateBack.href = "/studio";
    studioCreateBack.dataset.route = "/studio";
    studioCreateBack.textContent = state.locale === "en" ? "Back to OGS Studio" : "返回 OGS Studio";
  }
  const createDraftButton = root.querySelector("#new-project-form button[type=submit]");
  if (createDraftButton) createDraftButton.textContent = t("Start with Team Coach", "开始和团队教练对话");
  const newProjectForm = $("#new-project-form");
  bindDirtyForm(newProjectForm, () => setDirty("new-project-form"));
  newProjectForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const status = $("#new-project-status");
    const submit = newProjectForm.querySelector('button[type="submit"]');
    const originalLabel = submit.textContent;
    submit.disabled = true;
    submit.textContent = state.locale === "en" ? "Opening Team Coach…" : "正在打开团队教练…";
    status.textContent = state.locale === "en" ? "Opening Team Coach…" : "正在打开团队教练…";
    try {
      const response = await pageFetch("/api/v2/team-factory", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ overview: form.get("overview"), locale: state.locale }) });
      const project = await response.json();
      if (!response.ok) throw new Error(project.error || "项目创建失败");
      clearDirty("new-project-form");
      state.projectId = project.projectId;
      navigate("/studio/teams/" + encodeURIComponent(project.projectId) + "/design?teamCoach=1");
    } catch (error) { if (isAbort(error)) return;
      status.textContent = error.message || t("Team creation failed.", "团队创建失败。");
    } finally {
      if (submit?.isConnected) {
        submit.disabled = false;
        submit.textContent = originalLabel;
      }
    }
  });
}

async function renderTeamAssistant(projectId, project, pageRequest = state.activeRequest) {
  if (pageRequest && !isCurrentRequest(pageRequest)) return;
  const root = $("#team-assistant");
  if (!root) return;
  if (project?.teamVersionStatus && project.teamVersionStatus !== "draft") {
    root.innerHTML = `<div class="assistant-preview"><strong>这个团队版本已经练成</strong><p class="form-hint">已练成版本保持不变。请先创建一个新的编辑版本，再继续使用团队教练调整。</p></div>`;
    return;
  }
  let latestDesign;
  const sessionStorageKey = `ogs.team-coach.session.${projectId}`;
  let sessionId = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(sessionStorageKey) || undefined : undefined;
  let requestedTeamName = String(project?.name || project?.teamName || "").trim();
  let sending = false;
  root.innerHTML = `<p class="panel-intro">团队教练会在这一个对话框里帮你完善团队。每轮调整都会先生成预览，确认后才应用到团队草案。</p><div class="assistant-history" id="team-assistant-history"><div class="assistant-message"><strong>当前目标</strong><span>${esc(project.overview || "还没有填写团队目标")}</span></div><div class="assistant-message"><strong>你可以继续说</strong><span>例如：增加一个事实核查角色，让最终结论都附上来源。</span></div></div><label class="assistant-input-label"><span>告诉团队教练下一步怎么调整</span><textarea id="team-assistant-input" rows="3" maxlength="4000" placeholder="例如：让研究员先分析，再让审核员检查事实依据">${esc(project.overview || "")}</textarea></label><div class="form-actions"><button class="primary-button" type="button" id="team-assistant-send">继续完善团队</button></div><p class="form-status" id="team-assistant-status" role="status" aria-live="polite"></p><div id="team-assistant-preview"></div>`;
  const assistantIntro = root.querySelector(".panel-intro");
  if (assistantIntro) assistantIntro.textContent = "团队目标已预填。发送后先生成结构预览，确认后才应用到团队设计。";
  try {
    const designResponse = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}/design`);
    latestDesign = await designResponse.json();
  } catch (error) { if (isAbort(error)) return;
    $("#team-assistant-status").textContent = error.message || "无法读取当前团队设计";
  }
  const addMessage = (label, content, kind = "assistant") => {
    $("#team-assistant-history")?.insertAdjacentHTML("beforeend", `<div class="assistant-message ${kind}"><strong>${esc(label)}</strong><span>${esc(content)}</span></div>`);
  };
  const send = async (message) => {
    const text = String(message || "").trim();
    if (!text) return;
    if (sending) return;
    const status = $("#team-assistant-status");
    const input = $("#team-assistant-input");
    const sendButton = $("#team-assistant-send");
    sending = true;
    if (sendButton) sendButton.disabled = true;
    input.value = text;
    const nameChange = text.match(/(?:改名为|名称改为|团队名(?:称)?改为|把团队(?:名称)?叫做|rename(?: the team)? to)\s*[“「"]?([^”」"\n]+)[”」"]?/i)?.[1]?.trim();
    if (nameChange) requestedTeamName = nameChange.slice(0, 120);
    addMessage("你", text, "user");
    status.textContent = "正在分析团队结构并生成预览…";
    try {
      const response = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: text, sessionId, systemSource: latestDesign?.systemSource, authoring: latestDesign?.authoring }) });
      const payload = await response.json();
      const responseError = typeof payload.error === "string"
        ? payload.error
        : payload.error?.message || payload.error?.code || "团队教练暂时不可用";
      if (!response.ok) throw new Error(responseError);
      sessionId = payload.sessionId || sessionId;
      if (sessionId && typeof sessionStorage !== "undefined") sessionStorage.setItem(sessionStorageKey, sessionId);
      addMessage("团队教练", payload.summary || payload.questions?.join("\n") || "已生成下一步建议。");
      const preview = $("#team-assistant-preview");
      const questions = (payload.questions || []).map((question) => `<button type="button" class="assistant-question" data-assistant-choice="${esc(question)}">${esc(question)}</button>`).join("");
      const userView = payload.userView && typeof payload.userView === "object" ? payload.userView : {};
      const intentOptions = Array.isArray(userView.intentOptions) ? userView.intentOptions.map((option) => {
        const recommended = typeof option?.recommended === "string" ? option.recommended : "";
        const alternatives = Array.isArray(option?.alternatives) ? option.alternatives.filter(Boolean) : [];
        const impact = typeof option?.impact === "string" ? option.impact : "";
        if (!recommended) return "";
        const alternativeButtons = alternatives.map((alternative) => `<button type="button" class="assistant-alternative-option" data-assistant-choice="${esc(alternative)}">${esc(alternative)}</button>`).join("");
        return `<div class="assistant-intent-group"><button type="button" class="builder-choice assistant-intent-option" data-assistant-choice="${esc(recommended)}"><strong>${esc(recommended)}</strong>${impact ? `<small>${esc(impact)}</small>` : ""}</button>${alternativeButtons ? `<div class="assistant-alternative-list"><span>其他选择</span>${alternativeButtons}</div>` : ""}</div>`;
      }).join("") : "";
      const proposalReady = Boolean(
        payload.proposalId &&
        payload.validationStatus === "passed" &&
        (payload.actions || []).some((action) => action?.id === "apply-proposal" && action.enabled !== false)
      );
      const rolePreview = Array.isArray(userView.roles) ? userView.roles.map((role) => role?.title || "责任角色").filter(Boolean) : [];
      const flowPreview = Array.isArray(userView.flows)
        ? userView.flows.map((flow) => `${flow?.from || "上游角色"} → ${flow?.to || "下游角色"}${flow?.description ? `：${flow.description}` : ""}`).filter(Boolean)
        : [];
      const modeLabels = { clarify: state.locale === "en" ? "Need a detail" : "需要补充", draft: state.locale === "en" ? "Preview ready" : "已生成预览", patch: state.locale === "en" ? "Waiting for confirmation" : "等待确认", review: state.locale === "en" ? "Needs a check" : "需要检查" };
      const modeLabel = modeLabels[payload.mode] || (state.locale === "en" ? "In progress" : "进行中");
      const outputPreview = Array.isArray(userView.outputs) ? userView.outputs.filter(Boolean).map((item) => `<li>${esc(item)}</li>`).join("") : "";
      const permissionPreview = Array.isArray(userView.permissionsSummary) ? userView.permissionsSummary.filter(Boolean).map((item) => `<li>${esc(item)}</li>`).join("") : "";
      const reviewPreview = Array.isArray(userView.reviewPoints) ? userView.reviewPoints.filter(Boolean).map((item) => `<li>${esc(item)}</li>`).join("") : "";
      const changePreview = Array.isArray(userView.changes) ? userView.changes.map((change) => change?.summary || change?.description).filter(Boolean).map((item) => `<li>${esc(item)}</li>`).join("") : "";
      const riskLabels = { low: state.locale === "en" ? "Low risk" : "低风险", medium: state.locale === "en" ? "Needs a check" : "需要检查", high: state.locale === "en" ? "High risk" : "高风险" };
      preview.innerHTML = `<div class="assistant-preview"><div class="preview-list"><div><strong>当前状态</strong><span>${esc(modeLabel)}</span></div><div><strong>风险</strong><span>${esc(riskLabels[userView.riskLabel] || riskLabels[payload.riskLevel] || riskLabels.low)}</span></div><div><strong>待确认问题</strong><span>${payload.questions?.length || 0}</span></div></div>${userView.goal ? `<p class="form-hint">目标：${esc(userView.goal)}</p>` : ""}${rolePreview.length ? `<p class="form-hint">角色：${esc(rolePreview.join("、"))}</p>` : ""}${flowPreview.length ? `<p class="form-hint">流程：${esc(flowPreview.join("；"))}</p>` : ""}${outputPreview ? `<div class="assistant-preview-section"><strong>交付物</strong><ul>${outputPreview}</ul></div>` : ""}${permissionPreview ? `<div class="assistant-preview-section"><strong>权限与协作</strong><ul>${permissionPreview}</ul></div>` : ""}${reviewPreview ? `<div class="assistant-preview-section"><strong>审核点</strong><ul>${reviewPreview}</ul></div>` : ""}${changePreview ? `<div class="assistant-preview-section"><strong>本轮变更</strong><ul>${changePreview}</ul></div>` : ""}${payload.assumptions?.length ? `<p class="form-hint">假设：${esc(payload.assumptions.join("；"))}</p>` : ""}${intentOptions ? `<div class="assistant-choice-list">${intentOptions}</div>` : ""}${questions ? `<div class="assistant-question-list">${questions}</div>` : ""}${proposalReady ? '<div class="form-actions"><button type="button" class="primary-button" id="team-assistant-apply">应用到团队草案</button></div>' : ""}</div>`;
      preview.querySelectorAll("[data-assistant-choice]").forEach((button) => button.addEventListener("click", () => send(button.dataset.assistantChoice)));
      $("#team-assistant-apply")?.addEventListener("click", async () => {
        const applyButton = $("#team-assistant-apply");
        if (!payload.proposalId || applyButton?.disabled) return;
        applyButton.disabled = true;
        status.textContent = "正在应用到团队草案…";
        try {
          const applyResponse = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}/chat/apply`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ proposalId: payload.proposalId, sessionId, ...(requestedTeamName ? { name: requestedTeamName } : {}), ...(userView.goal ? { overview: userView.goal } : {}) }) });
          const applied = await applyResponse.json();
          if (!applyResponse.ok) throw new Error(applied.error || "应用团队草案失败");
          addMessage("团队教练", "已应用到团队草案。你还可以继续提出调整，我会基于当前团队继续完善。", "assistant");
          status.textContent = "已应用到团队草案。";
          const refreshed = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}/design`);
          if (refreshed.ok) latestDesign = await refreshed.json();
          preview.querySelector("#team-assistant-apply")?.remove();
        } catch (error) {
          if (!isAbort(error)) status.textContent = error.message || "应用团队草案失败";
          if (applyButton?.isConnected) applyButton.disabled = false;
        }
      });
      status.textContent = proposalReady ? "预览已生成，确认后即可应用到团队草案。" : "请回答团队教练的问题，继续完善团队。";
    } catch (error) { if (isAbort(error)) return;
      status.innerHTML = teamStudioErrorMarkup(error.message || "团队教练暂时不可用");
    } finally {
      sending = false;
      if (sendButton?.isConnected) sendButton.disabled = false;
    }
  };
  $("#team-assistant-send")?.addEventListener("click", () => send($("#team-assistant-input").value));
}
function teamVersionMeta(team) {
  const status = team.teamVersionStatus || "draft";
  const displayStatus = status;
  const labels = state.locale === "en"
    ? { trained: ["Trained", "Ready for projects"], draft: ["In design", "Continue editing"], archived: ["Inactive", "Unavailable for new projects; history retained"] }
    : { trained: ["已练成", "可挂载到项目使用"], draft: ["设计中", "可继续编辑"], archived: ["已停用", "不再用于新项目，保留历史"] };
  const value = labels[displayStatus] || labels.draft;
  return { status, displayStatus, label: value[0], hint: value[1], version: `v${team.teamVersionNumber || 1}` };
}
function teamCard(team, area) {
  const meta = teamVersionMeta(team); const id = encodeURIComponent(team.projectId); const rootId = encodeURIComponent(team.teamRootId || team.teamId || team.projectId); const title = esc(team.teamName || team.name);
  const deleteButton = !team.builtIn ? `<button class="danger-button team-delete-button" type="button" data-team-action="delete" data-team-id="${id}" data-team-name="${title}" data-team-status="${meta.status}">${esc(copy[state.locale].deleteTeam)}</button>` : "";
  const actions = area === "repository"
    ? `<a class="primary-button" href="/projects/new?team=${id}" data-route="/projects/new?team=${id}">${esc(copy[state.locale].useTeam)}</a><button class="secondary-button" type="button" data-team-action="edit" data-team-id="${id}">${esc(copy[state.locale].editAsVersion)}</button>${deleteButton}`
    : meta.status === "archived"
      ? `<a class="secondary-button team-view-button" href="/studio/teams/${id}/info" data-route="/studio/teams/${id}/info">${state.locale === "en" ? "View team" : "查看团队"}</a>${deleteButton}`
      : `${meta.status === "trained"
        ? `<button class="primary-button" type="button" data-team-action="edit" data-team-id="${id}">${state.locale === "en" ? "Edit team" : "编辑团队"}</button><button class="secondary-button" type="button" data-team-action="archive" data-team-id="${id}">${esc(copy[state.locale].archiveVersion)}</button>`
        : `<a class="primary-button" href="/studio/teams/${id}/design" data-route="/studio/teams/${id}/design">${esc(copy[state.locale].continueEditing)}</a>`}${deleteButton}`;
  const statusClass = meta.displayStatus === "trained" ? "trained" : meta.displayStatus;
  return `<article class="team-version-card project-asset-surface" data-team-root-id="${esc(team.teamRootId || team.teamId || team.projectId)}" data-team-status="${esc(meta.displayStatus)}" data-team-builtin="${team.builtIn ? "true" : "false"}"><div class="asset-card-top"><span class="asset-mark">O</span><span class="status-chip ${esc(statusClass)}">${esc(meta.label)}</span></div><div class="asset-title-row"><h2>${title}</h2><span class="version-badge">${esc(meta.version)}</span></div><p>${esc(team.overview || "")}</p><div class="asset-card-meta"><span>${team.builtIn ? (state.locale === "en" ? "Built-in team" : "内置经典团队") : esc(meta.hint)}</span><span>${team.updatedAt ? new Date(team.updatedAt).toLocaleDateString(state.locale) : ""}</span></div><div class="asset-card-actions">${actions}</div></article>`;
}
function roleColorForId(roleId) {
  let hash = 2166136261;
  for (const character of String(roleId)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  const hue = (hash >>> 0) % 360;
  const isDark = (typeof document !== "undefined" && document.documentElement.dataset.visualizerTheme === "dark")
    || (typeof state !== "undefined" && state.theme === "dark");
  return isDark
    ? { accent: `hsl(${hue} 78% 69%)`, fill: `hsl(${hue} 40% 17%)`, ink: `hsl(${hue} 60% 10%)` }
    : { accent: `hsl(${hue} 58% 30%)`, fill: `hsl(${hue} 42% 95%)`, ink: "#ffffff" };
}
function caseGraphThumbnail(item) {
  const roles = item.roles || [];
  const points = roles.map((role, index) => ({ role, x: 28 + (index % 4) * 102, y: 34 + Math.floor(index / 4) * 54 }));
  const pointById = new Map(points.map((point) => [point.role.id, point]));
  const edges = (item.flows || []).map((flow) => {
    const [from, to] = Array.isArray(flow) ? flow : [flow?.from, flow?.to];
    const source = pointById.get(from); const target = pointById.get(to);
    return source && target ? `<path d="M ${source.x + 25} ${source.y + 11} C ${(source.x + target.x) / 2} ${source.y + 11}, ${(source.x + target.x) / 2} ${target.y + 11}, ${target.x - 25} ${target.y - 11}" />` : "";
  }).join("");
  const nodes = points.map(({ role, x, y }) => { const color = roleColorForId(role.id); return `<g><rect x="${x - 25}" y="${y - 11}" width="50" height="22" rx="5" fill="${color.fill}" stroke="${color.accent}" /><text x="${x}" y="${y + 3}" fill="${color.accent}" text-anchor="middle">${esc(text(role.label)).slice(0, 8)}</text></g>`; }).join("");
  return `<svg class="team-graph-thumbnail" viewBox="0 0 360 128" aria-hidden="true"><g class="thumbnail-edges">${edges}</g><g class="thumbnail-nodes">${nodes}</g></svg>`;
}
function bindTeamActions(root) {
  const pageRequest = state.activeRequest;
  root.querySelectorAll("[data-team-action]").forEach((button) => button.addEventListener("click", async () => {
    const action = button.dataset.teamAction; const id = button.dataset.teamId; button.disabled = true;
    try {
      if (action === "delete") {
        const name = button.dataset.teamName || id;
        const message = button.dataset.teamStatus === "trained" || button.dataset.teamStatus === "archived"
          ? `确定删除团队“${name}”及其全部版本吗？此操作不可撤销。`
          : `确定删除设计中版本“${name}”吗？此操作不可撤销。`;
        if (!window.confirm(message)) { button.disabled = false; return; }
      }
      if (action === "edit") {
        navigate(`/studio/teams/${encodeURIComponent(id)}/design?edit=1`);
        return;
      }
      const isDraftDelete = action === "delete" && button.dataset.teamStatus === "draft";
      const teamId = button.closest("[data-team-root-id]")?.dataset.teamRootId || id;
      const endpoint = action === "delete"
        ? (isDraftDelete ? `/api/v2/team-versions/${id}` : `/api/v2/teams/${encodeURIComponent(teamId)}`)
        : `/api/v2/team-versions/${id}/${action}`;
      const response = await pageFetch(endpoint, { method: action === "delete" ? "DELETE" : "POST", headers: { "content-type": "application/json" }, body: "{}" }); const payload = await response.json();
      if (!response.ok) { const error = new Error(payload.error || "操作失败"); error.blockedProjects = payload.blockedProjects; throw error; }
      showToast(action === "delete"
        ? (isDraftDelete ? (state.locale === "en" ? "Design-stage version deleted" : "设计中版本已删除") : copy[state.locale].teamDeleted)
        : action === "train" ? "团队版本已练成" : (state.locale === "en" ? "Version deactivated" : "团队版本已停用"));
      if (state.studioRoute) await renderStudioOverview(pageRequest); else await renderProjectLibrary(pageRequest);
    } catch (error) {
      if (isAbort(error)) return;
      const blocked = error.blockedProjects;
      if (Array.isArray(blocked) && blocked.length) {
        showBlockedTeamProjects(blocked);
      } else showToast(error.message || "操作失败");
      button.disabled = false;
    }
  }));
}
function showBlockedTeamProjects(projects) {
  const dialog = document.createElement("dialog");
  dialog.className = "confirm-dialog team-delete-blocked-dialog";
  dialog.setAttribute("aria-labelledby", "team-delete-blocked-title");
  dialog.innerHTML = `<div class="dialog-head"><div><span class="section-kicker">团队仍在使用</span><h2 id="team-delete-blocked-title">以下项目挂载了此团队，暂时无法删除</h2></div><button type="button" class="close-button" data-close-blocked-dialog aria-label="关闭">×</button></div><ul class="team-delete-blocked-projects">${projects.map((project) => `<li><a href="/projects/${encodeURIComponent(project.projectId)}" data-route="/projects/${encodeURIComponent(project.projectId)}"><strong>${esc(project.name || "未命名项目")}</strong><code>${esc(project.projectId)}</code></a></li>`).join("")}</ul><div class="form-actions"><button type="button" class="primary-button" data-close-blocked-dialog>知道了</button></div>`;
  document.body.append(dialog);
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.querySelectorAll("[data-close-blocked-dialog]").forEach((button) => button.addEventListener("click", close));
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-route]");
    if (link) { event.preventDefault(); const route = link.dataset.route; close(); navigate(route); }
  });
  dialog.showModal();
}
function showStudioErrorDialog(message) {
  const dialog = document.createElement("dialog");
  dialog.className = "confirm-dialog studio-error-dialog";
  dialog.setAttribute("aria-labelledby", "studio-error-title");
  dialog.innerHTML = `<div class="confirm-form"><div class="dialog-head"><div><span class="section-kicker">${state.locale === "en" ? "Unable to continue" : "操作未完成"}</span><h2 id="studio-error-title">${state.locale === "en" ? "Studio error" : "Studio 异常"}</h2></div><button type="button" class="close-button" data-close-studio-error aria-label="${state.locale === "en" ? "Close" : "关闭"}">×</button></div><p class="confirm-message" role="alert"></p><div class="form-actions"><button type="button" class="primary-button" data-close-studio-error>${state.locale === "en" ? "Got it" : "知道了"}</button></div></div>`;
  dialog.querySelector(".confirm-message").textContent = String(message || (state.locale === "en" ? "The operation failed." : "操作失败。"));
  document.body.append(dialog);
  const close = () => { if (dialog.open) dialog.close(); else dialog.remove(); };
  dialog.querySelectorAll("[data-close-studio-error]").forEach((button) => button.addEventListener("click", close));
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
  dialog.showModal();
  dialog.querySelector("[data-close-studio-error]")?.focus({ preventScroll: true });
}
async function renderProjectLibrary() {
  const root = $("#workspace-view");
  const importLabelText = () => { const label = root.querySelector(".import-project-button"); if (label?.firstChild) label.firstChild.textContent = "导入团队"; };
  root.innerHTML = `<section class="page-heading library-heading"><div><div class="eyebrow">${esc(copy[state.locale].libraryEyebrow)}</div><h1>${esc(copy[state.locale].libraryTitle)}</h1><p>${esc(copy[state.locale].libraryIntro)}</p></div></section><section class="project-library-toolbar"><div><strong>${esc(copy[state.locale].trainedLabel)}</strong><span>${esc(copy[state.locale].repositoryEmptyHint)}</span></div><div class="project-library-filters repository-actions"><label><span class="sr-only">搜索团队</span><input id="project-library-search" type="search" placeholder="搜索团队名称或目标"></label><label class="secondary-button import-project-button">导入团队<input id="project-import-file" type="file" accept="application/json" hidden></label><a class="primary-button" href="/studio" data-route="/studio">${esc(copy[state.locale].createTeam)}</a></div></section><div id="project-library-grid" class="project-library-grid"><div class="project-loading">正在读取团队仓库...</div></div>`;
  importLabelText();
  const grid = $("#project-library-grid");
  root.querySelector(".project-library-toolbar")?.insertAdjacentHTML("afterend", `<section class="classic-team-section repository-classic-section"><div class="section-header"><div><div class="section-kicker">${esc(state.locale === "en" ? "Repository examples" : "典型团队")}</div><h2>${esc(state.locale === "en" ? "Ready-made collaboration patterns" : "开箱即用的协作方式")}</h2><p class="section-description">${esc(state.locale === "en" ? "Inspect a built-in team graph, then decide whether to try it or copy it into a new version." : "先查看内置团队图谱，再决定试用流程或复制为新版本。")}</p></div></div><div class="classic-team-grid">${state.cases.map((item) => `<article class="classic-team-card" data-accent="${esc(item.accent)}"><a class="classic-team-preview" href="/cases/${encodeURIComponent(item.id)}" data-route="/cases/${encodeURIComponent(item.id)}" aria-label="${esc(text(item.title))}">${caseGraphThumbnail(item)}<span class="classic-team-arrow" aria-hidden="true">↗</span></a><div class="classic-team-card-top"><span class="asset-mark">${esc(icon[item.icon] || "✦")}</span><span class="status-chip">${esc(state.locale === "en" ? "Built-in" : "内置版本")}</span></div><h3>${esc(text(item.title))}</h3><p>${esc(text(item.short))}</p><div class="classic-team-meta"><span>${esc(item.duration?.[state.locale] || item.duration?.["zh-CN"] || "")}</span><span>${item.roles.length} ${state.locale === "en" ? "roles" : "个角色"}</span></div></article>`).join("")}</div></section>`);
  root.querySelectorAll(".repository-classic-section .classic-team-card").forEach((card, index) => {
    const item = state.cases[index];
    if (!item) return;
    const tier = card.querySelector(".status-chip");
    if (tier) tier.textContent = text(item.catalog?.tier) || (state.locale === "en" ? "Template" : "模板");
    const description = card.querySelector("p");
    if (description && item.catalog?.fit) { description.className = "classic-team-fit"; description.textContent = text(item.catalog.fit); }
    const meta = card.querySelector(".classic-team-meta");
    if (meta?.lastElementChild) meta.lastElementChild.textContent = text(item.catalog?.delivery) || `${item.roles.length} ${state.locale === "en" ? "roles" : "个角色"}`;
  });
  root.querySelectorAll("[data-classic-team]").forEach((button) => button.addEventListener("click", async () => {
    const caseId = button.dataset.classicTeam; button.disabled = true;
    try {
      const response = await pageFetch(`/api/v2/cases/${encodeURIComponent(caseId)}/use`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ locale: state.locale }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "无法使用内置团队");
      navigate(payload.teamVersionStatus === "trained"
        ? `/projects/new?team=${encodeURIComponent(payload.projectId)}`
        : `/studio/teams/${encodeURIComponent(payload.projectId)}/train`);
    } catch (error) { if (isAbort(error)) return; showToast(error.message || "无法使用内置团队"); button.disabled = false; }
  }));
  try {
    const response = await pageFetch("/api/v2/team-repository"); const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "无法读取团队仓库");
    const teams = (payload.teams || []).filter((team) => !team.builtIn);
    grid.innerHTML = teams.length ? teams.map((team) => teamCard(team, "repository")).join("") : `<div class="empty-projects"><strong>${esc(copy[state.locale].noReleasedTeams)}</strong><p>${esc(copy[state.locale].repositoryEmptyHint)}</p></div>`;
    bindTeamActions(grid);
    $("#project-library-search")?.addEventListener("input", (event) => { const query = event.target.value.trim().toLowerCase(); grid.querySelectorAll(".team-version-card").forEach((card) => { card.hidden = Boolean(query && !card.textContent.toLowerCase().includes(query)); }); });
    $("#project-import-file")?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      event.target.value = "";
      try {
        const bundle = JSON.parse(await file.text());
        const previewResponse = await pageFetch("/api/v2/team-packages/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(bundle) });
        const preview = await previewResponse.json();
        if (!previewResponse.ok) throw new Error(preview.error || "导入预览失败");
        if (preview.duplicate) {
          showToast(`内容一致：团队“${preview.name}”已经存在，已取消重复导入。`);
          navigate(`/studio/teams/${encodeURIComponent(preview.duplicate.projectId)}/design`);
          return;
        }
        let teamName;
        if (preview.conflicts?.length) {
          teamName = window.prompt(`团队“${preview.name}”已存在，但内容不同。请输入新的团队名称后导入：`, `${preview.name}（导入）`)?.trim();
          if (!teamName) {
            showToast("未提供新的团队名称，已取消导入。");
            return;
          }
        }
        const imported = await pageFetch("/api/v2/team-packages/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...bundle, conflictStrategy: "reject", ...(teamName ? { teamName } : {}) }) });
        const result = await imported.json();
        if (!imported.ok) throw new Error(result.error || "导入失败");
        navigate(`/studio/teams/${encodeURIComponent(result.projectId)}/design`);
      } catch (error) { if (isAbort(error)) return; showToast(error.message || "导入失败"); }
    });
  } catch (error) { if (isAbort(error)) return; grid.innerHTML = `<div class="run-error">${esc(error.message || "无法读取团队仓库")}</div>`; }
}
async function renderCollaborationProjects() {
  const root = $("#projects-view");
  root.dataset.template = "A";
  const english = state.locale === "en";
  root.innerHTML = `<section class="page-frame" data-template="A"><header class="page-frame-header project-library-toolbar page-heading"><div class="repository-heading"><h1>${english ? "Collaboration projects" : "协作项目"}</h1></div><div class="project-library-filters repository-actions"><label><span class="sr-only">${english ? "Search projects" : "搜索项目"}</span><input id="project-library-search" type="search" placeholder="${english ? "Search projects" : "搜索项目"}"></label><a class="primary-button" href="/projects/new" data-route="/projects/new">${english ? "Create project" : "创建项目"}</a></div></header><div class="page-frame-body"><div class="project-category-bar"><div class="project-category-tabs" role="group" aria-label="${english ? "Filter projects by status" : "按状态筛选项目"}" data-project-categories></div><div class="project-category-controls"><label class="project-team-filter"><span class="sr-only">${english ? "Filter by team" : "按团队筛选"}</span><select id="project-library-team"><option value="all">${english ? "All teams" : "全部团队"}</option></select></label><label class="project-team-filter"><span class="sr-only">${english ? "Sort projects" : "项目排序"}</span><select id="project-library-sort"><option value="updated">${english ? "Recently updated" : "最近更新"}</option><option value="name">${english ? "Name (A–Z)" : "名称排序"}</option></select></label></div></div><div id="collaboration-project-grid" class="project-library-grid"><div class="project-loading">${english ? "Loading projects..." : "正在读取协作项目..."}</div></div></div></section>`;
  const grid = $("#collaboration-project-grid");
  const searchInput = $("#project-library-search");
  const teamFilter = $("#project-library-team");
  const sortFilter = $("#project-library-sort");
  const categoryTabs = root.querySelector("[data-project-categories]");
  try {
    const response = await pageFetch("/api/v2/projects"); const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || (english ? "Unable to load collaboration projects." : "无法读取协作项目"));
    const projects = payload.projects || [];
    const categories = [
      { id: "all", label: english ? "All" : "全部" },
      { id: "active", label: english ? "In progress" : "进行中" },
      { id: "failed", label: english ? "Needs attention" : "有失败" },
      { id: "completed", label: english ? "Completed" : "已完成" },
      { id: "not-started", label: english ? "Not started" : "待开始" }
    ];
    const teamNames = new Map();
    const viewModels = projects.map((project) => {
      const teams = project.mountedTeams || [];
      const tasks = (project.taskRecords || []).filter((task) => !task.deletedAt && task.status !== "deleted");
      const active = tasks.some((task) => ["queued", "starting", "running", "waiting_review", "reviewing", "stopping", "pause_requested", "cancel_requested"].includes(task.status));
      const failed = tasks.some((task) => task.status === "failed");
      const completed = tasks.length > 0 && tasks.every((task) => task.status === "completed");
      const category = active ? "active" : failed ? "failed" : completed ? "completed" : "not-started";
      const updatedAt = projectLastUpdatedAt(project);
      for (const team of teams) {
        const id = team.teamVersionId || team.teamId;
        if (id) teamNames.set(id, team.teamName || team.name || id);
      }
      return { project, teams, tasks, category, updatedAt };
    });
    categoryTabs.innerHTML = categories.map(({ id, label }) => `<button type="button" class="project-category-button" data-project-category="${id}" aria-pressed="${id === "all"}">${label}<span data-category-count="${id}">0</span></button>`).join("");
    teamFilter.insertAdjacentHTML("beforeend", [...teamNames.entries()].sort((a, b) => a[1].localeCompare(b[1], state.locale)).map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join(""));
    const renderCards = (items) => {
      grid.innerHTML = items.length ? items.map(({ project, teams, tasks, category, updatedAt }) => {
        const statusLabel = category === "active" ? (english ? "In progress" : "进行中")
          : category === "failed" ? (english ? "Needs attention" : "有失败")
            : category === "completed" ? (english ? "Completed" : "已完成")
              : (english ? "Not started" : "待开始");
        const teamLinks = teams.length
          ? teams.map((team) => {
            const teamVersionId = team.teamVersionId || team.teamId;
            const teamName = team.teamName || team.name || (english ? "Team" : "团队");
            const teamLabel = english ? `View ${teamName} structure` : `查看${teamName}团队结构`;
            return `<a class="project-team-link" href="/studio/teams/${encodeURIComponent(teamVersionId)}/design" data-route="/studio/teams/${encodeURIComponent(teamVersionId)}/design" aria-label="${esc(teamLabel)}">${esc(teamName)} · v${team.teamVersionNumber || 1}</a>`;
          }).join("")
          : `<span>${english ? "No trained team mounted" : "尚未挂载团队"}</span>`;
        const updatedLabel = updatedAt ? new Date(updatedAt).toLocaleDateString(state.locale, { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
        const projectHref = `/projects/${encodeURIComponent(project.projectId)}`;
        return `<article class="project-asset-card collaboration-project-card" data-project-status="${category}" data-updated-at="${updatedAt}" data-project-name="${esc(project.name)}" data-team-ids="${esc(teams.map((team) => team.teamVersionId || team.teamId).filter(Boolean).join(","))}"><div class="asset-card-top"><span class="asset-mark" aria-hidden="true">⌘</span><div class="asset-card-top-right"><span class="status-chip ${category}">${statusLabel}</span><details class="card-more-menu"><summary aria-label="${english ? `More actions for ${esc(project.name)}` : `更多操作：${esc(project.name)}`}">⋯</summary><div class="card-more-popover" role="menu"><a class="card-more-item" href="${projectHref}" data-route="${projectHref}" role="menuitem">${english ? "Open project" : "打开项目"}</a><button class="card-more-item danger" type="button" role="menuitem" data-project-delete="${esc(project.projectId)}" data-project-name="${esc(project.name)}">${esc(copy[state.locale].deleteProject)}</button></div></details></div></div><h2><a class="project-card-title-link" href="${projectHref}" data-route="${projectHref}">${esc(project.name)}</a></h2><p>${esc(project.overview || (english ? "Collaboration tasks and their outputs are recorded in this project." : "任务与协作产物保存在各次运行记录中。"))}</p><div class="asset-card-meta"><span class="project-team-links">${teamLinks}</span><span class="project-card-stats">${tasks.length} ${english ? "tasks" : "个任务"}${updatedLabel ? ` · ${esc(updatedLabel)}` : ""}</span></div><div class="asset-card-actions"><a class="primary-button" href="${projectHref}" data-route="${projectHref}">${english ? "Open project" : "打开项目"}</a></div></article>`;
      }).join("") : `<div class="empty-projects"><strong>${english ? "No collaboration projects" : "还没有协作项目"}</strong><p>${english ? "Create a project to organize tasks and review run outputs." : "创建项目后，可安排协作任务并查看运行产物。"}</p></div>`;
      grid.querySelectorAll("[data-project-delete]").forEach((button) => button.addEventListener("click", async () => {
        const menu = button.closest("details.card-more-menu");
        if (menu) menu.open = false;
        const message = copy[state.locale].confirmDeleteProject.replace("{name}", button.dataset.projectName || button.dataset.projectDelete);
        const confirmed = await confirmAction({
          title: english ? "Delete project?" : "删除项目？",
          message,
          confirmLabel: copy[state.locale].deleteProject,
          cancelLabel: english ? "Cancel" : "取消"
        });
        if (!confirmed) return;
        button.disabled = true;
        try {
          const result = await pageFetch(`/api/v2/projects/${encodeURIComponent(button.dataset.projectDelete)}`, { method: "DELETE" });
          const deletePayload = await result.json();
          if (!result.ok) throw new Error(deletePayload.error || "Unable to delete project.");
          showToast(copy[state.locale].projectDeleted);
          await renderCollaborationProjects();
        } catch (error) { if (isAbort(error)) return; showToast(error.message || "Unable to delete project."); button.disabled = false; }
      }));
    };
    const sortModels = () => {
      const mode = sortFilter.value;
      const sorted = viewModels.slice().sort((left, right) => mode === "name"
        ? String(left.project.name || "").localeCompare(String(right.project.name || ""), state.locale)
        : (right.updatedAt - left.updatedAt) || String(left.project.name || "").localeCompare(String(right.project.name || ""), state.locale));
      renderCards(sorted);
    };
    sortModels();
    const activeCategory = { value: "all" };
    const updateProjectList = () => {
      const query = searchInput.value.trim().toLocaleLowerCase();
      const teamId = teamFilter.value;
      const visibleCounts = new Map(categories.map(({ id }) => [id, 0]));
      for (const card of grid.querySelectorAll(".collaboration-project-card")) {
        const status = card.dataset.projectStatus;
        const matchesQuery = !query || card.textContent.toLocaleLowerCase().includes(query);
        const matchesTeam = teamId === "all" || card.dataset.teamIds.split(",").includes(teamId);
        const visible = matchesQuery && matchesTeam && (activeCategory.value === "all" || status === activeCategory.value);
        card.hidden = !visible;
        if (matchesQuery && matchesTeam) {
          visibleCounts.set("all", visibleCounts.get("all") + 1);
          visibleCounts.set(status, visibleCounts.get(status) + 1);
        }
      }
      categoryTabs.querySelectorAll("[data-project-category]").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.projectCategory === activeCategory.value));
      });
      for (const [id, count] of visibleCounts) categoryTabs.querySelector(`[data-category-count="${id}"]`).textContent = String(count);
      grid.querySelector(".project-filter-empty")?.remove();
      if (grid.querySelectorAll(".collaboration-project-card:not([hidden])").length === 0 && viewModels.length) {
        grid.insertAdjacentHTML("beforeend", `<p class="project-filter-empty">${english ? "No projects match these filters." : "没有符合条件的项目。"}</p>`);
      }
    };
    categoryTabs.querySelectorAll("[data-project-category]").forEach((button) => button.addEventListener("click", () => {
      activeCategory.value = button.dataset.projectCategory;
      updateProjectList();
    }));
    searchInput.addEventListener("input", updateProjectList);
    teamFilter.addEventListener("change", updateProjectList);
    sortFilter.addEventListener("change", () => { sortModels(); updateProjectList(); });
    updateProjectList();
  } catch (error) { if (isAbort(error)) return; grid.innerHTML = `<div class="run-error">${esc(error.message || (english ? "Unable to load collaboration projects." : "无法读取协作项目"))}</div>`; }
}

async function renderProjectTeams(projectId, pageRequest = state.activeRequest) {
  if (pageRequest && !isCurrentRequest(pageRequest)) return;
  const root = $("#project-workspace-view");
  root.innerHTML = '<div class="project-loading">正在读取项目团队...</div>';
  try {
    const [projectResponse, mountedResponse, repositoryResponse] = await Promise.all([
      pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}`),
      pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/teams`),
      pageFetch("/api/v2/team-repository")
    ]);
    const project = await projectResponse.json();
    const mountedPayload = await mountedResponse.json();
    const repositoryPayload = await repositoryResponse.json();
    if (!projectResponse.ok) throw new Error(project.error || "项目不存在");
    if (!mountedResponse.ok) throw new Error(mountedPayload.error || "无法读取项目团队");
    if (!repositoryResponse.ok) throw new Error(repositoryPayload.error || "无法读取团队仓库");
    if (!isCurrentRequest(pageRequest)) return;
    const mounted = mountedPayload.mountedTeams || project.mountedTeams || [];
    const known = new Map((repositoryPayload.teams || []).map((team) => [team.projectId || team.teamVersionId, team]));
    mounted.forEach((team) => {
      const id = team.teamVersionId;
      if (id && !known.has(id)) known.set(id, { projectId: id, name: team.teamName, teamName: team.teamName, teamVersionId: id, teamVersionNumber: team.teamVersionNumber, teamVersionStatus: "trained", builtIn: team.builtIn });
    });
    const teams = [...known.values()].filter((team) => team.teamVersionStatus === "trained");
    root.innerHTML = `<section class="page-heading"><div><a class="detail-back" href="/projects/${encodeURIComponent(projectId)}" data-route="/projects/${encodeURIComponent(projectId)}">← 返回项目</a><div class="eyebrow">OGS Projects · 项目配置</div><h1>${esc(project.name)}</h1><p>${esc(project.overview || "选择项目使用的已练成团队版本")}</p></div><span class="project-status confirmed">${mounted.length} 个团队版本</span></section><section class="project-builder project-team-manager"><form id="project-team-management-form" class="project-form"><div class="new-team-form-heading"><span class="section-kicker">项目团队版本</span><h2>管理执行团队</h2><p>项目可以挂载多个已练成团队。每项任务选择一个团队；运行中的任务完成后才能修改挂载配置。</p></div><fieldset class="builder-choice-group"><legend>已练成团队 <span>至少选择一个</span></legend><div id="project-managed-team-options" class="builder-choice-grid">${teams.length ? teams.map((team) => { const id = team.projectId || team.teamVersionId; const selected = mounted.some((item) => item.teamVersionId === id); return `<label class="builder-choice${selected ? " selected" : ""}"><input type="checkbox" name="teamVersionIds" data-team-id="${esc(team.teamId || id)}" value="${esc(id)}"${selected ? " checked" : ""}><strong>${esc(team.teamName || team.name)} · v${team.teamVersionNumber || 1}${team.builtIn ? " · 内置" : ""}</strong><span>${esc((team.overview || "").slice(0, 140))}</span></label>`; }).join("") : '<p class="empty-note">暂无可用的已练成团队。</p>'}</div></fieldset><div class="new-team-form-footer"><p class="form-hint" id="project-team-management-hint">已创建的任务仍固定使用其原团队版本。移除挂载不会改写任务记录。</p><div class="form-actions"><a class="secondary-button" href="/projects/${encodeURIComponent(projectId)}" data-route="/projects/${encodeURIComponent(projectId)}">取消</a><button class="primary-button" type="submit">保存团队版本</button></div></div><p class="form-status" id="project-team-management-status" role="status" aria-live="polite"></p></form></section>`;
    const form = $("#project-team-management-form");
    const options = $("#project-managed-team-options");
    const addVersion = new URLSearchParams(window.location.search).get("addVersion");
    if (addVersion) {
      const candidate = options?.querySelector(`input[value="${CSS.escape(addVersion)}"]`);
      if (candidate) {
        const sourceTeamId = candidate.dataset.teamId;
        options.querySelectorAll(`input[data-team-id="${CSS.escape(sourceTeamId)}"]`).forEach((input) => { input.checked = input === candidate; });
        candidate.checked = true;
        candidate.closest(".builder-choice")?.classList.add("selected");
        const message = document.createElement("p");
        message.className = "form-hint";
        message.setAttribute("role", "status");
        message.textContent = "新练成的团队版本已预选，并会替换同一团队的旧挂载版本；保存后生效。";
        form.querySelector(".new-team-form-heading")?.append(message);
      }
    }
    const refreshSelection = () => options?.querySelectorAll(".builder-choice").forEach((card) => card.classList.toggle("selected", Boolean(card.querySelector("input")?.checked)));
    options?.querySelectorAll("input[type=checkbox]").forEach((input) => input.addEventListener("change", refreshSelection));
    bindDirtyForm(form, () => setDirty("project-team-management-form"));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = $("#project-team-management-status");
      const submit = form.querySelector("button[type=submit]");
      const selectedTeamVersionIds = new FormData(form).getAll("teamVersionIds").map(String);
      if (!selectedTeamVersionIds.length) { status.textContent = "请至少选择一个已练成团队版本。"; return; }
      submit.disabled = true;
      status.textContent = "正在保存团队配置…";
      try {
        const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/teams`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ teamVersionIds: selectedTeamVersionIds }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "团队配置保存失败");
        clearDirty("project-team-management-form");
        navigate(`/projects/${encodeURIComponent(projectId)}`);
      } catch (error) {
        if (isAbort(error)) return;
        status.textContent = error.message || "团队配置保存失败";
        submit.disabled = false;
      }
    });
  } catch (error) {
    if (isAbort(error)) return;
    root.innerHTML = `<div class="run-error">${esc(error.message || "无法读取项目团队")}</div>`;
  }
}

async function renderPlatformConfig() {
  const root = $("#platform-view");
  const isModels = location.pathname === "/platform/models" || location.pathname === "/platform";
  const title = isModels ? (state.locale === "en" ? "Run readiness" : "运行准备") : (state.locale === "en" ? "Run settings" : "运行设置");
  const subtitle = state.locale === "en" ? "Check whether tasks can run, then choose the default service and model." : "查看任务是否可以运行，并选择默认运行服务和模型。";
  root.innerHTML = `<section class="project-library-toolbar page-heading"><div class="repository-heading"><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="project-library-filters repository-actions"><button id="platform-discovery-refresh" class="secondary-button platform-action-button" type="button"><svg class="platform-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4.8 10a7.5 7.5 0 0 1 12.7-3L20 9M4 17v-5h5m10.2 2a7.5 7.5 0 0 1-12.7 3L4 15"/></svg><span>${state.locale === "en" ? "Refresh" : "刷新"}</span></button></div></section><section class="platform-config-grid"><article class="project-panel platform-discovery-panel"><div class="panel-head"><div><span class="section-kicker">运行状态</span><h2>${state.locale === "en" ? "Available services" : "可用运行服务"}</h2></div></div><div id="platform-providers" class="platform-list" data-layout-scroll>正在读取...</div></article><article class="project-panel platform-discovery-panel"><div class="panel-head"><div><span class="section-kicker" id="platform-models-kicker">模型状态</span><h2>${state.locale === "en" ? "Available models" : "可用模型"}</h2></div><div class="platform-filter-toggle" role="group" aria-label="${state.locale === "en" ? "Model filter mode" : "模型列表过滤模式"}"><button type="button" class="filter-toggle-btn active" data-model-filter="service" data-touch-target-exempt>${state.locale === "en" ? "By service" : "按服务"}</button><button type="button" class="filter-toggle-btn" data-model-filter="available" data-touch-target-exempt>${state.locale === "en" ? "Available only" : "仅可用"}</button></div></div><div id="platform-models" class="platform-list" data-layout-scroll>正在读取...</div></article><article class="project-panel platform-settings-panel"><div class="panel-head"><div><span class="section-kicker">默认设置</span><h2>任务运行设置</h2></div><p class="panel-note" id="platform-discovery-meta">正在读取检查时间...</p></div><form id="platform-settings-form" class="compact-form"><label>默认运行服务<select name="defaultProvider"><option value="codex">Codex</option><option value="opencode">OpenCode</option><option value="ollama">Ollama</option></select></label><label>默认模型<select name="defaultModel"><option value="default">自动选择</option></select></label><label><span>单次等待时间（秒）</span><input name="timeoutSeconds" type="number" min="10" max="604800" value="600" title="只限制单次模型请求等待返回的时间，不限制整个任务的执行时长" aria-describedby="platform-timeout-help"><small id="platform-timeout-help" class="platform-field-hint">只计算单次请求等待返回的时间，不限制整个任务执行多久。</small></label><label>失败后重试次数<input name="retryCount" type="number" min="0" max="5" value="1"></label><button class="primary-button platform-action-button" type="submit"><svg class="platform-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h12l3 3v13H4V4zM8 4v6h8V4M8 20v-7h8v7"/></svg><span>保存</span></button><p class="form-status" id="platform-settings-status"></p><p class="form-status platform-runtime-status" id="platform-runtime-status" role="status" aria-live="polite"></p></form></article></section>`;
  const modelProbes = new Map();
  let discoverySnapshot;
  let selectedSettings;
  let modelFilterMode = "service";
  let selectedBackend = "";
  const timeoutHelp = root.querySelector("#platform-timeout-help");
  if (timeoutHelp) timeoutHelp.textContent = "单次请求最长等待时间，不限制任务时长；超时后可从运行记录重试。";
  const capabilityLabels = (capabilities = {}) => [capabilities.textInput && "文本输入", capabilities.textOutput && "文本输出", capabilities.toolcall && "工具调用"].filter(Boolean);
  const userFacingStatus = (status) => {
    const labels = state.locale === "en"
      ? { checking: "Checking", runnable: "Runnable", unavailable: "Unavailable", not_installed: "Needs setup", installed_but_broken: "Needs attention", service_unavailable: "Needs attention" }
      : { checking: "检查中", runnable: "可运行", unavailable: "不可用", not_installed: "需要设置", installed_but_broken: "需要处理", service_unavailable: "需要处理" };
    return labels[status] || (state.locale === "en" ? "Needs attention" : "需要处理");
  };
  const sourceDetail = (item) => {
    const status = String(item.status || "");
    if (status === "checking") return state.locale === "en" ? "Checking whether tasks can run" : "正在检查是否可以运行任务";
    if (status === "runnable") return state.locale === "en" ? "Ready for tasks" : "可以运行任务";
    if (status === "unavailable") return state.locale === "en" ? "Not available for tasks" : "当前不能运行任务";
    if (status === "not_installed") return state.locale === "en" ? "Install or configure this service, then refresh" : "完成安装或设置后刷新";
    if (status === "service_unavailable") return state.locale === "en" ? "The service needs attention" : "运行服务需要处理";
    if (status === "installed_but_broken") return state.locale === "en" ? "The service needs attention" : "运行服务需要处理";
    return state.locale === "en" ? "Check the service before running" : "运行任务前请检查此服务";
  };
  const formatDiscoveryTime = (value) => { const date = new Date(value); return Number.isNaN(date.valueOf()) ? "时间未知" : date.toLocaleString(state.locale === "en" ? "en-US" : "zh-CN", { dateStyle: "medium", timeStyle: "short" }); };
  const probeKeyForModel = (item) => `${item.backend}:${item.modelId}`;
  const checkingSource = (item) => ({ ...item, status: item.status || "checking" });
  const mergeBackendDiscovery = (snapshot, backendPayload) => {
    const source = backendPayload?.source || backendPayload?.sources?.[0];
    const sources = (snapshot.sources || []).filter((item) => item.backend !== source?.backend);
    if (source) sources.push(source);
    const models = (snapshot.models || []).filter((item) => item.backend !== source?.backend);
    models.push(...(backendPayload?.models || []));
    return { ...snapshot, sources, models, generatedAt: backendPayload?.generatedAt || snapshot.generatedAt, discoveryPending: false };
  };
  const discoverBackendsIncrementally = async ({ forceRefresh = false, settings, initial } = {}) => {
    const backendResponse = await pageFetch("/api/v2/platform/backends");
    const backendPayload = await backendResponse.json();
    if (!backendResponse.ok) throw new Error(backendPayload.error || "无法读取运行底座");
    let snapshot = { generatedAt: new Date().toISOString(), sources: (backendPayload.backends || []).map(checkingSource), models: [], discoveryPending: true };
    renderDiscovery(snapshot, settings);
    const discoverOne = async (backend) => {
      // A slow CLI must remain visibly checking without holding the other
      // backends behind repeated server-side timeout windows.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await pageFetch(`/api/v2/platform/backends/${encodeURIComponent(backend.backend)}/discovery${forceRefresh ? "?refresh=1" : ""}`);
        const payload = await response.json();
        if (response.status !== 202) return { response, payload };
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return {
        response: { ok: true },
        payload: {
          source: {
            ...backend,
            status: "checking",
            detail: "底座检测仍在进行，请稍后刷新"
          },
          models: [],
          discoveryPending: false
        }
      };
    };
    await Promise.all((backendPayload.backends || []).map(async (backend) => {
      try {
        const { response, payload } = await discoverOne(backend);
        if (!response.ok) throw new Error(payload.error || "底座探测失败");
        snapshot = mergeBackendDiscovery(snapshot, payload);
      } catch (error) {
        if (isAbort(error)) return;
        snapshot = mergeBackendDiscovery(snapshot, { source: { ...backend, status: "installed_but_broken", detail: error.message || "底座探测失败" }, models: [] });
      }
      renderDiscovery(snapshot, settings);
    }));
    snapshot.discoveryPending = false;
    renderDiscovery(snapshot, settings);
    return snapshot;
  };
  const renderDiscovery = (discovery, settings) => {
    discoverySnapshot = discovery;
    selectedSettings = settings;
    const providers = discovery.sources || [];
    const models = discovery.models || [];
    const sourceByBackend = new Map(providers.map((item) => [item.backend, item]));

    if (!selectedBackend || !providers.some((item) => item.backend === selectedBackend)) {
      const firstRunnable = providers.find((item) => item.status === "runnable")?.backend;
      selectedBackend = firstRunnable || providers[0]?.backend || "";
    }

    $("#platform-providers").innerHTML = providers.length ? providers.map((item) => {
      const badge = { ...formatBackendStatusBadge(item.status, state.locale), label: userFacingStatus(item.status) };
      const displayName = item.displayName || resolveBackendIconEntry(item.backend).displayName;
      const isSelected = modelFilterMode === "service" && item.backend === selectedBackend;
      return `<div class="platform-source-row is-clickable${isSelected ? " is-selected" : ""}" data-backend="${esc(item.backend)}" tabindex="0" role="button" aria-selected="${isSelected ? "true" : "false"}" title="${esc(displayName)}"><div class="platform-technical-icon" aria-label="${esc(displayName)}">${renderBackendIcon(item.backend, { iconKey: item.iconKey, displayName, status: item.status, size: 24, includeId: false })}</div><div class="platform-row-main"><div class="platform-row-title"><strong>${esc(displayName)}</strong><span class="status-chip ${esc(badge.chipClass)}">${esc(badge.label)}</span></div><span class="platform-row-detail">${esc(sourceDetail(item))}</span></div></div>`;
    }).join("") : `<div class="platform-empty">${state.locale === "en" ? "No services discovered." : "暂未发现运行底座"}</div>`;

    const toggleContainer = root.querySelector(".platform-filter-toggle");
    if (toggleContainer) {
      toggleContainer.querySelectorAll(".filter-toggle-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.modelFilter === modelFilterMode);
      });
    }

    let filteredModels = models;
    const kicker = $("#platform-models-kicker");
    if (modelFilterMode === "service") {
      filteredModels = models.filter((item) => item.backend === selectedBackend);
      const source = sourceByBackend.get(selectedBackend);
      const backendDisplayName = source?.displayName || resolveBackendIconEntry(selectedBackend).displayName || selectedBackend;
      if (kicker) {
        kicker.textContent = selectedBackend
          ? (state.locale === "en" ? `Catalog · ${backendDisplayName}` : `模型目录 · ${backendDisplayName}`)
          : (state.locale === "en" ? "Catalog" : "模型目录");
      }
    } else {
      filteredModels = models.filter((item) => {
        const probeKey = probeKeyForModel(item);
        const probe = modelProbes.get(probeKey);
        if (probe) return probe.status === "runnable";
        const source = sourceByBackend.get(item.backend);
        return ["verified", "runnable"].includes(probe?.status || item.status) || (probe === undefined && item.runnable === true);
      });
      if (kicker) {
        kicker.textContent = state.locale === "en" ? `Catalog · Available (${filteredModels.length})` : `模型目录 · 仅可用 (${filteredModels.length})`;
      }
    }

    const emptyMessage = modelFilterMode === "service"
      ? (state.locale === "en" ? "No models discovered for this service." : "该运行底座暂未发现模型")
      : (state.locale === "en" ? "No runnable models currently available." : "暂无可用的模型");

    $("#platform-models").innerHTML = filteredModels.length ? filteredModels.map((item) => {
      const capabilities = capabilityLabels(item.capabilities);
      const probeKey = probeKeyForModel(item);
      const probe = modelProbes.get(probeKey);
      const modelStatus = probe?.status || item.status || "unverified";
      const availability = modelStatus === "verified" || probe?.status === "runnable" ? "可运行" : modelStatus === "unavailable" || probe?.status === "failed" ? "不可用" : modelStatus === "checking" ? "探测中" : "已发现，待验证";
      const chip = modelStatus === "verified" || probe?.status === "runnable" ? "confirmed" : modelStatus === "unavailable" || probe?.status === "failed" ? "error" : "";
      const message = modelStatus === "verified" || probe?.status === "runnable"
        ? `<span class="platform-row-detail">${state.locale === "en" ? "Ready for tasks" : "可以运行任务"}</span>`
        : modelStatus === "checking"
          ? `<span class="platform-row-detail">${state.locale === "en" ? "Checking availability" : "正在检查可用性"}</span>`
          : `<span class="platform-row-detail">${state.locale === "en" ? "Unavailable; choose another model or open technical details" : "当前不可用，请选择其他模型或查看技术详情"}</span>`;
      const source = sourceByBackend.get(item.backend);
      const backendDisplayName = source?.displayName || resolveBackendIconEntry(item.backend).displayName;
      return `<div class="platform-model-row is-clickable" data-backend="${esc(item.backend)}" data-model-id="${esc(item.modelId)}" tabindex="0" role="button" title="点击验证模型">${renderBackendIcon(item.backend, { iconKey: source?.iconKey, displayName: backendDisplayName, status: source?.status, size: 22, includeId: false })}<div class="platform-row-main"><div class="platform-row-title"><strong>${esc(item.modelId)}</strong><span class="status-chip ${chip}">${availability}</span></div><span class="platform-row-detail">${esc(backendDisplayName)} · ${esc(item.name || item.modelId)}</span>${message}<div class="platform-capabilities">${capabilities.length ? capabilities.map((label) => `<span>${esc(label)}</span>`).join("") : "<span>能力信息未提供</span>"}</div></div></div>`;
    }).join("") : `<div class="platform-empty">${emptyMessage}</div>`;
    const hasCodexModel = models.some((item) => item.backend === "codex" && ["verified", "runnable"].includes(modelProbes.get(probeKeyForModel(item))?.status));
    const hasOpenCodeModel = models.some((item) => item.backend === "opencode" && ["verified", "runnable"].includes(modelProbes.get(probeKeyForModel(item))?.status));
    const selectedSource = sourceByBackend.get(selectedBackend);
    const selectedDisplayName = selectedSource?.displayName || resolveBackendIconEntry(selectedBackend).displayName || selectedBackend;
    const missingBackends = [!hasCodexModel && "Codex", !hasOpenCodeModel && "OpenCode"].filter(Boolean);
    const requirementMessage = modelFilterMode === "service" && selectedBackend && !["codex", "opencode"].includes(selectedBackend)
      ? (state.locale === "en"
        ? `${selectedDisplayName} models are read from the local ${selectedDisplayName} configuration. Click a model to verify it through ${selectedSource?.transport || "its native protocol"}.`
        : `已读取 ${selectedDisplayName} 的本地配置模型。点击模型后，将通过 ${selectedSource?.transport || "该底座原生协议"} 执行实际请求验证。`)
      : missingBackends.length
        ? (state.locale === "en"
          ? `No ${missingBackends.join(" or ")} model has passed a live availability probe. Probe discovered models before using them. Team Assistant requires OpenCode.`
          : `尚无通过实际请求验证的 ${missingBackends.join(" 或 ")} 模型。请对发现的模型执行可用性探测；团队教练对话需要 OpenCode。`)
        : (state.locale === "en"
          ? "Codex and OpenCode models have passed live availability probes. Team Assistant uses OpenCode."
          : "Codex 和 OpenCode 均有模型通过实际请求验证；团队教练对话使用 OpenCode。");
    $("#platform-models .platform-model-requirement")?.remove();
    $("#platform-models").insertAdjacentHTML("afterbegin", `<p class="form-hint platform-model-requirement" role="status">${esc(requirementMessage)}</p>`);
    $("#platform-discovery-meta").textContent = `上次检查：${formatDiscoveryTime(discovery.generatedAt)}${discovery.stale ? " · 建议刷新" : ""}`;
    const providerSelect = document.querySelector("#platform-settings-form select[name=defaultProvider]");
    if (providerSelect && settings?.defaultProvider) providerSelect.value = settings.defaultProvider;
    const modelSelect = document.querySelector("#platform-settings-form select[name=defaultModel]");
    if (modelSelect) {
      const backend = providerSelect?.value || settings?.defaultProvider || "codex";
      const runnableModels = models.filter((item) => item.backend === backend && ["verified", "runnable"].includes(modelProbes.get(probeKeyForModel(item))?.status));
      modelSelect.innerHTML = `<option value="default">自动选择</option>${runnableModels.map((item) => `<option value="${esc(item.modelId)}">${esc(item.name || item.modelId)} · ${esc(item.backend)} · ${esc(item.modelId)}</option>`).join("")}`;
      const savedModel = settings?.defaultModel;
      const selectedModel = runnableModels.find((item) => item.modelId === savedModel || `${item.backend}/${item.modelId}` === savedModel);
      modelSelect.value = selectedModel ? selectedModel.modelId : "default";
    }
    if (settings) {
      const timeout = document.querySelector("#platform-settings-form input[name=timeoutSeconds]");
      const retry = document.querySelector("#platform-settings-form input[name=retryCount]");
      if (timeout) timeout.value = settings.timeoutSeconds;
      if (retry) retry.value = settings.retryCount;
    }
    const runtimeStatus = $("#platform-runtime-status");
    if (runtimeStatus) {
      runtimeStatus.textContent = settings?.runtimeApplied === false
        ? "设置已持久化；默认模型用于未单独绑定模型的角色，超时与重试等运行时设置将在后续运行生效。"
        : settings?.runtimeApplied === true ? "设置已应用到当前运行时。" : "";
    }
  };
  $("#platform-discovery-refresh")?.addEventListener("click", async (event) => {
    const button = event.currentTarget; const label = button.querySelector("span"); const currentSettings = Object.fromEntries(new FormData(document.querySelector("#platform-settings-form") || document.createElement("form")).entries()); button.disabled = true; label.textContent = "刷新中";
    try {
      modelProbes.clear();
      await discoverBackendsIncrementally({ forceRefresh: true, settings: currentSettings });
      label.textContent = "已刷新";
      setTimeout(() => { label.textContent = "刷新"; }, 1500);
    }
    catch (error) { if (isAbort(error)) return; showToast(error.message || "刷新失败"); label.textContent = "重试"; }
    finally { button.disabled = false; }
  });
  $("#platform-providers")?.addEventListener("click", (event) => {
    const row = event.target.closest(".platform-source-row");
    if (!row) return;
    const backend = row.dataset.backend;
    if (backend) {
      selectedBackend = backend;
      modelFilterMode = "service";
      if (discoverySnapshot) renderDiscovery(discoverySnapshot, selectedSettings);
    }
  });
  $("#platform-models")?.addEventListener("click", async (event) => {
    const row = event.target.closest(".platform-model-row");
    if (!row) return;
    const model = { backend: row.dataset.backend, modelId: row.dataset.modelId };
    const key = `${model.backend}:${model.modelId}`;
    modelProbes.set(key, { status: "checking" });
    if (discoverySnapshot) renderDiscovery(discoverySnapshot, selectedSettings);
    try {
      const response = await pageFetch("/api/v2/platform/models/probe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(model) });
      const payload = await response.json();
      modelProbes.set(key, payload.result || { status: "failed", message: "未收到探测结果" });
    } catch (error) {
      if (isAbort(error)) return;
      modelProbes.set(key, { status: "failed", message: error.message || "模型探测失败" });
    }
    if (discoverySnapshot) renderDiscovery(discoverySnapshot, selectedSettings);
  });
  $("#platform-providers")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      const row = event.target.closest(".platform-source-row");
      if (row) {
        event.preventDefault();
        row.click();
      }
    }
  });
  root.querySelector(".platform-filter-toggle")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-model-filter]");
    if (!btn) return;
    const mode = btn.dataset.modelFilter;
    if (mode && mode !== modelFilterMode) {
      modelFilterMode = mode;
      if (discoverySnapshot) renderDiscovery(discoverySnapshot, selectedSettings);
    }
  });
  try {
    const [settingsResponse, backendsSnapshot] = await Promise.all([pageFetch("/api/v2/platform/settings"), discoverBackendsIncrementally({ settings: undefined })]);
    const settingsPayload = await settingsResponse.json();
    if (!settingsResponse.ok) throw new Error(settingsPayload.error || "无法读取平台配置");
    renderDiscovery(backendsSnapshot, settingsPayload.settings);
    $("#platform-settings-form select[name=defaultProvider]")?.addEventListener("change", () => {
      const form = document.querySelector("#platform-settings-form");
      const current = Object.fromEntries(new FormData(form).entries());
      current.defaultModel = "default";
      renderDiscovery(discoverySnapshot, current);
    });
    $("#platform-settings-form")?.addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const response = await pageFetch("/api/v2/platform/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(form.entries())) }); const result = await response.json(); if (!isCurrentRequest(state.activeRequest)) return; $("#platform-settings-status").textContent = response.ok ? "已保存" : (result.error || "保存失败"); if (response.ok) renderDiscovery(discoverySnapshot, result.settings); });
  } catch (error) { if (isAbort(error)) return; $("#platform-providers").innerHTML = `<div class="platform-empty">${esc(error.message || "无法读取平台配置")}</div>`; $("#platform-models").innerHTML = `<div class="platform-empty">请检查运行服务后重试</div>`; }
}

async function renderHarnessRepository() {
  const root = $("#platform-view");
  const en = state.locale === "en";
  root.dataset.template = "D";
  root.innerHTML = `<section class="page-frame harness-repository-page" data-template="D" data-fit><header class="page-frame-header project-library-toolbar page-heading"><div class="repository-heading"><h1>${en ? "Harness repository" : "Harness 仓库"}</h1><p>${en ? "Create reusable execution templates and bind verified snapshots to team versions." : "配置可复用的执行模板，并将已验证快照绑定到团队版本。"}</p></div><div class="project-library-filters repository-actions harness-repository-filters"><label><span class="sr-only">${en ? "Search templates" : "搜索模板"}</span><input type="search" data-harness-search placeholder="${en ? "Search templates" : "搜索模板"}"></label><label><span class="sr-only">${en ? "Filter status" : "筛选状态"}</span><select data-harness-status-filter aria-label="${en ? "Filter status" : "筛选状态"}"><option value="all">${en ? "All statuses" : "全部状态"}</option><option value="draft">${en ? "Draft" : "草稿"}</option><option value="verified">${en ? "Verified" : "已验证"}</option><option value="failed">${en ? "Failed" : "验证失败"}</option><option value="archived">${en ? "Archived" : "已归档"}</select></label><span class="form-status harness-repository-status" data-harness-status role="status" aria-live="polite"></span><button class="secondary-button platform-action-button" type="button" data-harness-refresh title="${en ? "Refresh templates" : "刷新模板"}">↻<span>${en ? "Refresh" : "刷新"}</span></button><button class="primary-button platform-action-button" type="button" data-harness-create>＋<span>${en ? "New template" : "新建模板"}</span></button></div></header><div class="page-frame-body" data-layout-scroll><section class="harness-section"><div class="harness-section-heading"><div><span class="section-kicker">${en ? "Built-in starters" : "内置模板"}</span><h2>${en ? "Stable starters" : "稳定起始模板"}</h2></div><p class="panel-note">${en ? "Built-ins are stable and cannot be archived. Copy any published template when you need a variant." : "内置模板稳定可用且不可归档；需要变体时，可复制任意已发布模板。"}</p></div><div class="harness-template-card-grid" data-harness-builtins></div></section><section class="harness-section"><div class="harness-section-heading"><div><span class="section-kicker">${en ? "My templates" : "我的模板"}</span><h2>${en ? "Harness templates" : "Harness 模板"}</h2></div></div><div class="harness-template-card-grid" data-harness-list><p class="project-loading">${en ? "Loading Harness templates…" : "正在读取 Harness 模板…"}</p></div></section><details class="harness-reference-panel"><summary><span><span class="section-kicker">${en ? "Local reference" : "本机参考"}</span><strong>${en ? "Local backend and model discovery" : "本机底座和模型发现"}</strong></span><span class="harness-reference-summary" data-harness-reference-summary>${en ? "Loading…" : "正在读取…"}</span></summary><div class="harness-reference-body"><div class="harness-reference-actions"><p class="panel-note">${en ? "Read-only discovery from installed local CLIs. Template availability follows the discovered backend and model." : "只读展示本机已安装 CLI 的发现结果；模板可用性取决于对应底座和模型。"}</p><button type="button" class="secondary-button" data-harness-reference-refresh>↻ ${en ? "Refresh" : "刷新"}</button></div><div class="harness-reference-grid"><div><h3>${en ? "Backends" : "底座"}</h3><div class="harness-reference-list" data-harness-reference-backends><span class="empty-note">${en ? "Loading…" : "正在读取…"}</span></div></div><div><h3>${en ? "Models" : "模型"}</h3><div class="harness-reference-list" data-harness-reference-models><span class="empty-note">${en ? "Loading…" : "正在读取…"}</span></div></div></div></div></details></div></section>`;

  const referencePanel = root.querySelector(".harness-reference-panel");
  const referenceBody = root.querySelector(".page-frame-body");
  if (referencePanel && referenceBody) referenceBody.insertBefore(referencePanel, referenceBody.firstElementChild);
  const referenceActions = referencePanel?.querySelector(".harness-reference-actions");
  if (referenceActions && !referenceActions.querySelector("[data-harness-reference-backend-filters]")) {
    const refresh = referenceActions.querySelector("[data-harness-reference-refresh]");
    if (refresh) refresh.classList.add("harness-reference-refresh");
    refresh?.insertAdjacentHTML("beforebegin", `<div class="harness-reference-controls"><div class="harness-reference-filter-group" data-harness-reference-backend-filters role="group" aria-label="${en ? "Backend filter" : "底座筛选"}"><button type="button" class="filter-toggle-btn active" data-reference-backend="all">${en ? "All" : "全部"}</button></div><div class="harness-reference-filter-group" role="group" aria-label="${en ? "Model availability" : "模型可用性"}"><button type="button" class="filter-toggle-btn active" data-reference-availability="all">${en ? "All models" : "全部模型"}</button><button type="button" class="filter-toggle-btn" data-reference-availability="available">${en ? "Available" : "仅可用"}</button></div></div>`);
  }
  const modelHeading = referencePanel?.querySelector("[data-harness-reference-models]")?.parentElement?.querySelector("h3");
  if (modelHeading && !modelHeading.querySelector("[data-harness-reference-model-count]")) modelHeading.insertAdjacentHTML("beforeend", ` <span class="harness-reference-count" data-harness-reference-model-count></span>`);
  const list = root.querySelector("[data-harness-list]");
  const builtinsHost = root.querySelector("[data-harness-builtins]");
  const status = root.querySelector("[data-harness-status]");
  const referenceSummary = root.querySelector("[data-harness-reference-summary]");
  const referenceBackends = root.querySelector("[data-harness-reference-backends]");
  const referenceModels = root.querySelector("[data-harness-reference-models]");
  const referenceModelCount = root.querySelector("[data-harness-reference-model-count]");
  const builtinTemplates = [
    { templateId: "builtin.codex.gpt-6-luna", name: "Codex starter", backend: "codex", model: "gpt-6-luna", description: en ? "Codex CLI starter; copies enable all discovered tools." : "Codex CLI 起始模板；复制时默认开放全部已发现工具。" },
    { templateId: "builtin.opencode.gpt-6-luna", name: "OpenCode starter", backend: "opencode", model: "gpt-6-luna", description: en ? "OpenCode starter; copies enable all discovered tools." : "OpenCode 起始模板；复制时默认开放全部已发现工具。" },
    { templateId: "builtin.pi.gpt-6-luna", name: "Pi starter", backend: "pi", model: "gpt-6-luna", description: en ? "Pi starter; copies enable all discovered tools." : "Pi 起始模板；复制时默认开放全部已发现工具。" }
  ].map((item) => ({ ...item, allowedTools: [], environment: { filesystem: "none", process: "deny", network: "deny", limits: { timeoutMs: 600000, maxOutputBytes: 131072 } } }));
  let templates = [];
  let backendSnapshot = [];
  let referenceSnapshot = { sources: [], models: [] };
  let referenceBackendFilter = "all";
  let referenceAvailabilityFilter = "all";
  let discoveryReady = false;
  const setDiscoveryBusy = (busy) => {
    discoveryReady = !busy;
    root.dataset.discoveryPending = busy ? "true" : "false";
    root.querySelectorAll("[data-harness-create], [data-harness-edit], [data-harness-verify], [data-harness-copy], [data-harness-copy-builtin], [data-harness-archive]").forEach((button) => { button.disabled = busy; });
  };
  const modelMatches = (candidate, requested) => {
    const actual = String(candidate?.modelId || candidate?.id || "").trim();
    const expected = String(requested || "").trim();
    return Boolean(actual && expected) && (actual === expected || (!expected.includes("/") && actual.endsWith(`/${expected}`)));
  };
  const templateDependencyState = (item) => {
    if (!discoveryReady) return { label: en ? "Checking backend and model" : "正在检查底座和模型", className: "pending" };
    const source = referenceSnapshot.sources.find((entry) => entry.backend === item.backend);
    const model = referenceSnapshot.models.find((entry) => entry.backend === item.backend && modelMatches(entry, item.model));
    if (!source || ["unavailable", "not_installed", "installed_but_broken", "disabled"].includes(String(source.status || "").toLowerCase())) return { label: en ? "Backend unavailable" : "底座不可用", className: "failed" };
    if (!model || !modelIsAvailable(model)) return { label: en ? "Model unavailable" : "模型不可用", className: "failed" };
    return { label: en ? "Runtime available" : "运行可用", className: "confirmed" };
  };

  const normalizeTemplate = (entry) => {
    const template = entry?.template && typeof entry.template === "object" ? entry.template : entry;
    return { ...template, ...entry, template: undefined, id: entry?.templateId || template?.templateId, templateId: entry?.templateId || template?.templateId, backend: entry?.backend || template?.backend, model: entry?.model || template?.model, allowedTools: entry?.allowedTools || template?.allowedTools || [], environment: entry?.environment || template?.environment || {}, status: entry?.status || template?.status || "draft", verification: entry?.verification || template?.verification };
  };
  const statusLabel = (value) => ({ draft: en ? "Draft" : "草稿", verified: en ? "Verified" : "已验证", failed: en ? "Failed" : "验证失败", archived: en ? "Archived" : "已归档", verifying: en ? "Verifying" : "验证中" }[value] || value || (en ? "Draft" : "草稿"));
  const statusClass = (value) => value === "verified" ? "confirmed" : value === "failed" ? "failed" : value === "archived" ? "archived" : "pending";
  const renderBuiltins = () => {
    builtinsHost.innerHTML = builtinTemplates.map((item) => { const dependency = templateDependencyState(item); return `<article class="harness-template-card harness-template-card--builtin"><div class="harness-template-card-head">${renderBackendIcon(item.backend, { size: 28, displayName: item.backend })}<div><strong>${esc(item.name)}</strong><span class="harness-template-card-subtitle">${esc(item.backend)} · ${esc(item.model)}</span></div><span class="status-chip confirmed">${en ? "Stable" : "稳定模板"}</span></div><p>${esc(item.description)}</p><div class="harness-template-card-meta"><span>${en ? "All discovered tools on copy" : "复制时默认开放全部已发现工具"}</span><span class="harness-template-dependency ${dependency.className}">${esc(dependency.label)}</span><span>${en ? "Built-in · cannot be archived" : "内置 · 不可归档"}</span></div><button type="button" class="secondary-button" data-harness-copy-builtin="${esc(item.templateId)}">＋ ${en ? "Copy" : "复制"}</button></article>`; }).join("");
  };
  const renderList = () => {
    const query = String(root.querySelector("[data-harness-search]")?.value || "").trim().toLowerCase();
    const filter = root.querySelector("[data-harness-status-filter]")?.value || "all";
    const visible = templates.filter((item) => (filter === "all" || item.status === filter) && (!query || `${item.templateId} ${item.name || ""} ${item.backend || ""} ${item.model || ""}`.toLowerCase().includes(query)));
    if (!visible.length) { list.innerHTML = `<div class="platform-empty">${en ? "No Harness templates match this filter." : "没有符合条件的 Harness 模板。"}</div>`; return; }
    list.innerHTML = visible.map((item) => {
      const env = item.environment || {};
      const limits = env.limits || {};
      const allowedTools = item.allowedTools || [];
      const verificationMessage = item.verification?.message || item.verification?.error?.message;
      const dependency = templateDependencyState(item);
      return `<article class="harness-template-card" data-template-id="${esc(item.templateId || "")}"><div class="harness-template-card-head">${renderBackendIcon(item.backend, { size: 28, displayName: item.backend })}<div><strong>${esc(item.name || item.templateId || "Harness")}</strong><span class="harness-template-card-subtitle">${esc(item.backend || "-")} · ${esc(item.model || "-")}</span></div><span class="status-chip ${statusClass(item.status)}">${esc(statusLabel(item.status))}</span></div><p class="harness-template-card-id"><code>${esc(item.templateId || "")}</code></p><div class="harness-template-card-meta"><span>${allowedTools.length} ${en ? "allowed tools" : "个允许工具"}</span><span class="harness-template-dependency ${dependency.className}">${esc(dependency.label)}</span><span>${en ? "Reasoning" : "推理"}: ${esc(String(item.reasoningEffort || "auto"))}</span><span>${esc(String(env.filesystem || "none"))} · ${esc(String(env.process || "deny"))} · ${esc(String(env.network || "deny"))}</span>${limits.timeoutMs ? `<span>${esc(String(limits.timeoutMs))} ms` : ""}</div>${verificationMessage ? `<p class="harness-template-error">${esc(verificationMessage)}</p>` : ""}<div class="harness-template-actions"><button class="text-button" type="button" data-harness-edit="${esc(item.templateId || "")}">${en ? "Edit" : "编辑"}</button><button class="text-button" type="button" data-harness-verify="${esc(item.templateId || "")}"${item.status === "archived" ? " disabled" : ""}>${en ? "Verify" : "验证"}</button>${item.status === "verified" ? `<button class="text-button" type="button" data-harness-copy="${esc(item.templateId || "")}">${en ? "Copy" : "复制"}</button>` : ""}${item.templateId?.startsWith("builtin.") ? "" : `<button class="text-button danger-button" type="button" data-harness-archive="${esc(item.templateId || "")}">${en ? "Archive" : "归档"}</button>`}</div></article>`;
    }).join("");
  };
  const modelIsAvailable = (item) => item?.runnable === true || ["runnable", "verified", "available", "ready"].includes(String(item?.status || "").toLowerCase());
  const renderReference = (sources = [], models = []) => {
    referenceSnapshot = { sources, models };
    const runnable = sources.filter((item) => models.some((model) => model.backend === item.backend && modelIsAvailable(model))).length;
    const availableModels = models.filter(modelIsAvailable);
    const selectedSource = referenceBackendFilter === "all" ? null : sources.find((item) => item.backend === referenceBackendFilter);
    const visibleModels = models.filter((item) => (!selectedSource || item.backend === selectedSource.backend) && (referenceAvailabilityFilter !== "available" || modelIsAvailable(item)));
    const backendAvailability = (item) => {
      const explicitStatus = String(item.status || "").toLowerCase();
      if (["unavailable", "not_installed", "installed_but_broken", "disabled"].includes(explicitStatus)) return { key: "unavailable", label: en ? "unavailable" : "不可用" };
      if (models.some((model) => model.backend === item.backend && modelIsAvailable(model))) return { key: "available", label: en ? "available" : "可用" };
      return { key: "checking", label: en ? "checking" : "检查中" };
    };
    referenceSummary.innerHTML = `<span class="harness-reference-stat"><strong>${sources.length}</strong><small>${en ? "backends" : "底座"}</small></span><span class="harness-reference-stat"><strong>${models.length}</strong><small>${en ? "models" : "模型"}</small></span><span class="harness-reference-stat is-available"><strong>${availableModels.length}</strong><small>${en ? "available" : "可用"}</small></span><span class="harness-reference-stat is-ready"><strong>${runnable}</strong><small>${en ? "ready" : "就绪"}</small></span>`;
    const backendFilters = root.querySelector("[data-harness-reference-backend-filters]");
    if (backendFilters) {
      backendFilters.innerHTML = `<button type="button" class="filter-toggle-btn${referenceBackendFilter === "all" ? " active" : ""}" data-reference-backend="all">${en ? "All" : "全部"}</button>${sources.map((item) => `<button type="button" class="filter-toggle-btn${referenceBackendFilter === item.backend ? " active" : ""}" data-reference-backend="${esc(item.backend)}">${esc(item.displayName || item.backend)}</button>`).join("")}`;
    }
    root.querySelectorAll("[data-reference-availability]").forEach((button) => button.classList.toggle("active", button.dataset.referenceAvailability === referenceAvailabilityFilter));
    referenceBackends.innerHTML = sources.length ? sources.map((item) => { const availability = backendAvailability(item); return `<button type="button" class="harness-reference-row${referenceBackendFilter === item.backend ? " is-selected" : ""}" data-reference-backend-row="${esc(item.backend)}" aria-pressed="${referenceBackendFilter === item.backend}">${renderBackendIcon(item.backend, { size: 22, displayName: item.displayName || item.backend, status: availability.key })}<span><strong>${esc(item.displayName || item.backend)}</strong><small>${esc(availability.label)}${item.modelCount !== undefined ? ` · ${esc(item.modelCount)} ${en ? "models" : "个模型"}` : ""}</small></span></button>`; }).join("") : `<span class="empty-note">${en ? "No local backends discovered." : "未发现本机底座。"}</span>`;
    referenceModels.innerHTML = visibleModels.length ? visibleModels.slice(0, 30).map((item) => `<div class="harness-reference-row"><span class="harness-reference-model-mark">M</span><span><strong>${esc(item.name || item.modelId || item.id || "model")}</strong><small>${esc(item.backend || "-")} · ${esc(item.status || (item.runnable ? "runnable" : "discovered"))}</small></span></div>`).join("") : `<span class="empty-note">${referenceAvailabilityFilter === "available" ? (en ? "No available models for this filter." : "当前筛选下没有可用模型。") : selectedSource ? (en ? "No models for this backend." : "该底座暂未发现模型。") : (en ? "No local models discovered." : "未发现本机模型。")}</span>`;
    if (referenceModelCount) referenceModelCount.textContent = `(${visibleModels.length}/${availableModels.length} ${en ? "available" : "可用"})`;
  };
  const loadReference = async (forceRefresh = false) => {
    setDiscoveryBusy(true);
    try {
      const query = forceRefresh ? "?refresh=1" : "";
      const response = await pageFetch(`/api/v2/platform/discovery${query}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || (en ? "Unable to read local discovery." : "无法读取本机发现结果。"));
      renderReference(payload.sources || [], payload.models || []);
      setDiscoveryBusy(false);
      renderBuiltins();
      renderList();
    } catch (error) { setDiscoveryBusy(false); referenceSummary.textContent = en ? "Unavailable" : "暂不可用"; referenceBackends.innerHTML = `<span class="harness-template-error">${esc(error.message || "")}</span>`; referenceModels.innerHTML = ""; renderBuiltins(); renderList(); }
  };
  const getTemplate = (id) => templates.find((item) => item.templateId === id);
  const loadBackends = async () => {
    const response = await pageFetch("/api/v2/harness/backends").catch(() => undefined);
    if (response?.ok) {
      const payload = await response.json();
      backendSnapshot = payload.backends || payload.sources || [];
      return;
    }
    const fallback = await pageFetch("/api/v2/platform/backends");
    const payload = await fallback.json();
    backendSnapshot = payload.backends || [];
  };
  const discover = async (backend, model) => {
    const encoded = encodeURIComponent(backend);
    const modelQuery = model ? `?model=${encodeURIComponent(model)}` : "";
    let response = await pageFetch(`/api/v2/harness/backends/${encoded}/discovery${modelQuery}`).catch(() => undefined);
    if (!response || response.status === 404) response = await pageFetch(`/api/v2/platform/backends/${encoded}/discovery`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || (en ? "Capability discovery failed." : "能力发现失败。"));
    return payload;
  };
  const closeDialog = (dialog) => { if (dialog.open) dialog.close(); dialog.remove(); };
  const openEditor = async (source) => {
    const item = source ? normalizeTemplate(source) : normalizeTemplate({ templateId: `harness.${Date.now().toString(36)}`, backend: "codex", model: "gpt-6-luna", allowedTools: [], environment: { filesystem: "none", process: "deny", network: "deny", limits: { timeoutMs: 600000, maxOutputBytes: 131072, maxStorageBytes: 104857600 } }, status: "draft" });
    const dialog = document.createElement("dialog");
    dialog.className = "harness-editor-dialog";
    const backendOptions = (backendSnapshot.length ? backendSnapshot : [{ backend: item.backend, displayName: item.backend }]).map((backend) => `<option value="${esc(backend.backend || backend.id || "")}"${(backend.backend || backend.id) === item.backend ? " selected" : ""}>${esc(backend.displayName || backend.backend || backend.id || "")}</option>`).join("");
    const env = item.environment || {};
    const limits = env.limits || {};
    const reasoningOptions = [
      ["auto", en ? "Auto" : "自动"],
      ["off", en ? "Off" : "关闭"],
      ["on", en ? "On" : "开启"],
      ["low", en ? "Low" : "低"],
      ["medium", en ? "Medium" : "中"],
      ["high", en ? "High" : "高"],
      ["xhigh", en ? "Very high" : "很高"],
      ["max", en ? "Max" : "最高"]
    ];
    const reasoningSelect = reasoningOptions.map(([value, label]) => `<option value="${value}"${(item.reasoningEffort || "auto") === value ? " selected" : ""}>${label}</option>`).join("");
    dialog.innerHTML = `<form method="dialog" class="harness-editor-form"><div class="dialog-head"><div><span class="section-kicker">${source ? (en ? "Edit template" : "编辑模板") : (en ? "New template" : "新建模板")}</span><h2>${esc(item.name || item.templateId)}</h2></div><button type="button" class="close-button" data-harness-close aria-label="${en ? "Close" : "关闭"}">×</button></div><div class="harness-editor-grid"><label>${en ? "Template ID" : "模板 ID"}<input name="templateId" required pattern="[a-zA-Z0-9._\\-]+" value="${esc(item.templateId || "")}"${source ? " readonly" : ""}></label><label>${en ? "Display name" : "显示名称"}<input name="name" value="${esc(item.name || "")}" placeholder="${en ? "Optional display name" : "可选显示名称"}"></label><label>${en ? "Backend" : "底座"}<select name="backend" required>${backendOptions}</select></label><label>${en ? "Model" : "模型"}<input name="model" required value="${esc(item.model || "gpt-6-luna")}"></label><label>${en ? "Model variant" : "模型变体"}<input name="variant" value="${esc(item.variant || "")}" placeholder="${en ? "Optional backend variant" : "可选的底座模型变体"}"></label><label>${en ? "Reasoning strength" : "推理强度"}<select name="reasoningEffort">${reasoningSelect}</select></label><label class="harness-wide">${en ? "Description" : "说明"}<textarea name="description" rows="2">${esc(item.description || "")}</textarea></label><fieldset class="harness-tool-fieldset harness-wide"><legend>${en ? "Allowed tools" : "允许工具"}</legend><p class="form-hint" data-harness-tool-hint>${en ? "Choose tools after native discovery. Only verified tools can be allowed." : "先执行底座能力发现；只能选择已验证工具。"}</p><div class="harness-tool-options" data-harness-tools></div></fieldset><fieldset class="harness-environment-fieldset harness-wide"><legend>${en ? "Environment and limits" : "环境与配额"}</legend><div class="harness-environment-grid"><label>Filesystem<select name="filesystem"><option value="none">none</option><option value="read_only">read_only</option><option value="staged">staged</option></select></label><label>Process<select name="process"><option value="deny">deny</option><option value="allow">allow</option></select></label><label>Network<select name="network"><option value="deny">deny</option><option value="allow">allow</option></select></label><label>Timeout (ms)<input name="timeoutMs" type="number" min="1" value="${esc(String(limits.timeoutMs || 600000))}"></label><label>Max output bytes<input name="maxOutputBytes" type="number" min="1" value="${esc(String(limits.maxOutputBytes || 131072))}"></label><label>Max storage bytes<input name="maxStorageBytes" type="number" min="1" value="${esc(String(limits.maxStorageBytes || 104857600))}"></label></div></fieldset><section class="harness-readonly-capabilities harness-wide"><div class="panel-head"><div><span class="section-kicker">${en ? "Adapter capabilities" : "适配器能力"}</span><h3>${en ? "Reported by the backend" : "由底座报告"}</h3></div></div><div data-harness-capabilities class="harness-capabilities-readonly"><span class="empty-note">${en ? "Select a backend to inspect capabilities." : "选择底座查看能力。"}</span></div></section></div><p class="form-status" data-harness-editor-status role="status" aria-live="polite"></p><div class="form-actions"><button type="button" class="secondary-button" data-harness-close>${en ? "Cancel" : "取消"}</button><button type="button" class="secondary-button" data-harness-save-draft>${en ? "Save draft" : "保存草稿"}</button><button type="submit" class="primary-button" data-harness-save>${en ? "Save" : "保存"}</button></div></form>`;
    document.body.append(dialog);
    const form = dialog.querySelector("form");
    const toolHost = dialog.querySelector("[data-harness-tools]");
    const capHost = dialog.querySelector("[data-harness-capabilities]");
    const statusHost = dialog.querySelector("[data-harness-editor-status]");
    const toolHint = dialog.querySelector("[data-harness-tool-hint]");
    if (toolHint) toolHint.textContent = en
      ? "The Backend reports this catalog. Saving does not run a model; template verification performs only the minimal contract checks."
      : "工具清单由底座报告；保存不会调用模型，模板验证只执行最小合同检查。";
    const backendSelect = form.elements.backend;
    const selectedTools = new Set(item.allowedTools || []);
    let discoveredTools = [];
    let toolsConfigurable = true;
    let lastDiscoveryKey = `${item.backend}:${item.model}`;
    let discoveryRequestVersion = 0;
    const showDiscovery = async () => {
      const discoveryKey = `${backendSelect.value}:${form.elements.model.value.trim()}`;
      const requestVersion = ++discoveryRequestVersion;
      const isCurrentRequest = () => requestVersion === discoveryRequestVersion
        && discoveryKey === `${backendSelect.value}:${form.elements.model.value.trim()}`;
      const bindingChanged = discoveryKey !== lastDiscoveryKey;
      const saveButtons = [...form.querySelectorAll("[data-harness-save-draft], button[type=submit]")];
      saveButtons.forEach((button) => { button.disabled = true; });
      toolHost.innerHTML = `<span class="empty-note">${en ? "Discovering native tools…" : "正在发现原生工具…"}</span>`;
      try {
        const payload = await discover(backendSelect.value, form.elements.model.value);
        if (!isCurrentRequest()) return;
        const sourceInfo = payload.source || payload.sources?.find((entry) => entry.backend === backendSelect.value) || {};
        const resources = payload.resources || sourceInfo.resources || {};
        const capabilities = sourceInfo.capabilities || payload.capabilities || {};
        const nativeStatus = payload.nativeTools?.status || "ready";
        const nativeDetail = payload.nativeTools?.detail || "";
        toolsConfigurable = payload.nativeTools?.configurable !== false;
        const tools = Array.isArray(payload.nativeTools?.verifiedTools)
          ? payload.nativeTools.verifiedTools.filter((tool) => typeof tool === "string" && tool.trim())
          : [];
        discoveredTools = [...new Set(tools.map((tool) => typeof tool === "string" ? tool : tool.name || tool.id).filter(Boolean))];
        if (!source || bindingChanged) {
          selectedTools.clear();
          discoveredTools.forEach((tool) => selectedTools.add(tool));
          form.elements.filesystem.value = resources.filesystem === true ? "staged" : "none";
          form.elements.process.value = resources.process === true ? "allow" : "deny";
          form.elements.network.value = resources.network === true ? "allow" : "deny";
        }
        lastDiscoveryKey = discoveryKey;
        toolHost.innerHTML = toolsConfigurable && discoveredTools.length
          ? `<div class="harness-tool-select-actions"><button type="button" class="text-button" data-tools-select="all">${en ? "Select all" : "全选"}</button><button type="button" class="text-button" data-tools-select="none">${en ? "Clear" : "清空"}</button></div><div class="harness-tool-options">${discoveredTools.map((name) => `<label class="harness-tool-option"><input type="checkbox" name="allowedTools" value="${esc(name)}"${selectedTools.has(name) ? " checked" : ""}><span>${esc(name)}</span></label>`).join("")}</div>`
          : toolsConfigurable
            ? `<span class="empty-note">${nativeStatus === "unavailable" && nativeDetail ? esc(nativeDetail) : (en ? "No verified native tools. An empty tool set is valid." : "没有已验证原生工具；空工具集仍可使用。")}</span>`
            : `<div class="harness-tool-default"><strong>${en ? "Backend default tool set" : "使用底座默认工具集"}</strong><span>${en ? "This Backend cannot enforce a per-tool allowlist. All discovered native tools remain available." : "该底座不能强制逐项工具白名单，将开放底座发现的全部原生工具。"}</span>${discoveredTools.length ? `<code>${esc(discoveredTools.join(", "))}</code>` : ""}</div>`;
        capHost.innerHTML = Object.entries({ ...resources, ...(payload.permission || sourceInfo.permission || {}), ...(payload.modes || sourceInfo.modes || {}), ...capabilities }).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => `<span><strong>${esc(key)}</strong> ${esc(typeof value === "object" ? JSON.stringify(value) : String(value))}</span>`).join("") || `<span class="empty-note">${en ? "No capability details reported." : "底座未报告更多能力。"}</span>`;
        toolHost.querySelectorAll("[data-tools-select]").forEach((button) => button.addEventListener("click", () => {
          selectedTools.clear();
          if (button.dataset.toolsSelect === "all") discoveredTools.forEach((tool) => selectedTools.add(tool));
          toolHost.querySelectorAll('input[name="allowedTools"]').forEach((input) => { input.checked = selectedTools.has(input.value); });
        }));
      } catch (error) {
        if (isCurrentRequest()) {
          toolHost.innerHTML = `<span class="harness-template-error">${esc(error.message || (en ? "Discovery failed." : "能力发现失败。"))}</span>`;
          capHost.innerHTML = "";
        }
      } finally {
        if (isCurrentRequest()) saveButtons.forEach((button) => { button.disabled = false; });
      }
    };
    form.elements.filesystem.value = env.filesystem || "none";
    form.elements.process.value = env.process || "deny";
    form.elements.network.value = env.network || "deny";
    dialog.querySelectorAll("[data-harness-close]").forEach((button) => button.addEventListener("click", () => closeDialog(dialog)));
    backendSelect.addEventListener("change", showDiscovery);
    form.elements.model.addEventListener("change", showDiscovery);
    const save = async (event, draftOnly = false) => {
      event?.preventDefault();
      const data = new FormData(form);
      const payload = { templateId: String(data.get("templateId") || "").trim(), name: String(data.get("name") || "").trim(), description: String(data.get("description") || "").trim(), backend: String(data.get("backend") || "").trim(), model: String(data.get("model") || "").trim(), variant: String(data.get("variant") || "").trim(), reasoningEffort: String(data.get("reasoningEffort") || "auto"), allowedTools: toolsConfigurable ? data.getAll("allowedTools").map(String) : [...discoveredTools], environment: { filesystem: String(data.get("filesystem") || "none"), process: String(data.get("process") || "deny"), network: String(data.get("network") || "deny"), limits: { timeoutMs: Number(data.get("timeoutMs")), maxOutputBytes: Number(data.get("maxOutputBytes")), maxStorageBytes: Number(data.get("maxStorageBytes")) } } };
      statusHost.textContent = en ? "Saving…" : "正在保存…";
      try {
        const endpoint = source ? `/api/v2/harness/templates/${encodeURIComponent(item.templateId)}` : "/api/v2/harness/templates";
        const response = await pageFetch(endpoint, { method: source ? "PUT" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, status: draftOnly ? "draft" : undefined }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || (en ? "Unable to save template." : "模板保存失败。"));
        statusHost.textContent = en ? "Saved" : "已保存";
        await loadTemplates();
        setTimeout(() => closeDialog(dialog), 180);
      } catch (error) { statusHost.textContent = error.message || (en ? "Unable to save template." : "模板保存失败。"); }
    };
    form.querySelector("[data-harness-save-draft]").addEventListener("click", (event) => save(event, true));
    form.addEventListener("submit", (event) => save(event, false));
    dialog.addEventListener("click", (event) => { if (event.target === dialog) closeDialog(dialog); });
    dialog.showModal();
    await showDiscovery();
  };
  const verify = async (id, button) => {
    if (button) button.disabled = true;
    status.textContent = en ? "Verifying template…" : "正在验证模板…";
    try {
      const response = await pageFetch(`/api/v2/harness/templates/${encodeURIComponent(id)}/verify`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || (en ? "Verification failed." : "验证失败。"));
      status.textContent = en ? "Template verified." : "模板验证通过。";
      await loadTemplates();
    } catch (error) { status.textContent = error.message || (en ? "Verification failed." : "验证失败。"); }
    finally { if (button) button.disabled = false; }
  };
  const copyTemplate = async (source, button) => {
    if (!source) return;
    if (button) button.disabled = true;
    try {
      const templateId = `${source.templateId}.copy-${Date.now().toString(36)}`;
      const response = await pageFetch(`/api/v2/harness/templates/${encodeURIComponent(source.templateId)}/copy`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ templateId, name: `${source.name || source.templateId} · ${en ? "Copy" : "副本"}`, description: source.description || "" }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || (en ? "Unable to copy template." : "无法复制模板。"));
      status.textContent = en ? "Verified template copied and ready to bind." : "已复制已验证模板，可直接绑定。";
      await loadTemplates();
    } catch (error) { status.textContent = error.message || (en ? "Unable to copy template." : "无法复制模板。"); }
    finally { if (button) button.disabled = false; }
  };
  const archiveTemplate = async (id, button) => {
    if (!id || !window.confirm(en ? "Archive this custom template?" : "归档这个自定义模板？")) return;
    if (button) button.disabled = true;
    try {
      const response = await pageFetch(`/api/v2/harness/templates/${encodeURIComponent(id)}/archive`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || (en ? "Unable to archive template." : "无法归档模板。"));
      status.textContent = en ? "Template archived." : "模板已归档。";
      await loadTemplates();
    } catch (error) { status.textContent = error.message || (en ? "Unable to archive template." : "无法归档模板。"); }
    finally { if (button) button.disabled = false; }
  };
  async function loadTemplates() {
    try {
      const response = await pageFetch("/api/v2/harness/templates");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || (en ? "Unable to load Harness templates." : "无法读取 Harness 模板。"));
      templates = (payload.templates || payload.items || []).map(normalizeTemplate);
      renderList();
    } catch (error) { list.innerHTML = `<div class="run-error">${esc(error.message || (en ? "Unable to load Harness templates." : "无法读取 Harness 模板。"))}</div>`; }
  }
  root.querySelector("[data-harness-create]").addEventListener("click", () => openEditor());
  root.querySelector("[data-harness-refresh]").addEventListener("click", async (event) => { const button = event.currentTarget; button.disabled = true; await Promise.all([loadTemplates(), loadBackends(), loadReference(true)]); button.disabled = false; });
  root.querySelector("[data-harness-reference-refresh]").addEventListener("click", async (event) => { const button = event.currentTarget; button.disabled = true; await loadReference(true); button.disabled = false; });
  referencePanel?.addEventListener("click", (event) => {
    const backendButton = event.target.closest("[data-reference-backend]");
    const backendRow = event.target.closest("[data-reference-backend-row]");
    const availabilityButton = event.target.closest("[data-reference-availability]");
    if (backendButton) referenceBackendFilter = backendButton.dataset.referenceBackend || "all";
    else if (backendRow) referenceBackendFilter = backendRow.dataset.referenceBackendRow || "all";
    else if (availabilityButton) referenceAvailabilityFilter = availabilityButton.dataset.referenceAvailability || "all";
    else return;
    renderReference(referenceSnapshot.sources, referenceSnapshot.models);
  });
  root.querySelector("[data-harness-search]").addEventListener("input", renderList);
  root.querySelector("[data-harness-status-filter]").addEventListener("change", renderList);
  builtinsHost.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-harness-copy-builtin]");
    if (!button) return;
    const source = builtinTemplates.find((item) => item.templateId === button.dataset.harnessCopyBuiltin);
    if (!source) return;
    button.disabled = true;
    try {
      const dependency = templateDependencyState(source);
      if (dependency.className !== "confirmed") throw new Error(en ? "This starter is not available on this machine." : "该起始模板在本机暂不可用。");
      const discovery = await discover(source.backend, source.model);
      if (discovery.nativeTools?.status !== "ready") throw new Error(discovery.nativeTools?.detail || (en ? "Native tool discovery is unavailable." : "原生工具发现不可用。"));
      const sourceInfo = discovery.source || discovery.sources?.find((entry) => entry.backend === source.backend) || {};
      const resources = discovery.resources || sourceInfo.resources || {};
      const copyId = `${source.templateId}.copy-${Date.now().toString(36)}`;
      const response = await pageFetch("/api/v2/harness/templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...source, templateId: copyId, name: `${source.name} · ${en ? "Copy" : "副本"}`, allowedTools: discovery.nativeTools.verifiedTools || [], environment: { ...source.environment, filesystem: resources.filesystem === true ? "staged" : "none", process: resources.process === true ? "allow" : "deny", network: resources.network === true ? "allow" : "deny" } }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || (en ? "Unable to copy starter." : "无法复制内置模板。"));
      const verifyResponse = await pageFetch(`/api/v2/harness/templates/${encodeURIComponent(copyId)}/verify`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const verifyPayload = await verifyResponse.json();
      if (!verifyResponse.ok) throw new Error(verifyPayload.error || (en ? "Copied starter is not available on this machine." : "复制的起始模板在本机不可用。"));
      status.textContent = en ? "Starter copied and ready to bind." : "起始模板已复制，可直接绑定。";
      await loadTemplates();
    } catch (error) { status.textContent = error.message || (en ? "Unable to copy starter." : "无法复制内置模板。"); }
    finally { button.disabled = false; }
  });
  list.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-harness-edit]");
    const verifyButton = event.target.closest("[data-harness-verify]");
    const copyButton = event.target.closest("[data-harness-copy]");
    const archiveButton = event.target.closest("[data-harness-archive]");
    if (edit) openEditor(getTemplate(edit.dataset.harnessEdit));
    if (verifyButton) verify(verifyButton.dataset.harnessVerify, verifyButton);
    if (copyButton) copyTemplate(getTemplate(copyButton.dataset.harnessCopy), copyButton);
    if (archiveButton) archiveTemplate(archiveButton.dataset.harnessArchive, archiveButton);
  });
  renderBuiltins();
  await Promise.all([loadBackends(), loadTemplates(), loadReference()]);
}

async function renderStudioOverview() {
  const root = $("#studio-view");
  root.dataset.template = "A";
  root.innerHTML = `<section class="page-frame" data-template="A" data-fit><header class="page-frame-header project-library-toolbar studio-repository-toolbar"><div class="repository-heading"><h1>${esc(copy[state.locale].factoryTitle)}</h1><p>${esc(copy[state.locale].factoryIntro)}</p></div><div class="project-library-filters repository-actions"><label><span class="sr-only">${state.locale === "en" ? "Search teams" : "搜索团队"}</span><input id="studio-team-search" type="search" placeholder="${state.locale === "en" ? "Search teams" : "搜索团队"}"></label><label><span class="sr-only">${state.locale === "en" ? "Filter status" : "筛选状态"}</span><select id="studio-team-status"><option value="all">${state.locale === "en" ? "All statuses" : "全部状态"}</option><option value="trained">${esc(copy[state.locale].trainedLabel)}</option><option value="draft">${state.locale === "en" ? "Designing" : "设计中"}</option><option value="archived">${esc(copy[state.locale].archivedLabel)}</option></select></label><a class="primary-button" href="/studio/new" data-route="/studio/new">${esc(copy[state.locale].createTeam)}</a></div></header><div class="page-frame-body" data-layout-scroll><div id="studio-grid" class="project-library-grid"><div class="project-loading" role="status">${state.locale === "en" ? "Loading team repository…" : "正在读取团队仓库…"}</div></div></div></section>`;
  const grid = $("#studio-grid");
  const statusFilter = $("#studio-team-status");
  const draftOption = statusFilter?.querySelector('option[value="draft"]');
  const inactiveOption = statusFilter?.querySelector('option[value="archived"]');
  if (draftOption) draftOption.textContent = state.locale === "en" ? "In design" : "设计中";
  if (inactiveOption) inactiveOption.textContent = state.locale === "en" ? "Inactive" : "已停用";
  const repositoryIntro = root.querySelector(".repository-heading p");
  if (repositoryIntro) repositoryIntro.textContent = state.locale === "en"
    ? "Trained versions are immutable. The first changed save creates an in-design version."
    : "已练成版本不可直接修改；首次保存修改时会创建设计中版本。";
  try {
    const response = await pageFetch("/api/v2/team-repository?status=all&pageSize=50"); const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "无法读取团队仓库");
    const teams = (payload.teams || []).filter((team) => !team.teamProjectId && team.projectType !== "collaboration");
    const renderTeams = () => {
      const query = String($("#studio-team-search")?.value || "").trim().toLocaleLowerCase();
      const status = $("#studio-team-status")?.value || "all";
      const visible = teams.filter((team) => {
        const meta = teamVersionMeta(team);
        const matchesQuery = !query || `${team.teamName || team.name} ${team.overview || ""}`.toLocaleLowerCase().includes(query);
        return matchesQuery && (status === "all" || meta.displayStatus === status);
      });
      grid.innerHTML = visible.length ? visible.map((team) => teamCard(team, teamVersionMeta(team).status === "trained" ? "repository" : "factory")).join("") : `<div class="empty-projects"><strong>${state.locale === "en" ? "No matching teams" : "没有符合条件的团队版本"}</strong><p>${state.locale === "en" ? "Change the filters or create a team." : "调整筛选条件，或创建团队。"}</p></div>`;
      bindTeamActions(grid);
    };
    $("#studio-team-search")?.addEventListener("input", renderTeams);
    $("#studio-team-status")?.addEventListener("change", renderTeams);
    renderTeams();
  } catch (error) { if (isAbort(error)) return; grid.innerHTML = `<div class="run-error">${esc(error.message || (state.locale === "en" ? "Unable to load the team repository." : "无法读取团队仓库。"))}</div>`; }
}

function studioSimulationStatus(status) {
  const labels = state.locale === "en"
    ? { running: "Working", stopping: "Stopping", stopped: "Stopped", waiting: "Waiting", completed: "Completed", failed: "Failed", skipped: "Skipped", accepted: "Task accepted", working: "Working", unknown: "Unknown" }
    : { running: "工作中", stopping: "正在停止", stopped: "已停止", waiting: "等待中", completed: "已完成", failed: "失败", skipped: "已跳过", accepted: "接受任务", working: "工作中", unknown: "未知" };
  return labels[status] || status || (state.locale === "en" ? "Unknown" : "未知");
}

function studioSimulationModeLabel(mode) {
  return mode === "sandbox"
    ? (state.locale === "en" ? "Sandbox" : "沙箱")
    : (state.locale === "en" ? "Simulation" : "仿真");
}

function studioSimulationEventTime(event) {
  const parts = [];
  if (event.at) {
    const date = new Date(event.at);
    if (!Number.isNaN(date.getTime())) {
      parts.push(date.toLocaleString(state.locale, {
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
      }));
    }
  }
  if (Number.isFinite(Number(event.durationMs))) {
    parts.push(state.locale === "en" ? `${Math.max(0, Number(event.durationMs))} ms` : `耗时 ${Math.max(0, Number(event.durationMs))} 毫秒`);
  }
  return parts.join(" · ");
}

function studioRuntimeEventLabel(type) {
  const labels = state.locale === "en"
    ? { "flow.activated": "Flow activated", route_decision: "Branch decision", start_dispatch_selected: "Entry decision", join_quorum_reached: "Quorum reached", join_activated: "Join activated", join_late_arrival_ignored: "Late arrival", loop_budget_decision: "Loop budget decision", loop_exhausted: "Loop ended", failure_handled: "Failure routed", "role.started": "Role started", role_waiting: "Role waiting", role_retry_scheduled: "Role retry", result_committed: "Result committed", run_waiting: "Run waiting", run_stopping: "Run stopping", run_stopped: "Run stopped", run_terminated: "Run terminated", join_timed_out: "Join timed out", join_source_outcome_rejected: "Join source rejected", human_review_requested: "Review requested", human_review_approved: "Review approved", human_review_rework_requested: "Review returned", human_review_rejected: "Review rejected", human_review_decision_rejected: "Review decision rejected", human_review_paused: "Review paused", human_review_terminated: "Review terminated", human_review_expired: "Review expired" }
    : { "flow.activated": "流转已激活", route_decision: "分支决策", start_dispatch_selected: "入口决策", join_quorum_reached: "已达到聚合门槛", join_activated: "聚合已激活", join_late_arrival_ignored: "迟到来源", loop_budget_decision: "循环预算决策", loop_exhausted: "循环结束", failure_handled: "失败已分流", "role.started": "角色已启动", role_waiting: "角色等待中", role_retry_scheduled: "角色将重试", result_committed: "结果已提交", run_waiting: "运行等待中", run_stopping: "运行正在停止", run_stopped: "运行已停止", run_terminated: "运行已终止", join_timed_out: "聚合超时", join_source_outcome_rejected: "聚合来源被拒绝", human_review_requested: "请求人工审核", human_review_approved: "审核已通过", human_review_rework_requested: "审核要求返工", human_review_rejected: "审核未通过", human_review_decision_rejected: "审核决策被拒绝", human_review_paused: "审核已暂停", human_review_terminated: "审核已终止", human_review_expired: "审核已过期" };
  return labels[type] || type || (state.locale === "en" ? "Event" : "事件");
}

function studioRuntimeEventSummary(event, roleLabel) {
  const english = state.locale === "en";
  const candidates = Array.isArray(event.candidates) ? event.candidates : [];
  const sources = Array.isArray(event.sourceSnapshot) ? event.sourceSnapshot : [];
  if (event.type === "route_decision") {
    const selected = event.targetRoleId ? roleLabel(event.targetRoleId) : event.status === "failed" ? (english ? "No route selected" : "未选出分支") : "—";
    const matched = candidates.filter((candidate) => candidate.matched).length;
    return (english ? "Selected " : "选中 ") + selected + (candidates.length ? " · " + matched + "/" + candidates.length + (english ? " conditions matched" : " 个条件命中") : "");
  }
  if (event.type === "join_quorum_reached" || event.type === "join_activated") {
    const arrived = sources.filter((source) => source.status === "arrived");
    const quorum = event.joinMode === "quorum_of" ? " · " + (english ? "quorum " : "满足门槛 ") + event.requiredSourceCount : "";
    const roles = arrived.map((source) => roleLabel(source.roleId)).join(", ");
    return arrived.length + "/" + (sources.length || (event.joinSources || []).length) + (english ? " sources arrived" : " 个来源到达") + quorum + (roles ? " · " + roles : "");
  }
  if (event.type === "join_late_arrival_ignored") return roleLabel(event.arrivedFromRoleId || "") + " · " + (english ? "decision snapshot fixed" : "决策快照已固定");
  if (event.type === "loop_budget_decision") return (english ? "Round " : "第 ") + (event.loopIteration ?? "—") + " · " + (english ? "limit " : "上限 ") + (event.maxRounds ?? "—") + " · " + (event.decision || event.action || "—");
  if (event.type === "loop_exhausted") return (english ? "Round " : "第 ") + (event.loopIteration ?? "—") + " / " + (event.maxRounds ?? "—") + " · " + (event.onExhausted || (english ? "loop limit reached" : "已达循环上限"));
  if (event.type === "flow.activated") return roleLabel(event.fromRoleId || "") + " → " + roleLabel(event.toRoleId || "") + " · " + (event.eventType || "—");
  if (event.type === "start_dispatch_selected") return (event.selectedEntryRoleIds || []).map(roleLabel).join(", ") || (english ? "Entry role selected" : "已选择入口角色");
  if (event.type === "failure_handled") return (event.errorCode || "—") + " → " + roleLabel(event.handledTargetRoleId || "");
  if (event.type.startsWith("human_review_")) return event.reason || event.decision || event.action || "—";
  return event.roleId ? roleLabel(event.roleId) : event.reason || event.waitKind || event.status || "—";
}

function studioRuntimeEventDetails(event, roleLabel) {
  const english = state.locale === "en";
  const labels = english
    ? { roleId: "Role", fromRoleId: "From", toRoleId: "To", event: "Business event", eventType: "Flow event", branchId: "Branch", lineageId: "Lineage", loopIteration: "Loop round", selectedFlowId: "Selected flow", targetRoleId: "Selected role", status: "Status", reason: "Decision context", errorCode: "Error code", loopId: "Loop", maxRounds: "Round limit", onExhausted: "Limit action", decision: "Decision", action: "Action", additionalBudget: "Additional rounds", requiredSourceCount: "Required sources", joinMode: "Join mode", joinMin: "Quorum", joinId: "Join scope", arrivedFromRoleId: "Arrived from", arrivedFromBranchId: "Arrival branch", activatedBranchId: "Activated branch", waitKind: "Wait type", pendingJoinCount: "Waiting joins", resultId: "Result ID", committedAt: "Committed at" }
    : { roleId: "角色", fromRoleId: "来源角色", toRoleId: "目标角色", event: "业务事件", eventType: "流转事件", branchId: "分支", lineageId: "运行范围", loopIteration: "循环轮次", selectedFlowId: "选中流转", targetRoleId: "选中角色", status: "状态", reason: "决策背景", errorCode: "错误代码", loopId: "循环", maxRounds: "轮次上限", onExhausted: "达到上限时", decision: "决策", action: "操作", additionalBudget: "追加轮次", requiredSourceCount: "所需来源数", joinMode: "聚合模式", joinMin: "Quorum 门槛", joinId: "聚合范围", arrivedFromRoleId: "本次到达角色", arrivedFromBranchId: "本次到达分支", activatedBranchId: "已激活分支", waitKind: "等待类型", pendingJoinCount: "等待中聚合数", resultId: "结果编号", committedAt: "提交时间" };
  const fields = ["roleId", "fromRoleId", "toRoleId", "event", "eventType", "branchId", "lineageId", "loopIteration", "selectedFlowId", "targetRoleId", "status", "reason", "errorCode", "loopId", "maxRounds", "onExhausted", "decision", "action", "additionalBudget", "joinMode", "joinMin", "requiredSourceCount", "joinId", "arrivedFromRoleId", "arrivedFromBranchId", "activatedBranchId", "waitKind", "pendingJoinCount", "resultId", "committedAt"];
  const roleFields = new Set(["roleId", "fromRoleId", "toRoleId", "targetRoleId", "arrivedFromRoleId"]);
  const items = fields.filter((key) => event[key] !== undefined && event[key] !== null && event[key] !== "").map((key) => {
    const value = roleFields.has(key) ? roleLabel(event[key]) : String(event[key]);
    return "<div><dt>" + esc(labels[key] || key) + "</dt><dd>" + esc(value) + "</dd></div>";
  });
  if (Array.isArray(event.candidates) && event.candidates.length) {
    const rows = event.candidates.map((candidate) => "<li>" + esc(candidate.flowId || "—") + " · " + (english ? "priority " : "优先级 ") + esc(candidate.priority ?? "—") + " · " + (candidate.matched ? (english ? "matched" : "命中") : (english ? "not matched" : "未命中")) + (candidate.flowId === event.selectedFlowId ? " · " + (english ? "selected" : "已选中") : "") + "</li>").join("");
    items.push("<div class=\"studio-event-detail-wide\"><dt>" + (english ? "Route candidates" : "分支候选") + "</dt><dd><ul>" + rows + "</ul></dd></div>");
  }
  if (Array.isArray(event.sourceSnapshot) && event.sourceSnapshot.length) {
    const rows = event.sourceSnapshot.map((source) => "<li><strong>" + esc(roleLabel(source.roleId)) + "</strong><span>" + esc(source.status || "—") + "</span>" + (source.branchId ? "<code>" + esc(source.branchId) + "</code>" : "") + (source.arrivedAt ? "<time>" + esc(studioSimulationEventTime({ at: source.arrivedAt })) + "</time>" : "") + "</li>").join("");
    items.push("<div class=\"studio-event-detail-wide\"><dt>" + (english ? "Decision-time source snapshot" : "决策时来源快照") + "</dt><dd><ul class=\"studio-event-sources\">" + rows + "</ul></dd></div>");
  }
  return items.length ? "<dl class=\"studio-event-details\">" + items.join("") + "</dl>" : "<p class=\"form-hint\">" + (english ? "No additional decision context was recorded." : "未记录更多决策背景。") + "</p>";
}

function studioRuntimeEventListMarkup(events, roleLabel) {
  const english = state.locale === "en";
  return events.map((event) => "<li data-role-id=\"" + esc(event.roleId || event.fromRoleId || "") + "\" data-edge-id=\"" + esc(event.edgeId || event.flowId || event.selectedFlowId || "") + "\"><details class=\"studio-event-row\"><summary><time>" + esc(studioSimulationEventTime(event)) + "</time><strong>" + esc(studioRuntimeEventLabel(event.type)) + "</strong><span>" + esc(studioRuntimeEventSummary(event, roleLabel)) + "</span>" + (event.type === "route_decision" && event.status === "failed" ? "<span class=\"status-chip failed\">" + (english ? "Failed" : "失败") + "</span>" : "") + "</summary><div class=\"studio-event-row-details\">" + studioRuntimeEventDetails(event, roleLabel) + "</div></details></li>").join("");
}

const {
  messagePresentation: studioMessagePresentation,
  messageSectionMarkup: studioTranscriptSectionMarkup,
  messageBodyMarkup: studioTranscriptBodyMarkup,
  bindMessageMore: bindStudioMessageMore,
  bindTranscriptSmartScroll: bindStudioTranscriptSmartScroll,
  auditDrawerMarkup: studioRuntimeAuditDrawerMarkup,
  roleCardMarkup: studioRuntimeRoleCardMarkup,
  mergeAuditTrail: mergeStudioAuditTrail,
  appendRuntimeHandoff: appendStudioRuntimeHandoff,
  appendUserPrompt: appendStudioUserPrompt,
  bindAuditDrawer: bindStudioRuntimeAuditDrawer
} = createStudioTranscriptTools({
  roleColorForId,
  renderRoleAvatarWithBadge,
  formatEventTime: studioSimulationEventTime,
  formatStatus: studioSimulationStatus
});

function studioWorkspaceNav(teamVersionId, active) {
  const id = encodeURIComponent(teamVersionId);
  const search = location.search;
  const items = [
    ["info", state.locale === "en" ? "Team info" : "团队信息", "info"],
    ["design", state.locale === "en" ? "Design" : "设计", "design"],
    ["run", state.locale === "en" ? "Debug history" : "调试历史", "run"],
    ["train", state.locale === "en" ? "Train" : "练成", "train"]
  ];
  return `<nav class="studio-workspace-nav" aria-label="${state.locale === "en" ? "Team workspace" : "团队工作区"}">${items.map(([key, label, route]) => `<a href="/studio/teams/${id}/${route}${search}" data-route="/studio/teams/${id}/${route}${search}"${key === active ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</nav>`;
}

function studioEvidenceBrowserUrl(teamVersionId, simulationId, teamId = teamVersionId) {
  return `/studio/teams/${encodeURIComponent(teamVersionId)}/run/${encodeURIComponent(simulationId)}/evidence?teamId=${encodeURIComponent(teamId)}`;
}

function studioCollaborationSummaryMarkup({ input, participantCount, transitionCount, output, evidenceEntries, evidenceHref, statusLabel, statusClass }) {
  const fileMarkup = evidenceEntries.length
    ? `<ul class="studio-collaboration-files">${evidenceEntries.map((entry) => `<li>${esc(entry.path)}</li>`).join("")}</ul>`
    : `<p class="empty-note">${state.locale === "en" ? "No output files were recorded." : "本次运行暂无输出文件。"}</p>`;
  return `<li class="team-debug-collaboration-summary"><article class="studio-collaboration-card"><header><strong>${state.locale === "en" ? "Collaboration summary" : "协作总结"}</strong><span class="status-chip ${esc(statusClass)}">${esc(statusLabel)}</span></header><section class="studio-collaboration-row"><small>${state.locale === "en" ? "Input" : "输入"}</small><p>${esc(input || "—")}</p></section><section class="studio-collaboration-row"><small>${state.locale === "en" ? "Participants · Transitions" : "参与人数 · 流转次数"}</small><p class="studio-collaboration-counts"><strong>${participantCount}</strong><span>${state.locale === "en" ? "participants" : "人"}</span><span class="studio-collaboration-divider">|</span><strong>${transitionCount}</strong><span>${state.locale === "en" ? "transitions" : "次"}</span></p></section><section class="studio-collaboration-row"><small>${state.locale === "en" ? "Output" : "输出"}</small><div class="studio-collaboration-output">${studioTranscriptBodyMarkup({ content: output || "—" })}</div>${fileMarkup}<a class="studio-collaboration-evidence" href="${esc(evidenceHref)}" target="_blank" rel="noreferrer">${state.locale === "en" ? `Open evidence directory (${evidenceEntries.length})` : `打开证据目录（${evidenceEntries.length}）`}</a></section></article></li>`;
}

function bindStudioWorkspaceButtons(root) {
  root.querySelectorAll("[data-open-workspace]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (button.disabled) return;
      const originalLabel = button.textContent;
      button.disabled = true;
      button.dataset.opening = "true";
      button.textContent = state.locale === "en" ? "Opening…" : "正在打开…";
      try {
        const response = await pageFetch(button.dataset.openWorkspace, { method: "POST" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || (state.locale === "en" ? "Unable to open workspace." : "无法打开工作目录。"));
        button.textContent = state.locale === "en" ? "Opened" : "已打开";
        window.setTimeout(() => {
          if (button.isConnected) button.textContent = originalLabel;
        }, 1400);
      } catch (error) {
        button.textContent = originalLabel;
        button.title = studioSimulationErrorText(error.message) || (state.locale === "en" ? "Unable to open workspace." : "无法打开工作目录。");
      } finally {
        button.disabled = false;
        delete button.dataset.opening;
      }
    });
  });
}

async function renderStudioEvidencePage(teamVersionId, simulationId, pageRequest = state.activeRequest) {
  const root = $("#studio-view");
  if (!root) return;
    root.innerHTML = '<div class="project-loading">正在读取运行证据...</div>';
  const requestedTeamId = new URLSearchParams(location.search).get("teamId") || teamVersionId;
  const simulationApi = `/api/v2/teams/${encodeURIComponent(requestedTeamId)}/versions/${encodeURIComponent(teamVersionId)}/simulations/${encodeURIComponent(simulationId)}`;
  try {
    const simulationResponse = await pageFetch(simulationApi);
    const simulationPayload = await simulationResponse.json();
    if (!simulationResponse.ok) throw new Error(simulationPayload.error || "无法读取运行详情");
    const teamId = simulationPayload.simulation?.teamId || teamVersionId;
    const apiBase = `/api/v2/teams/${encodeURIComponent(teamId)}/versions/${encodeURIComponent(teamVersionId)}/simulations/${encodeURIComponent(simulationId)}/evidence`;
    const response = await pageFetch(apiBase);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "无法读取运行目录");
    if (pageRequest && !isCurrentRequest(pageRequest)) return;
    const entries = (Array.isArray(payload.entries) ? payload.entries : []).filter(isStudioEvidenceEntryVisible);
    root.innerHTML = `<section class="page-heading"><div><a class="detail-back" href="/studio/teams/${encodeURIComponent(teamVersionId)}/run/${encodeURIComponent(simulationId)}" data-route="/studio/teams/${encodeURIComponent(teamVersionId)}/run/${encodeURIComponent(simulationId)}">← 返回运行详情</a><div class="eyebrow">OGS Studio · 工作目录</div><h1>运行证据</h1><p>查看本次调试运行生成的角色成果和交接文件。</p></div><span class="status-chip">${entries.length} 个证据文件</span></section><section class="studio-evidence-browser"><aside class="studio-evidence-list"><div class="panel-head"><div><span class="section-kicker">Work directory</span><h2>证据文件</h2></div></div>${entries.length ? entries.map((entry, index) => `<button type="button" class="studio-evidence-entry${index === 0 ? " selected" : ""}" data-evidence-path="${esc(entry.path)}"><strong>${esc(entry.path)}</strong><span>${Number(entry.size || 0).toLocaleString()} bytes · ${esc(entry.updatedAt || entry.modifiedAt || "")}</span></button>`).join("") : '<p class="empty-note">本次运行暂无可展示证据。</p>'}</aside><section class="studio-evidence-preview"><div class="panel-head"><div><span class="section-kicker">Evidence preview</span><h2 data-evidence-title>${esc(entries[0]?.path || "未选择证据")}</h2></div><a class="secondary-button" data-evidence-download href="#" hidden>下载证据</a></div><pre data-evidence-content>选择左侧证据文件查看内容。</pre></section></section>`;
    const title = root.querySelector("[data-evidence-title]");
    const content = root.querySelector("[data-evidence-content]");
    const download = root.querySelector("[data-evidence-download]");
    const buttons = [...root.querySelectorAll("[data-evidence-path]")];
    const select = async (entry, button) => {
      buttons.forEach((item) => item.classList.toggle("selected", item === button));
      title.textContent = entry.path;
      const rawUrl = `${apiBase}/${entry.path.split("/").map(encodeURIComponent).join("/")}`;
      download.hidden = false;
      download.href = `${rawUrl}?download=1`;
      content.textContent = "正在读取文件...";
      try {
        const fileResponse = await pageFetch(rawUrl);
        if (!fileResponse.ok) content.textContent = "无法读取该文件。";
        else if (!studioEvidenceIsText(entry)) content.textContent = `二进制证据文件 · ${entry.mediaType || "application/octet-stream"}\n请使用“下载证据”获取原文件。`;
        else content.textContent = await fileResponse.text();
      } catch (error) {
        if (!isAbort(error)) content.textContent = error.message || "无法读取该文件。";
      }
    };
    buttons.forEach((button, index) => button.addEventListener("click", () => select(entries[index], button)));
    if (entries[0]) await select(entries[0], buttons[0]);
  } catch (error) {
    if (isAbort(error)) return;
    root.innerHTML = `<section class="page-heading"><div><div class="eyebrow">OGS Studio · 运行证据</div><h1>运行目录</h1></div></section><p class="run-error">${esc(error.message || "无法读取运行目录")}</p>`;
  }
}

function addStudioWorkspaceNav(root, teamVersionId, active) {
  if (!root || root.querySelector(".studio-workspace-nav")) return;
  root.querySelector(".page-heading")?.insertAdjacentHTML("afterend", studioWorkspaceNav(teamVersionId, active));
}

async function renderStudioTeamInfo(teamVersionId, pageRequest = state.activeRequest) {
  const root = $("#studio-view");
  root.innerHTML = '<div class="project-loading">正在读取团队信息...</div>';
  try {
    const response = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}`);
    const team = await response.json();
    if (!response.ok) throw new Error(team.error || "无法读取团队版本");
    if (pageRequest && !isCurrentRequest(pageRequest)) return;
    const meta = teamVersionMeta(team);
    const editable = meta.status !== "archived";
  const isTrained = meta.status === "trained";
  const versionBannerHtml = isTrained
      ? `<div class="version-state-banner is-trained"><span class="version-state-icon" aria-hidden="true">🔒</span><div class="version-state-body"><strong>${state.locale === "en" ? "Immutable Trained Version" : "不可变的已练成版本"}</strong><p>${state.locale === "en" ? "This version is verified and ready for project mounting. Saving modifications will automatically derive a new draft without affecting existing projects." : "此版本已完成结构与基线验证，可供项目挂载。保存任何修改将自动派生出新版本的草案，原已练成版本不受影响。"}</p></div></div>`
      : `<div class="version-state-banner is-draft"><span class="version-state-icon" aria-hidden="true">✏️</span><div class="version-state-body"><strong>${state.locale === "en" ? "Draft Version In Design" : "编辑中草案版本"}</strong><p>${state.locale === "en" ? "Team architecture and role flows are in design. You can continue editing or run simulations to verify." : "团队架构与角色流转正在设计中，可继续自由编辑或启动沙箱调试。"}</p><div class="version-banner-actions"><a class="secondary-button" href="/studio/teams/${encodeURIComponent(teamVersionId)}/design" data-route="/studio/teams/${encodeURIComponent(teamVersionId)}/design">${state.locale === "en" ? "Continue Design →" : "继续设计 →"}</a></div></div></div>`;
    root.innerHTML = `<section class="page-heading"><div><a class="detail-back" href="/studio" data-route="/studio">← 团队仓库</a><div class="eyebrow">OGS Studio · ${esc(team.teamId || team.teamRootId || team.projectId)}</div><h1>${esc(team.name || team.teamName)} <span class="version-badge">${esc(meta.version)}</span></h1><p>${state.locale === "en" ? "Team identity and version status. Project materials and collaboration tasks are managed separately in OGS Projects." : "管理团队身份与版本状态。项目资料和协作任务由 OGS Projects 独立管理。"}</p></div><span class="status-chip ${esc(meta.status)}">${esc(meta.label)}</span></section>${studioWorkspaceNav(teamVersionId, "info")}<section class="studio-info-layout"><div class="studio-stats-bar"><div class="studio-stat-item"><span class="studio-stat-label">${state.locale === "en" ? "Version" : "版本"}</span><strong class="studio-stat-val">${esc(meta.version)}</strong></div><div class="studio-stat-item"><span class="studio-stat-label">${state.locale === "en" ? "Status" : "状态"}</span><strong class="studio-stat-val"><span class="status-chip ${esc(meta.status)}">${esc(meta.label)}</span></strong></div><div class="studio-stat-item"><span class="studio-stat-label">${state.locale === "en" ? "Updated" : "更新时间"}</span><strong class="studio-stat-val">${esc(team.updatedAt ? new Date(team.updatedAt).toLocaleDateString(state.locale) : "—")}</strong></div><div class="studio-stat-item"><span class="studio-stat-label">${state.locale === "en" ? "Team ID" : "团队标识"}</span><strong class="studio-stat-val"><code>${esc(team.teamId || team.teamRootId || team.projectId)}</code></strong></div></div><article class="project-panel"><div class="panel-head"><div><span class="section-kicker">${state.locale === "en" ? "Team identity" : "团队身份"}</span><h2>${state.locale === "en" ? "Team information" : "团队基本信息"}</h2></div></div><form id="studio-team-info-form" class="compact-form"><label>${state.locale === "en" ? "Team name" : "团队名称"}<input name="name" value="${esc(team.name || team.teamName || "")}" maxlength="120" required${editable ? "" : " disabled"}></label><label>${state.locale === "en" ? "Team goal" : "团队目标"}<textarea name="overview" rows="6" maxlength="4000" required${editable ? "" : " disabled"}>${esc(team.overview || "")}</textarea></label><p class="form-status" id="studio-team-info-status" role="status" aria-live="polite"></p><div class="form-actions">${editable ? `<button class="primary-button" type="submit">${state.locale === "en" ? "Save team info" : "保存团队信息"}</button>` : `<span class="form-hint">${state.locale === "en" ? "Inactive teams are read-only." : "已停用团队为只读。"}</span>`}</div></form></article><article class="project-panel studio-version-facts-card"><div class="panel-head"><div><span class="section-kicker">${state.locale === "en" ? "Version" : "版本信息"}</span><h2>${state.locale === "en" ? "TeamVersion" : "团队版本"}</h2></div><span class="status-chip ${esc(meta.status)}">${esc(meta.label)}</span></div>${versionBannerHtml}<dl class="studio-version-facts"><div><dt>${state.locale === "en" ? "Status" : "状态"}</dt><dd>${esc(meta.label)}</dd></div><div><dt>${state.locale === "en" ? "Version" : "版本"}</dt><dd>${esc(meta.version)}</dd></div><div><dt>${state.locale === "en" ? "Team ID" : "团队 ID"}</dt><dd><code>${esc(team.teamId || team.teamRootId || team.projectId)}</code></dd></div><div><dt>${state.locale === "en" ? "Updated" : "更新时间"}</dt><dd>${esc(team.updatedAt ? new Date(team.updatedAt).toLocaleString(state.locale) : "—")}</dd></div></dl><p class="panel-intro">${state.locale === "en" ? "Saving a change to a trained version creates a draft; the trained version remains unchanged." : "保存已练成版本的修改时才创建草案，原已练成版本保持不变。"}</p></article></section>`;
    const infoVersionHint = root.querySelector(".studio-info-layout .project-panel:nth-child(2) .panel-intro");
    if (infoVersionHint) infoVersionHint.textContent = state.locale === "en"
      ? "The first changed save creates an in-design version; the trained version remains unchanged."
      : "首次保存实际修改时会创建设计中版本，原已练成版本保持不变。";
    const form = $("#studio-team-info-form");
    form?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = form.querySelector('button[type="submit"]');
      const status = $("#studio-team-info-status");
      submit.disabled = true;
      try {
        const values = new FormData(form);
        const save = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/save`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: values.get("name"), overview: values.get("overview"), expectedMetadataDigest: team.expectedMetadataDigest }) });
        const result = await save.json();
        if (!save.ok) throw new Error(result.error || "保存团队信息失败");
        if (pageRequest && !isCurrentRequest(pageRequest)) return;
        if (result.createdDraft) {
          navigate(withCurrentSearch(`/studio/teams/${encodeURIComponent(result.teamVersionId)}/info`));
          return;
        }
        team.expectedMetadataDigest = result.expectedMetadataDigest;
        status.textContent = result.unchanged ? (state.locale === "en" ? "No changes to save." : "内容未变化，无需创建新版本。") : (state.locale === "en" ? "Team information saved." : "团队信息已保存。");
        const heading = root.querySelector(".page-heading h1");
        if (heading) heading.firstChild.textContent = `${result.name || result.teamName} `;
      } catch (error) {
        if (isAbort(error)) return;
        status.textContent = error.message || "保存团队信息失败";
      } finally { if (submit?.isConnected) submit.disabled = false; }
    });
  } catch (error) {
    if (isAbort(error)) return;
    root.innerHTML = `<div class="run-error">${esc(error.message || "无法读取团队信息")}</div>`;
  }
}

async function renderStudioSystemSettings(teamVersionId, pageRequest = state.activeRequest, root = $("#studio-assets-global"), current = {}) {
  if (!root) return;
  root.innerHTML = '<div class="project-loading">正在读取团队全局配置...</div>';
  try {
    const [teamResponse, designResponse, assetsResponse] = await Promise.all([
      current.teamVersion || state.studioTeamVersion ? Promise.resolve(null) : pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}`),
      current.authoring ? Promise.resolve(null) : pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/design?locale=${encodeURIComponent(state.locale)}`),
      current.assets ? Promise.resolve(null) : pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/design/assets`)
    ]);
    const [team, design, assets] = await Promise.all([
      teamResponse ? teamResponse.json() : Promise.resolve(current.teamVersion || state.studioTeamVersion),
      designResponse ? designResponse.json() : Promise.resolve(null),
      assetsResponse ? assetsResponse.json() : Promise.resolve(null)
    ]);
    if ((teamResponse && !teamResponse.ok) || (designResponse && !designResponse.ok) || (assetsResponse && !assetsResponse.ok)) {
      throw new Error(team.error || design?.error || assets?.error || "无法读取团队全局配置");
    }
    if (!root.isConnected || (pageRequest && !isCurrentRequest(pageRequest))) return;
    const authoring = structuredClone(current.authoring || design.authoring);
    const teamVersionDigest = current.teamVersionDigest || design?.saveSnapshotDigest || design?.teamVersionDigest;
    const editable = teamVersionMeta(team).status !== "archived";
    const currentAssets = current.assets || design?.saveSnapshotAssets || assets;
    const lawCatalog = currentAssets.laws || { laws: [] };
    const selectedLawId = authoring.system.lawGlobalRef || "";
    const selectedLaw = (lawCatalog.laws || []).find((law) => law.lawId === selectedLawId) || null;
    const laws = selectedLaw?.constraints || {};
    const contractSchemas = currentAssets.contractSchemas || {};
    const emptyContractManifest = '{\n  "version": 1,\n  "contracts": []\n}';
    const contractManifest = currentAssets.contracts || emptyContractManifest;
    const displayValue = (value) => `<output class="studio-readonly-value">${esc(value || (state.locale === "en" ? "Not set" : "未设置"))}</output>`;
    const configField = (key, label, value, options) => editable
      ? `<label class="field"><span>${label}</span>${options ? `<select data-system-field="${key}">${options}</select>` : `<input data-system-field="${key}" value="${esc(value || "")}">`}</label>`
      : `<div class="field"><span>${label}</span>${displayValue(options ? (authoring.system.handoffMode === "strict" ? (state.locale === "en" ? "Strict validation" : "严格校验") : authoring.system.handoffMode === "transition" ? (state.locale === "en" ? "Flow validation" : "流转校验") : (state.locale === "en" ? "Off" : "关闭")) : value)}</div>`;
    const handoffOptions = `<option value="">${state.locale === "en" ? "Off" : "关闭"}</option><option value="transition" ${authoring.system.handoffMode === "transition" ? "selected" : ""}>${state.locale === "en" ? "Flow validation" : "流转校验"}</option><option value="strict" ${authoring.system.handoffMode === "strict" ? "selected" : ""}>${state.locale === "en" ? "Strict validation" : "严格校验"}</option>`;
    const teamConfigurationFields = [
      `<div class="field"><span>${state.locale === "en" ? "System ID" : "系统标识"}</span>${displayValue(authoring.system.systemId)}</div>`,
      configField("systemVersion", state.locale === "en" ? "Version" : "版本", authoring.system.systemVersion),
      configField("lawGlobalRef", state.locale === "en" ? "Global law" : "全局法则", authoring.system.lawGlobalRef),
      configField("handoffMode", state.locale === "en" ? "Handoff mode" : "流转模式", authoring.system.handoffMode, handoffOptions)
    ].join("");
    const schemaFields = Object.entries(contractSchemas).map(([path, content]) => editable
      ? `<label class="field full"><span>${esc(path)}</span><textarea data-system-schema="${esc(path)}" rows="7" spellcheck="false">${esc(content)}</textarea></label>`
      : `<div class="field full"><span>${esc(path)}</span><pre class="studio-readonly-code">${esc(content)}</pre></div>`).join("");
    const contractField = editable
      ? `<label class="field full"><span>${state.locale === "en" ? "Contract manifest" : "契约清单"}</span><textarea data-system-contracts rows="8" spellcheck="false">${esc(contractManifest)}</textarea></label>`
      : `<div class="field full"><span>${state.locale === "en" ? "Contract manifest" : "契约清单"}</span><pre class="studio-readonly-code">${esc(contractManifest)}</pre></div>`;
    const lawNumber = (key) => Number.isSafeInteger(laws[key]) && laws[key] > 0 ? laws[key] : "";
    let initialSafeBudget;
    let initialBudgetError;
    try { initialSafeBudget = calculateSafeTransitionBudget(authoring).budget; }
    catch (error) { initialBudgetError = error.message; }
    const recommendedBudget = (budget) => Math.ceil(budget * 1.5);
    const budgetSummary = (budget, error) => error
      ? (state.locale === "en" ? `Cannot calculate a finite structural budget: ${error}` : `无法计算有限的结构预算：${error}`)
      : (state.locale === "en"
        ? `Structural safety budget: ${budget}; recommended reference: ${recommendedBudget(budget)} (1.5x). This covers the complete graph, all branches, and configured loop limits. It is not the minimum budget for one completable path.`
        : `完整结构安全预算：${budget}；推荐参考值：${recommendedBudget(budget)}（1.5 倍）。该值覆盖完整图结构、全部分支及已配置循环上限，不是最低可完成路径的预算。`);
    const lawFields = `<section class="studio-global-settings-section"><div class="panel-head"><h3>${state.locale === "en" ? "Runtime laws" : "运行法则"}</h3></div><div class="studio-inspector-fields"><label class="field"><span>${state.locale === "en" ? "Maximum role activations" : "最大角色激活次数"}</span><input data-law-number="maxTransitions" type="number" min="${initialSafeBudget ?? 1}" step="1" value="${esc(lawNumber("maxTransitions"))}" ${editable ? "" : "disabled"}></label><p class="field-hint full" data-transition-budget-summary role="status">${esc(budgetSummary(initialSafeBudget, initialBudgetError))}</p><label class="field"><span>${state.locale === "en" ? "Prompt limit per role (characters)" : "单角色提示词上限（字符）"}</span><input data-law-number="maxPromptCharsPerRole" type="number" min="1" step="1" value="${esc(lawNumber("maxPromptCharsPerRole"))}" ${editable ? "" : "disabled"}></label><label class="field"><span>${state.locale === "en" ? "Prompt limit per run (characters)" : "单次运行提示词上限（字符）"}</span><input data-law-number="maxTotalPromptCharsPerRun" type="number" min="1" step="1" value="${esc(lawNumber("maxTotalPromptCharsPerRun"))}" ${editable ? "" : "disabled"}></label><label class="field full"><span>${state.locale === "en" ? "Disabled tool references" : "禁用工具引用"}</span><textarea data-law-tools rows="3" ${editable ? "" : "disabled"}>${esc((laws.forbiddenToolRefs || []).join(", "))}</textarea></label><label class="field checkbox full"><input data-law-isolation type="checkbox" ${laws.isolateExternalData !== false ? "checked" : ""} ${editable ? "" : "disabled"}><span>${state.locale === "en" ? "Separate external data from instructions" : "将外部资料与指令结构化分隔"}</span></label><p class="field-hint full" data-law-isolation-warning role="status" ${laws.isolateExternalData !== false ? "hidden" : ""}>${state.locale === "en" ? "External materials will not be wrapped in an &lt;ogs_external_data&gt; block. Use only for controlled compatibility debugging." : "外部材料将不再使用 &lt;ogs_external_data&gt; 包裹。仅建议在受控环境中临时排查兼容问题。"}</p></div></section>`;
    const loopConfig = authoring.system.loops && typeof authoring.system.loops === "object" ? authoring.system.loops : {};
    const loopFields = `<section class="studio-global-settings-section"><div class="panel-head"><h3>${state.locale === "en" ? "Loop configuration" : "循环配置"}</h3></div><div class="studio-inspector-fields"><label class="field full"><span>${state.locale === "en" ? "Loops by identifier (JSON)" : "按循环编号配置（JSON）"}</span><textarea data-system-loops rows="9" spellcheck="false" ${editable ? "" : "disabled"}>${esc(JSON.stringify(loopConfig, null, 2))}</textarea><span class="field-hint">${state.locale === "en" ? "Configure members, maxRounds and optional maxRoleActivations by loop identifier." : "按循环编号配置成员、最大轮次和可选的角色激活上限。"}</span></label></div></section>`;
    root.innerHTML = `<div class="studio-global-settings"><header class="studio-global-settings-head"><div><span class="section-kicker">${esc(team.name || team.teamName)} · v${team.teamVersionNumber || 1}</span><h2>${state.locale === "en" ? "Global configuration" : "全局配置"}</h2></div><p>${state.locale === "en" ? "System identity, runtime loops and handoff contracts for this team version." : "配置团队身份、通用循环与流转契约。"}</p></header><section class="studio-global-settings-section"><div class="panel-head"><h3>${state.locale === "en" ? "Team configuration" : "团队配置"}</h3></div><div class="studio-inspector-fields"></div></section>${lawFields}${loopFields}<section class="studio-global-settings-section"><div class="panel-head"><h3>${state.locale === "en" ? "Contracts and schemas" : "交接契约与 Schema"}</h3></div><div class="studio-inspector-fields">${contractField}${schemaFields || `<p class="field-hint full">${state.locale === "en" ? "No schema files are referenced by the contract manifest yet." : "当前契约清单尚未引用 Schema 文件。"}</p>`}<code>.ogs/contracts/handoff.json</code></div></section><div class="form-actions studio-system-actions">${editable ? `<button class="primary-button" type="button" data-system-save>${state.locale === "en" ? "Save global configuration" : "保存全局配置"}</button>` : `<span class="form-hint">${state.locale === "en" ? "Trained versions are read-only. Create a design version to edit." : "已练成版本为只读；请创建新的设计中版本再编辑。"}</span>`}<p class="form-status" data-system-status role="status" aria-live="polite"></p></div></div>`;
    root.querySelector(".studio-global-settings-section .studio-inspector-fields").innerHTML = teamConfigurationFields;
    const readOnlyHint = root.querySelector(".studio-system-actions .form-hint");
    if (!editable && readOnlyHint) readOnlyHint.textContent = state.locale === "en"
      ? "Archived versions are read-only."
      : "已停用版本为只读，不能在此编辑。";
    const status = root.querySelector("[data-system-status]");
    const setPageDirty = () => setDirty("studio-system-settings");
    const hadLoopConfiguration = Object.hasOwn(authoring.system, "loops");
    root.querySelectorAll("[data-system-field], [data-system-contracts], [data-system-schema], [data-system-loops], [data-law-number], [data-law-tools], [data-law-isolation]").forEach((field) => field.addEventListener("input", setPageDirty));
    const refreshSafetyBudget = () => {
      const summary = root.querySelector("[data-transition-budget-summary]");
      const transitionField = root.querySelector('[data-law-number="maxTransitions"]');
      if (!summary || !transitionField) return;
      try {
        const budgetAuthoring = structuredClone(authoring);
        const loopField = root.querySelector("[data-system-loops]");
        if (loopField) {
          const parsedLoops = loopField.value.trim() ? JSON.parse(loopField.value) : {};
          if (!parsedLoops || Array.isArray(parsedLoops) || typeof parsedLoops !== "object") throw new Error("循环配置必须是对象 JSON。");
          if (Object.keys(parsedLoops).length) budgetAuthoring.system.loops = parsedLoops;
          else delete budgetAuthoring.system.loops;
        }
        const budget = calculateSafeTransitionBudget(budgetAuthoring).budget;
        transitionField.min = String(Math.max(1, budget));
        summary.textContent = budgetSummary(budget);
      } catch (error) {
        transitionField.min = "1";
        summary.textContent = budgetSummary(undefined, error.message);
      }
    };
    root.querySelector("[data-system-loops]")?.addEventListener("input", refreshSafetyBudget);
    root.querySelector("[data-law-isolation]")?.addEventListener("change", (event) => {
      const warning = root.querySelector("[data-law-isolation-warning]");
      warning.hidden = event.currentTarget.checked;
      setPageDirty();
    });
    root.querySelector("[data-system-save]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      status.textContent = state.locale === "en" ? "Saving configuration…" : "正在保存全局配置…";
      const latest = current.readCurrent?.() || current;
      const latestAuthoring = latest.authoring || authoring;
      const latestAssets = latest.assets || currentAssets;
      const latestTeamVersionDigest = latest.teamVersionDigest || teamVersionDigest;
      const nextAuthoring = structuredClone(latestAuthoring);
      root.querySelectorAll("[data-system-field]").forEach((field) => { nextAuthoring.system[field.dataset.systemField] = field.value; });
      const loopField = root.querySelector("[data-system-loops]");
      if (loopField) {
        try {
          const parsedLoops = loopField.value.trim() ? JSON.parse(loopField.value) : {};
          if (!parsedLoops || Array.isArray(parsedLoops) || typeof parsedLoops !== "object") throw new Error("循环配置必须是对象 JSON。 ");
          if (!hadLoopConfiguration && Object.keys(parsedLoops).length === 0) delete nextAuthoring.system.loops;
          else nextAuthoring.system.loops = parsedLoops;
        } catch (error) {
          status.textContent = state.locale === "en" ? `Loop configuration JSON is invalid: ${error.message}` : `循环配置 JSON 无效：${error.message}`;
          button.disabled = false;
          return;
        }
      }
      if (nextAuthoring.system.handoffMode) nextAuthoring.system.handoffContracts = ".ogs/contracts/handoff.json";
      else delete nextAuthoring.system.handoffContracts;
      const contractEditorValue = root.querySelector("[data-system-contracts]").value;
      const contractEditorBaseline = currentAssets.contracts || emptyContractManifest;
      const savedContracts = contractEditorValue !== contractEditorBaseline
        ? contractEditorValue
        : latestAssets.contracts || (nextAuthoring.system.handoffMode ? emptyContractManifest : undefined);
      const nextContractSchemas = { ...(latestAssets.contractSchemas || {}) };
      for (const field of [...root.querySelectorAll("[data-system-schema]")]) {
        const schemaPath = field.dataset.systemSchema;
        const originalSchema = currentAssets.contractSchemas?.[schemaPath];
        if (field.value !== originalSchema && field.value !== '{\n  "type": "object"\n}') nextContractSchemas[schemaPath] = field.value;
      }
      const nextAssets = {
        contracts: savedContracts,
        contractSchemas: nextContractSchemas,
        laws: { ...laws }
      };
      try {
        root.querySelectorAll("[data-law-number]").forEach((field) => {
          const value = field.value === "" ? undefined : Number(field.value);
          if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) throw new Error(state.locale === "en" ? `${field.dataset.lawNumber} must be a positive integer.` : `${field.dataset.lawNumber} 必须是正整数。`);
          if (value === undefined) delete nextAssets.laws[field.dataset.lawNumber];
          else nextAssets.laws[field.dataset.lawNumber] = value;
        });
        const { budget: safeBudget } = calculateSafeTransitionBudget(nextAuthoring);
        const configuredBudget = nextAssets.laws.maxTransitions ?? 100;
        if (configuredBudget < safeBudget) {
          throw new Error(state.locale === "en"
            ? `Maximum role activations must be at least the structural safety budget of ${safeBudget}. Recommended reference: ${recommendedBudget(safeBudget)}.`
            : `最大角色激活次数不能低于完整结构安全预算 ${safeBudget}。推荐参考值：${recommendedBudget(safeBudget)}。`);
        }
        nextAssets.laws.forbiddenToolRefs = root.querySelector("[data-law-tools]").value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
        nextAssets.laws.isolateExternalData = root.querySelector("[data-law-isolation]").checked;
        const nextCatalog = structuredClone(lawCatalog);
        const nextLawId = nextAuthoring.system.lawGlobalRef || selectedLawId || "law.team.default";
        let nextLaw = nextCatalog.laws.find((law) => law.lawId === nextLawId);
        if (!nextLaw) {
          nextLaw = { lawId: nextLawId, constraints: {} };
          nextCatalog.laws.push(nextLaw);
        }
        nextLaw.constraints = nextAssets.laws;
        nextAssets.laws = nextCatalog;
        nextAuthoring.system.lawGlobalRef = nextLawId;
      } catch (error) {
        status.textContent = error.message;
        button.disabled = false;
        return;
      }
      const candidateAssets = { ...latestAssets, ...nextAssets };
      delete candidateAssets.lawsText;
      try {
        const designSave = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/save`, {
          method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ authoring: nextAuthoring, assets: candidateAssets, expectedTeamVersionDigest: latestTeamVersionDigest })
        });
        const savedDesign = await designSave.json();
        if (!designSave.ok) throw new Error(savedDesign.error || "全局配置保存失败");
        if (pageRequest && !isCurrentRequest(pageRequest)) return;
        if (savedDesign.createdDraft) {
          clearDirty("studio-system-settings");
          navigate(withCurrentSearch(`/studio/teams/${encodeURIComponent(savedDesign.teamVersionId)}/design`));
          return;
        }
        const assetsResponse = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(savedDesign.teamVersionId || teamVersionId)}/design/assets`);
        const savedAssets = await assetsResponse.json();
        if (!assetsResponse.ok) throw new Error(savedAssets.error || "全局配置已保存，但读取资产失败");
        current.onSaved?.({ authoring: nextAuthoring, teamVersionDigest: savedDesign.teamVersionDigest, assets: savedAssets });
        clearDirty("studio-system-settings");
        status.textContent = state.locale === "en" ? "Global configuration saved." : "全局配置已保存。";
      } catch (error) {
        if (isAbort(error)) return;
        status.textContent = error.message || "全局配置保存失败";
      } finally { if (button?.isConnected) button.disabled = false; }
    });
  } catch (error) {
    if (isAbort(error)) return;
    if (!root.isConnected || (pageRequest && !isCurrentRequest(pageRequest))) return;
    root.innerHTML = `<div class="run-error" role="alert"><p>${esc(error.message || "无法读取团队全局配置")}</p><button class="secondary-button" type="button" data-system-settings-retry>${state.locale === "en" ? "Retry" : "重试"}</button></div>`;
    root.querySelector("[data-system-settings-retry]")?.addEventListener("click", () => {
      delete root.dataset.loaded;
      if (root.dataset.loading) return;
      root.dataset.loading = "true";
      void renderStudioSystemSettings(teamVersionId, state.activeRequest, root, { ...current, teamVersion: current.teamVersion || state.studioTeamVersion })
        .finally(() => { delete root.dataset.loading; });
    });
  }
}

function studioSimulationErrorText(message) {
  const detail = String(message || "");
  const code = detail.match(/^([A-Z][A-Z0-9_]+)(?::|$)/)?.[1];
  const messages = {
    STUDIO_SIMULATION_INPUT_INVALID: ["Enter a debug request between 1 and 1,200 characters.", "请输入 1 到 1,200 个字符的调试任务。"],
    STUDIO_SIMULATION_NOT_FOUND: ["This TeamVersion or debug run could not be found.", "找不到此团队版本或调试记录。"],
    STUDIO_SIMULATION_TEAM_VERSION_UNAVAILABLE: ["This TeamVersion is not available for a debug run.", "此团队版本当前不可用于调试。"],
    STUDIO_SIMULATION_MODE_INVALID: ["Choose Simulation or Sandbox.", "请选择仿真或沙箱。"],
    STUDIO_SIMULATION_TEAM_DIGEST_INVALID: ["The TeamVersion package failed its integrity check.", "团队版本包未通过完整性校验。"],
    STUDIO_SIMULATION_TEAM_DIGEST_UNAVAILABLE: ["The TeamVersion package could not be read for debugging.", "无法读取团队版本包，暂不能运行调试。"],
    TEAM_WORKSPACE_UNBOUND: ["No business workspace is bound to this TeamVersion.", "此团队版本尚未绑定业务工作目录。"],
    TEAM_WORKSPACE_INVALID: ["The bound business workspace is unavailable.", "绑定的业务工作目录不可用。"],
    MODEL_UNAVAILABLE: ["A runnable model is unavailable. Check Platform settings and retry.", "当前没有可运行的模型，请检查平台设置后重试。"],
    TEAM_ASSISTANT_MODEL_UNAVAILABLE: ["A runnable model is unavailable. Check Platform settings and retry.", "当前没有可运行的模型，请检查平台设置后重试。"],
    OPENCODE_REQUEST_TIMEOUT: ["The OpenCode API model request exceeded its configured timeout. Increase the model request timeout in Platform settings and retry.", "OpenCode API 模型请求超过了配置的等待时间，请在平台设置中提高模型请求超时后重试。"]
  };
  if (code && messages[code]) return messages[code][state.locale === "en" ? 0 : 1];
  const embeddedCode = detail.match(/\b(OPENCODE_REQUEST_TIMEOUT)\b/)?.[1];
  if (embeddedCode) return messages[embeddedCode][state.locale === "en" ? 0 : 1];
  if (code) return state.locale === "en" ? "The debug run could not be completed. Check the TeamVersion and retry." : "调试无法完成，请检查团队版本后重试。";
  return detail || (state.locale === "en" ? "The debug run could not be completed. Try again." : "调试无法完成，请重试。");
}

function bindStudioDebugIdSearch(container, emptyState) {
  const input = container?.querySelector("[data-debug-history-search]");
  if (!input) return;
  const filter = () => {
    const query = input.value.trim().toLowerCase();
    let matchCount = 0;
    container.querySelectorAll(".studio-simulation-row[data-debug-id]").forEach((row) => {
      const matches = !query || (row.dataset.debugId || "").toLowerCase().includes(query);
      row.hidden = !matches;
      if (matches) matchCount += 1;
    });
    if (emptyState) emptyState.hidden = !query || matchCount > 0;
  };
  input.value = new URLSearchParams(location.search).get("debugId") || "";
  input.addEventListener("input", filter);
  filter();
}

async function copyStudioDebugId(debugId) {
  const english = state.locale === "en";
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(debugId);
    } else {
      const field = document.createElement("textarea");
      field.value = debugId;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) throw new Error("copy failed");
    }
    showToast(english ? "Debug ID copied" : "调试号已复制");
  } catch {
    showToast(english ? "Could not copy the Debug ID" : "复制调试号失败");
  }
}

async function renderStudioRunPage(teamVersionId, pageRequest = state.activeRequest) {
  const root = $("#studio-view");
  const english = state.locale === "en";
  root.innerHTML = `<div class="project-loading">${english ? "Loading team simulations…" : "正在读取团队仿真…"}</div>`;
  try {
    const teamResponse = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}`);
    const team = await teamResponse.json();
    if (!teamResponse.ok) throw new Error(team.error || "无法读取团队版本");
    const simulationResponse = await pageFetch(`/api/v2/teams/${encodeURIComponent(team.teamId)}/versions/${encodeURIComponent(team.teamVersionId || teamVersionId)}/simulations`);
    const payload = await simulationResponse.json();
    if (!simulationResponse.ok) throw new Error(payload.error || "无法读取 Studio 仿真记录");
    if (pageRequest && !isCurrentRequest(pageRequest)) return;
    const simulations = payload.simulations || [];
    const workspaceAvailable = Boolean(payload.workspaceAvailable || team.workspaceAvailable);
    const workspaceOpenPath = `/api/v2/teams/${encodeURIComponent(team.teamId)}/versions/${encodeURIComponent(team.teamVersionId || teamVersionId)}/workspace/open-directory`;
    const auditLabel = english ? "Run evidence" : "运行证据";
    const workspaceLabel = english ? "Open workspace" : "工作目录";
    const workspaceUnavailableTitle = english ? "No workspace is bound to this TeamVersion" : "此团队版本尚未绑定工作目录";
    const history = simulations.length ? simulations.map((simulation) => {
      const detail = `/studio/teams/${encodeURIComponent(teamVersionId)}/run/${encodeURIComponent(simulation.simulationId)}`;
      const auditHref = studioEvidenceBrowserUrl(teamVersionId, simulation.simulationId, simulation.teamId || team.teamId);
      return `<div class="material-row studio-simulation-row" data-debug-id="${esc(simulation.simulationId || "")}"><a class="studio-simulation-link" href="${detail}" data-route="${detail}"><div><strong>${esc(simulation.input || "Studio Simulation")}</strong><div class="task-record-meta"><span class="status-chip ${esc(simulation.status)}">${esc(studioSimulationStatus(simulation.status))}</span><span class="mode-chip ${esc(simulation.mode || "dry-run")}">${esc(studioSimulationModeLabel(simulation.mode))}</span><span>${esc(simulation.createdAt || "")}</span><span>${esc(simulation.simulationId)}</span></div>${simulation.failureSummary ? `<p class="task-run-last-error">${esc(studioSimulationErrorText(simulation.failureSummary))}</p>` : ""}</div></a><div class="studio-history-actions" aria-label="${english ? "Simulation actions" : "运行操作"}"><a class="secondary-button studio-history-action" href="${auditHref}" target="_blank" rel="noreferrer">${auditLabel}</a><button type="button" class="secondary-button studio-history-action" data-open-workspace="${workspaceOpenPath}"${workspaceAvailable ? "" : ` disabled title="${workspaceUnavailableTitle}"`}>${workspaceLabel}</button></div></div>`;
    }).join("") : `<p class="empty-note">${english ? "No simulations for this TeamVersion yet." : "此团队版本还没有仿真记录。"}</p>`;
    const clearable = simulations.some((item) => item.mode !== "sandbox" && !item.baselineScenarioId && ["completed", "failed", "stopped"].includes(item.status));
    root.innerHTML = `<section class="page-heading"><div><a class="detail-back" href="/studio" data-route="/studio">← ${english ? "Team repository" : "团队仓库"}</a><div class="eyebrow">OGS Studio · ${esc(team.teamId || team.teamRootId || team.projectId)}</div><h1>${esc(team.name || team.teamName)} <span class="version-badge">v${team.teamVersionNumber || 1}</span></h1><p>${english ? "Review role input, output, progress, and failures from each isolated debug run." : "按次回看独立调试中的角色输入、输出、进度和异常诊断。"}</p></div><span class="status-chip ${esc(team.teamVersionStatus || "draft")}">${esc(teamVersionMeta(team).label)}</span></section>${studioWorkspaceNav(teamVersionId, "run")}<section class="project-panel"><div class="panel-head"><div><span class="section-kicker">${english ? "Debug runs" : "调试记录"}</span><h2>${english ? "Debug history" : "调试历史"}</h2></div><div class="form-actions"><span class="count-badge">${simulations.length}</span>${clearable ? `<button class="secondary-button danger-button" type="button" data-clear-studio-history>${english ? "Clear finished debug runs" : "清理已完成调试记录"}</button>` : ""}</div></div><label class="studio-debug-id-search"><span>${english ? "Search by Debug ID" : "按调试号查询"}</span><input type="search" data-debug-history-search placeholder="${english ? "Enter all or part of a Debug ID" : "输入完整或部分调试号"}" autocomplete="off"></label><p class="empty-note" data-debug-history-empty hidden>${english ? "No debug runs match this ID." : "没有匹配此调试号的记录。"}</p><div class="material-list studio-simulation-list">${history}</div></section>`;
    bindStudioWorkspaceButtons(root);
    bindStudioDebugIdSearch(root.querySelector(".project-panel"), root.querySelector("[data-debug-history-empty]"));
    root.querySelector(".project-panel .panel-head h2").textContent = english ? "Debug history" : "调试历史";
    root.querySelector("[data-clear-studio-history]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const message = english ? "Remove completed, failed, and stopped interactive debug records? Sandbox training evidence and running records are protected." : "清理已结束的交互式调试记录？练成 Sandbox 证据和运行中的记录会保留。";
      if (!window.confirm(message)) return;
      button.disabled = true;
      try {
        const clearResponse = await pageFetch(`/api/v2/teams/${encodeURIComponent(team.teamId)}/versions/${encodeURIComponent(team.teamVersionId || teamVersionId)}/simulations`, { method: "DELETE" });
        const cleared = await clearResponse.json();
        if (!clearResponse.ok) throw new Error(cleared.error || "Unable to clear debug history.");
        await renderStudioRunPage(teamVersionId, pageRequest);
      } catch (error) {
        if (isAbort(error)) return;
        showToast(error.message || "清理调试历史失败");
        button.disabled = false;
      }
    });
  } catch (error) {
    if (isAbort(error)) return;
    root.innerHTML = `<div class="run-error">${esc(studioSimulationErrorText(error.message))}</div>`;
  }
}

async function renderStudioRunDetail(teamVersionId, simulationId, pageRequest = state.activeRequest) {
  const teamResponse = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}`);
  const team = await teamResponse.json();
  if (!teamResponse.ok) {
    $("#studio-view").innerHTML = `<div class="run-error">${esc(team.error || "无法读取团队版本")}</div>`;
    return;
  }
  await renderStudioSimulationDetail(team.teamId, team.teamVersionId || teamVersionId, simulationId, pageRequest);
  if (pageRequest && !isCurrentRequest(pageRequest)) return;
  addStudioWorkspaceNav($("#studio-view"), teamVersionId, "run");
}

async function renderStudioSimulationDetail(teamId, teamVersionId, simulationId, pageRequest = state.activeRequest) {
  const root = $("#studio-view");
  const isRefresh = Boolean(root.querySelector(".studio-run-split"));
  const existingSplit = root.querySelector(".studio-run-split");
  const wasHistoryCollapsed = existingSplit
    ? existingSplit.classList.contains("is-history-collapsed")
    : window.innerWidth <= 767;
  const previousGraphStage = root.querySelector("#studio-run-graph-stage");
  if (previousGraphStage) {
    window.OGSStudioGraphBundle?.disposeStudioX6Bridge?.(previousGraphStage);
    mountedStudioGraphs.delete(previousGraphStage);
  }
  const historyScrollTop = root.querySelector(".studio-run-history")?.scrollTop || 0;
  const evidenceScrollTop = root.querySelector(".studio-run-evidence")?.scrollTop || 0;
  if (!isRefresh) {
    root.innerHTML = `<div class="project-loading">${state.locale === "en" ? "Loading simulation evidence…" : "正在读取模拟证据…"}</div>`;
  }
  try {
    const base = `/api/v2/teams/${encodeURIComponent(teamId)}/versions/${encodeURIComponent(teamVersionId)}/simulations/${encodeURIComponent(simulationId)}`;
    const simulationListPath = `/api/v2/teams/${encodeURIComponent(teamId)}/versions/${encodeURIComponent(teamVersionId)}/simulations`;
    const [detailResponse, eventsResponse, simulationsResponse, designResponse] = await Promise.all([
      pageFetch(base),
      pageFetch(`${base}/events`),
      pageFetch(simulationListPath),
      pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/design?locale=${encodeURIComponent(state.locale)}`)
    ]);
    const detail = await detailResponse.json();
    const eventPayload = await eventsResponse.json();
    const simulationsPayload = await simulationsResponse.json();
    const designPayload = designResponse.ok ? await designResponse.json() : {};
    if (!detailResponse.ok) throw new Error(detail.error || "Studio Simulation not found.");
    if (!eventsResponse.ok) throw new Error(eventPayload.error || "Unable to load simulation events.");
    if (!simulationsResponse.ok) throw new Error(simulationsPayload.error || "Unable to load simulation history.");
    if (pageRequest && !isCurrentRequest(pageRequest)) return;
    const simulation = detail.simulation || {};
    const debugRunId = simulation.simulationId || simulationId;
    const stateData = detail.state || {};
    const roleLabel = (roleId) => simulation.roleDisplayNames?.[roleId] || roleId;
    const evidenceText = stateData.finalOutputsByRoleId
      ? Object.entries(stateData.finalOutputsByRoleId).flatMap(([roleId, outputs]) => (outputs || []).map((output) => `${roleLabel(roleId)}: ${output.content || JSON.stringify(output.data || {})}`)).join("\n\n")
      : studioSimulationErrorText(stateData.error || simulation.failureSummary || simulation.outputSummary);
    const auditTrail = stateData.auditTrail || [];
    const auditSummary = stateData.auditSummary || simulation.auditSummary || {};
    const persistedSummary = stateData.summary || simulation.summary || {};
    const promptCalls = auditTrail.flatMap((item) => item.promptCalls || []);
    const sumCallMetric = (key) => promptCalls.length ? promptCalls.reduce((sum, call) => sum + (Number(call[key]) || 0), 0) : undefined;
    const metric = (key, fallback) => auditSummary[key] ?? simulation[key] ?? fallback;
    const promptChars = metric("totalRenderedPromptChars", sumCallMetric("renderedPromptChars"));
    const inputTokens = metric("totalEstimatedInputTokens", sumCallMetric("estimatedInputTokens"));
    const outputTokens = metric("totalEstimatedOutputTokens", sumCallMetric("estimatedOutputTokens"));
    const transitionCount = metric("transitionCount", simulation.transitionCount ?? persistedSummary.transitionCount ?? persistedSummary.totalTransitions ?? ((eventPayload.events || []).filter((event) => event.type === "transition" || event.type === "flow_transition" || event.type === "flow.activated").length || undefined));
    const formatMetric = (value) => value === undefined || value === null ? "—" : Number(value).toLocaleString(state.locale);
    const runMetrics = `<section class="project-panel studio-run-metrics" aria-label="${state.locale === "en" ? "Run metrics" : "运行指标"}"><div class="studio-run-metric"><span>${state.locale === "en" ? "Transitions" : "流转步数"}</span><strong>${formatMetric(transitionCount)}</strong></div><div class="studio-run-metric"><span>${state.locale === "en" ? "Rendered prompt characters" : "完整提示词字符"}</span><strong>${formatMetric(promptChars)}</strong></div><div class="studio-run-metric"><span>${state.locale === "en" ? "Estimated input tokens" : "估算输入 Token"}</span><strong>${formatMetric(inputTokens)}</strong></div><div class="studio-run-metric"><span>${state.locale === "en" ? "Estimated output tokens" : "估算输出 Token"}</span><strong>${formatMetric(outputTokens)}</strong></div><p class="field-hint">${state.locale === "en" ? "Token values are estimates, not billing totals. A dash means this historical run did not collect the field." : "Token 数为估算值，不代表账单精确值；“—”表示此历史运行未采集该字段。"}</p></section>`;
    const back = `/studio/teams/${encodeURIComponent(teamVersionId)}/run`;
    const simulationAuthoring = designPayload.authoring || {};
    const actualHandoffsByExecution = new Map();
    const legacyHandoffsByRole = new Map();
    const completedExecutions = new Set();
    const legacyCompletedRoles = new Set();
    for (const event of runtimeEventsFromPayload(eventPayload)) {
      if (event.type !== "flow.activated" || !event.fromRoleId || !event.toRoleId
        || event.fromRoleId === "__system_start__") continue;
      const executionId = event.executionId || event.sourceExecutionId;
      if (event.toRoleId === "__system_end__") {
        if (executionId) completedExecutions.add(executionId);
        else legacyCompletedRoles.add(event.fromRoleId);
        continue;
      }
      const handoffs = executionId ? actualHandoffsByExecution : legacyHandoffsByRole;
      const key = executionId || event.fromRoleId;
      const targets = handoffs.get(key) || [];
      if (!targets.includes(event.toRoleId)) targets.push(event.toRoleId);
      handoffs.set(key, targets);
    }
    const promptTranscript = document.createElement("ol");
    appendStudioUserPrompt(promptTranscript, simulation.input, simulation.createdAt || Date.now());
    const userPromptCard = promptTranscript.innerHTML;
    const transcriptItemsHtml = auditTrail.map((item, index) => {
      const roleId = item.roleId || "system";
      const roleNameStr = roleLabel(item.roleId || "");
      const roleDef = simulationAuthoring.roles?.[item.roleId] || {};
      const backend = item.backend || roleDef.backend || "";
      const actualTargets = actualHandoffsByExecution.get(item.executionId) || legacyHandoffsByRole.get(item.roleId) || [];
      const legacyHandoffMarkup = actualTargets.length ? `<div class="team-debug-handoff-mentions">${actualTargets.map((targetRoleId) => `<div class="chat-mention-callout" data-handoff-role="${esc(targetRoleId)}" role="button" tabindex="0" title="${state.locale === "en" ? `Click to focus ${roleLabel(targetRoleId)}` : `点击聚焦到 ${roleLabel(targetRoleId)}`}"><span class="chat-mention">@${esc(roleLabel(targetRoleId))}</span></div>`).join("")}</div>` : "";
      const completionMarkup = (completedExecutions.has(item.executionId) || legacyCompletedRoles.has(item.roleId))
        ? `<div class="chat-mention-callout is-user-target" data-user-completion="true" role="status" title="${state.locale === "en" ? "The completed result is delivered to the user" : "已完成结果交付给用户"}"><span class="chat-mention">@${state.locale === "en" ? "User" : "用户"}</span><span class="chat-mention-hint">${state.locale === "en" ? "Task complete" : "任务已完成"}</span></div>`
        : "";
      const handoffMarkup = legacyHandoffMarkup ? legacyHandoffMarkup.slice(0, -6) + completionMarkup + "</div>" : completionMarkup;
      const inputText = item.inputContext ? JSON.stringify(item.inputContext, null, 2) : "";
      const outputText = item.stdout || item.stdoutPreview || item.failure || item.error || "";
      const calls = item.promptCalls || [];
      const callChars = calls.reduce((sum, call) => sum + (Number(call.renderedPromptChars) || 0), 0);
      const callTokens = calls.reduce((sum, call) => sum + (Number(call.estimatedInputTokens) || 0) + (Number(call.estimatedOutputTokens) || 0), 0);
      const fallbackCall = calls.find((call) => call.phase === "fallback");
      const meter = item.renderedPromptChars ?? (calls.length ? callChars : undefined);
      const projected = item.projectedInputChars ?? (calls.length ? calls.reduce((sum, call) => sum + (Number(call.projectedInputChars) || 0), 0) : undefined);
      const tokens = (item.estimatedInputTokens ?? item.estimatedOutputTokens) !== undefined ? `${item.estimatedInputTokens ?? 0} / ${item.estimatedOutputTokens ?? 0}` : calls.length ? String(callTokens) : undefined;
      const isolation = item.externalDataIsolated === true ? (state.locale === "en" ? "External data isolated" : "外部数据已分隔") : item.externalDataIsolated === false ? (state.locale === "en" ? "External data not isolated" : "外部数据未分隔") : (state.locale === "en" ? "Isolation not recorded" : "隔离状态未采集");
      const fallbackLabel = item.fallbackUsed || fallbackCall ? `${state.locale === "en" ? "Fallback model" : "备选模型"}: ${fallbackCall?.modelId || "—"} (${state.locale === "en" ? "primary" : "主模型"}: ${item.primaryModelId || "—"})` : "";
      const bodyMarkup = `<div class="studio-audit-badges"><span>${esc(isolation)}</span>${fallbackLabel ? `<span>${esc(fallbackLabel)}</span>` : ""}${projected !== undefined ? `<span>${state.locale === "en" ? "Projected input" : "输入数据"}: ${formatMetric(projected)} ${state.locale === "en" ? "chars" : "字符"}</span>` : ""}${meter !== undefined ? `<span>${state.locale === "en" ? "Prompt" : "提示词"}: ${formatMetric(meter)} ${state.locale === "en" ? "chars" : "字符"}</span>` : `<span>${state.locale === "en" ? "Prompt: not recorded" : "提示词：未采集"}</span>`}${tokens !== undefined ? `<span>${state.locale === "en" ? "Estimated input / output tokens" : "估算输入 / 输出 Token"}: ${esc(tokens)}</span>` : ""}</div>${inputText ? `<section><small>${state.locale === "en" ? "Input" : "收到的任务"}</small><pre>${esc(inputText)}</pre></section>` : `<p class="form-hint">${state.locale === "en" ? "Input details were not collected for this activation." : "此角色激活未采集详细输入。"}</p>`}${outputText ? (item.failure || item.error ? studioTranscriptSectionMarkup(state.locale === "en" ? "Failure" : "异常诊断", studioSimulationErrorText(outputText)) : studioTranscriptSectionMarkup(state.locale === "en" ? "Output" : "执行输出", outputText)) : `<p class="form-hint">${state.locale === "en" ? "Output details were not collected for this activation." : "此角色激活未采集详细输出。"}</p>`}${item.errorEnvelope ? `<details><summary>${state.locale === "en" ? "Failure diagnostics" : "失败诊断详情"}</summary><pre>${esc(JSON.stringify(item.errorEnvelope, null, 2))}</pre></details>` : ""}`;
      return studioRuntimeRoleCardMarkup({ event: { ...item, roleId }, roleName: roleNameStr, backend, authoring: simulationAuthoring, auditIndex: index, bodyMarkup, handoffMarkup, statusLabel: `${studioSimulationEventTime(item)} · ${studioSimulationStatus(item.status || "unknown")}`, focusableAvatar: false });
    }).join("") || `<li class="empty-note">${state.locale === "en" ? "No role execution trace was collected." : "未采集到角色执行流水。"}</li>`;
    const transcriptHtml = `${userPromptCard}${transcriptItemsHtml}`;
    root.innerHTML = `<section class="page-heading"><div><a class="detail-back" href="${back}" data-route="${back}">← ${state.locale === "en" ? "Debug history" : "调试历史"}</a><div class="studio-debug-id-display"><div class="eyebrow">${state.locale === "en" ? "Debug ID" : "调试号"} · <code>${esc(debugRunId)}</code></div><button class="studio-copy-debug-id" type="button" data-copy-debug-id title="${state.locale === "en" ? "Copy Debug ID" : "复制调试号"}" aria-label="${state.locale === "en" ? "Copy Debug ID" : "复制调试号"}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button></div><h1>${state.locale === "en" ? "Debug run" : "调试运行"}</h1><p>${esc(simulation.createdAt || "")}</p></div><span class="status-chip ${esc(simulation.status)}">${esc(studioSimulationStatus(simulation.status))}</span></section>${runMetrics}<div class="studio-dual-core-bar"><div class="studio-dual-core-meta"><button type="button" class="secondary-button studio-history-expand-btn" data-history-toggle="expand" title="${state.locale === "en" ? "Expand history drawer" : "展开调试历史"}" aria-label="${state.locale === "en" ? "Expand history drawer" : "展开调试历史"}">▶ ${state.locale === "en" ? "History" : "历史"}</button><strong>${state.locale === "en" ? "Macro / Micro Twin Core Cockpit" : "宏微双核联动视窗"}</strong><span class="field-hint">${state.locale === "en" ? "Macro topological view & micro role chat content" : "宏观拓扑结构与微观角色对话同屏联动"}</span></div><div class="studio-layout-switcher" role="radiogroup" aria-label="${state.locale === "en" ? "Layout preference" : "宏微双核布局"}"><button type="button" class="studio-layout-switcher-btn" data-preference="structure-focus" title="${state.locale === "en" ? "Focus on Structure (60:40)" : "突出结构 (60:40)"}"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="10" height="18" rx="2"/><rect x="15" y="3" width="6" height="18" rx="2"/></svg><span>${state.locale === "en" ? "Structure" : "突出结构"}</span></button><button type="button" class="studio-layout-switcher-btn" data-preference="balanced" title="${state.locale === "en" ? "Balanced Dual-Core (50:50)" : "双核并重 (50:50)"}"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="8" height="18" rx="2"/><rect x="13" y="3" width="8" height="18" rx="2"/></svg><span>${state.locale === "en" ? "Balanced" : "双核并重"}</span></button><button type="button" class="studio-layout-switcher-btn is-active" data-preference="content-focus" title="${state.locale === "en" ? "Focus on Content (40:60)" : "突出内容 (40:60)"}"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="6" height="18" rx="2"/><rect x="11" y="3" width="10" height="18" rx="2"/></svg><span>${state.locale === "en" ? "Content" : "突出内容"}</span></button></div></div><div class="studio-run-dual-core" data-layout-preference="content-focus"><section class="studio-run-macro-panel detail-graph-section project-panel"><div class="panel-head"><div><span class="section-kicker">${state.locale === "en" ? "Macro view" : "宏观拓扑"}</span><h2>${state.locale === "en" ? "Read-only execution view" : "只读运行视图"}</h2></div><div class="panel-head-actions"><span class="status-chip">${state.locale === "en" ? "Read-only" : "只读"}</span><button type="button" class="studio-panel-maximize-btn" data-panel-maximize="macro" title="${state.locale === "en" ? "Maximize Macro Graph" : "最大化宏观图谱"}" aria-label="${state.locale === "en" ? "Maximize Macro Graph" : "最大化宏观图谱"}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button></div></div><div id="studio-run-graph-stage" class="graph-stage studio-run-graph-stage" role="application" aria-label="${state.locale === "en" ? "Historical runtime graph" : "历史运行图谱"}"></div></section><section class="studio-run-micro-panel project-panel studio-debug-detail"><div class="panel-head"><div><span class="section-kicker">${state.locale === "en" ? "Micro view" : "微观内容"}</span><h2>${state.locale === "en" ? "Role execution trace" : "角色执行过程"}</h2></div><div class="panel-head-actions"><span class="count-badge">${auditTrail.length}</span><button type="button" class="studio-panel-maximize-btn" data-panel-maximize="micro" title="${state.locale === "en" ? "Maximize Micro Chat" : "最大化微观群聊"}" aria-label="${state.locale === "en" ? "Maximize Micro Chat" : "最大化微观群聊"}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button></div></div><div class="team-debug-transcript-wrap"><ol class="team-debug-transcript">${transcriptHtml}</ol></div></section></div><section class="project-grid"><article class="project-panel"><div class="panel-head"><div><span class="section-kicker">${state.locale === "en" ? "Input" : "输入"}</span><h2>${state.locale === "en" ? "Debug request" : "调试任务"}</h2></div></div><pre>${esc(simulation.input || "")}</pre></article><article class="project-panel"><div class="panel-head"><div><span class="section-kicker">${state.locale === "en" ? "Result" : "结果"}</span><h2>${state.locale === "en" ? "Final outputs" : "最终结果"}</h2></div></div><pre>${esc(evidenceText || studioSimulationErrorText(stateData.error || simulation.failureSummary || ""))}</pre></article></section><section class="project-panel"><div class="panel-head"><div><span class="section-kicker">${state.locale === "en" ? "Events" : "事件"}</span><h2>${state.locale === "en" ? "Simulation events" : "调试事件"}</h2></div><span class="count-badge">${(eventPayload.events || []).length}</span></div><ol class="studio-event-list">${(eventPayload.events || []).map((event) => `<li data-role-id="${esc(event.roleId || "")}" data-edge-id="${esc(event.edgeId || event.flowId || "")}"><time>${esc(studioSimulationEventTime(event))}</time><strong>${esc(event.type || "event")}${event.status ? ` · ${esc(studioSimulationStatus(event.status))}` : ""}</strong>${event.roleId ? `<span>${esc(roleLabel(event.roleId))}</span>` : ""}${event.failure ? `<span>${esc(studioSimulationErrorText(event.failure))}</span>` : ""}</li>`).join("")}</ol></section><p class="form-hint">${state.locale === "en" ? "Studio debug runs are isolated from Project Runs. Evidence is read-only." : "Studio 调试与项目运行隔离保存，证据为只读。"}</p><aside id="studio-audit-drilldown-drawer" class="studio-audit-drilldown-drawer" aria-label="${state.locale === "en" ? "Audit Drilldown" : "审计下钻明细"}" hidden><div class="studio-audit-drawer-head"><div><span class="section-kicker">${state.locale === "en" ? "Audit drilldown" : "深度审计下钻"}</span><h3 data-audit-drawer-title>${state.locale === "en" ? "Role Activation Audit" : "角色激活审计明细"}</h3></div><button type="button" class="close-button" data-audit-drawer-close aria-label="${state.locale === "en" ? "Close" : "关闭"}">×</button></div><div class="studio-audit-drawer-tabs" role="tablist"><button type="button" class="studio-audit-drawer-tab is-active" data-audit-tab="telemetry" role="tab" aria-selected="true"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg><span>${state.locale === "en" ? "Telemetry" : "调用明细"}</span></button><button type="button" class="studio-audit-drawer-tab" data-audit-tab="input" role="tab" aria-selected="false"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg><span>${state.locale === "en" ? "Input Context" : "输入上下文"}</span></button><button type="button" class="studio-audit-drawer-tab" data-audit-tab="output" role="tab" aria-selected="false"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>${state.locale === "en" ? "Output" : "执行交付"}</span></button><button type="button" class="studio-audit-drawer-tab" data-audit-tab="diagnostics" role="tab" aria-selected="false"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><span>${state.locale === "en" ? "Diagnostics" : "失败诊断"}</span></button><button type="button" class="studio-audit-drawer-tab" data-audit-tab="raw" role="tab" aria-selected="false"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg><span>${state.locale === "en" ? "Raw JSON" : "原始数据"}</span></button></div><div class="studio-audit-drawer-body" data-audit-drawer-body></div><div class="studio-audit-drawer-foot"><button type="button" class="secondary-button" data-audit-action="focus-node"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/></svg><span>${state.locale === "en" ? "Focus Node" : "定位图谱节点"}</span></button><button type="button" class="secondary-button" data-audit-action="copy-json"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg><span>${state.locale === "en" ? "Copy JSON" : "复制 JSON"}</span></button><button type="button" class="primary-button" data-audit-drawer-close>${state.locale === "en" ? "Close" : "关闭"}</button></div></aside>`;
    root.querySelector("[data-copy-debug-id]")?.addEventListener("click", () => copyStudioDebugId(debugRunId));
    const evidenceDrawer = root.querySelector("#studio-audit-drilldown-drawer");
    if (evidenceDrawer) {
      evidenceDrawer.setAttribute("aria-label", state.locale === "en" ? "Evidence information" : "证据信息");
      const drawerKicker = evidenceDrawer.querySelector(".section-kicker");
      const drawerTitle = evidenceDrawer.querySelector("[data-audit-drawer-title]");
      if (drawerKicker) drawerKicker.textContent = state.locale === "en" ? "Evidence information" : "证据信息";
      if (drawerTitle) drawerTitle.textContent = state.locale === "en" ? "Role execution evidence" : "角色执行证据";
    }
    root.querySelector(".studio-run-metrics > .field-hint")?.remove();
    root.querySelector(".studio-dual-core-bar")?.remove();
    const dualCore = root.querySelector(".studio-run-dual-core");
    const eventsPanel = [...root.querySelectorAll("section.project-panel")].find((panel) => panel.querySelector("h2")?.textContent === (state.locale === "en" ? "Simulation events" : "调试事件"));
    if (eventsPanel) {
      const eventsDetails = document.createElement("details");
      eventsDetails.className = `${eventsPanel.className} studio-events-panel`;
      const eventsSummary = document.createElement("summary");
      eventsSummary.className = "panel-head";
      const eventsHead = eventsPanel.querySelector(".panel-head");
      const eventsList = eventsPanel.querySelector(".studio-event-list");
      while (eventsHead?.firstChild) eventsSummary.append(eventsHead.firstChild);
      if (eventsList) {
        eventsList.innerHTML = studioRuntimeEventListMarkup(runtimeEventsFromPayload(eventPayload), roleLabel);
        eventsDetails.append(eventsSummary, eventsList);
      }
      eventsDetails.open = false;
      eventsPanel.replaceWith(eventsDetails);
    }
    root.querySelector(".studio-layout-switcher")?.remove();
    root.querySelector(".studio-run-dual-core")?.setAttribute("data-layout-preference", "balanced");
    root.querySelector("#studio-audit-drilldown-drawer")?.setAttribute("data-studio-runtime-audit-drawer", "");
    root.querySelectorAll(".team-debug-transcript > li[data-audit-index]").forEach((card) => {
      card._studioAuditItem = auditTrail[Number(card.dataset.auditIndex)];
    });
    root.querySelectorAll(".team-debug-transcript section:not([data-studio-message-section])").forEach((section) => {
      const label = section.querySelector("small")?.textContent || (state.locale === "en" ? "Details" : "详情");
      const pre = section.querySelector("pre");
      if (!pre) return;
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = label;
      details.append(summary, pre);
      section.replaceWith(details);
    });
    root.querySelectorAll("[data-studio-message-section]").forEach((section) => bindStudioMessageMore(section));
    const historyGraphStage = root.querySelector("#studio-run-graph-stage");
    let historyGraph;
    const focusHistoryEntry = ({ roleId = "", edgeId = "" } = {}) => {
      const entries = [...root.querySelectorAll(".team-debug-transcript > li, .studio-event-list > li")];
      const entry = entries.find((candidate) => (roleId && candidate.dataset.roleId === roleId)
        || (edgeId && candidate.dataset.edgeId === edgeId));
      if (!entry) return;
      entry.scrollIntoView({ block: "center", behavior: "smooth" });
      entry.focus({ preventScroll: true });
      entry.classList.add("is-runtime-focus-entry");
      window.setTimeout(() => entry.classList.remove("is-runtime-focus-entry"), 900);
    };
    if (historyGraphStage && designPayload.viewModel) {
      trackStudioGraphRoot(historyGraphStage);
      try {
        await ensureStudioGraphBundle();
        if (historyGraphStage.isConnected && (!pageRequest || isCurrentRequest(pageRequest))) {
          historyGraph = mountStudioGraph(historyGraphStage, {
            mode: "run-diagnosis",
            viewModel: designPayload.viewModel,
            readOnly: true,
            runtimeProgress: runtimeEventsFromPayload(eventPayload),
            showTopologyOrder: false,
            showTechnicalDetails: false,
            initialLayoutMode: "flow",
            defaultAutoLayout: true,
            defaultAutoLayoutRequestId: 1,
            labels: graphLabels[state.locale],
            onSelectRole: (roleId) => focusHistoryEntry({ roleId }),
            onSelectFlow: (flowKey) => focusHistoryEntry({ edgeId: flowKey }),
            onToggleFullscreen: async () => {
              if (document.fullscreenElement) await document.exitFullscreen();
              else await historyGraphStage.requestFullscreen();
            }
          });
        }
      } catch (error) {
        if (!isAbort(error)) historyGraphStage.textContent = error.message || (state.locale === "en" ? "Runtime graph unavailable." : "运行图谱不可用。");
      }
    }
    bindStudioRuntimeAuditDrawer(root, historyGraph, roleLabel, (roleId) => focusHistoryEntry({ roleId }));
    root.querySelectorAll(".team-debug-transcript > li[data-role-id]").forEach((entry) => {
      entry.addEventListener("click", (event) => {
        if (event.target.closest?.("[data-runtime-audit-open], [data-handoff-role]")) return;
        const roleId = entry.dataset.roleId || "";
        historyGraph?.update({ selectedRoleId: roleId, selectedFlowKey: "" });
        historyGraph?.focusRoleNode?.(roleId);
      });
      entry.addEventListener("keydown", (event) => {
        if (event.target !== entry || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        entry.click();
      });
    });
    const dualCoreContainer = root.querySelector(".studio-run-dual-core");
    observeStudioRuntimeLayout(dualCoreContainer);
    if (dualCoreContainer && !dualCoreContainer.querySelector("[data-runtime-split-handle]")) {
      dualCoreContainer.insertAdjacentHTML("beforeend", `<button type="button" class="studio-runtime-split-handle" data-runtime-split-handle aria-label="${state.locale === "en" ? "Resize graph and chat panels" : "调整图谱和群聊面板宽度"}" title="${state.locale === "en" ? "Resize graph and chat panels" : "调整图谱和群聊面板宽度"}"><span aria-hidden="true"></span></button>`);
      const splitHandle = dualCoreContainer.querySelector("[data-runtime-split-handle]");
      let splitDrag = null;
      let splitRaf = null;
      splitHandle?.addEventListener("pointerdown", (event) => {
        if (isCompactPanelViewport()) return;
        dualCoreContainer.classList.add("is-split-dragging");
        const bounds = dualCoreContainer.getBoundingClientRect();
        splitDrag = { pointerId: event.pointerId, left: bounds.left, width: bounds.width };
        splitHandle.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      splitHandle?.addEventListener("pointermove", (event) => {
        if (!splitDrag || event.pointerId !== splitDrag.pointerId) return;
        const ratio = Math.min(0.7, Math.max(0.3, (event.clientX - splitDrag.left) / splitDrag.width));
        dualCoreContainer.style.setProperty("--studio-runtime-split", `${Math.round(ratio * 100)}%`);
        if (!splitRaf) {
          splitRaf = window.requestAnimationFrame(() => {
            splitRaf = null;
            historyGraph?.fitViewport?.();
          });
        }
      });
      const finishSplitDrag = (event) => {
        if (splitDrag?.pointerId === event.pointerId) {
          splitDrag = null;
          dualCoreContainer.classList.remove("is-split-dragging");
          if (splitRaf) {
            window.cancelAnimationFrame(splitRaf);
            splitRaf = null;
          }
          historyGraph?.fitViewport?.();
        }
      };
      splitHandle?.addEventListener("pointerup", finishSplitDrag);
      splitHandle?.addEventListener("pointercancel", finishSplitDrag);
      splitHandle?.addEventListener("keydown", (event) => {
        const delta = event.shiftKey ? 0.08 : 0.04;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const current = Number.parseFloat(getComputedStyle(dualCoreContainer).getPropertyValue("--studio-runtime-split")) || 50;
        const next = Math.min(70, Math.max(30, current + (event.key === "ArrowRight" ? delta * 100 : -delta * 100)));
        dualCoreContainer.style.setProperty("--studio-runtime-split", `${next}%`);
        historyGraph?.fitViewport?.();
      });
    }
    const maximizeBtns = root.querySelectorAll(".studio-panel-maximize-btn");

    maximizeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!dualCoreContainer) return;
        const panel = btn.dataset.panelMaximize;
        const currentMode = dualCoreContainer.dataset.maximizeMode;
        if (currentMode === panel) {
          delete dualCoreContainer.dataset.maximizeMode;
          btn.classList.remove("is-maximized");
          btn.title = panel === "macro"
            ? (state.locale === "en" ? "Maximize Macro Graph" : "最大化宏观图谱")
            : (state.locale === "en" ? "Maximize Micro Chat" : "最大化微观群聊");
        } else {
          dualCoreContainer.dataset.maximizeMode = panel;
          maximizeBtns.forEach((b) => {
            const isTarget = b === btn;
            b.classList.toggle("is-maximized", isTarget);
            b.title = isTarget
              ? (state.locale === "en" ? "Restore Dual-Core Split" : "还原双核分栏")
              : (b.dataset.panelMaximize === "macro" ? "最大化宏观图谱" : "最大化微观群聊");
          });
        }
        window.setTimeout(() => {
          historyGraph?.update({});
          window.dispatchEvent(new Event("resize"));
        }, 60);
      });
    });

    const workspaceAvailable = Boolean(simulationsPayload.workspaceAvailable || simulation.workspaceAvailable);
    const workspaceLabel = state.locale === "en" ? "Open workspace" : "工作目录";
    const auditLabel = state.locale === "en" ? "Run evidence" : "运行证据";
    const workspaceUnavailableTitle = state.locale === "en" ? "No workspace is bound to this TeamVersion" : "此团队版本尚未绑定工作目录";
    const workspaceOpenPath = `/api/v2/teams/${encodeURIComponent(teamId)}/versions/${encodeURIComponent(teamVersionId)}/workspace/open-directory`;
    const heading = root.querySelector(".page-heading");
    const statusNode = heading?.querySelector(".status-chip");
    if (heading && statusNode) {
      const actions = document.createElement("div");
      actions.className = "page-heading-actions studio-run-page-actions";
      actions.append(statusNode);
      const openDrawerButton = document.createElement("button");
      openDrawerButton.type = "button";
      openDrawerButton.className = "primary-button studio-run-action studio-run-action-primary";
      openDrawerButton.setAttribute("aria-controls", "studio-simulation-evidence-drawer");
      openDrawerButton.setAttribute("aria-expanded", "false");
      openDrawerButton.title = state.locale === "en" ? "Preview run evidence" : "快速查看本次运行证据";
      openDrawerButton.textContent = state.locale === "en" ? "View Evidence" : "证据速览";
      actions.append(openDrawerButton);
      const evidenceLink = document.createElement("a");
      evidenceLink.className = "secondary-button studio-run-action studio-run-action-secondary";
      evidenceLink.title = state.locale === "en" ? "Open the complete read-only run evidence" : "打开完整的只读运行证据";
      evidenceLink.href = studioEvidenceBrowserUrl(teamVersionId, simulationId, simulation.teamId);
      evidenceLink.target = "_blank";
      evidenceLink.rel = "noreferrer";
      evidenceLink.textContent = auditLabel;
      actions.append(evidenceLink);
      const workspaceButton = document.createElement("button");
      workspaceButton.type = "button";
      workspaceButton.className = "text-button studio-run-action studio-run-action-tertiary";
      workspaceButton.dataset.openWorkspace = workspaceOpenPath;
      workspaceButton.disabled = !workspaceAvailable;
      workspaceButton.title = workspaceAvailable ? workspaceLabel : workspaceUnavailableTitle;
      workspaceButton.textContent = workspaceLabel;
      actions.append(workspaceButton);
      heading.append(actions);

      root.insertAdjacentHTML("beforeend", `<aside id="studio-simulation-evidence-drawer" class="studio-asset-drawer studio-evidence-drawer" aria-label="运行证据" hidden><div class="studio-asset-drawer-head"><strong>${state.locale === "en" ? "Run Evidence" : "本次运行证据"}</strong><button type="button" class="close-button" data-evidence-drawer-close aria-label="关闭">×</button></div><div class="studio-evidence-drawer-body"><div class="studio-evidence-drawer-list"><p class="project-loading">${state.locale === "en" ? "Loading evidence…" : "正在读取证据…"}</p></div><div class="studio-evidence-drawer-preview"><div class="panel-head"><strong data-drawer-evidence-title>${state.locale === "en" ? "Select an evidence file" : "选择证据文件查看内容"}</strong><a class="secondary-button" data-drawer-evidence-download href="#" hidden target="_blank">${state.locale === "en" ? "Download evidence" : "下载证据"}</a></div><pre data-drawer-evidence-content>${state.locale === "en" ? "Select an evidence file from the list to preview." : "从列表中选择证据文件以查看内容。"}</pre></div></div></aside>`);

      openDrawerButton.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        const drawer = root.querySelector("#studio-simulation-evidence-drawer");
        if (!drawer) return;
        drawer.hidden = !drawer.hidden;
        drawer.classList.toggle("is-open", !drawer.hidden);
        openDrawerButton.setAttribute("aria-expanded", String(!drawer.hidden));
        if (!drawer.hidden) {
          const listContainer = drawer.querySelector(".studio-evidence-drawer-list");
          const titleEl = drawer.querySelector("[data-drawer-evidence-title]");
          const contentEl = drawer.querySelector("[data-drawer-evidence-content]");
          const downloadLink = drawer.querySelector("[data-drawer-evidence-download]");
          listContainer.innerHTML = `<p class="project-loading">${state.locale === "en" ? "Loading evidence…" : "正在读取证据…"}</p>`;
          try {
            const apiBase = `/api/v2/teams/${encodeURIComponent(teamId)}/versions/${encodeURIComponent(teamVersionId)}/simulations/${encodeURIComponent(simulationId)}/evidence`;
            const resp = await pageFetch(apiBase);
            const payload = await resp.json();
            const entries = (Array.isArray(payload.entries) ? payload.entries : []).filter(isStudioEvidenceEntryVisible);
            if (!entries.length) {
              listContainer.innerHTML = `<p class="empty-note">${state.locale === "en" ? "No evidence files found." : "本次运行暂无可展示证据。"}</p>`;
              return;
            }
            let evidenceScope = "all";
            const selectEntry = async (entry, btn) => {
              listContainer.querySelectorAll(".studio-evidence-drawer-entry").forEach((b) => b.classList.toggle("selected", b === btn));
              titleEl.textContent = entry.path;
              const rawUrl = `${apiBase}/${entry.path.split("/").map(encodeURIComponent).join("/")}`;
              downloadLink.hidden = false;
              downloadLink.href = `${rawUrl}?download=1`;
              contentEl.textContent = state.locale === "en" ? "Reading file…" : "正在读取文件…";
              try {
                const fileResp = await pageFetch(rawUrl);
                if (!fileResp.ok) contentEl.textContent = "无法读取该文件。";
                else if (!studioEvidenceIsText(entry)) contentEl.textContent = `二进制证据文件 · ${entry.mediaType || "application/octet-stream"}\n请使用“下载证据”获取原文件。`;
                else contentEl.textContent = await fileResp.text();
              } catch (err) {
                contentEl.textContent = err.message || "无法读取该文件。";
              }
            };
            const renderEntries = async () => {
              const visibleEntries = evidenceScope === "all" ? entries : entries.filter((entry) => studioEvidenceVisibility(entry) === evidenceScope);
              const scopeLabel = (entry) => studioEvidenceVisibility(entry) === "shared"
                ? (state.locale === "en" ? "Shared" : "共享")
                : (state.locale === "en" ? "Private" : "私有");
              listContainer.innerHTML = `<div class="studio-evidence-drawer-scope" role="group" aria-label="${state.locale === "en" ? "File scope" : "文件范围"}"><button type="button" class="filter-toggle-btn${evidenceScope === "all" ? " active" : ""}" data-evidence-scope="all">${state.locale === "en" ? "All" : "全部"}</button><button type="button" class="filter-toggle-btn${evidenceScope === "private" ? " active" : ""}" data-evidence-scope="private">${state.locale === "en" ? "Private" : "私有文件"}</button><button type="button" class="filter-toggle-btn${evidenceScope === "shared" ? " active" : ""}" data-evidence-scope="shared">${state.locale === "en" ? "Shared" : "共享文件"}</button></div>${visibleEntries.length ? visibleEntries.map((entry, idx) => `<button type="button" class="studio-evidence-drawer-entry${idx === 0 ? " selected" : ""}" data-evidence-path="${esc(entry.path)}"><strong>${esc(entry.path)}</strong><span>${scopeLabel(entry)} · ${Number(entry.size || 0).toLocaleString()} bytes</span></button>`).join("") : `<p class="empty-note">${state.locale === "en" ? "No files in this scope." : "当前范围暂无文件。"}</p>`}`;
              listContainer.querySelectorAll("[data-evidence-scope]").forEach((button) => button.addEventListener("click", async () => {
                evidenceScope = button.dataset.evidenceScope || "all";
                await renderEntries();
              }));
              const btns = [...listContainer.querySelectorAll("[data-evidence-path]")];
              btns.forEach((btn) => btn.addEventListener("click", () => selectEntry(visibleEntries.find((entry) => entry.path === btn.dataset.evidencePath), btn)));
              if (visibleEntries[0]) await selectEntry(visibleEntries[0], btns[0]);
            };
            await renderEntries();
          } catch (err) {
            listContainer.innerHTML = `<p class="run-error">${esc(err.message || "无法读取证据")}</p>`;
          }
        }
      });
      root.querySelector("[data-evidence-drawer-close]")?.addEventListener("click", () => {
        const drawer = root.querySelector("#studio-simulation-evidence-drawer");
        if (drawer) {
          drawer.hidden = true;
          drawer.classList.remove("is-open");
          openDrawerButton.setAttribute("aria-expanded", "false");
        }
      });
    }
    const list = (simulationsPayload.simulations || []).map((item) => {
      const href = `/studio/teams/${encodeURIComponent(teamVersionId)}/run/${encodeURIComponent(item.simulationId)}`;
      const selected = item.simulationId === simulationId;
      const itemAuditHref = studioEvidenceBrowserUrl(teamVersionId, item.simulationId, item.teamId || teamId);
      return `<div class="material-row studio-simulation-row${selected ? " selected" : ""}"${selected ? ' aria-current="page"' : ""}><a class="studio-simulation-link" href="${href}" data-route="${href}"${selected ? ' aria-current="page"' : ""}><div><strong>${esc(item.input || "调试任务")}</strong><div class="task-record-meta"><span class="status-chip ${esc(item.status)}">${esc(studioSimulationStatus(item.status))}</span><span class="run-mode-chip">${esc(studioSimulationModeLabel(item.mode))}</span><span>${esc(item.createdAt || "")}</span></div></div></a><div class="studio-history-actions" aria-label="${state.locale === "en" ? "Simulation actions" : "运行操作"}"><a class="secondary-button studio-history-action" href="${itemAuditHref}" target="_blank" rel="noreferrer">${auditLabel}</a><button type="button" class="secondary-button studio-history-action" data-open-workspace="${workspaceOpenPath}"${workspaceAvailable ? "" : ` disabled title="${workspaceUnavailableTitle}"`}>${workspaceLabel}</button></div></div>`;
    }).join("");
    const detailBody = document.createElement("div");
    detailBody.className = "studio-run-evidence";
    while (root.children.length > 1) detailBody.append(root.children[1]);
    const split = document.createElement("div");
    split.className = "studio-run-split";
    if (wasHistoryCollapsed) split.classList.add("is-history-collapsed");
    split.innerHTML = `<aside id="studio-run-history" class="studio-run-history" data-layout-scroll><div class="studio-run-history-head"><h2>${state.locale === "en" ? "Debug history" : "调试历史"}</h2><button type="button" class="studio-history-collapse-btn" data-history-toggle="collapse" title="${state.locale === "en" ? "Collapse history drawer" : "收起调试历史"}" aria-label="${state.locale === "en" ? "Collapse history drawer" : "收起调试历史"}">◀</button></div>${list || `<p class="empty-note">暂无其他调试记录。</p>`}</aside>`;
    split.append(detailBody);
    const historyPanel = split.querySelector("#studio-run-history");
    const historyRows = [...historyPanel.querySelectorAll(".studio-simulation-row")];
    historyRows.forEach((row, index) => { row.dataset.debugId = simulationsPayload.simulations?.[index]?.simulationId || ""; });
    const searchLabel = document.createElement("label");
    searchLabel.className = "studio-debug-id-search";
    searchLabel.innerHTML = `<span>${state.locale === "en" ? "Search by Debug ID" : "按调试号查询"}</span><input type="search" data-debug-history-search autocomplete="off" placeholder="${state.locale === "en" ? "Enter all or part of a Debug ID" : "输入完整或部分调试号"}">`;
    const noMatch = document.createElement("p");
    noMatch.className = "empty-note";
    noMatch.dataset.debugHistoryEmpty = "";
    noMatch.hidden = true;
    noMatch.textContent = state.locale === "en" ? "No debug runs match this ID." : "没有匹配此调试号的记录。";
    historyPanel.insertBefore(searchLabel, historyRows[0] || null);
    historyPanel.insertBefore(noMatch, historyRows[0] || null);
    bindStudioDebugIdSearch(historyPanel, noMatch);
    root.append(split);
    split.querySelectorAll(".studio-history-actions").forEach((actions) => actions.remove());
    const historyNavToggle = $("#studio-history-nav-toggle");
    const syncHistoryToggle = () => {
      const collapsed = split.classList.contains("is-history-collapsed");
      split.querySelectorAll("[data-history-toggle]").forEach((button) => button.setAttribute("aria-expanded", String(!collapsed)));
      if (historyNavToggle) {
        historyNavToggle.hidden = false;
        historyNavToggle._studioHistorySplit = split;
        historyNavToggle.setAttribute("aria-expanded", String(!collapsed));
        historyNavToggle.setAttribute("title", collapsed
          ? (state.locale === "en" ? "Expand debug history" : "展开调试历史")
          : (state.locale === "en" ? "Collapse debug history" : "收起调试历史"));
        const glyph = historyNavToggle.querySelector(".studio-history-nav-glyph");
        if (glyph) glyph.textContent = collapsed ? "▶" : "◀";
        syncNavigationLabels();
      }
    };
    syncHistoryToggle();
    split.querySelectorAll("[data-history-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        split.classList.toggle("is-history-collapsed");
        syncHistoryToggle();
        window.setTimeout(() => {
          historyGraph?.fitViewport?.();
          window.dispatchEvent(new Event("resize"));
        }, 240);
      });
    });
    if (historyNavToggle) {
      historyNavToggle.onclick = () => {
        if (historyNavToggle._studioHistorySplit !== split) return;
        split.classList.toggle("is-history-collapsed");
        syncHistoryToggle();
        window.setTimeout(() => {
          historyGraph?.fitViewport?.();
          window.dispatchEvent(new Event("resize"));
        }, 240);
      };
    }
    bindStudioWorkspaceButtons(root);
    addStudioWorkspaceNav(root, teamVersionId, "run");
    if (isRefresh && root.dataset.template) {
      frameExistingPage(root, root.dataset.template);
    }
    const historyNode = root.querySelector(".studio-run-history");
    const evidenceNode = root.querySelector(".studio-run-evidence");
    if (historyNode) historyNode.scrollTop = historyScrollTop;
    if (evidenceNode) evidenceNode.scrollTop = evidenceScrollTop;
    if (simulation.status === "running" && (!pageRequest || isCurrentRequest(pageRequest))) {
      let cursor = Number(eventPayload.cursor || 0);
      const collectedEvents = runtimeEventsFromPayload(eventPayload);
      const poll = async () => {
        if (!root.isConnected || (pageRequest && !isCurrentRequest(pageRequest))) return;
        try {
          const [nextEventsResponse, latestResponse] = await Promise.all([
            pageFetch(`${base}/events?afterCursor=${cursor}`),
            pageFetch(base)
          ]);
          const nextEventsPayload = await nextEventsResponse.json();
          const latestPayload = await latestResponse.json();
          if (!nextEventsResponse.ok || !latestResponse.ok) throw new Error(nextEventsPayload.error || latestPayload.error || "Unable to refresh simulation progress.");
          const incoming = runtimeEventsFromPayload(nextEventsPayload);
          collectedEvents.push(...incoming);
          cursor = Number(nextEventsPayload.cursor || cursor);
          historyGraph?.setRuntimeProgress(collectedEvents);
          const latestSimulation = latestPayload.simulation || simulation;
          const status = latestSimulation.status || "running";
          const currentStatus = root.querySelector(".page-heading .status-chip");
          if (currentStatus) {
            currentStatus.className = `status-chip ${esc(status)}`;
            currentStatus.textContent = studioSimulationStatus(status);
          }
          if (nextEventsPayload.done || status !== "running") {
            await renderStudioSimulationDetail(teamId, teamVersionId, simulationId, pageRequest);
            return;
          }
          window.setTimeout(poll, 800);
        } catch (error) {
          if (!isAbort(error) && root.isConnected && (!pageRequest || isCurrentRequest(pageRequest))) window.setTimeout(poll, 1600);
        }
      };
      window.setTimeout(poll, 800);
    }
  } catch (error) {
    if (isAbort(error)) return;
    root.innerHTML = `<div class="run-error">${esc(studioSimulationErrorText(error.message))}</div>`;
  }
}

async function renderStudioReleaseGate(teamVersionId, pageRequest = state.activeRequest) {
  const root = $("#studio-view");
  const english = state.locale === "en";
  if (!root.querySelector(".page-heading")) root.innerHTML = `<div class="project-loading">${english ? "Checking TeamVersion configuration…" : "正在检查团队版本配置…"}</div>`;
  try {
    const [teamResponse, designResponse, baselineResponse, readinessResponse, accuracyResponse, batchResponse, comparisonResponse] = await Promise.all([
      pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}`),
      pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/design?locale=${encodeURIComponent(state.locale)}`),
      pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-baselines`),
      pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-readiness`),
      pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-review`),
      pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-baselines/batches/latest`),
      pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-baselines/comparison`)
    ]);
    const team = await teamResponse.json();
    const design = await designResponse.json();
    const baselinePayload = await baselineResponse.json();
    const readiness = await readinessResponse.json();
    const accuracyPayload = accuracyResponse.ok ? await accuracyResponse.json() : {};
    const batchPayload = batchResponse.ok ? await batchResponse.json() : {};
    const comparisonPayload = comparisonResponse.ok ? await comparisonResponse.json() : {};
    if (!teamResponse.ok) throw new Error(team.error || "TeamVersion not found.");
    if (!designResponse.ok) throw new Error(design.error || "Unable to read TeamVersion design.");
    if (!baselineResponse.ok) throw new Error(baselinePayload.error || "Unable to read training baselines.");
    if (!readinessResponse.ok) throw new Error(readiness.error || "Unable to verify training readiness.");
    if (!accuracyResponse.ok) throw new Error(accuracyPayload.error || "Unable to read TeamVersion accuracy review.");
    const baselines = baselinePayload.scenarios || [];
    const latestBatch = batchPayload.batch || batchPayload.latestBatch || batchPayload;
    const comparisonTargetSource = comparisonPayload.availableTargets || [];
    const comparisonTargets = Array.isArray(comparisonTargetSource)
      ? comparisonTargetSource
      : Object.entries(comparisonTargetSource).filter(([, value]) => value).map(([target, value]) => ({ ...value, target }));
    const comparisonTargetKey = (target) => typeof target === "string" ? target : target?.target || target?.id || target?.key || "";
    const selectedComparisonKey = comparisonTargetKey(comparisonPayload.selectedTarget) || comparisonTargetKey(comparisonTargets[0]);
    const simulationsResponse = await pageFetch(`/api/v2/teams/${encodeURIComponent(team.teamId)}/versions/${encodeURIComponent(team.teamVersionId || teamVersionId)}/simulations`);
    const simulationPayload = await simulationsResponse.json();
    if (!simulationsResponse.ok) throw new Error(simulationPayload.error || "Unable to verify Sandbox evidence.");
    const simulations = simulationPayload.simulations || [];
    const validationResponse = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/design/validate`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ authoring: design.authoring })
    });
    const validation = await validationResponse.json();
    if (!validationResponse.ok) throw new Error(validation.error || "Unable to validate TeamVersion.");
    if (pageRequest && !isCurrentRequest(pageRequest)) return;
    const passed = validation.ok !== false;
    const trained = team.teamVersionStatus === "trained";
    const baselineEvidenceReady = readiness.baselineReady === true;
    const accuracyReady = readiness.accuracyReady === true;
    const roleContractReady = readiness.roleContractReady === true;
    const accuracyReview = readiness.accuracyReview || accuracyPayload.review || null;
    const passedBaselineEvidence = readiness.passedScenarioEvidence && typeof readiness.passedScenarioEvidence === "object"
      ? readiness.passedScenarioEvidence
      : {};
    const adjustmentParams = new URLSearchParams(location.search);
    const collaborationProjectId = adjustmentParams.get("collaborationProjectId");
    const back = `/studio/teams/${encodeURIComponent(teamVersionId)}/design${location.search}`;
    const diagnostics = (validation.diagnostics || []).map((item) => `<li>${esc(item.message || item.code || item)}</li>`).join("");
    const releaseBlocker = !passed
      ? (english ? "Fix the static configuration issues above before training this version." : "请先修复上方的结构校验问题，再练成团队版本。")
      : !roleContractReady
        ? (english ? `Complete machine Role Contracts before training${readiness.roleContractIssues?.length ? `: ${readiness.roleContractIssues.join(", ")}` : "."}` : `请先补齐机器可校验的角色契约${readiness.roleContractIssues?.length ? `：${readiness.roleContractIssues.join("、")}` : "。"}`)
      : !baselineEvidenceReady
        ? (english ? "Run every required Sandbox baseline for this exact TeamVersion before training it." : "请先为当前团队版本运行全部必跑 Sandbox 基线场景，再练成版本。")
        : !accuracyReady
          ? (english ? "Review this TeamVersion against a representative task and confirm every accuracy criterion before training it." : "请先用代表性任务审核团队版本，并确认全部准确性标准，再练成版本。")
        : "";
    const reviewTeamId = team.teamId || team.teamRootId || teamVersionId;
    const reviewDigest = readiness.teamCoreDigest || accuracyPayload.teamCoreDigest || "";
    const baselineEvidenceFields = Object.entries(passedBaselineEvidence).map(([scenarioId, simulationId]) => {
      const runHref = `/studio/teams/${encodeURIComponent(teamVersionId)}/run/${encodeURIComponent(simulationId)}`;
      const evidenceHref = studioEvidenceBrowserUrl(teamVersionId, simulationId, reviewTeamId);
      return `<label class="field checkbox"><input type="checkbox" data-baseline-scenario="${esc(scenarioId)}" value="${esc(simulationId)}" ${accuracyReview?.baselineEvidence?.[scenarioId] === simulationId ? "checked" : ""} required><span>${english ? `Reviewed Sandbox run ${simulationId} for ${scenarioId}` : `已审核 Sandbox 运行 ${simulationId}（${scenarioId}）`}</span><span class="accuracy-review-links"><a class="text-button" href="${esc(runHref)}" data-route="${esc(runHref)}">${english ? "Inspect run" : "查看运行"}</a><a class="text-button" href="${esc(evidenceHref)}" target="_blank" rel="noreferrer">${english ? "Open evidence" : "打开证据"}</a></span></label>`;
    }).join("");
    const accuracyForm = !trained && !accuracyReady ? `<section class="project-panel team-accuracy-review-panel"><div class="panel-head"><div><span class="section-kicker">${english ? "Team accuracy review" : "团队准确性审核"}</span><h2>${english ? "Review the team before training" : "练成前审核团队是否准确"}</h2></div></div><p class="panel-intro">${english ? "Use a representative task. Inspect each Sandbox run, then confirm responsibilities, authority, inputs, handoffs, available tools, completion conditions, and collaboration outputs." : "使用代表性任务。先查看每次 Sandbox 运行的实际输出，再核对职责、权限、输入、交接、可用工具、完成条件和协作产物。"}</p><div class="accuracy-review-evidence"><strong>${english ? "Sandbox evidence used for this review" : "本次审核使用的 Sandbox 证据"}</strong>${reviewDigest ? `<p class="form-hint accuracy-review-digest">${english ? "Current TeamVersion digest" : "当前团队版本摘要"}：<code>${esc(reviewDigest)}</code></p>` : ""}${baselineEvidenceFields || `<p class="form-status">${english ? "Run every required Sandbox baseline before saving this review." : "请先运行全部必跑 Sandbox 基线，再保存审核。"}</p>`}</div><form id="studio-accuracy-review-form" class="compact-form"><label>${english ? "Reviewer" : "审核人"}<input name="reviewer" maxlength="200" required value="${esc(accuracyReview?.reviewer || "")}"></label><label>${english ? "Representative task" : "代表性任务"}<textarea name="representativeTask" maxlength="4000" rows="4" required>${esc(accuracyReview?.representativeTask || "")}</textarea></label><div class="accuracy-review-checklist">${[["responsibilities", english ? "Responsibilities match the target workflow" : "职责符合目标流程"],["authority", english ? "Authority and review boundaries are correct" : "权限和审核边界正确"],["inputs", english ? "Required inputs reach each Role" : "每个角色都能收到所需输入"],["handoffs", english ? "Handoffs preserve the required business context" : "交接保留所需业务上下文"],["tools", english ? "Tools and Workspace access are sufficient" : "工具和 Workspace 能力足够"],["completion", english ? "Completion conditions are observable" : "完成条件可观察"],["outputs", english ? "Collaboration outputs meet acceptance criteria" : "协作产物符合验收标准"]].map(([key, label]) => `<label class="field checkbox"><input type="checkbox" name="${key}" ${accuracyReview?.criteria?.[key] === true ? "checked" : ""}><span>${label}</span></label>`).join("")}</div><label>${english ? "Observed output and corrections" : "观察到的结果与修正项"}<textarea name="notes" maxlength="8000" rows="4" required placeholder="${english ? "Record the observed collaboration output and any correction needed before training." : "记录实际观察到的协作产物，以及练成前需要修正的地方。"}">${esc(accuracyReview?.notes || "")}</textarea></label><button class="secondary-button" type="submit" ${baselineEvidenceFields ? "" : "disabled"}>${english ? "Save accuracy review" : "保存准确性审核"}</button><p class="form-status" data-accuracy-review-status role="status" aria-live="polite"></p></form></section>` : "";
    root.innerHTML = `<section class="page-heading"><div><a class="detail-back" href="/studio" data-route="/studio">← ${english ? "Team repository" : "团队仓库"}</a><div class="eyebrow">OGS Studio · ${esc(team.teamId || team.teamRootId || team.projectId)}</div><h1>${esc(team.name || team.teamName)} <span class="version-badge">v${team.teamVersionNumber || 1}</span></h1><p>${english ? "Training freezes this TeamVersion for Project mounting after structural validation, machine Role Contracts, accuracy review, and required Sandbox baselines pass." : "练成会冻结此 TeamVersion 供项目挂载；前提是结构校验、机器角色契约、团队准确性审核和必跑 Sandbox 基线全部通过。"}</p></div><span class="status-chip ${trained ? "trained" : passed ? "completed" : "warning"}">${trained ? (english ? "Trained" : "已练成") : passed ? (english ? "Validation passed" : "静态校验通过") : (english ? "Needs changes" : "需要修改")}</span></section><section class="project-panel"><div class="panel-head"><div><span class="section-kicker">${english ? "Static configuration check" : "静态配置检查"}</span><h2>${english ? "TeamVersion readiness check" : "团队版本练成检查"} · ${passed ? (english ? "TeamVersion is structurally valid" : "团队版本结构有效") : (english ? "Resolve the reported issues" : "请先处理以下问题")}</h2></div></div><p class="panel-intro">${english ? "This check covers the saved graph and role bindings. It does not verify external network access or credentials; execution checks those at runtime. A trained TeamVersion is ready to mount; Project Runs record collaboration outcomes." : "此检查覆盖已保存的图结构和角色绑定，不验证外部网络或凭据是否连通；实际运行时会再次检查。练成的团队版本可以挂载到项目，项目运行记录团队协作过程与产物。"}</p>${diagnostics ? `<ul class="studio-event-list">${diagnostics}</ul>` : `<p class="form-status" role="status">${english ? "No static configuration issues were reported." : "未发现静态配置问题。"}</p>`}${releaseBlocker ? `<p class="form-status" role="status">${releaseBlocker}</p>` : ""}<p class="form-status" id="studio-release-status" role="status" aria-live="polite"></p><div class="form-actions">${trained ? `<span class="form-hint">${english ? "This TeamVersion is trained and remains immutable." : "此团队版本已练成且不可变。"}</span>` : `<button class="primary-button" id="studio-release-button" type="button" ${passed && roleContractReady && baselineEvidenceReady && accuracyReady ? "" : "disabled"}>${english ? "Train TeamVersion" : "练成团队版本"}</button>`}</div></section>${accuracyForm}`;
    const releaseButtonState = $("#studio-release-button");
    if (releaseButtonState && !trained && (!passed || !roleContractReady || !baselineEvidenceReady || !accuracyReady)) releaseButtonState.disabled = true;
    root.querySelector("#studio-accuracy-review-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const status = form.querySelector("[data-accuracy-review-status]");
      const data = new FormData(form);
      const criteria = Object.fromEntries(["responsibilities", "authority", "inputs", "handoffs", "tools", "completion", "outputs"].map((key) => [key, data.get(key) === "on"]));
      const baselineEvidence = Object.fromEntries([...form.querySelectorAll("[data-baseline-scenario]:checked")].map((input) => [input.dataset.baselineScenario, input.value]));
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      if (status) status.textContent = english ? "Saving review…" : "正在保存审核…";
      try {
        const response = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-review`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ reviewer: data.get("reviewer"), representativeTask: data.get("representativeTask"), criteria, baselineEvidence, notes: data.get("notes") }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || (english ? "Unable to save review." : "无法保存审核记录。"));
        await renderStudioReleaseGate(teamVersionId, pageRequest);
      } catch (error) {
        if (!isAbort(error)) {
          if (status) status.textContent = error.message || (english ? "Unable to save review." : "无法保存审核记录。");
          submit.disabled = false;
        }
      }
    });
    const t = (en, zh) => english ? en : zh;
    const requiredBaselines = baselines.filter((scenario) => scenario.requiredForTraining !== false);
    const passedBaselineIds = new Set(readiness.passedScenarioIds || []);
    const hasEvidence = (scenario) => passedBaselineIds.has(scenario.scenarioId);
    const batchItems = latestBatch?.items || latestBatch?.scenarios || [];
    const failedBatchCount = batchItems.filter((item) => ["failed", "interrupted"].includes(item.status)).length;
    const missingBaselineCount = requiredBaselines.filter((scenario) => !hasEvidence(scenario)).length;
    const batchIsRunning = latestBatch?.status === "running";
    const batchProgress = Number.isFinite(latestBatch?.completedCount) ? latestBatch.completedCount : batchItems.filter((item) => ["completed", "failed", "interrupted", "cancelled", "skipped"].includes(item.status)).length;
    const batchTotal = Number.isFinite(latestBatch?.totalCount) ? latestBatch.totalCount : batchItems.length;
    const batchStatusText = (batch, progress = batchProgress, total = batchTotal) => {
      if (!batch || !batch.status) return t("No batch has been run.", "尚未运行基线批次。");
      if (batch.status === "invalidated") return t("Batch invalidated: TeamVersion or baseline scenarios changed during execution. Run the pending scenarios again.", "批次已失效：团队配置或基线场景在执行期间发生变更，请重新运行待验证场景。");
      if (batch.status === "running") return `${t("Running batch", "正在运行批次")} · ${progress}/${total}${batch.currentScenarioName ? ` · ${esc(batch.currentScenarioName)}` : ""}`;
      return `${t("Latest batch", "最近批次")}: ${esc(batch.status)}${batch.failureCode ? ` · ${esc(batch.failureCode)}` : ""}`;
    };
    const targetOption = (target) => {
      const key = comparisonTargetKey(target);
      const label = target?.label || (target?.target === "parent_version" ? t(`Parent version v${target.version || ""}`, `父版本 v${target.version || ""}`) : target?.target === "latest_trained" ? t(`Latest trained v${target.version || ""}`, `最近练成版本 v${target.version || ""}`) : target?.name || key);
      return `<option value="${esc(key)}" ${key === selectedComparisonKey ? "selected" : ""}>${esc(label)}</option>`;
    };
    const comparisonRows = (payload) => (payload.scenarios || payload.comparisons || []).map((item) => `<li data-comparison-scenario="${esc(item.scenarioId || "")}"><strong>${esc(item.name || item.scenarioId || "")}</strong><span>${item.revisionChanged ? t("Scenario revised", "场景已修订") : item.regression ? t("Regression", "出现退化") : t("No regression", "未发现退化")}</span><small>${t("Current", "当前版本")}: ${item.current?.passed ? t("passed", "已通过") : t("not passed", "未通过")} · ${t("Reference", "对比版本")}: ${item.target?.passed ? t("passed", "已通过") : t("not passed", "未通过")}${item.revisionChanged ? ` · r${item.target?.revision ?? "—"} → r${item.current?.revision ?? "—"}` : ""}</small></li>`).join("") || `<li class="empty-note">${t("No comparison evidence is available for this target.", "此对比基准暂无可用证据。")}</li>`;
    const comparisonOptions = comparisonTargets.length ? comparisonTargets.map(targetOption).join("") : `<option value="">${t("No historical version available", "暂无可对比的历史版本")}</option>`;
    const batchPanel = `<section class="project-panel studio-baseline-batch" data-studio-batch-panel><div class="panel-head"><div><span class="section-kicker">${t("Training baseline batch", "练成基线批次")}</span><h2>${t("Run required scenarios", "运行必跑场景")}</h2></div></div><div class="studio-batch-actions"><button class="secondary-button" type="button" data-run-batch="missing_only" ${!missingBaselineCount || batchIsRunning || trained ? "disabled" : ""}>${t("Run pending required", "运行待验证必跑场景")} (${missingBaselineCount})</button><button class="secondary-button" type="button" data-run-batch="all_required" ${!requiredBaselines.length || batchIsRunning || trained ? "disabled" : ""}>${t("Rerun all required", "重跑全部必跑")} (${requiredBaselines.length})</button>${failedBatchCount ? `<button class="secondary-button" type="button" data-run-batch="retry_failed" ${batchIsRunning || trained ? "disabled" : ""}>${t("Retry failed only", "仅重试失败项")} (${failedBatchCount})</button>` : ""}</div><div class="studio-batch-status" data-batch-status role="status" aria-live="polite">${batchStatusText(latestBatch)}</div><progress data-batch-progress max="${batchTotal || 1}" value="${Math.min(batchProgress, batchTotal || 1)}" ${batchIsRunning ? "" : "hidden"}></progress><div data-batch-cancel-slot>${batchIsRunning ? `<button class="danger-button" type="button" data-cancel-batch="${esc(latestBatch.batchId || "")}">${t("Cancel batch", "取消批次")}</button>` : ""}</div></section><section class="project-panel studio-baseline-comparison"><div class="panel-head"><div><span class="section-kicker">${t("Historical reference", "历史版本对比参考")}</span><h2>${t("Diagnosis only; does not affect training readiness", "仅供诊断，不影响当前团队练成就绪度")}</h2></div><label class="studio-comparison-select"><span>${t("Compare with", "对比基准")}</span><select data-comparison-target ${comparisonTargets.length < 2 ? "disabled" : ""}>${comparisonOptions}</select></label></div><ul class="studio-comparison-list" data-comparison-list>${comparisonRows(comparisonPayload)}</ul></section>`;
    root.insertAdjacentHTML("beforeend", batchPanel);
    root.insertAdjacentHTML("beforeend", `<section class="project-panel"><div class="panel-head"><div><span class="section-kicker">${t("Training baselines", "练成基线")}</span><h2>${t("Required scenarios", "必跑场景")}</h2></div></div><p class="panel-intro">${t("Each required scenario needs passing Sandbox evidence for this TeamVersion. Editing a scenario creates a new revision and invalidates its previous evidence.", "每条必跑场景都需要当前 TeamVersion 的 Sandbox 证据通过。修改场景会生成新版本，并使旧证据失效。")}</p><div class="material-list">${baselines.map((scenario) => { const evidence = hasEvidence(scenario); return `<div class="material-row" data-baseline-row="${esc(scenario.scenarioId)}"><div><strong>${esc(scenario.name)} · r${scenario.revision}</strong><div class="task-record-meta"><span>${esc(scenario.scenarioId)}</span><span>${scenario.requiredForTraining !== false ? t("Required", "必跑") : t("Optional", "可选")}</span><span>${t("Required roles", "必跑角色")}: ${scenario.expectedRoleIds.length}</span><span data-baseline-evidence>${evidence ? t("Sandbox passed", "Sandbox 已通过") : t("Pending run", "待运行")}</span><span data-batch-item-status></span></div></div><button class="secondary-button" type="button" data-run-baseline="${esc(scenario.scenarioId)}" ${trained ? "disabled" : ""}>${t("Run baseline", "运行基线")}</button></div>`; }).join("") || `<p class="empty-note">${t("No training baselines configured.", "尚未配置练成基线。")}</p>`}</div>${trained ? "" : `<form id="studio-baseline-form" class="compact-form"><label>${t("Scenario ID", "场景 ID")}<input name="scenarioId" pattern="[a-z0-9][a-z0-9\\-]{0,63}" required></label><label>${t("Scenario name", "场景名称")}<input name="name" maxlength="120" required></label><label>${t("Fixed task input", "固定任务输入")}<textarea name="prompt" maxlength="4000" required></textarea></label><label>${t("Required role IDs (comma-separated)", "必跑角色 ID（逗号分隔）")}<input name="roles" required placeholder="analyst, reviewer"></label><label class="field checkbox"><input name="requiredForTraining" type="checkbox" checked><span>${t("Require this scenario for training", "作为练成必跑场景")}</span></label><label>${t("Output JSON Schema", "输出 JSON Schema")}<textarea name="schema" rows="5" required>{"type":"object"}</textarea></label><label>${t("Materials snapshot JSON", "材料快照 JSON")}<textarea name="materials" rows="4">[]</textarea></label><button class="secondary-button" type="submit">${t("Save baseline", "保存基线场景")}</button></form>`}</section>`);
    const updateBatchUi = (batch) => {
      const panel = root.querySelector("[data-studio-batch-panel]");
      if (!panel || !batch) return;
      const items = batch.items || batch.scenarios || [];
      const total = Number.isFinite(batch.totalCount) ? batch.totalCount : items.length;
      const progress = Number.isFinite(batch.completedCount) ? batch.completedCount : items.filter((item) => ["completed", "failed", "interrupted", "cancelled", "skipped"].includes(item.status)).length;
      const running = batch.status === "running";
      panel.querySelector("[data-batch-status]").textContent = batchStatusText(batch, progress, total);
      const progressElement = panel.querySelector("[data-batch-progress]");
      progressElement.max = total || 1;
      progressElement.value = Math.min(progress, total || 1);
      progressElement.hidden = !running;
      panel.querySelectorAll("[data-run-batch]").forEach((button) => { button.disabled = running || trained || (button.dataset.runBatch === "missing_only" && !missingBaselineCount) || (button.dataset.runBatch === "all_required" && !requiredBaselines.length); });
      panel.querySelector("[data-batch-cancel-slot]").innerHTML = running ? `<button class="danger-button" type="button" data-cancel-batch="${esc(batch.batchId || "")}">${t("Cancel batch", "取消批次")}</button>` : "";
      for (const item of items) {
        const row = root.querySelector(`[data-baseline-row="${CSS.escape(item.scenarioId || "")}"]`);
        const status = row?.querySelector("[data-batch-item-status]");
        if (status) status.textContent = item.status ? `${t("Batch", "批次")}: ${item.status}` : "";
      }
      if (running) panel.querySelector("[data-cancel-batch]")?.addEventListener("click", cancelBatch);
    };
    const batchPath = `/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-baselines/batches`;
    const pollBatch = async () => {
      if (pageRequest && !isCurrentRequest(pageRequest)) return;
      try {
        const response = await pageFetch(`${batchPath}/latest`);
        if (!response.ok) return;
        const payload = await response.json();
        const batch = payload.batch || payload.latestBatch || payload;
        updateBatchUi(batch);
        if (batch?.status === "running") window.setTimeout(pollBatch, 800);
        else if (latestBatch?.status === "running" || batch?.status) void renderStudioReleaseGate(teamVersionId, pageRequest);
      } catch (error) { if (!isAbort(error)) window.setTimeout(pollBatch, 1600); }
    };
    const cancelBatch = async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const response = await pageFetch(`${batchPath}/${encodeURIComponent(button.dataset.cancelBatch)}/cancel`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || t("Unable to cancel the batch.", "无法取消批次。"));
        updateBatchUi(payload.batch || payload);
      } catch (error) {
        if (!isAbort(error)) {
          panelStatusError(error.message);
          button.disabled = false;
        }
      }
    };
    const panelStatusError = (message) => {
      const status = root.querySelector("[data-batch-status]");
      if (status) status.textContent = message;
    };
    root.querySelectorAll("[data-run-batch]").forEach((button) => button.addEventListener("click", async () => {
      button.disabled = true;
      panelStatusError(t("Starting batch…", "正在启动批次…"));
      try {
        const response = await pageFetch(batchPath, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: button.dataset.runBatch, locale: state.locale }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || t("Unable to start the batch.", "无法启动基线批次。"));
        const batch = payload.batch || payload;
        updateBatchUi(batch);
        if (batch.status === "running") window.setTimeout(pollBatch, 800);
        else void renderStudioReleaseGate(teamVersionId, pageRequest);
      } catch (error) {
        if (!isAbort(error)) {
          panelStatusError(error.message);
          button.disabled = false;
        }
      }
    }));
    root.querySelector("[data-cancel-batch]")?.addEventListener("click", cancelBatch);
    if (batchIsRunning) window.setTimeout(pollBatch, 800);
    root.querySelector("[data-comparison-target]")?.addEventListener("change", async (event) => {
      const select = event.currentTarget;
      select.disabled = true;
      try {
      const response = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-baselines/comparison?target=${encodeURIComponent(select.value)}`);
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || t("Unable to load comparison.", "无法读取版本对比。"));
        root.querySelector("[data-comparison-list]").innerHTML = comparisonRows(payload);
      } catch (error) {
        if (!isAbort(error)) root.querySelector("[data-comparison-list]").innerHTML = `<li role="alert">${esc(error.message)}</li>`;
      } finally { if (select.isConnected) select.disabled = comparisonTargets.length < 2; }
    });
    root.querySelectorAll("[data-run-baseline]").forEach((button) => button.addEventListener("click", async () => {
      button.disabled = true;
      const scenario = baselines.find((item) => item.scenarioId === button.dataset.runBaseline);
      try {
        $("#studio-release-status").textContent = t("Running Sandbox baseline…", "正在运行 Sandbox 基线…");
        const response = await pageFetch(`/api/v2/teams/${encodeURIComponent(team.teamId)}/versions/${encodeURIComponent(team.teamVersionId || teamVersionId)}/simulations`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: scenario.prompt, baselineScenarioId: scenario.scenarioId }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Baseline Sandbox failed.");
        await renderStudioReleaseGate(teamVersionId, pageRequest);
      } catch (error) { if (!isAbort(error)) { $("#studio-release-status").textContent = studioSimulationErrorText(error.message); button.disabled = false; } }
    }));
    root.querySelector("#studio-baseline-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const formElement = event.currentTarget;
      const submit = formElement.querySelector('button[type="submit"]');
      const originalLabel = submit.textContent;
      const form = new FormData(formElement);
      submit.disabled = true;
      submit.textContent = t("Saving…", "正在保存…");
      try {
        const next = { scenarioId: String(form.get("scenarioId")), name: String(form.get("name")), prompt: String(form.get("prompt")), expectedRoleIds: String(form.get("roles")).split(",").map((item) => item.trim()).filter(Boolean), requiredForTraining: form.get("requiredForTraining") === "on", outputSchema: JSON.parse(String(form.get("schema") || "{}")), materials: JSON.parse(String(form.get("materials") || "[]")) };
      const response = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/training-baselines`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ scenarios: [...baselines.filter((item) => item.scenarioId !== next.scenarioId), next] }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Unable to save baseline.");
        await renderStudioReleaseGate(teamVersionId, pageRequest);
      } catch (error) { if (!isAbort(error)) $("#studio-release-status").textContent = error.message || t("Invalid baseline JSON.", "基线场景 JSON 格式无效。"); }
      finally { if (submit?.isConnected) { submit.disabled = false; submit.textContent = originalLabel; } }
    });
    addStudioWorkspaceNav(root, teamVersionId, "train");
    const releaseButton = $("#studio-release-button");
    releaseButton?.addEventListener("click", async () => {
      releaseButton.disabled = true;
      $("#studio-release-status").textContent = english ? "Training TeamVersion…" : "正在练成团队版本…";
      try {
        const response = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/train`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to train TeamVersion.");
        if (collaborationProjectId) {
          const designUrl = `/studio/teams/${encodeURIComponent(teamVersionId)}/design?collaborationProjectId=${encodeURIComponent(collaborationProjectId)}&adjust=1&mount=1`;
          navigate(designUrl);
          return;
        }
        await renderStudioReleaseGate(teamVersionId, pageRequest);
      } catch (error) {
        if (isAbort(error)) return;
        $("#studio-release-status").textContent = error.message || "Unable to train TeamVersion.";
        releaseButton.disabled = false;
      }
    });
  } catch (error) {
    if (isAbort(error)) return;
    root.innerHTML = `<div class="run-error">${esc(error.message || "Unable to validate TeamVersion.")}</div>`;
  }
}

function studioRoleDisplayName(authoring, roleId, locale) {
  if (roleId === "__system_start__") return locale === "en" ? "Start" : "开始";
  if (roleId === "__system_end__") return locale === "en" ? "End" : "结束";
  const title = String(authoring.roles?.[roleId]?.title || "").trim();
  return title || roleId;
}

function renderRoleAvatarWithBadge(roleId, authoring = {}, explicitBackend = "", options = {}) {
  const role = authoring?.roles?.[roleId] || {};
  const color = roleColorForId(roleId || "system");
  const name = studioRoleDisplayName(authoring, roleId, state.locale) || role?.name || roleId || "Role";
  const monogram = name.trim().slice(0, 1).toUpperCase();
  const backend = explicitBackend || role.backend || "";
  const size = options.size || 32;
  const badgeSize = Math.max(11, Math.round(size * 0.45));
  const badgeMarkup = backend
    ? `<span class="role-avatar-badge" title="${esc(backend)}">${renderBackendIcon(backend, { size: badgeSize })}</span>`
    : "";
  const focusAttrs = options.focusable ? ` data-focus-role="${esc(roleId)}" role="button" tabindex="0" aria-label="${esc(state.locale === "en" ? `Focus ${name} in graph` : `在图谱中定位${name}`)}"` : "";
  return `<div class="team-debug-avatar-wrap"${focusAttrs} style="--role-accent:${esc(color.accent)};--role-fill:${esc(color.fill)}"><span class="team-debug-avatar" aria-label="${esc(name)}">${esc(monogram)}</span>${badgeMarkup}</div>`;
}

function studioRoleTopology(authoring = {}, roleId = "") {
  const startId = "__system_start__";
  const endId = "__system_end__";
  const flows = Object.values(authoring.flows || {}).filter((flow) =>
    flow && !flow.runtimeOnlyErrorFlow && !flow.displayOnly && flow.eventType !== "START"
  );
  const incoming = [...new Set(flows
    .filter((flow) => flow.toRoleId === roleId && flow.fromRoleId !== startId && flow.fromRoleId !== endId)
    .map((flow) => flow.fromRoleId).filter(Boolean))];
  const outgoing = [...new Set(flows
    .filter((flow) => flow.fromRoleId === roleId && flow.toRoleId !== startId && flow.toRoleId !== endId)
    .map((flow) => flow.toRoleId).filter(Boolean))];
  const adjacency = new Map();
  for (const flow of flows) {
    if (!flow.fromRoleId || !flow.toRoleId || flow.fromRoleId.startsWith("__system_") || flow.toRoleId.startsWith("__system_")) continue;
    const list = adjacency.get(flow.fromRoleId) || [];
    list.push(flow.toRoleId);
    adjacency.set(flow.fromRoleId, list);
  }
  const visit = (current, seen = new Set()) => {
    if (current === roleId && seen.size > 0) return true;
    if (seen.has(current)) return false;
    seen.add(current);
    return (adjacency.get(current) || []).some((next) => visit(next, new Set(seen)));
  };
  return { incoming, outgoing, hasJoin: incoming.length > 1, hasRoute: outgoing.length > 1, hasCycle: visit(roleId) };
}

function studioDecisionCriteriaFromContract(roleContract) {
  const criteria = roleContract?.outputs?.decisionCriteria;
  if (!Array.isArray(criteria)) return [];
  return criteria.filter((criterion) => criterion && typeof criterion === "object" && !Array.isArray(criterion)).map((criterion) => ({
    id: String(criterion.id || ""),
    description: String(criterion.description || ""),
    severity: ["required", "advisory", "critical"].includes(criterion.severity) ? criterion.severity : "required",
    failureAction: criterion.failureAction === "reject" ? "reject" : "rework",
    evidenceHint: criterion.evidenceHint ? String(criterion.evidenceHint) : ""
  }));
}

function studioDecisionCriteriaMarkup(criteria, english) {
  const label = (en, zh) => english ? en : zh;
  const rows = criteria.map((criterion, index) => {
    const generatedId = criterion.id || `criterion_${index + 1}`;
    return `<div class="studio-decision-criteria-row" data-studio-decision-row data-studio-decision-index="${index}" data-studio-decision-id="${esc(criterion.id)}"><div class="studio-decision-auto-id" data-studio-decision-auto><span>${label(`Condition ${index + 1}`, `条件 ${index + 1}`)}</span><code>${esc(generatedId)}</code><small>${label("Automatic key", "自动标识")}</small></div><label class="field" data-pro-only><span>${label("Condition key", "条件标识")}</span><input data-studio-decision-field="id" value="${esc(criterion.id)}" placeholder="security"></label><label class="field full"><span>${label("Acceptance standard", "审核标准")}</span><input data-studio-decision-field="description" value="${esc(criterion.description)}" placeholder="${label("No critical security issue", "没有硬性安全问题")}"></label><label class="field"><span>${label("Severity", "严重程度")}</span><select data-studio-decision-field="severity"><option value="required" ${criterion.severity === "required" ? "selected" : ""}>${label("Required", "必需")}</option><option value="advisory" ${criterion.severity === "advisory" ? "selected" : ""}>${label("Advisory", "建议")}</option><option value="critical" ${criterion.severity === "critical" ? "selected" : ""}>${label("Critical", "硬性")}</option></select></label><label class="field"><span>${label("When not met", "未达标处理")}</span><select data-studio-decision-field="failureAction"><option value="rework" ${criterion.failureAction === "rework" ? "selected" : ""}${criterion.severity === "critical" ? " disabled" : ""}>${label("Needs rework", "再改改")}</option><option value="reject" ${criterion.failureAction === "reject" ? "selected" : ""}${criterion.severity === "advisory" ? " disabled" : ""}>${label("Reject", "不同意")}</option></select></label><label class="field full"><span>${label("Evidence hint", "证据来源提示")}</span><input data-studio-decision-field="evidenceHint" value="${esc(criterion.evidenceHint)}" placeholder="evidence/report.json"></label><button type="button" class="icon-button studio-decision-remove" data-studio-decision-remove aria-label="${label("Remove standard", "删除审核标准")}" title="${label("Remove standard", "删除审核标准")}">×</button></div>`;
  }).join("");
  return `<details class="studio-inspector-section studio-decision-criteria" data-studio-decision-criteria open><summary>${label("Review standards", "审核标准")}</summary><p class="field-hint full">${label("Define the evidence standards this Role uses to decide. These standards produce a decision event; route triggers are configured on the outgoing flow.", "配置角色依据证据作出判断的审核标准。标准决定产生哪类业务事件，连线上的“流转触发条件”另行配置。")}</p><div data-studio-decision-criteria-rows>${rows || `<p class="studio-decision-empty" data-studio-decision-empty>${label("No review standards configured yet.", "尚未配置审核标准。")}</p>`}</div><button type="button" class="secondary-button studio-decision-add" data-studio-decision-add><span aria-hidden="true">+</span>${label("Add standard", "添加审核标准")}</button></details>`;
}

function studioDecisionOutputSchemaWithCriteria(schemaText, criteria) {
  if (!criteria.length) return null;
  let schema;
  try { schema = JSON.parse(schemaText || "{}"); } catch { return null; }
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return null;
  const data = schema.properties?.data && typeof schema.properties.data === "object" && !Array.isArray(schema.properties.data)
    ? { ...schema.properties.data }
    : { type: "object" };
  const dataProperties = data.properties && typeof data.properties === "object" && !Array.isArray(data.properties)
    ? { ...data.properties }
    : {};
  dataProperties.criteria = {
    type: "array",
    items: {
      type: "object",
      required: ["id", "status", "severity", "evidence"],
      properties: {
        id: { type: "string" },
        status: { enum: ["pass", "fail", "unknown"] },
        severity: { enum: ["required", "advisory", "critical"] },
        evidence: { type: "array", items: { type: "string" } },
        reason: { type: "string" }
      },
      additionalProperties: false
    }
  };
  dataProperties.decisionReason = { type: "string" };
  dataProperties.requiredChanges = {
    type: "array",
    items: {
      type: "object",
      required: ["criterionId", "action"],
      properties: { criterionId: { type: "string" }, action: { type: "string" } },
      additionalProperties: false
    }
  };
  const requiredData = new Set(Array.isArray(data.required) ? data.required.filter((item) => typeof item === "string") : []);
  requiredData.add("criteria");
  requiredData.add("decisionReason");
  if (criteria.some((criterion) => criterion.failureAction === "rework")) requiredData.add("requiredChanges");
  data.required = [...requiredData].sort((left, right) => left.localeCompare(right));
  data.properties = dataProperties;
  const rootRequired = new Set(Array.isArray(schema.required) ? schema.required.filter((item) => typeof item === "string") : []);
  rootRequired.add("data");
  return JSON.stringify({ ...schema, required: [...rootRequired].sort((left, right) => left.localeCompare(right)), properties: { ...(schema.properties || {}), data } }, null, 2);
}

const STUDIO_BUSINESS_EVENT_TYPES = [
  { value: "READY", zh: "准备好了", en: "Result ready", glyph: "✓" },
  { value: "APPROVED", zh: "同意", en: "Approved", glyph: "✓" },
  { value: "REJECTED", zh: "不同意", en: "Rejected", glyph: "✗" },
  { value: "NEEDS_REWORK", zh: "请再改改", en: "Needs rework", glyph: "↺" },
  { value: "BLOCKED", zh: "办不了", en: "Business blocked", glyph: "⛔" }
];

const STUDIO_ROUTING_ERROR_EVENT_TYPES = [
  { value: "ERROR", zh: "运行时错误", en: "Runtime error", glyph: "⚡" }
];

function studioPropertyInspectorMarkup(authoring, selection, locale, discoveredModels = []) {
  const english = locale === "en";
  const copyOverrides = {
    en: {
      "Random number": "Randomly select a specified number of roles",
      "Candidates are defined by flows connected from Start. Random selection is fixed for each run.": "Candidates are the roles connected from Start. The selected roles stay the same when this run resumes.",
      "Only distinct roles connected directly to End are counted.": "The threshold counts distinct roles connected directly to End. Repeated outputs from one role are retained but count as one role.",
      "Only discovered runnable models are listed. Existing unavailable bindings remain visible for repair.": "Only discovered runnable models are selectable.",
      "Start dispatch is configured on the Start role. This flow defines one eligible role.": "Configure dispatch on Start. This flow adds its target role to the candidate set.",
      "Minimum number": "Wait for at least a specified number of terminal roles",
      "Minimum arrivals": "Minimum number of terminal roles",
      "Distribution": "Routing mode",
      "Minimum sources": "Minimum incoming roles",
      "Structural role": "Boundary node",
      "Flow properties": "Transition properties",
      "Flow and condition": "Transition rules",
      "Flow contract": "Transition contract"
    },
    zh: {
      "随机选择数量": "随机选取指定数量",
      "达到指定数量": "至少有指定数量的终端角色到达",
      "最少到达数": "最少终端角色数",
      "选择数量": "角色数量",
      "最少来源数": "最少上游角色数",
      "候选角色由开始节点的连线决定；随机选择在每次运行中固定。": "候选角色由开始节点的连线决定；本次运行及恢复执行时，随机抽选结果保持不变。",
      "只统计直接连接到结束节点的不同角色。": "门槛按直接连接到结束节点的不同角色计算。同一角色的多份终端输出都会保留，但只计作一个角色。",
      "列表仅包含已发现且可运行的模型；已有但不可用的绑定会保留显示，便于修复。": "仅可选择已发现且可运行的模型。",
      "开始分发策略在开始角色中配置；此关系定义一个候选角色。": "请在开始节点配置分发方式；此连线将目标角色加入候选范围。",
      "结构角色": "边界节点",
      "流程属性": "流转属性",
      "流程与条件": "流转规则",
      "流程契约": "流转契约"
    }
  };
  const t = (en, zh) => {
    if (en === "Dispatch") return english ? "Task dispatch" : "任务分发";
    if (en === "Distribution") return english ? "Routing mode" : "路由策略";
    if (en === "All connected roles") return english ? (zh === "全部候选角色" ? "Dispatch to all connected roles" : "Wait for all terminal roles to complete") : (zh === "全部连接角色到达" ? "全部终端角色完成" : zh);
    return (english ? copyOverrides.en[en] : copyOverrides.zh[zh]) || (english ? en : zh);
  };
  const system = authoring.system || (authoring.system = {});
  const roles = authoring.roles || {};
  const roleIds = Object.keys(roles).sort();
  const selectedFlow = resolveStudioSelectedFlow(authoring, selection);
  let manifest = { version: 1, contracts: [] };
  try { manifest = JSON.parse(selection.assets?.contracts || JSON.stringify(manifest)); } catch { /* The editor shows the repairable manifest as empty. */ }
  const flowContract = selectedFlow && Array.isArray(manifest.contracts)
    ? manifest.contracts.find((item) => item?.kind === "flow" && item.match?.fromRoleId === selectedFlow.fromRoleId && item.match?.eventType === selectedFlow.eventType && item.match?.toRoleId === studioContractTargetRoleId(selectedFlow.toRoleId))
    : null;
  const contractSchemaRef = flowContract?.schema || `schemas/${String(selectedFlow?.flowId || "flow").replace(/[^a-zA-Z0-9_.-]/g, "-")}.json`;
  const roleName = (roleId) => studioRoleDisplayName(authoring, roleId, locale);
  const startRoleId = "__system_start__";
  const endRoleId = "__system_end__";
  const terminalRoleCount = new Set(Object.values(authoring.flows || {}).filter((flow) => flow.toRoleId === endRoleId).map((flow) => flow.fromRoleId)).size;
  if (selection.roleId === startRoleId) return `<div class="studio-inspector-heading"><span class="section-kicker">${t("Structural role", "结构角色")}</span><h2>${t("Start", "开始")}</h2></div><div class="studio-inspector-fields"><label class="field"><span>${t("Dispatch", "分发策略")}</span><select data-studio-special-field="startDispatchMode"><option value="all" ${system.startDispatch?.mode !== "random_n" ? "selected" : ""}>${t("All connected roles", "全部候选角色")}</option><option value="random_n" ${system.startDispatch?.mode === "random_n" ? "selected" : ""}>${t("Random number", "随机选择数量")}</option></select></label>${system.startDispatch?.mode === "random_n" ? `<label class="field"><span>${t("Candidate count", "选择数量")}</span><input type="number" min="1" max="${Math.max(1, roleIds.filter((roleId) => Object.values(authoring.flows || {}).some((flow) => flow.fromRoleId === startRoleId && flow.toRoleId === roleId)).length)}" step="1" data-studio-special-field="startDispatchCount" value="${esc(system.startDispatch.count)}"></label>` : ""}<p class="field-hint full">${t("Candidates are defined by flows connected from Start. Random selection is fixed for each run.", "候选角色由开始节点的连线决定；随机选择在每次运行中固定。")}</p><p class="studio-structure-rule full">${t("Start can connect only to business roles. It cannot connect directly to End.", "开始只能连接业务角色，不能直接连接结束。")}</p></div>`;
  if (selection.roleId === endRoleId) return `<div class="studio-inspector-heading"><span class="section-kicker">${t("Structural role", "结构角色")}</span><h2>${t("End", "结束")}</h2></div><div class="studio-inspector-fields"><label class="field"><span>${t("Aggregation", "汇聚策略")}</span><select data-studio-special-field="endJoinMode"><option value="all_of" ${system.endJoin?.mode !== "quorum_of" ? "selected" : ""}>${t("All connected roles", "全部连接角色到达")}</option><option value="quorum_of" ${system.endJoin?.mode === "quorum_of" ? "selected" : ""}>${t("Minimum number", "达到指定数量")}</option></select></label>${system.endJoin?.mode === "quorum_of" ? `<label class="field"><span>${t("Minimum arrivals", "最少到达数")}</span><input type="number" min="1" max="${Math.max(1, terminalRoleCount)}" step="1" data-studio-special-field="endJoinMin" value="${esc(system.endJoin.min ?? 1)}"></label>` : ""}<p class="field-hint full">${t("Only distinct roles connected directly to End are counted.", "只统计直接连接到结束节点的不同角色。")}</p><p class="studio-structure-rule full">${t("End can receive flows only from business roles. Start cannot connect directly to End.", "结束只能接收业务角色的连接，不能与开始直接连接。")}</p></div>`;
  const deleteFlowButton = selectedFlow ? `<button type="button" class="secondary-button danger-button" data-studio-flow-delete>${t("Delete flow", "删除关系")}</button>` : "";
  if (selectedFlow?.fromRoleId === startRoleId) {
    const flowIcon = renderStudioFlowContractIcon(selectedFlow, authoring, selection?.assets?.contracts, locale);
    return `<div class="studio-inspector-heading">${flowIcon}<div><span class="section-kicker">${t("Flow properties", "流程属性")}</span><h2>${esc(roleName(selectedFlow.fromRoleId))} → ${esc(roleName(selectedFlow.toRoleId))}</h2></div></div><details class="studio-inspector-section" open><summary>${t("Flow and condition", "流程与条件")}</summary><div class="studio-inspector-fields"><label class="field"><span>${t("Structural event", "结构事件")}</span><input value="${t("Start", "开始")}" readonly></label><label class="field"><span>${t("Display label", "显示名称")}</span><input data-studio-flow-field="label" value="${esc(selectedFlow.label || localizedEventLabel("START", copy))}"></label><p class="field-hint full">${t("Start dispatch is configured on the Start role. This flow defines one eligible role.", "开始分发策略在开始角色中配置；此关系定义一个候选角色。")}</p></div></details><div class="form-actions">${deleteFlowButton}</div>`;
  }
  if (selectedFlow) {
    const isBusiness = STUDIO_BUSINESS_EVENT_TYPES.some((item) => item.value === selectedFlow.eventType);
    const isRoutingError = STUDIO_ROUTING_ERROR_EVENT_TYPES.some((item) => item.value === selectedFlow.eventType);
    const isKnownEvent = isBusiness || isRoutingError;

    const preservedOption = !isKnownEvent && selectedFlow.eventType
      ? `<optgroup label="${locale === "en" ? "Current preserved value" : "当前保留值"}"><option value="${esc(selectedFlow.eventType)}" selected>◇ ${esc(selectedFlow.eventType)} · ${locale === "en" ? "Preserved" : "保留值"}</option></optgroup>`
      : "";
    const businessOptions = `<optgroup label="${locale === "en" ? "Business events" : "业务事件"}">${STUDIO_BUSINESS_EVENT_TYPES.map((item) => `<option value="${esc(item.value)}" ${selectedFlow.eventType === item.value ? "selected" : ""}>${item.glyph} ${esc(item.value)} · ${locale === "en" ? item.en : item.zh}</option>`).join("")}</optgroup>`;
    const routingErrorOptions = `<optgroup label="${locale === "en" ? "Runtime error routing" : "运行时错误路由"}">${STUDIO_ROUTING_ERROR_EVENT_TYPES.map((item) => `<option value="${esc(item.value)}" ${selectedFlow.eventType === item.value ? "selected" : ""}>${item.glyph} ${esc(item.value)} · ${locale === "en" ? item.en : item.zh}</option>`).join("")}</optgroup>`;
    const eventTypeOptions = `${preservedOption}${businessOptions}${routingErrorOptions}`;
    const flowIcon = renderStudioFlowContractIcon(selectedFlow, authoring, selection?.assets?.contracts, locale);
    return `<div class="studio-inspector-heading">${flowIcon}<div><span class="section-kicker">${t("Flow properties", "流程属性")}</span><h2>${esc(roleName(selectedFlow.fromRoleId))} → ${esc(roleName(selectedFlow.toRoleId))}</h2></div></div><details class="studio-inspector-section" open><summary>${t("Flow and trigger", "流转与触发")}</summary><div class="studio-inspector-fields"><label class="field"><span>${t("Event type", "事件类型")}</span><select data-studio-flow-field="eventType">${eventTypeOptions}</select></label><p class="field-hint full">${t("Note: loop_exhausted is a runtime budget control event and human_review_rejected is an audit event; both are raised by the engine and cannot be wired as flow edges.", "说明：loop_exhausted（预算耗尽）由运行时引擎控制，human_review_rejected（审核拒绝）为审计事件；两者由系统自动捕获，不作为流转连线事件。")}</p><label class="field full"><span>${t("Route trigger", "流转触发条件")}</span><input data-studio-flow-field="label" value="${esc(selectedFlow.label || "")}" placeholder="${t("Describe when this route is valid", "描述这条线路何时成立")}"><span class="field-hint">${t("Describe when this route is valid. Role review standards decide the event; this field only explains the outgoing route.", "描述这条线路何时成立。角色的审核标准负责产生事件，此处只说明出边何时成立。")}</span></label><label class="field"><span>${t("Priority", "优先级")}</span><input data-studio-flow-field="priority" type="number" step="1" value="${esc(selectedFlow.priority ?? "")}"></label><label class="field checkbox"><input data-studio-flow-field="runtimeOnlyErrorFlow" type="checkbox" ${selectedFlow.runtimeOnlyErrorFlow ? "checked" : ""}><span>${t("Error flow", "错误分支")}</span></label><label class="field full"><span>${t("Condition AST (professional)", "条件 AST（专业配置）")}</span><textarea data-studio-flow-field="condition" rows="5">${esc(selectedFlow.condition ? JSON.stringify(selectedFlow.condition, null, 2) : "")}</textarea></label></div></details><details class="studio-inspector-section" open><summary>${t("Flow contract", "流程契约")}</summary><div class="studio-inspector-fields"><label class="field"><span>${t("Contract ID", "契约 ID")}</span><input data-studio-contract-field="id" value="${esc(flowContract?.id || "")}" placeholder="${esc(selectedFlow.flowId)}"></label><label class="field"><span>${t("Violation policy", "违约策略")}</span><select data-studio-contract-field="onViolation"><option value="FAIL" ${(flowContract?.onViolation || "FAIL") === "FAIL" ? "selected" : ""}>FAIL</option><option value="WARN" ${flowContract?.onViolation === "WARN" ? "selected" : ""}>WARN</option></select></label><label class="field full"><span>${t("Schema file", "Schema 文件")}</span><input data-studio-contract-field="schema" value="${esc(contractSchemaRef)}"></label><label class="field full"><span>${esc(contractSchemaRef)}</span><textarea data-studio-contract-schema="${esc(contractSchemaRef)}" rows="8">${esc(selection.assets?.contractSchemas?.[contractSchemaRef] || '{\n  "type": "object"\n}')}</textarea></label><p class="field-hint full">${t("A schema is attached to this exact flow. Contracts are stored with the TeamVersion and checked by training validation.", "Schema 绑定到当前流程。契约保存在 TeamVersion 中，并由练成校验检查。")}</p></div></details><div class="form-actions">${deleteFlowButton}</div>`;
  }
  return `<div class="studio-inspector-heading"><span class="section-kicker">${t("No selection", "未选择对象")}</span><h2>${t("Select a role or flow", "请选择角色或流程")}</h2></div><p class="form-hint">${t("Open Global from Team configuration to edit team-wide settings.", "请从团队配置中选择“全局”编辑团队级配置。")}</p>`;
}

function localizeStudioInspector(inspector, locale) {
  if (!inspector) return;
  const english = locale === "en";
  const optionLabels = english
    ? {
        routingMode: { "": "Standard routing", parallel_split: "Parallel fan-out" },
        joinMode: { "": "No join", all_of: "Wait for all sources", quorum_of: "Wait for a quorum" },
        reviewTimeoutAction: { pause: "Pause", terminate: "Terminate" },
        reviewTerminateScope: { branch: "Current branch", run: "Entire run" }
      }
    : {
        routingMode: { "": "标准路由", parallel_split: "并行分发" },
        joinMode: { "": "不等待上游汇聚", all_of: "等待全部来源", quorum_of: "等待达到最少来源数" },
        reviewTimeoutAction: { pause: "暂停等待", terminate: "终止" },
        reviewTerminateScope: { branch: "当前分支", run: "整个运行" }
      };
  for (const [field, labels] of Object.entries(optionLabels)) {
    inspector.querySelectorAll(`[data-studio-role-field="${field}"] option`).forEach((option) => {
      if (Object.hasOwn(labels, option.value)) option.textContent = labels[option.value];
    });
  }
  const roleId = inspector.querySelector(".studio-inspector-heading > code");
  if (roleId) {
    const details = document.createElement("details");
    details.className = "studio-inspector-advanced-id";
    const summary = document.createElement("summary");
    summary.textContent = english ? "Technical identifier" : "技术标识";
    const roleHeading = roleId.parentElement;
    details.append(summary, roleId);
    roleHeading?.append(details);
  }
  inspector.querySelectorAll(".studio-inspector-section").forEach((section) => {
    const summary = section.querySelector(":scope > summary")?.textContent.trim().toLocaleLowerCase() || "";
    if (/flow contract|transition contract|role package|流程契约|流转契约|角色资产包/.test(summary)) section.open = false;
  });
}

function studioV2RoleInspectorMarkup(authoring, role, selection, locale, discoveredModels = []) {
  const english = locale === "en";
  const label = (en, zh) => english ? en : zh;
  const topology = studioRoleTopology(authoring, role.roleId);
  const roleReview = role.review || {};
  const roleIds = Object.keys(authoring.roles || {}).sort();
  const reviewTargets = roleIds.map((roleId) => `<option value="${esc(roleId)}" ${roleReview.reworkTargetRoleId === roleId ? "selected" : ""}>${esc(studioRoleDisplayName(authoring, roleId, locale))}</option>`).join("");
  const routing = topology.hasRoute ? `<label class="field"><span>${label("Distribution", "分发策略")}</span><select data-studio-role-field="routingMode"><option value="">${label("Standard routing", "标准路由")}</option><option value="parallel_split" ${role.routingMode === "parallel_split" ? "selected" : ""}>${label("Parallel fan-out", "并行分发")}</option></select></label>` : "";
  const joining = topology.hasJoin ? `<label class="field"><span>${label("Join mode", "汇聚策略")}</span><select data-studio-role-field="joinMode"><option value="">${label("No join", "不等待上游汇聚")}</option><option value="all_of" ${role.joinMode === "all_of" ? "selected" : ""}>${label("Wait for all sources", "等待全部来源")}</option><option value="quorum_of" ${role.joinMode === "quorum_of" ? "selected" : ""}>${label("Wait for a quorum", "等待达到最少来源数")}</option></select></label>${role.joinMode === "quorum_of" ? `<label class="field"><span>${label("Minimum sources", "最少来源数")}</span><input data-studio-role-field="joinMin" type="number" min="1" value="${esc(role.joinMin ?? "")}"></label>` : ""}` : "";
  const loop = topology.hasCycle ? `<label class="field full"><span>${label("Loop budget", "循环上限")}</span><input data-studio-role-field="loopMax" type="number" min="1" value="${esc(role.loopMax ?? "")}"></label>` : "";
  const review = roleReview.mode === "required" ? `<label class="field"><span>${label("Review timeout (seconds)", "审核超时（秒）")}</span><input data-studio-role-field="reviewTimeout" type="number" min="0" value="${esc(roleReview.timeoutSeconds ?? "")}"></label><label class="field"><span>${label("Timeout action", "超时动作")}</span><select data-studio-role-field="reviewTimeoutAction"><option value="pause" ${roleReview.timeoutAction !== "terminate" ? "selected" : ""}>${label("Pause", "暂停等待")}</option><option value="terminate" ${roleReview.timeoutAction === "terminate" ? "selected" : ""}>${label("Terminate", "终止")}</option></select></label><label class="field"><span>${label("Rework target", "返工目标")}</span><select data-studio-role-field="reviewTarget"><option value="">${label("None", "无")}</option>${reviewTargets}</select></label><label class="field"><span>${label("Maximum rework rounds", "最大返工轮次")}</span><input data-studio-role-field="reviewReworkMax" type="number" min="0" value="${esc(roleReview.reworkMax ?? "")}"></label><label class="field"><span>${label("Termination scope", "终止范围")}</span><select data-studio-role-field="reviewTerminateScope"><option value="branch" ${roleReview.terminateScope !== "run" ? "selected" : ""}>${label("Current branch", "当前分支")}</option><option value="run" ${roleReview.terminateScope === "run" ? "selected" : ""}>${label("Entire run", "整个运行")}</option></select></label>` : "";
  return `<div class="studio-inspector-heading"><span class="section-kicker">${label("Role properties", "角色属性")}</span><h2>${esc(studioRoleDisplayName(authoring, role.roleId, locale))}</h2><code>${esc(role.roleId)}</code></div><details class="studio-inspector-section" open><summary>${label("Execution and orchestration", "执行与编排")}</summary><div class="studio-inspector-fields"><label class="field full"><span>${label("Display name", "显示名称")}</span><input data-studio-role-field="title" value="${esc(role.title || "")}" maxlength="80"></label>${routing}${joining}${loop}<label class="field checkbox"><input data-studio-role-field="reviewEnabled" type="checkbox" ${roleReview.mode === "required" ? "checked" : ""}><span>${label("Require human review", "需要人工审核")}</span></label>${review}<label class="field full"><span>${label("Context Map (JSON)", "上下文映射（JSON）")}</span><textarea data-studio-role-field="contextMap" rows="5">${esc(JSON.stringify(role.contextMap || {}, null, 2))}</textarea></label></div></details>${studioHarnessBindingMarkup(role, selection, locale, discoveredModels)}<details class="studio-inspector-section" open><summary>${label("Role package", "角色资产包")}</summary><div class="studio-inspector-fields">${["agent.md", "prompt.md", "role.json", "output.schema.json"].map((file) => `<label class="field full"><span>${esc(file)}</span><textarea data-studio-role-asset="${esc(file)}" rows="${file.endsWith(".md") ? 10 : 6}">${esc(selection.assets?.roles?.[role.roleId]?.[file] || "")}</textarea></label>`).join("")}</div></details>`;
}

function localizeStudioDesignPage(root, locale, { confirmed, version } = {}) {
  if (!root) return;
  const english = locale === "en";
  root.querySelector("#studio-asset-drawer")?.setAttribute("aria-label", english ? "Team configuration" : "团队配置");
  root.querySelector(".studio-asset-tabs")?.setAttribute("aria-label", english ? "Team configuration" : "团队配置");
  root.querySelector("#studio-property-inspector")?.setAttribute("aria-label", english ? "Team configuration properties" : "团队配置属性");
  root.querySelector(".team-debug-panel-head")?.setAttribute("aria-label", english ? "Drag the debug panel. Use arrow keys to move." : "拖动调试面板；也可使用方向键移动。");
  root.querySelector("#project-graph-stage")?.setAttribute("aria-label", english ? "Editable team collaboration graph" : "可编辑的团队协作图谱");
  if (!english) return;
  const setText = (selector, text) => {
    const element = root.querySelector(selector);
    if (!element) return;
    if (selector === "#project-design-status") {
      let messageSpan = element.querySelector(".studio-graph-status-text");
      if (!messageSpan) {
        messageSpan = document.createElement("span");
        messageSpan.className = "studio-graph-status-text";
        const projectStatus = element.querySelector(".project-status") || element.parentElement?.querySelector(":scope > .project-status");
        element.replaceChildren(messageSpan);
        if (projectStatus) element.append(document.createTextNode(" · "), projectStatus);
      }
      messageSpan.textContent = text;
      return;
    }
    element.textContent = text;
  };
  const setLabel = (selector, text) => {
    const label = root.querySelector(selector)?.closest("label");
    const textNode = [...(label?.childNodes || [])].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (textNode) textNode.textContent = `${text} `;
  };
  setText(".page-heading .eyebrow", "OGS Studio · Team design");
  setText(".page-heading .project-status", confirmed ? `Trained · v${version}` : "In design");
      setText(".studio-workspace-nav + p.form-hint[role='status']", "This TeamVersion is in design from a project team adjustment. Review and train it, then return to the project to mount the new version.");
  const backLink = root.querySelector(".page-heading .detail-back");
  if (backLink) backLink.textContent = backLink.getAttribute("href")?.startsWith("/projects/") ? "← Back to project" : "← Back to OGS Studio";
  setText("#studio-team-info-open", "Team info");
  setText("#team-build-title", "AI team builder");
  setText("#confirm-project", "Train team version");
  setText("#reconfirm-project", "Create a new draft");
  setText('#project-edit-form button[type="submit"]', "Save changes");
  setText("#studio-team-metadata-title", "Team information");
  setText(".project-graph-preview .panel-head h2", "Team collaboration graph");
  setText("#project-design-status", "Loading editable team structure");
  setLabel('#project-edit-form input[name="name"]', "Team name");
  setLabel('#project-edit-form textarea[name="overview"]', "Team goal");
  setLabel("#team-simulation-input", "Debug task");
  setText("#team-debug-dialog .team-debug-panel-head strong", "Debug");
  setText("#team-debug-dialog [data-debug-view=\"config\"]", "Configure");
  setText("#team-debug-dialog [data-debug-view=\"run\"]", "Run process");
  setText("#team-debug-dialog [data-debug-view-panel=\"config\"] .form-hint", "The task and additional materials are sent together as this run's input. The run uses the current TeamVersion snapshot and is stored as an isolated debug record.");
  setText("#team-simulation-run", "Start debug run");
  setText("#team-simulation-mode legend", "Run mode");
  setText("#team-simulation-mode [data-debug-mode-label=\"dry-run\"]", "Simulation");
  setText("#team-simulation-mode [data-debug-mode-label=\"sandbox\"]", "Sandbox");
  setText("#team-simulation-mode [data-debug-mode-description=\"dry-run\"]", "Preview the workflow without model calls");
  setText("#team-simulation-mode [data-debug-mode-description=\"sandbox\"]", "Call the configured model in an isolated sandbox");
  setLabel("#team-simulation-materials", "Additional materials");
  setText("#team-debug-dialog .team-debug-panel-content .form-actions a", "Debug history");
  const debugHint = root.querySelector("#team-debug-dialog .debug-config-view .form-hint");
  if (debugHint) debugHint.textContent = "The task and additional materials are sent together as this run's input. The run uses the current TeamVersion snapshot and is stored as an isolated debug record.";
  const debugInput = root.querySelector("#team-simulation-input");
  if (debugInput) debugInput.placeholder = "Describe the task to validate";
  const debugMaterials = root.querySelector("#team-simulation-materials");
  if (debugMaterials) debugMaterials.placeholder = "Paste background, source text, requirements, or other test data";
  root.querySelector("#team-debug-dialog")?.setAttribute("aria-label", "Debug panel");
  root.querySelector("#team-debug-dialog [data-team-debug-close]")?.setAttribute("aria-label", "Close debug panel");
  root.querySelector("#team-build-panel [data-team-build-close]")?.setAttribute("aria-label", "Close AI builder");
  root.querySelector("#studio-workbench-host")?.setAttribute("aria-label", "Team design workspace");
}

function studioHarnessBindingMarkup(role, selection, locale, discoveredModels = []) {
  // Contract v2 selector: data-studio-role-field=\"harnessTemplate\"
  const english = locale === "en";
  const label = (en, zh) => english ? en : zh;
  const bindings = selection.assets?.executionBindings && typeof selection.assets.executionBindings === "object"
    ? selection.assets.executionBindings
    : {};
  const templates = bindings.harnessTemplates && typeof bindings.harnessTemplates === "object"
    ? bindings.harnessTemplates
    : {};
  const roleBinding = bindings.roles?.[role.roleId];
  const selectedTemplateId = roleBinding?.harnessTemplate || role.harnessTemplate || bindings.defaults?.harnessTemplate || "";
  const entries = Object.entries(templates).filter(([, template]) => template && typeof template === "object");
  const selectedTemplate = templates[selectedTemplateId];
  const options = `${selectedTemplateId && !templates[selectedTemplateId] ? `<option value="${esc(selectedTemplateId)}" selected>${esc(selectedTemplateId)} · ${label("unresolved", "未解析")}</option>` : ""}${entries.map(([templateId, template]) => `<option value="${esc(templateId)}" ${templateId === selectedTemplateId ? "selected" : ""}>${esc(template.label || template.name || templateId)} · ${esc(template.backend || "backend")}</option>`).join("")}`;
  const backend = selectedTemplate?.backend || role.backend || "";
  const model = selectedTemplate?.model || role.modelId || "";
  const discovered = discoveredModels.find((item) => item.backend === backend && (item.modelId === model || item.id === model));
  const tools = Array.isArray(selectedTemplate?.allowedTools) ? selectedTemplate.allowedTools : [];
  const environment = selectedTemplate?.environment || {};
  const capability = discovered?.capabilities || {};
  const capabilityText = Object.entries(capability).filter(([, value]) => value === true).map(([key]) => key).join(", ");
  return `<details class="studio-inspector-section studio-harness-binding" open><summary>${label("Harness binding", "Harness 绑定")}</summary><div class="studio-inspector-fields"><label class="field full"><span>${label("Harness template", "Harness 模板")}</span><select data-studio-role-field="harnessTemplate"><option value="">${entries.length ? label("Choose a Harness Template", "选择 Harness 模板") : label("No Harness Templates configured", "尚未配置 Harness 模板")}</option>${options}</select></label><div class="studio-harness-summary" data-studio-harness-summary><div><strong>${label("Backend", "底座")}</strong><span>${esc(backend || "—")}</span></div><div><strong>${label("Model", "模型")}</strong><span>${esc(model || "—")}</span></div><div><strong>${label("Native capabilities", "底座能力")}</strong><span>${esc(capabilityText || (tools.length ? tools.join(", ") : "—"))}</span></div><div><strong>${label("Environment", "环境策略")}</strong><span>${esc([environment.filesystem, environment.process, environment.network].filter(Boolean).join(" · ") || "—")}</span></div></div><p class="field-hint full">${label("The Harness Template owns backend, model, native tools, and environment intent. Role data only selects the template.", "Harness 模板负责底座、模型、原生工具和环境意图；Role 数据只选择模板。")}</p></div></details>`;
}

function studioRouteOrderMarkup(authoring, role, locale) {
  const outgoing = [...new Set(Object.values(authoring.flows || {})
    .filter((flow) => flow.fromRoleId === role.roleId && flow.toRoleId !== "__system_end__")
    .map((flow) => flow.toRoleId))].sort();
  if (outgoing.length < 2) return "";
  const saved = Array.isArray(role.routeOrder) ? role.routeOrder.filter((target) => outgoing.includes(target)) : [];
  const targets = [...saved, ...outgoing.filter((target) => !saved.includes(target))];
  const label = locale === "en" ? "Sibling flow order" : "同级下游顺序";
  const hint = locale === "en" ? "Drag rows to set the order. Lower positions run first when sibling flows compete." : "拖动角色调整顺序；同级流程竞争时，序号靠前的优先。";
  const roleName = (roleId) => studioRoleDisplayName(authoring, roleId, locale);
  return `<section class="studio-inspector-section studio-route-order-editor"><h3>${label}<span class="studio-order-count">${targets.length}</span></h3><p class="field-hint">${hint}</p><div class="studio-route-order-list" data-studio-route-order-list role="list">${targets.map((target, index) => `<div class="studio-route-order-row" data-studio-route-order-item data-studio-route-order="${esc(target)}" draggable="true" role="listitem" aria-posinset="${index + 1}" aria-setsize="${targets.length}"><span class="studio-route-order-position" data-studio-route-order-position>${index + 1}</span><span class="studio-route-order-name">${esc(roleName(target))}</span><button type="button" class="studio-order-handle" data-studio-route-order-handle aria-label="${locale === "en" ? `Drag to reorder ${esc(roleName(target))}` : `拖动调整${esc(roleName(target))}顺序`}" title="${locale === "en" ? "Drag to reorder" : "拖动调整顺序"}">⠿</button><span class="studio-route-order-moves"><button type="button" class="studio-order-move" data-studio-route-order-move="up" aria-label="${locale === "en" ? `Move ${esc(roleName(target))} up` : `将${esc(roleName(target))}上移`}" title="${locale === "en" ? "Move up" : "上移"}" ${index === 0 ? "disabled" : ""}>↑</button><button type="button" class="studio-order-move" data-studio-route-order-move="down" aria-label="${locale === "en" ? `Move ${esc(roleName(target))} down` : `将${esc(roleName(target))}下移`}" title="${locale === "en" ? "Move down" : "下移"}" ${index === targets.length - 1 ? "disabled" : ""}>↓</button></span></div>`).join("")}</div></section>`;
}

function extractSchemaPropertyPaths(schema) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return [];
  const properties = (schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties))
    ? schema.properties
    : undefined;
  if (!properties) return [];

  const dataProperty = properties.data && typeof properties.data === "object" && !Array.isArray(properties.data)
    ? properties.data
    : undefined;
  const dataProperties = dataProperty?.properties && typeof dataProperty.properties === "object" && !Array.isArray(dataProperty.properties)
    ? dataProperty.properties
    : undefined;

  let targetProperties = dataProperties;
  if (!targetProperties) {
    const filtered = {};
    for (const [key, val] of Object.entries(properties)) {
      if (key !== "event" && key !== "content" && key !== "data") {
        filtered[key] = val;
      }
    }
    if (Object.keys(filtered).length > 0) targetProperties = filtered;
  }
  if (!targetProperties) return [];

  const results = [];
  function walk(current, prefix = "") {
    for (const [key, val] of Object.entries(current)) {
      if (!/^[a-zA-Z0-9_]+$/.test(key)) continue;
      const path = prefix ? `${prefix}.${key}` : key;
      const propRecord = val && typeof val === "object" && !Array.isArray(val) ? val : {};
      const type = typeof propRecord.type === "string" ? propRecord.type : (Array.isArray(propRecord.enum) ? "enum" : "any");
      const description = typeof propRecord.description === "string" ? propRecord.description : "";
      results.push({ path, type, description });
      if (propRecord.properties && typeof propRecord.properties === "object" && !Array.isArray(propRecord.properties)) {
        walk(propRecord.properties, path);
      }
    }
  }
  walk(targetProperties);
  return results;
}

function studioIncomingEventRulesBlock(events, locale, eventInputs = []) {
  const labels = {
    APPROVED: locale === "en" ? "Keep the approved conclusion and continue with delivery preparation." : "保留同意结论，继续准备交付。",
    REJECTED: locale === "en" ? "Record why the result is not accepted; do not treat it as approved." : "记录不同意的原因，不得把当前结果当作已通过。",
    NEEDS_REWORK: locale === "en" ? "Apply every required change, then submit a new review result." : "按 requiredChanges 逐项修改，再提交新的审核结果。",
    BLOCKED: locale === "en" ? "State the missing input or external dependency; do not guess a decision." : "说明缺少的输入或外部依赖，不要猜测审核结论。",
    READY: locale === "en" ? "Pass the received work to the next responsibility." : "将收到的结果交给下一责任角色。"
  };
  const title = locale === "en" ? "Incoming event handling" : "入站事件处理";
  const current = eventInputs.length > 0
    ? (locale === "en" ? `Incoming event fields: ${eventInputs.join(", ")}` : `入站事件字段：${eventInputs.join("、")}`)
    : (locale === "en" ? "Current incoming event: input.incoming_event" : "当前入站事件：input.incoming_event");
  const lines = ["<!-- ogs:event-rules:start -->", `## ${title}`, "", current, "", ...[...new Set(events)].sort((left, right) => left.localeCompare(right)).map((event) => `### ${event}\n\n${labels[event] || (locale === "en" ? "Handle this event according to the role contract." : "按角色契约处理此事件。")}`), "", "<!-- ogs:event-rules:end -->"];
  return lines.join("\n");
}

function studioRoleInputContractInfo(selection, roleId) {
  try {
    const manifest = JSON.parse(selection?.assets?.contracts || "{}");
    const contract = (manifest.contracts || []).find((item) => item?.kind === "role_input" && item.match?.roleId === roleId);
    if (!contract?.schema) return null;
    const raw = selection?.assets?.contractSchemas?.[contract.schema];
    const schema = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!schema || typeof schema !== "object" || Array.isArray(schema)) return null;
    const properties = schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties)
      ? schema.properties
      : {};
    return { schema, properties, strict: schema.additionalProperties === false, schemaPath: contract.schema };
  } catch {
    return null;
  }
}

function studioContextTargetFor(info, preferred, aliases = []) {
  if (!info?.strict) return preferred;
  return [preferred, ...aliases].find((key) => Object.hasOwn(info.properties, key)) || "";
}

function studioContextMapMarkup(authoring, role, locale, selection) {
  const incomingFlows = Object.values(authoring.flows || {}).filter((flow) => flow.toRoleId === role.roleId && flow.fromRoleId && !flow.fromRoleId.startsWith("__system_"));
  const incoming = [...new Set(incomingFlows.map((flow) => flow.fromRoleId))];
  const incomingEvents = [...new Set(incomingFlows.map((flow) => flow.eventType).filter(Boolean))];
  const candidates = new Set([
    "global.task", "global.user_profile", "global.human_review.current.comment",
    "global.human_review.current.round", "global.human_review.current.previous_output.content"
  ]);
  if (role.joinMode) {
    if (role.joinMode !== "quorum_of" || Number(role.joinMin || incoming.length) >= incoming.length) {
      for (const source of incoming) for (const suffix of ["content", "event", "data"]) candidates.add(`source(${source}).${suffix}`);
    }
  } else if (incoming.length) {
    for (const source of ["direct.content", "direct.event", "direct.data"]) candidates.add(source);
  }
  const sourceLabel = (value) => {
    const roleSource = value.match(/^source\((.+)\)\.(content|event|data)$/);
    if (roleSource) {
      const labels = locale === "en"
        ? { content: "role output", event: "flow event", data: "structured data" }
        : { content: "角色输出", event: "流转事件", data: "结构化数据" };
      return `${studioRoleDisplayName(authoring, roleSource[1], locale)} · ${labels[roleSource[2]]}`;
    }
    const labels = locale === "en" ? {
      "global.task": "Current task",
      "global.user_profile": "User profile",
      "global.human_review.current.comment": "Current review comment",
      "global.human_review.current.round": "Current review round",
      "global.human_review.current.previous_output.content": "Previous role output",
      "direct.content": "Direct upstream content",
      "direct.event": "Direct upstream event",
      "direct.data": "Direct upstream data",
    } : {
      "global.task": "本次任务",
      "global.user_profile": "用户档案",
      "global.human_review.current.comment": "当前审核意见",
      "global.human_review.current.round": "当前审核轮次",
      "global.human_review.current.previous_output.content": "上轮角色输出",
      "direct.content": "直接上游内容",
      "direct.event": "直接上游事件",
      "direct.data": "直接上游数据",
    };
    return labels[value] || value;
  };
  const getPropertyPathsForBase = (base) => {
    if (base === "direct.data") {
      const upstreamId = incoming.length === 1 ? incoming[0] : "";
      if (!upstreamId) return [];
      try {
        const raw = selection?.assets?.roles?.[upstreamId]?.["output.schema.json"];
        return extractSchemaPropertyPaths(typeof raw === "string" ? JSON.parse(raw) : raw);
      } catch { return []; }
    }
    const sourceMatch = base.match(/^source\((.+)\)\.data$/);
    if (sourceMatch) {
      const upstreamId = sourceMatch[1];
      try {
        const raw = selection?.assets?.roles?.[upstreamId]?.["output.schema.json"];
        return extractSchemaPropertyPaths(typeof raw === "string" ? JSON.parse(raw) : raw);
      } catch { return []; }
    }
    if (base === "global.user_profile") {
      return [
        { path: "name", type: "string", description: locale === "en" ? "User name" : "用户姓名" },
        { path: "role", type: "string", description: locale === "en" ? "User role" : "用户身份" },
        { path: "department", type: "string", description: locale === "en" ? "Department" : "所属部门" },
        { path: "language", type: "string", description: locale === "en" ? "Language" : "首选语言" },
        { path: "preferences", type: "object", description: locale === "en" ? "User preferences" : "偏好设置" }
      ];
    }
    return [];
  };

  let targetFieldCandidates = [];
  const promptText = selection?.assets?.roles?.[role.roleId]?.["prompt.md"] || "";
  for (const match of promptText.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)) {
    const builtins = new Set(["agent", "task", "allowed_events", "user_preferences", "input", "loop_iteration"]);
    if (!builtins.has(match[1])) targetFieldCandidates.push(match[1]);
  }
  try {
    const manifest = JSON.parse(selection?.assets?.contracts || "{}");
    const contract = (manifest.contracts || []).find((c) => c.kind === "role_input" && c.match?.roleId === role.roleId);
    if (contract?.schema) {
      const contractSchemaStr = selection?.assets?.contractSchemas?.[contract.schema];
      if (contractSchemaStr) {
        const contractSchema = JSON.parse(contractSchemaStr);
        if (contractSchema.properties && typeof contractSchema.properties === "object") {
          for (const key of Object.keys(contractSchema.properties)) {
            if (/^[a-zA-Z0-9_]+$/.test(key)) targetFieldCandidates.push(key);
          }
        }
      }
    }
  } catch { /* Ignore malformed JSON during editing */ }
  targetFieldCandidates = [...new Set(targetFieldCandidates)].sort();
  const targetDatalistId = `studio-context-target-datalist-${esc(role.roleId)}`;
  const targetDatalistMarkup = targetFieldCandidates.length > 0
    ? `<datalist id="${targetDatalistId}">${targetFieldCandidates.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("")}</datalist>`
    : "";

  const datalists = [];
  if (targetDatalistMarkup) datalists.push(targetDatalistMarkup);
  for (const candidate of candidates) {
    const paths = getPropertyPathsForBase(candidate);
    if (paths.length > 0) {
      const safeId = `studio-context-paths-${esc(role.roleId)}-${candidate.replace(/[^a-zA-Z0-9_]/g, "_")}`;
      const options = paths.map((item) => {
        const label = item.description ? `${item.path} (${item.type}) · ${item.description}` : `${item.path} (${item.type})`;
        return `<option value="${esc(item.path)}">${esc(label)}</option>`;
      }).join("");
      datalists.push(`<datalist id="${safeId}">${options}</datalist>`);
    }
  }

  const candidateOptions = [...candidates].sort().map((value) => `<option value="${esc(value)}">${esc(sourceLabel(value))}</option>`).join("");
  const rows = Object.entries(role.contextMap || {}).sort(([left], [right]) => left.localeCompare(right)).map(([target, raw]) => {
    const optional = String(raw).endsWith("?");
    const selector = optional ? String(raw).slice(0, -1) : String(raw);
    const base = [...candidates].sort((left, right) => right.length - left.length).find((candidate) => selector === candidate || selector.startsWith(`${candidate}.`)) || "global.task";
    const path = selector === base ? "" : selector.slice(base.length + 1);
    const optionalAllowed = base === "direct.data" || /^source\([A-Za-z0-9._:-]+\)\.(?:content|event|data)$/.test(base) || base.startsWith("global.human_review.current");
    const pathAllowed = base === "direct.data" || base.startsWith("source(") && base.endsWith(".data") || base === "global.user_profile" || base.startsWith("global.human_review.current.previous_output");
    const safeBaseId = `studio-context-paths-${esc(role.roleId)}-${base.replace(/[^a-zA-Z0-9_]/g, "_")}`;
    const hasDatalist = getPropertyPathsForBase(base).length > 0;
    const pathDatalistAttr = hasDatalist ? ` list="${safeBaseId}"` : "";
    const pathPlaceholder = pathAllowed
      ? (locale === "en" ? "Select or enter property, e.g. issue.id" : "选择或输入属性，如 issue.id")
      : (locale === "en" ? "Not applicable" : "不可用");
    const targetListAttr = targetFieldCandidates.length > 0 ? ` list="${targetDatalistId}"` : "";

    return `<div class="studio-context-map-row" data-studio-context-row><label class="field"><span>${locale === "en" ? "Target field" : "目标字段"}</span><input data-studio-context-target value="${esc(target)}"${targetListAttr} placeholder="${locale === "en" ? "Target input key" : "输入字段名"}"></label><label class="field"><span>${locale === "en" ? "Source" : "来源"}</span><select data-studio-context-source>${candidateOptions}<option value="${esc(base)}" selected>${esc(sourceLabel(base))}</option></select></label><label class="field"><span>${locale === "en" ? "Field path" : "字段路径"}</span><input data-studio-context-path value="${esc(path)}"${pathDatalistAttr} placeholder="${esc(pathPlaceholder)}"></label><label class="field checkbox"><input type="checkbox" data-studio-context-optional ${optional ? "checked" : ""}${optionalAllowed ? "" : " disabled"}><span>${locale === "en" ? "Optional" : "可选"}</span></label><button type="button" class="icon-button" data-studio-context-remove aria-label="${locale === "en" ? "Remove mapping" : "移除映射"}" title="${locale === "en" ? "Remove mapping" : "移除映射"}">×</button></div>`;
  }).join("");
  const distinctEventInputs = incomingEvents.length > 1;
  const suggestButton = distinctEventInputs
    ? `<div class="studio-context-map-suggestion" data-studio-context-suggestion><p class="field-hint">${locale === "en" ? `Incoming events: ${incomingEvents.join(", ")}. Add explicit event fields for this Role.` : `检测到多种入站事件：${incomingEvents.join("、")}。可以为当前角色补充显式事件字段。`}</p>${role.joinMode === "quorum_of" ? `<p class="field-hint studio-context-map-warning">${locale === "en" ? "Quorum joins need declared sources before automatic mapping." : "quorum 汇聚需要先声明来源，暂不自动扩大读取范围。"}</p>` : `<div class="studio-context-map-suggestion-actions"><button type="button" class="secondary-button" data-studio-context-suggest>${locale === "en" ? "Add event mappings" : "生成入站事件映射"}</button><button type="button" class="secondary-button" data-studio-event-rules-suggest>${locale === "en" ? "Add prompt event rules" : "生成入站事件规则"}</button></div>`}</div>`
    : "";
  return `<section class="studio-inspector-section studio-context-map-editor"><h3>${locale === "en" ? "Context Map" : "上下文映射"}</h3><p class="field-hint">${locale === "en" ? "Map supported incoming values to role input fields." : "将受支持的上游值映射到角色输入字段。"}</p>${suggestButton}<div data-studio-context-rows>${rows}</div><button type="button" class="secondary-button" data-studio-context-add>${locale === "en" ? "Add mapping" : "添加映射"}</button>${datalists.join("")}</section>`;
}

function studioRoleInputContractMarkup(authoring, selection, locale) {
  const roles = Object.keys(authoring.roles || {}).sort();
  const options = roles.map((roleId) => `<option value="${esc(roleId)}">${esc(roleId)}</option>`).join("");
  return `<section class="studio-inspector-section studio-role-input-contract"><h3>${locale === "en" ? "Role input contract" : "角色输入契约"}</h3><div class="studio-inspector-fields"><label class="field"><span>${locale === "en" ? "Role" : "角色"}</span><select data-studio-role-input-contract-role>${options}</select></label><label class="field"><span>${locale === "en" ? "Schema path" : "Schema 路径"}</span><input data-studio-role-input-contract-schema value="schemas/${esc(roles[0] || "role")}-input.json"></label><button type="button" class="secondary-button" data-studio-role-input-contract-add ${roles.length ? "" : "disabled"}>${locale === "en" ? "Add role input contract" : "添加角色输入契约"}</button><p class="field-hint full">${locale === "en" ? "Creates or updates the role_input entry in the TeamVersion manifest and adds its schema to this design." : "在 TeamVersion 清单中新增或更新 role_input 项，并在当前设计中创建对应 Schema。"}</p></div></section>`;
}

function studioAuthoringFlowKey(flow) {
  const source = flow.fromRoleId === "__system_start__" ? "start" : flow.fromRoleId;
  const target = flow.toRoleId === "__system_end__" ? "end" : flow.toRoleId;
  return `${source}:${flow.eventType}:${target}`;
}

function deleteStudioAuthoringFlow(authoring, canvas, flow) {
  const nextAuthoring = structuredClone(authoring);
  const nextCanvas = structuredClone(canvas);
  delete nextAuthoring.flows[flow.flowId];
  if (flow.toRoleId !== "__system_end__") {
    const target = nextAuthoring.roles[flow.toRoleId];
    if (target?.joinSources) {
      target.joinSources = target.joinSources.filter((sourceRoleId) => sourceRoleId !== flow.fromRoleId);
    }
  }
  nextCanvas.edges = (nextCanvas.edges || []).filter((edge) => edge.id !== flow.flowId && !(
    edge.source === flow.fromRoleId && edge.target === flow.toRoleId && edge.eventType === flow.eventType
  ));
  return { authoring: nextAuthoring, canvas: nextCanvas };
}

function studioAgentProgressSummary(item, locale = "zh-CN") {
  const agentEvent = item?.agentEvent || item?.event || item;
  const type = String(agentEvent?.type || "").toLowerCase();
  const english = locale === "en";
  const toolName = agentEvent?.tool || agentEvent?.toolName || agentEvent?.name;
  const tool = toolName ? ` · ${toolName}` : "";
  if (type === "session_started") return english ? "Connected to the backend" : "已连接到底座";
  if (type === "reasoning" || type === "reasoning_delta") return english ? "Reasoning through the task…" : "正在梳理任务…";
  if (type === "text_delta") return english ? "Drafting the structured result…" : "正在形成结构化结果…";
  if (type === "tool_started" || type === "tool_invocation") return english ? `Running a backend tool${tool}…` : `正在运行底座工具${tool}…`;
  if (type === "tool_finished" || type === "tool_result") return english ? `Received the tool result${tool}` : `已收到工具结果${tool}`;
  if (type === "permission_required" || type === "permission_request") return english ? "Checking execution permission…" : "正在检查执行权限…";
  if (type === "turn_completed") return english ? "The backend returned a result" : "底座已返回结果";
  if (type === "turn_failed") return english ? "The backend reported an error" : "底座报告了错误";
  return english ? "Working through the task…" : "正在处理任务…";
}

function studioRoleWaitingSummary(item, locale = "zh-CN") {
  const english = locale === "en";
  if (item?.stage === "model_provider") return english ? "Connecting to the model service…" : "正在连接模型服务…";
  if (item?.stage === "cli_tool") return english ? "Running the backend tool…" : "正在运行底座工具…";
  return english ? "Working through the task…" : "正在处理任务…";
}

function resolveStudioSelectedFlow(authoring, selection) {
  if (selection.roleId) return null;
  if (!selection.flowKey || !selection.flowId) return null;
  const flows = Object.values(authoring.flows || {});
  const byId = flows.find((flow) => flow.flowId === selection.flowId);
  const byKey = flows.find((flow) => studioAuthoringFlowKey(flow) === selection.flowKey);
  return byId && byKey && byKey.flowId === byId.flowId ? byId : null;
}

function studioContractTargetRoleId(roleId) {
  return roleId === "__system_end__" ? "output" : roleId;
}

function getStudioFlowType(flow) {
  if (flow.fromRoleId === "__system_start__" || flow.eventType === "START") return "start";
  if (flow.toRoleId === "__system_end__") return "end";
  if (flow.runtimeOnlyErrorFlow || (typeof flow.eventType === "string" && (flow.eventType === "ERROR" || flow.eventType.startsWith("ERROR.")))) return "error";
  if (flow.eventType === "BLOCKED") return "blocked";
  if (flow.eventType === "NEEDS_REWORK") return "rework";
  if (flow.eventType === "REJECTED") return "rejected";
  if (flow.eventType === "APPROVED") return "approved";
  if (flow.eventType === "READY") return "ready";
  if (flow.condition && typeof flow.condition === "object" && Object.keys(flow.condition).length > 0) return "condition";
  return "handoff";
}

function flowColorForType(type) {
  const isDark = (typeof document !== "undefined" && document.documentElement.dataset.visualizerTheme === "dark")
    || (typeof state !== "undefined" && state.theme === "dark");
  const palettes = {
    // 黄（待办/分发类）
    start: isDark
      ? { accent: "hsl(38 92% 58%)", fill: "hsl(38 45% 18%)", nameEn: "Start dispatch", nameZh: "开始分发" }
      : { accent: "hsl(38 90% 36%)", fill: "hsl(38 60% 95%)", nameEn: "Start dispatch", nameZh: "开始分发" },
    rework: isDark
      ? { accent: "hsl(45 92% 58%)", fill: "hsl(45 45% 18%)", nameEn: "Needs rework", nameZh: "请再改改" }
      : { accent: "hsl(45 90% 36%)", fill: "hsl(45 60% 95%)", nameEn: "Needs rework", nameZh: "请再改改" },

    // 绿（成功/通过类）
    approved: isDark
      ? { accent: "hsl(142 72% 52%)", fill: "hsl(142 40% 17%)", nameEn: "Approved", nameZh: "同意" }
      : { accent: "hsl(142 70% 34%)", fill: "hsl(142 45% 94%)", nameEn: "Approved", nameZh: "同意" },
    ready: isDark
      ? { accent: "hsl(142 72% 52%)", fill: "hsl(142 40% 17%)", nameEn: "Result ready", nameZh: "准备好了" }
      : { accent: "hsl(142 70% 34%)", fill: "hsl(142 45% 94%)", nameEn: "Result ready", nameZh: "准备好了" },
    end: isDark
      ? { accent: "hsl(142 72% 52%)", fill: "hsl(142 40% 17%)", nameEn: "End delivery", nameZh: "结束交付" }
      : { accent: "hsl(142 70% 34%)", fill: "hsl(142 45% 94%)", nameEn: "End delivery", nameZh: "结束交付" },

    // 红（错误/拒绝类）
    rejected: isDark
      ? { accent: "hsl(0 75% 64%)", fill: "hsl(0 40% 18%)", nameEn: "Rejected", nameZh: "不同意" }
      : { accent: "hsl(0 70% 45%)", fill: "hsl(0 55% 95%)", nameEn: "Rejected", nameZh: "不同意" },
    blocked: isDark
      ? { accent: "hsl(15 88% 60%)", fill: "hsl(15 40% 18%)", nameEn: "Business blocked", nameZh: "办不了" }
      : { accent: "hsl(15 80% 40%)", fill: "hsl(15 55% 95%)", nameEn: "Business blocked", nameZh: "办不了" },
    error: isDark
      ? { accent: "hsl(0 80% 65%)", fill: "hsl(0 40% 18%)", nameEn: "Runtime error", nameZh: "运行时错误" }
      : { accent: "hsl(0 75% 45%)", fill: "hsl(0 55% 95%)", nameEn: "Runtime error", nameZh: "运行时错误" },

    condition: isDark
      ? { accent: "hsl(199 85% 58%)", fill: "hsl(199 40% 18%)", nameEn: "Conditional branch", nameZh: "条件分支" }
      : { accent: "hsl(199 80% 36%)", fill: "hsl(199 50% 95%)", nameEn: "Conditional branch", nameZh: "条件分支" },
    handoff: isDark
      ? { accent: "hsl(215 50% 65%)", fill: "hsl(215 30% 18%)", nameEn: "Standard handoff", nameZh: "标准流转" }
      : { accent: "hsl(215 45% 36%)", fill: "hsl(215 35% 95%)", nameEn: "Standard handoff", nameZh: "标准流转" }
  };
  return palettes[type] || palettes.handoff;
}

const STUDIO_FLOW_GLYPH_PATHS = {
  start: "M 10 9.5 L 15.5 12.5 L 10 15.5 Z",
  end: "M 9 9 L 9 17 L 10.5 17 L 10.5 14 L 15.5 11.5 L 10.5 9 Z",
  approved: "M 10.2 15.2 L 7.5 12.5 L 8.7 11.3 L 10.2 12.8 L 15.3 7.7 L 16.5 8.9 Z",
  ready: "M 10.2 15.2 L 7.5 12.5 L 8.7 11.3 L 10.2 12.8 L 15.3 7.7 L 16.5 8.9 Z",
  rejected: "M 9 10.2 L 10.2 9 L 12 10.8 L 13.8 9 L 15 10.2 L 13.2 12 L 15 13.8 L 13.8 15 L 12 13.2 L 10.2 15 L 9 13.8 L 10.8 12 Z",
  rework: "M 12 8.5 C 14.2 8.5 16 10.3 16 12.5 C 16 14.7 14.2 16.5 12 16.5 C 10.2 16.5 8.7 15.3 8.2 13.7 L 9.8 13.2 C 10.1 14.3 11 15 12 15 C 13.4 15 14.5 13.9 14.5 12.5 C 14.5 11.1 13.4 10 12 10 L 12 11.5 L 8.5 9.2 L 12 7 Z",
  blocked: "M 12 7.5 C 9.5 7.5 7.5 9.5 7.5 12 C 7.5 14.5 9.5 16.5 12 16.5 C 14.5 16.5 16.5 14.5 16.5 12 C 16.5 9.5 14.5 7.5 12 7.5 Z M 9.2 11.2 L 14.8 11.2 L 14.8 12.8 L 9.2 12.8 Z",
  error: "M 12.5 7 L 8.5 12.5 L 11.5 12.5 L 10.5 17 L 15.5 11.5 L 12.5 11.5 Z",
  condition: "M 12 8 L 16 12.5 L 12 17 L 8 12.5 Z",
  handoff: "M 8 11.7 L 13 11.7 L 11.2 9.9 L 12.4 8.7 L 16.2 12.5 L 12.4 16.3 L 11.2 15.1 L 13 13.3 L 8 13.3 Z"
};

function renderStudioFlowContractIcon(flow, authoring, contractsManifest, locale) {
  const flowType = getStudioFlowType(flow);
  const color = flowColorForType(flowType);
  const glyph = STUDIO_FLOW_GLYPH_PATHS[flowType] || STUDIO_FLOW_GLYPH_PATHS.handoff;
  const paperOutline = "M 6 3 C 4.9 3 4 3.9 4 5 L 4 19 C 4 20.1 4.9 21 6 21 L 18 21 C 19.1 21 20 20.1 20 19 L 20 9 L 14 3 Z";

  let manifest = { version: 1, contracts: [] };
  if (typeof contractsManifest === "string") {
    try { manifest = JSON.parse(contractsManifest); } catch {}
  } else if (contractsManifest && typeof contractsManifest === "object") {
    manifest = contractsManifest;
  }
  const flowContract = Array.isArray(manifest.contracts)
    ? manifest.contracts.find((item) => item?.kind === "flow" && item.match?.fromRoleId === flow.fromRoleId && item.match?.eventType === flow.eventType && item.match?.toRoleId === studioContractTargetRoleId(flow.toRoleId))
    : null;
  const hasSchema = Boolean(flowContract?.schema);
  const badgeTitle = hasSchema
    ? (locale === "en" ? `Schema contract bound: ${flowContract.schema}` : `已绑定契约 Schema: ${flowContract.schema}`)
    : "";
  const badge = hasSchema
    ? `<span class="flow-contract-badge" title="${esc(badgeTitle)}"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true"><path d="M6 1.5l3.5 1.5v3c0 2.2-1.7 3.8-3.5 4.5-1.8-.7-3.5-2.3-3.5-4.5V3L6 1.5z"/><path d="M4.5 6l1 1 2-2"/></svg></span>`
    : "";

  const typeLabel = locale === "en" ? color.nameEn : color.nameZh;
  return `<span class="studio-flow-contract-icon" style="--flow-accent:${color.accent};--flow-fill:${color.fill}" title="${esc(typeLabel)}" aria-hidden="true"><svg class="flow-contract-svg" viewBox="0 0 24 24" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="${paperOutline} ${glyph}" fill="currentColor"/><path d="M 14 3 L 14 8.5 C 14 8.8 14.2 9 14.5 9 L 20 9 Z" fill="currentColor" opacity="0.55"/></svg>${badge}</span>`;
}

function markStudioGraphReady(stage) {
  stage?.closest(".page-frame")?.querySelector(":scope > .page-frame-body")?.removeAttribute("data-layout-scroll");
}

const studioActiveRunStorageKey = "ogs.studio.activeSimulation";
function readStudioActiveRun() {
  try { return JSON.parse(window.sessionStorage.getItem(studioActiveRunStorageKey) || "null"); }
  catch { return null; }
}
function writeStudioActiveRun(run) {
  try { window.sessionStorage.setItem(studioActiveRunStorageKey, JSON.stringify(run)); }
  catch { /* Storage may be unavailable in restricted browser contexts. */ }
}
function clearStudioActiveRun(simulationId) {
  const active = readStudioActiveRun();
  if (simulationId && active?.simulationId !== simulationId) return;
  try { window.sessionStorage.removeItem(studioActiveRunStorageKey); } catch { /* Ignore unavailable storage. */ }
}
const studioProgressSubscriptions = new Map();
async function resumeStudioProgress(teamVersionId, stage, graph, debugPanel, setDebugView, syncDebugRunButton, setEditorState, pageRequest, authoring = {}) {
  const active = readStudioActiveRun();
  const currentSubscription = active?.simulationId && studioProgressSubscriptions.get(active.simulationId);
  if (!active?.simulationId || active.teamVersionId !== teamVersionId || currentSubscription?.isConnected) return;
  const subscription = active.simulationId;
  const endpoint = `/api/v2/teams/${encodeURIComponent(active.teamId)}/versions/${encodeURIComponent(teamVersionId)}/simulations/${encodeURIComponent(subscription)}`;
  syncDebugRunButton("checking");
  let initialDetail;
  try {
    const detailResponse = await pageFetch(endpoint);
    initialDetail = await detailResponse.json();
    if (!detailResponse.ok) {
      clearStudioActiveRun(subscription);
      state.studioActiveRun = null;
      if (detailResponse.status === 404) syncDebugRunButton("idle");
      else {
        syncDebugRunButton("unknown");
        setEditorState(state.locale === "en" ? "Unable to confirm the previous debug run. Refresh to retry." : "无法确认上次调试状态，请刷新页面后重试。");
      }
      return;
    }
  } catch {
    clearStudioActiveRun(subscription);
    state.studioActiveRun = null;
    syncDebugRunButton("unknown");
    setEditorState(state.locale === "en" ? "Unable to confirm the previous debug run. Refresh to retry." : "无法确认上次调试状态，请刷新页面后重试。");
    return;
  }
  if (!stage.isConnected || (pageRequest && !isCurrentRequest(pageRequest))) return;
  if (!["running", "stopping"].includes(initialDetail.simulation?.status)) {
    clearStudioActiveRun(subscription);
    state.studioActiveRun = null;
    syncDebugRunButton("terminal");
    return;
  }
  studioProgressSubscriptions.set(subscription, stage);
  state.studioActiveRun = active;
  setDebugView("run");
  syncDebugRunButton(initialDetail.simulation.status === "stopping" ? "stopping" : "running");
  state.teamStudioDialog?.("run");
  const result = debugPanel?.querySelector("#team-simulation-result");
  if (result && !result.querySelector(".team-debug-transcript")) {
    result.innerHTML = `<div class="team-simulation-result"><div class="panel-head"><strong>${state.locale === "en" ? "Debug trace" : "调试过程"}</strong><span class="status-chip running">${esc(studioSimulationStatus("running"))}</span></div><div class="team-debug-transcript-wrap"><ol class="team-debug-transcript" aria-live="polite"></ol><button type="button" class="team-debug-new-messages" hidden>${state.locale === "en" ? "↓ New messages" : "↓ 有新消息"}</button></div><p class="form-hint">${state.locale === "en" ? "This run continues in the current tab. Use Stop to end it." : "调试会在当前标签页继续运行；点击“停止”可结束任务。"}</p>${studioRuntimeAuditDrawerMarkup(state.locale)}</div>`;
  }
  const transcriptList = result?.querySelector(".team-debug-transcript");
  const transcriptFollow = bindStudioTranscriptSmartScroll(result);
  const roleName = (roleId) => studioRoleDisplayName(authoring, roleId, state.locale) || roleId;
  bindStudioRuntimeAuditDrawer(result, graph, roleName);
  const restoredCards = new Map();
  const pendingHandoffs = new Map();
  const connected = () => stage.isConnected;
  try {
    const simulationInput = debugPanel?.querySelector("#team-simulation-input");
    if (simulationInput) simulationInput.value = initialDetail.simulation?.input || "";
    appendStudioUserPrompt(transcriptList, initialDetail.simulation?.input, initialDetail.simulation?.createdAt || Date.now());
    if (initialDetail.simulation?.mode) {
      const mode = debugPanel?.querySelector(`input[name="studioSimulationMode"][value="${CSS.escape(initialDetail.simulation.mode)}"]`);
      if (mode) mode.checked = true;
    }
    let cursor = 0;
    const transcript = [];
    while (connected() && (!pageRequest || isCurrentRequest(pageRequest))) {
      const response = await pageFetch(`${endpoint}/events?afterCursor=${cursor}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to resume Studio debug progress.");
      const incoming = runtimeEventsFromPayload(payload);
      transcript.push(...incoming);
      cursor = Number(payload.cursor || cursor);
      graph.setRuntimeProgress(transcript);
      const followProgress = transcriptList && transcriptList.scrollHeight - transcriptList.scrollTop - transcriptList.clientHeight <= 56;
      for (const event of incoming) {
        if (event.type === "flow.activated") {
          appendStudioRuntimeHandoff(restoredCards, event, roleName, pendingHandoffs);
          continue;
        }
        if (event.fromRoleId === "__system_start__" || event.toRoleId === "__system_end__" || event.eventType === "START") continue;
        const roleId = event.roleId || event.toRoleId || event.fromRoleId || "system";
        const key = event.executionId || `${roleId}:${event.branchId || ""}:${event.loopIteration || 1}`;
        let item = restoredCards.get(key);
        if (!item) {
          const template = document.createElement("template");
          template.innerHTML = studioRuntimeRoleCardMarkup({ event, roleName: roleName(roleId), authoring, auditIndex: transcript.length - incoming.length });
          item = template.content.firstElementChild;
          if (!item) continue;
          item.dataset.executionKey = key;
          transcriptList?.append(item);
          restoredCards.set(key, item);
          for (const handoff of pendingHandoffs.get(roleId) || []) appendStudioRuntimeHandoff(restoredCards, handoff, roleName, pendingHandoffs);
          pendingHandoffs.delete(roleId);
        }
        item._studioAuditItem = { ...(item._studioAuditItem || {}), ...event };
        if (event.type === "agent_event") {
          item.dataset.status = "working";
          const statusSpan = item.querySelector(".team-debug-time-status") || item.querySelector("header span");
          if (statusSpan) statusSpan.textContent = studioAgentProgressSummary(event, state.locale);
          continue;
        }
        if (event.type === "role_waiting" || event.type === "role.started") {
          item.dataset.status = "working";
          const statusSpan = item.querySelector(".team-debug-time-status") || item.querySelector("header span");
          if (statusSpan) statusSpan.textContent = studioRoleWaitingSummary(event, state.locale);
          continue;
        }
        const detail = event.failure || event.stdout || event.stdoutPreview || event.content || event.reason || event.eventType || "";
        if (detail) {
          const body = item.querySelector(".team-debug-bubble-body");
          const messageValue = event.stdout || (typeof detail === "string" && /^\s*event\s*=\s*[^|]+?\s*\|\s*content\s*=\s*[\s\S]*$/i.test(detail)
            ? detail
            : { event: event.eventType, content: detail });
          body.innerHTML = studioTranscriptBodyMarkup(messageValue);
          bindStudioMessageMore(body);
        }
      }
      bindStudioRuntimeAuditDrawer(result, graph, roleName);
      if (followProgress && incoming.length) {
        transcriptList.dataset.hasPendingMessages = "false";
        transcriptList.scrollTop = transcriptList.scrollHeight;
      } else if (incoming.length) transcriptFollow?.showPendingMessages();
      setEditorState(state.locale === "en" ? "Studio debug run in progress…" : "Studio 调试运行中…");
      if (payload.done) {
        const detailResponse = await pageFetch(endpoint);
        const detailPayload = await detailResponse.json();
        const simulation = detailPayload.simulation || {};
        const finalState = detailPayload.state || {};
        mergeStudioAuditTrail(restoredCards, finalState.auditTrail);
        const output = finalState.finalOutputsByRoleId
          ? Object.entries(finalState.finalOutputsByRoleId).flatMap(([roleId, outputs]) => (outputs || []).map((entry) => `${roleId}: ${entry.content || JSON.stringify(entry.data || {})}`)).join("\n\n")
          : studioSimulationErrorText(finalState.error || simulation.failureSummary || "");
        const status = simulation.status || "completed";
        const statusChip = result?.querySelector(".team-simulation-result .status-chip");
        if (statusChip) {
          statusChip.className = `status-chip ${esc(status)}`;
          statusChip.textContent = studioSimulationStatus(status);
        }
        result?.querySelector(".team-simulation-result > .form-hint")?.remove();
        let evidenceEntries = [];
        try {
          const evidenceResponse = await pageFetch(`${endpoint}/evidence`);
          if (evidenceResponse.ok) {
            const evidencePayload = await evidenceResponse.json();
            evidenceEntries = (Array.isArray(evidencePayload.entries) ? evidencePayload.entries : []).filter(isStudioEvidenceEntryVisible);
          }
        } catch {
          // Keep the restored transcript summary available when evidence listing fails.
        }
        const auditTrail = finalState.auditTrail || [];
        const participantCount = new Set(auditTrail
          .filter((item) => item.roleId && String(item.status || "").toLowerCase() !== "noop")
          .map((item) => item.roleId)).size;
        transcriptList?.insertAdjacentHTML("beforeend", studioCollaborationSummaryMarkup({
          input: initialDetail.simulation?.input || "",
          participantCount,
          transitionCount: transcript.filter((item) => item.type === "flow.activated").length,
          output: output || (state.locale === "en" ? "No final output was produced." : "没有生成最终结果。"),
          evidenceEntries,
          evidenceHref: studioEvidenceBrowserUrl(teamVersionId, subscription, active.teamId),
          statusLabel: studioSimulationStatus(status),
          statusClass: status === "completed" && output ? "completed" : "warning"
        }));
        const summary = transcriptList?.lastElementChild;
        bindStudioMessageMore(summary);
        if (transcriptList) transcriptList.scrollTo({ top: transcriptList.scrollHeight, behavior: "smooth" });
        clearStudioActiveRun(subscription);
        state.studioActiveRun = null;
        syncDebugRunButton("terminal");
        setEditorState(state.locale === "en" ? "Studio debug run completed." : "Studio 调试运行已结束。");
        return;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 600));
    }
  } catch (error) {
    if (!isAbort(error)) console.warn("Unable to resume Studio debug progress", error);
  } finally {
    if (studioProgressSubscriptions.get(subscription) === stage) studioProgressSubscriptions.delete(subscription);
  }
}

async function renderProjectGraph(projectId, stageId = "project-graph-stage", readOnly = false, pageRequest = state.activeRequest) {
  if (pageRequest && !isCurrentRequest(pageRequest)) return;
  const stage = $("#" + stageId);
  if (!stage) return;
  trackStudioGraphRoot(stage);
  const editorStatusCopy = {
    "有未保存的下游顺序修改": "Unsaved transition-order changes.",
    "有未保存的专业配置修改": "Unsaved execution settings.",
    "有未保存的上下文映射修改": "Unsaved context-map changes.",
    "有未保存的流程契约修改": "Unsaved transition-contract changes.",
    "交接契约 JSON 无效，请修正后再编辑。": "The transition-contract JSON is invalid. Fix it before editing.",
    "交接契约必须包含 version: 1 和 contracts 数组。": "The transition contract must contain version: 1 and a contracts array.",
    "请输入本次模拟的任务内容": "Enter a task to debug.",
    "请先保存未提交的图谱修改，再运行模拟": "Save the unsaved graph changes before starting a debug run.",
    "请先点击图谱工具栏中的“保存”保存未提交的图谱修改，再开始调试。": "Save the unsaved graph changes from the graph toolbar before starting a debug run.",
    "正在运行 Studio 模拟…": "Studio debug run in progress…"
  };
  const setEditorState = (message) => {
    const status = $("#project-design-status");
    if (!status) return;
    const text = state.locale === "en" ? editorStatusCopy[message] || message : message;
    let messageSpan = status.querySelector(".studio-graph-status-text");
    if (!messageSpan) {
      messageSpan = document.createElement("span");
      messageSpan.className = "studio-graph-status-text";
      const projectStatus = status.querySelector(".project-status") || status.parentElement?.querySelector(":scope > .project-status");
      status.replaceChildren(messageSpan);
      if (projectStatus) status.append(document.createTextNode(" · "), projectStatus);
    }
    messageSpan.textContent = text;
  };
  const showLoading = (message) => {
    stage.setAttribute("aria-busy", "true");
    stage.innerHTML = '<div class="studio-graph-loading" role="status" aria-live="polite"><span class="studio-graph-loading-spinner" aria-hidden="true"></span><span>' + esc(message) + '</span><span class="studio-graph-loading-track" aria-hidden="true"><i></i></span></div>';
    setEditorState(message);
  };
  showLoading(state.locale === "en" ? "Preparing graph editor…" : "正在准备图谱编辑器…");
  try {
    await ensureStudioGraphBundle();
  } catch (error) {
    stage.removeAttribute("aria-busy");
    stage.textContent = error.message || "Studio graph engine is unavailable.";
    showStudioErrorDialog(error.message || (state.locale === "en" ? "Unable to load the graph editor." : "图谱编辑器加载失败。"));
    return;
  }
  if (!stage.isConnected || (pageRequest && !isCurrentRequest(pageRequest))) return;
  if (!window.OGSStudioGraphBundle?.mountStudioX6Bridge) {
    const message = state.locale === "en" ? "Graph editor is unavailable. Reload the page and try again." : "图谱编辑器不可用，请刷新页面后重试。";
    stage.removeAttribute("aria-busy");
    stage.textContent = message;
    showStudioErrorDialog(message);
    return;
  }
  try {
    showLoading(state.locale === "en" ? "Loading team structure…" : "正在读取团队结构…");
    const response = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}/design?locale=${encodeURIComponent(state.locale)}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Unable to load the project graph.");
    if (!stage.isConnected || (pageRequest && !isCurrentRequest(pageRequest))) return;
    if (readOnly) {
      const graph = mountStudioGraph(stage, {
        mode: "run-diagnosis",
        viewModel: payload.viewModel,
        readOnly: true,
        showTopologyOrder: false,
        showTechnicalDetails: false,
        initialLayoutMode: "flow",
        defaultAutoLayout: true,
        defaultAutoLayoutRequestId: 1,
        labels: graphLabels[state.locale],
        onToggleFullscreen: async () => {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await stage.requestFullscreen();
        }
      });
      stage.removeAttribute("aria-busy");
      markStudioGraphReady(stage);
      return graph;
    }
    let authoring = payload.authoring;
    let canvas = payload.canvas;
    let projectDigest = payload.saveSnapshotDigest || payload.teamVersionDigest;
    let dirty = false;
    state.isTeamGraphDirty = () => dirty;
    let selection = { roleId: "", flowKey: "", flowId: "", assets: { roles: {}, contracts: "" } };
    const workbench = stage.closest(".studio-design-workbench");
    const inspector = $("#studio-property-inspector");
    let assetDrawer = workbench?.querySelector("#studio-asset-drawer");
    const debugPanel = workbench?.querySelector("#team-debug-dialog");
    const setDebugView = (view) => {
      const next = view === "run" ? "run" : "config";
      debugPanel?.querySelectorAll("[data-debug-view]").forEach((tab) => {
        const active = tab.dataset.debugView === next;
        tab.setAttribute("aria-selected", String(active));
        tab.classList.toggle("active", active);
      });
      debugPanel?.querySelectorAll("[data-debug-view-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.debugViewPanel !== next;
      });
    };
    const syncDebugRunButton = (status = "idle") => {
      const button = debugPanel?.querySelector("#team-simulation-run");
      const stateLabel = debugPanel?.querySelector("[data-debug-run-state]");
      if (!button) return;
      const running = status === "running" || status === "stopping";
      button.dataset.running = String(running);
      button.classList.toggle("danger-button", running);
      button.classList.toggle("is-stopping", status === "stopping");
      button.dataset.debugState = status;
      button.disabled = status === "stopping" || status === "checking" || status === "unknown";
      button.textContent = status === "stopping"
        ? (state.locale === "en" ? "Stopping…" : "正在停止…")
        : status === "checking"
          ? (state.locale === "en" ? "Checking run…" : "正在确认运行状态…")
          : status === "unknown"
            ? (state.locale === "en" ? "Refresh to check status" : "刷新以确认状态")
        : running
          ? (state.locale === "en" ? "Stop" : "停止")
          : status === "terminal"
            ? (state.locale === "en" ? "Debug again" : "重新调试")
            : (state.locale === "en" ? "Start debug run" : "开始调试");
      button.setAttribute("aria-label", button.textContent);
      if (stateLabel) stateLabel.textContent = running
        ? (status === "stopping" ? (state.locale === "en" ? "stopping" : "正在停止") : (state.locale === "en" ? "running" : "运行中"))
        : "";
    };
    const assetToggle = () => workbench?.querySelector("[data-studio-graph-action='assets']");
    let assetListView = assetDrawer?.querySelector("#studio-assets-list-view");
    let propertyView = assetDrawer?.querySelector("#studio-assets-property-view");
    let globalView = assetDrawer?.querySelector("#studio-assets-global");
    let assetBack = assetDrawer?.querySelector("[data-studio-assets-back]");
    let assetPanelView = "list";
    let commandDismissRequest = 0;
    let runtimePanelStyleSnapshot = null;
    let runtimeWorkbenchClassSnapshot = null;
    let runtimeGraphPanelClassSnapshot = null;
    let runtimeDebugPanelClassSnapshot = null;
    let runtimeConfigPanelClassSnapshot = null;
    let runtimeConfigPanelAriaHiddenSnapshot = null;
    let runtimeConfigPanelAriaReadonlySnapshot = null;
    let runtimeConfigEditorActionsHiddenSnapshot = null;
    let runtimeConfigHintTextSnapshot = null;
    const runtimeConfigFieldState = new WeakMap();
    let runtimeMicroOpen = true;
    let runtimeSidePanel = "debug";
    let syncRuntimeDualCore = null;
    let switchStudioSidePanel = null;
    const setRuntimeConfigReadOnly = (readOnly) => {
      if (!assetDrawer) return;
      assetDrawer.classList.toggle("is-runtime-config-readonly", readOnly);
      assetDrawer.setAttribute("aria-readonly", String(readOnly));
      const editorActions = assetDrawer.querySelector(".studio-asset-editor-actions");
      if (editorActions) editorActions.hidden = readOnly;
      assetDrawer.querySelectorAll("input, select, textarea, [contenteditable='true']").forEach((field) => {
        if (field.matches("input[type='search']")) return;
        if (readOnly && !runtimeConfigFieldState.has(field)) {
          runtimeConfigFieldState.set(field, {
            disabled: field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement ? field.disabled : null,
            contenteditable: field instanceof HTMLElement ? field.getAttribute("contenteditable") : null
          });
        }
        const snapshot = runtimeConfigFieldState.get(field);
        if (field instanceof HTMLElement && field.getAttribute("contenteditable") === "true") field.setAttribute("contenteditable", readOnly ? "false" : (snapshot?.contenteditable || "true"));
        if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) field.disabled = readOnly ? true : Boolean(snapshot?.disabled);
      });
      const hint = assetDrawer.querySelector(".studio-asset-editor-actions .form-hint");
      if (hint && readOnly) hint.textContent = state.locale === "en" ? "Read-only snapshot used by this debug run." : "当前查看的是本次调试使用的只读团队版本快照。";
      if (hint && !readOnly && runtimeConfigHintTextSnapshot != null) hint.textContent = runtimeConfigHintTextSnapshot;
    };
    const showAssetPanel = (view = "list", { focusInspector = true } = {}) => {
      assetDrawer ||= workbench?.querySelector("#studio-asset-drawer");
      if (!assetDrawer) return;
      assetListView ||= assetDrawer.querySelector("#studio-assets-list-view");
      propertyView ||= assetDrawer.querySelector("#studio-assets-property-view");
      globalView ||= assetDrawer.querySelector("#studio-assets-global");
      assetBack ||= assetDrawer.querySelector("[data-studio-assets-back]");
      assetPanelView = view;
      const buildPanel = workbench?.querySelector("#team-build-panel");
      const currentDebugPanel = workbench?.querySelector("#team-debug-dialog");
      if (isCompactPanelViewport()) {
        buildPanel?.classList.remove("is-open");
        buildPanel?.setAttribute("aria-hidden", "true");
        currentDebugPanel?.classList.remove("is-open");
        currentDebugPanel?.setAttribute("aria-hidden", "true");
        workbench?.querySelector('[data-studio-graph-action="debug-run"]')?.setAttribute("aria-expanded", "false");
      }
      if (workbench?.classList.contains("is-runtime-dual-core") && switchStudioSidePanel) {
        switchStudioSidePanel("config");
        return;
      }
      assetDrawer.classList.add("is-open");
      workbench?.studioSyncPanelDockLayout?.("asset");
      assetToggle()?.setAttribute("aria-expanded", "true");
      assetDrawer.setAttribute("aria-hidden", "false");
      const showProperties = view === "properties";
      if (assetListView) assetListView.hidden = showProperties;
      if (propertyView) propertyView.hidden = !showProperties;
      if (assetBack) assetBack.hidden = !showProperties;
      if (showProperties && focusInspector) inspector?.querySelector("input,select,textarea,button")?.focus({ preventScroll: true });
    };
    workbench?.addEventListener("studio-assets-show", (event) => showAssetPanel(event.detail?.view || "list"));
    workbench?.addEventListener("studio-global-settings-saved", (event) => {
      const { authoring: savedAuthoring, teamVersionDigest, assets } = event.detail || {};
      if (!savedAuthoring) return;
      const stagedAssets = selection.assets;
      authoring = savedAuthoring;
      projectDigest = teamVersionDigest || projectDigest;
      selection.assets = { ...assets, roles: stagedAssets.roles, executionBindings: stagedAssets.executionBindings };
      workbench._studioCurrentTeamSnapshot = { authoring, assets: selection.assets, teamVersionDigest: projectDigest };
      updateStudioGraph?.update({ authoring, viewModel: undefined, historyContext: captureEditorHistoryContext() });
      renderInspector();
      renderAssetNavigator();
      setEditorState(state.locale === "en" ? "Global configuration saved." : "全局配置已保存。");
    });
    workbench?.addEventListener("studio-command-dismiss", () => {
      updateStudioGraph?.update({ dismissCommandFormRequest: ++commandDismissRequest });
    });
    const pendingRoleAssets = new Set();
    const pendingContractSchemas = new Set();
    let contractsDirty = false;
    let modelSelectionDirty = false;
    let editorHistoryRevision = 0;
    let editorHistoryFieldActive = false;
    const captureEditorHistoryContext = () => JSON.parse(JSON.stringify({
      assets: selection.assets,
      pendingRoleAssets: [...pendingRoleAssets],
      pendingContractSchemas: [...pendingContractSchemas],
      contractsDirty,
      modelSelectionDirty
    }));
    const recordEditorHistory = () => updateStudioGraph?.update({
      historyContext: captureEditorHistoryContext(),
      historyEvent: { id: ++editorHistoryRevision, kind: "push-before-replace", label: "Edit team properties" }
    });
    selection.assets = payload.saveSnapshotAssets;
    workbench._studioCurrentTeamSnapshot = { authoring, assets: selection.assets, teamVersionDigest: projectDigest };
    // The global repository is a source of verified snapshots only. Copying
    // them into the draft assets keeps TeamVersion bindings independent from
    // later repository edits and leaves Runtime with one local V2 fact source.
    try {
      const harnessResponse = await pageFetch("/api/v2/harness/templates");
      const harnessPayload = await harnessResponse.json();
      if (harnessResponse.ok) {
        const verifiedTemplates = (harnessPayload.templates || []).filter((item) => item.status === "verified");
        selection.assets.executionBindings ||= { ogsContractVersion: 2, schemaVersion: 1, harnessTemplates: {}, roles: {} };
        selection.assets.executionBindings.harnessTemplates ||= {};
        for (const item of verifiedTemplates) {
          const template = item.template || item;
          if (template?.templateId && !selection.assets.executionBindings.harnessTemplates[template.templateId]) {
            selection.assets.executionBindings.harnessTemplates[template.templateId] = {
              ogsContractVersion: 2,
              schemaVersion: 1,
              kind: "harness",
              templateId: template.templateId,
              backend: template.backend,
              model: template.model,
              ...(template.preset ? { preset: template.preset } : {}),
              allowedTools: Array.isArray(template.allowedTools) ? [...template.allowedTools] : [],
              environment: template.environment
            };
          }
        }
      }
    } catch {
      // Existing TeamVersion snapshots remain usable when the repository is offline.
    }
    let discoveredModels = [];
    try {
      const modelResponse = await pageFetch("/api/v2/platform/models");
      const modelPayload = await modelResponse.json();
      if (modelResponse.ok) discoveredModels = modelPayload.models || [];
    } catch { /* The design editor remains available when model discovery is offline. */ }
    let studioRoleTemplatesByCommandId = new Map();
    let studioSourceRolesByCommandId = new Map();
    let studioRolePackages = { rolePackages: [] };
    try {
      const templateResponse = await pageFetch("/api/v2/studio/role-repository");
      const templatePayload = await templateResponse.json();
      if (templateResponse.ok) {
        const templates = templatePayload.templates || [];
        const latestTemplates = new Map();
        for (const template of templates) {
          const current = latestTemplates.get(template.roleId);
          if (!current || String(template.createdAt || "") > String(current.createdAt || "")) latestTemplates.set(template.roleId, template);
        }
        studioRolePackages.rolePackages = [...latestTemplates.values()].map((template) => ({
          roleId: template.roleId,
          name: template.name,
          description: template.description,
          status: template.assets?.includes("role.json") && template.assets?.includes("prompt.md") ? "ok" : "incomplete",
          hasRoleJson: template.assets?.includes("role.json"),
          hasPrompt: template.assets?.includes("prompt.md"),
          hasOutputSchema: template.assets?.includes("output.schema.json"),
          source: "OGS Studio role repository"
        }));
        for (const template of latestTemplates.values()) studioRoleTemplatesByCommandId.set(template.roleId, template);
        const requested = new URLSearchParams(location.search);
        const templateId = requested.get("roleTemplate");
        const versionId = requested.get("version");
        const targetRoleId = requested.get("roleId");
        const selectedTemplate = templates.find((template) => template.roleId === templateId && template.versionId === versionId);
        if (selectedTemplate && /^[a-z][a-z0-9_-]{0,79}$/.test(targetRoleId || "")) {
          studioRolePackages.rolePackages = studioRolePackages.rolePackages.filter((item) => item.roleId !== selectedTemplate.roleId);
          studioRolePackages.rolePackages.push({
            roleId: targetRoleId,
            name: selectedTemplate.name,
            description: selectedTemplate.description,
            status: selectedTemplate.assets?.includes("role.json") && selectedTemplate.assets?.includes("prompt.md") ? "ok" : "incomplete",
            hasRoleJson: selectedTemplate.assets?.includes("role.json"),
            hasPrompt: selectedTemplate.assets?.includes("prompt.md"),
            hasOutputSchema: selectedTemplate.assets?.includes("output.schema.json"),
            source: "OGS Studio role repository"
          });
          studioRoleTemplatesByCommandId.set(targetRoleId, selectedTemplate);
        }
      }
    } catch { /* A missing optional shared catalog must not block team design. */ }
    try {
      const sourcesResponse = await pageFetch("/api/v2/studio/role-sources");
      const sourcesPayload = await sourcesResponse.json();
      if (sourcesResponse.ok) {
        for (const source of sourcesPayload.sources || []) for (const sourceRole of source.roles || []) {
          if (sourceRole.status !== "ready") continue;
          let hash = 2166136261;
          for (const character of `${source.sourceId}/${sourceRole.roleId}`) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
          const roleId = `source-${(hash >>> 0).toString(36)}`;
          if (studioRolePackages.rolePackages.some((item) => item.roleId === roleId)) continue;
          studioRolePackages.rolePackages.push({
            roleId,
            name: sourceRole.name,
            description: sourceRole.description,
            status: "ok",
            hasRoleJson: true,
            hasPrompt: true,
            hasOutputSchema: true,
            source: `${source.name || source.sourceId} · ${sourceRole.category || "role"}`
          });
          studioSourceRolesByCommandId.set(roleId, { sourceId: source.sourceId, roleKey: sourceRole.roleId, commit: sourceRole.commit || source.commit });
        }
      }
    } catch { /* Source roles are optional; installed role packages remain available. */ }
    const renderInspector = () => {
      if (!inspector) return;
      const selectedRole = selection.roleId ? authoring.roles?.[selection.roleId] : undefined;
      inspector.innerHTML = selectedRole
        ? studioV2RoleInspectorMarkup(authoring, selectedRole, selection, state.locale, discoveredModels)
        : studioPropertyInspectorMarkup(authoring, selection, state.locale, discoveredModels);
      if (selectedRole) {
        inspector.insertAdjacentHTML("beforeend", studioRouteOrderMarkup(authoring, selectedRole, state.locale));
        inspector.insertAdjacentHTML("beforeend", studioContextMapMarkup(authoring, selectedRole, state.locale, selection));
      }
      if (!selectedRole && !selection.roleId && !selection.flowId && !selection.flowKey) inspector.insertAdjacentHTML("beforeend", studioRoleInputContractMarkup(authoring, selection, state.locale));
      localizeStudioInspector(inspector, state.locale);
      inspector.querySelectorAll("[data-studio-contract-schema]").forEach((element) => {
        element.addEventListener("input", () => updateInspector(element));
      });
    };
    const updateRouteOrderPresentation = (list) => {
      const rows = [...list.querySelectorAll("[data-studio-route-order-item]")];
      rows.forEach((row, index) => {
        row.setAttribute("aria-posinset", String(index + 1));
        row.querySelector("[data-studio-route-order-position]").textContent = String(index + 1);
        row.querySelector('[data-studio-route-order-move="up"]').disabled = index === 0;
        row.querySelector('[data-studio-route-order-move="down"]').disabled = index === rows.length - 1;
      });
      const role = authoring.roles[selection.roleId];
      if (role) role.routeOrder = rows.map((row) => row.dataset.studioRouteOrder);
    };
    const moveRouteOrderRow = (row, direction) => {
      const list = row.closest("[data-studio-route-order-list]");
      if (!list) return false;
      const sibling = direction === "up" ? row.previousElementSibling : row.nextElementSibling;
      if (!sibling) return false;
      recordEditorHistory();
      if (direction === "up") list.insertBefore(row, sibling);
      else list.insertBefore(sibling, row);
      updateRouteOrderPresentation(list);
      markDesignDirty("有未保存的下游顺序修改");
      return true;
    };
    inspector?.addEventListener("dragstart", (event) => {
      const row = event.target.closest("[data-studio-route-order-item]");
      if (!row) return;
      recordEditorHistory();
      row.classList.add("is-dragging");
      event.dataTransfer?.setData("text/plain", row.dataset.studioRouteOrder || "");
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    inspector?.addEventListener("dragover", (event) => {
      const target = event.target.closest("[data-studio-route-order-item]");
      const dragging = inspector.querySelector("[data-studio-route-order-item].is-dragging");
      if (!target || !dragging || target === dragging) return;
      event.preventDefault();
      const bounds = target.getBoundingClientRect();
      const after = event.clientY > bounds.top + bounds.height / 2;
      target.parentElement.insertBefore(dragging, after ? target.nextSibling : target);
    });
    inspector?.addEventListener("drop", (event) => {
      const list = event.target.closest("[data-studio-route-order-list]");
      if (!list) return;
      event.preventDefault();
      const dragging = list.querySelector("[data-studio-route-order-item].is-dragging");
      if (!dragging) return;
      dragging.classList.remove("is-dragging");
      updateRouteOrderPresentation(list);
      markDesignDirty("有未保存的下游顺序修改");
    });
    inspector?.addEventListener("dragend", (event) => {
      const row = event.target.closest("[data-studio-route-order-item]");
      if (row) row.classList.remove("is-dragging");
    });
    const renderAssetNavigator = () => {
      const roleList = workbench?.querySelector("#studio-assets-roles");
      const flowList = workbench?.querySelector("#studio-assets-flows");
      if (!roleList || !flowList) return;
      const roles = Object.values(authoring.roles || {});
      const flows = Object.values(authoring.flows || {});
      const teamKey = authoring.system?.systemId || "ogs";
      const avatarSet = authoring.system?.avatarSet || "";
      roleList.innerHTML = `<label class="studio-asset-search"><span class="sr-only">${state.locale === "en" ? "Search roles" : "搜索角色"}</span><input type="search" placeholder="${state.locale === "en" ? "Search roles" : "搜索角色"}"></label>${roles.map((role) => { const color = roleColorForId(role.roleId); const binding = selection.assets?.executionBindings?.roles?.[role.roleId]; const template = binding?.harnessTemplate || role.harnessTemplate || ""; const backend = role.backend || (role.modelRef ? role.modelRef.split("/", 1)[0] : ""); const badge = backend ? `<span class="role-avatar-badge" title="${esc(backend)}">${renderBackendIcon(backend, { size: 10 })}</span>` : ""; return `<button type="button" class="studio-asset-row" data-studio-asset-role="${esc(role.roleId)}" aria-current="${selection.roleId === role.roleId ? "true" : "false"}"><span class="studio-role-avatar" style="--role-accent:${color.accent}" aria-hidden="true"><img src="${esc(studioRoleAvatarDataUri(teamKey, role.roleId, 0, avatarSet))}" alt="">${badge}</span><span><strong>${esc(studioRoleDisplayName(authoring, role.roleId, state.locale))}</strong><small>${esc(role.roleId)} · ${esc(template || (state.locale === "en" ? "No Harness" : "未绑定 Harness"))}</small></span></button>`; }).join("") || `<p class="empty-note">${state.locale === "en" ? "No roles yet." : "尚无角色。"}</p>`}`;
      roleList.querySelectorAll("[data-studio-asset-role]").forEach((button) => {
        const role = roles.find((item) => item.roleId === button.dataset.studioAssetRole);
        const binding = selection.assets?.executionBindings?.roles?.[role?.roleId];
        const label = binding?.harnessTemplate || role?.harnessTemplate || (state.locale === "en" ? "No Harness" : "未绑定 Harness");
        const description = role?.description || role?.summary;
        button.querySelector("small").textContent = description ? `${label} · ${description}` : label;
      });
      flowList.innerHTML = `<label class="studio-asset-search"><span class="sr-only">${state.locale === "en" ? "Search flows" : "搜索流程"}</span><input type="search" placeholder="${state.locale === "en" ? "Search flows" : "搜索流程"}"></label>${flows.map((flow) => { const flowKey = studioAuthoringFlowKey(flow); const fromLabel = studioRoleDisplayName(authoring, flow.fromRoleId, state.locale); const targetLabel = studioRoleDisplayName(authoring, flow.toRoleId, state.locale); const flowLabel = flow.label || localizedEventLabel(flow.eventType, copy); return `<button type="button" class="studio-asset-row studio-flow-row" data-studio-asset-flow="${esc(flowKey)}" aria-current="${selection.flowKey === flowKey ? "true" : "false"}">${renderStudioFlowContractIcon(flow, authoring, selection?.assets?.contracts, state.locale)}<span><strong>${esc(flowLabel)}</strong><small>${esc(fromLabel)} → ${esc(targetLabel)}</small></span></button>`; }).join("") || `<p class="empty-note">${state.locale === "en" ? "No flows yet." : "尚无流程。"}</p>`}`;
      const flowSearch = flowList.querySelector(".studio-asset-search");
      if (flowSearch) {
        const label = state.locale === "en" ? "Search transitions" : "搜索流转";
        flowSearch.querySelector("span").textContent = label;
        flowSearch.querySelector("input").placeholder = label;
      }
      const emptyFlows = flowList.querySelector(":scope > .empty-note");
      if (emptyFlows) emptyFlows.textContent = state.locale === "en" ? "No transitions yet." : "暂无流转。";
      flowList.querySelectorAll("[data-studio-asset-flow]").forEach((button) => {
        const key = button.dataset.studioAssetFlow;
        const flow = flows.find((item) => studioAuthoringFlowKey(item) === key);
        if (!flow) return;
        const endpointName = (roleId) => studioRoleDisplayName(authoring, roleId, state.locale);
        button.querySelector("small").textContent = `${endpointName(flow.fromRoleId)} → ${endpointName(flow.toRoleId)}`;
      });
      for (const [list, selector, getFlow] of [[roleList, "[data-studio-asset-role]", false], [flowList, "[data-studio-asset-flow]", true]]) {
        list.querySelectorAll(selector).forEach((button) => button.addEventListener("click", () => {
          const value = button.dataset[getFlow ? "studioAssetFlow" : "studioAssetRole"];
          const flow = getFlow ? Object.values(authoring.flows || {}).find((item) => studioAuthoringFlowKey(item) === value) : null;
          if (getFlow && !flow) {
            setStudioSelection();
          } else {
            setStudioSelection(getFlow ? { flowKey: value, flowId: flow.flowId } : { roleId: value });
          }
          updateStudioGraph?.update({ selectedRoleId: selection.roleId, selectedFlowKey: selection.flowKey });
          renderInspector();
          renderAssetNavigator();
          showAssetPanel("properties");
        }));
        list.querySelector(".studio-asset-search input")?.addEventListener("input", (event) => {
          const query = event.currentTarget.value.trim().toLocaleLowerCase();
          list.querySelectorAll(selector).forEach((button) => { button.hidden = Boolean(query && !button.textContent.toLocaleLowerCase().includes(query)); });
        });
      }
    };
    const setStudioSelection = ({ roleId = "", flowKey = "", flowId = "" } = {}) => {
      selection = {
        roleId: roleId || "",
        flowKey: flowKey || "",
        flowId: flowId || "",
        assets: selection.assets
      };
    };
    const syncFlowPresentation = (flow) => {
      if (!flow) {
        setStudioSelection();
        updateStudioGraph?.update({ selectedRoleId: "", selectedFlowKey: "" });
        renderAssetNavigator();
        syncAssetNavigatorSelection();
        return;
      }
      setStudioSelection({ flowKey: studioAuthoringFlowKey(flow), flowId: flow.flowId });
      updateStudioGraph?.update({
        authoring,
        viewModel: undefined,
        selectedRoleId: "",
        selectedFlowKey: selection.flowKey
      });
      renderAssetNavigator();
      syncAssetNavigatorSelection();
    };
    const syncRoleDependentPresentation = (role) => {
      if (!role) return;
      const roleName = (roleId) => studioRoleDisplayName(authoring, roleId, state.locale);
      inspector?.querySelectorAll("[data-studio-route-order-item]").forEach((row) => {
        const target = row.dataset.studioRouteOrder || "";
        const name = roleName(target);
        const nameElement = row.querySelector(".studio-route-order-name");
        if (nameElement) nameElement.textContent = name;
        const handle = row.querySelector("[data-studio-route-order-handle]");
        if (handle) {
          const label = state.locale === "en" ? `Drag to reorder ${name}` : `拖动调整${name}顺序`;
          handle.setAttribute("aria-label", label);
          handle.title = label;
        }
        const moveUp = state.locale === "en" ? `Move ${name} up` : `将${name}上移`;
        const moveDown = state.locale === "en" ? `Move ${name} down` : `将${name}下移`;
        const upButton = row.querySelector('[data-studio-route-order-move="up"]');
        const downButton = row.querySelector('[data-studio-route-order-move="down"]');
        upButton?.setAttribute("aria-label", moveUp);
        upButton?.setAttribute("title", moveUp);
        downButton?.setAttribute("aria-label", moveDown);
        downButton?.setAttribute("title", moveDown);
      });
      inspector?.querySelectorAll('[data-studio-role-field="reviewTarget"] option').forEach((option) => {
        if (option.value) option.textContent = roleName(option.value);
      });
      inspector?.querySelectorAll("[data-studio-context-source] option").forEach((option) => {
        const match = String(option.value || "").match(/^source\((.+)\)\.(content|event|data)$/);
        if (!match) return;
        const labels = state.locale === "en"
          ? { content: "role output", event: "flow event", data: "structured data" }
          : { content: "角色输出", event: "流转事件", data: "结构化数据" };
        option.textContent = `${roleName(match[1])} · ${labels[match[2]]}`;
      });
    };
    const syncRoleTitlePresentation = () => {
      const role = selection.roleId ? authoring.roles?.[selection.roleId] : null;
      if (!role) return;
      const heading = inspector?.querySelector(".studio-inspector-heading h2");
      if (heading) heading.textContent = studioRoleDisplayName(authoring, role.roleId, state.locale);
      syncRoleDependentPresentation(role);
      updateStudioGraph?.update({
        authoring,
        viewModel: undefined,
        selectedRoleId: selection.roleId,
        selectedFlowKey: ""
      });
      renderAssetNavigator();
      syncAssetNavigatorSelection();
    };
    const syncAssetNavigatorSelection = () => {
      workbench?.querySelectorAll(".studio-asset-row").forEach((button) => {
        const selected = button.dataset.studioAssetRole === selection.roleId || button.dataset.studioAssetFlow === selection.flowKey;
        button.setAttribute("aria-current", String(selected));
      });
    };
    const markDesignDirty = (message) => {
      dirty = true;
      setDirty("project-graph");
      updateStudioGraph?.update({ historyContext: captureEditorHistoryContext() });
      setEditorState(message);
    };
    const readJsonField = (element, emptyValue) => {
      const source = element.value.trim();
      if (!source) return { ok: true, value: emptyValue };
      try { return { ok: true, value: JSON.parse(source) }; }
      catch { return { ok: false }; }
    };
    const syncRoleReviewAuthority = (role) => {
      if (!role?.roleId || role.review?.mode !== "required") return false;
      selection.assets.roles ||= {};
      selection.assets.roles[role.roleId] ||= {};
      let roleContract = {};
      try {
        const parsed = JSON.parse(selection.assets.roles[role.roleId]["role.json"] || "{}");
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) roleContract = parsed;
      } catch { /* Repair the contract envelope when enabling human review. */ }
      roleContract.authority = roleContract.authority && typeof roleContract.authority === "object" && !Array.isArray(roleContract.authority)
        ? roleContract.authority
        : {};
      const controlActions = Array.isArray(roleContract.authority.controlActions)
        ? roleContract.authority.controlActions.filter((action) => typeof action === "string")
        : [];
      // Human Review authority is a Role Contract business capability. Runtime
      // timeout controls (`pause`/`terminate`) are lifecycle policy, not Role
      // authority actions and would make this v2 contract fail closed validation.
      const requiredActions = ["approve", "rework"];
      roleContract.authority.controlActions = [...new Set([...controlActions, ...requiredActions])]
        .filter((action) => ["approve", "rework", "reject"].includes(action))
        .sort((left, right) => left.localeCompare(right));
      roleContract.ogsContractVersion = 2;
      roleContract.schemaVersion = 2;
      delete roleContract.contractVersion;
      roleContract.purpose ||= `Role execution contract for ${role.roleId}`;
      roleContract.responsibility ||= { kind: "atomic", owns: [], contributes: [], doesNotOwn: [] };
      roleContract.inputs ||= { preconditions: [] };
      roleContract.outputs ||= { postconditions: [], decisionCriteria: [] };
      if (roleContract.outputs && typeof roleContract.outputs === "object" && !Array.isArray(roleContract.outputs)) {
        delete roleContract.outputs.events;
        roleContract.outputs.postconditions ||= [];
        roleContract.outputs.decisionCriteria ||= [];
      }
      roleContract.constraints ||= { writableStateFields: [] };
      if (roleContract.constraints && typeof roleContract.constraints === "object" && !Array.isArray(roleContract.constraints)) {
        delete roleContract.constraints.allowedTools;
        roleContract.constraints.writableStateFields ||= [];
      }
      roleContract.failure ||= { retryableErrorCodes: [], terminalErrorCodes: [] };
      roleContract.audit ||= { requiredFields: [] };
      const nextJson = JSON.stringify(roleContract, null, 2);
      const changed = selection.assets.roles[role.roleId]["role.json"] !== nextJson;
      if (!changed) return false;
      selection.assets.roles[role.roleId]["role.json"] = nextJson;
      pendingRoleAssets.add(`${role.roleId}/role.json`);
      const rawEditor = selection.roleId === role.roleId ? inspector?.querySelector('[data-studio-role-asset="role.json"]') : null;
      if (rawEditor && document.activeElement !== rawEditor) rawEditor.value = nextJson;
      return true;
    };
    const syncRoleDecisionOutputSchema = (roleId, criteria) => {
      if (!roleId || !criteria.length) return false;
      selection.assets.roles ||= {};
      selection.assets.roles[roleId] ||= {};
      const current = selection.assets.roles[roleId]["output.schema.json"] || "{\n  \"type\": \"object\",\n  \"properties\": {}\n}";
      const next = studioDecisionOutputSchemaWithCriteria(current, criteria);
      if (!next || next === current) return false;
      selection.assets.roles[roleId]["output.schema.json"] = next;
      pendingRoleAssets.add(`${roleId}/output.schema.json`);
      const rawEditor = selection.roleId === roleId ? inspector?.querySelector('[data-studio-role-asset="output.schema.json"]') : null;
      if (rawEditor && document.activeElement !== rawEditor) rawEditor.value = next;
      return true;
    };
    const syncAllRoleReviewAuthorities = () => {
      let changed = false;
      Object.values(authoring.roles || {}).forEach((role) => { changed = syncRoleReviewAuthority(role) || changed; });
      if (changed) {
        dirty = true;
        setDirty("project-graph");
        updateStudioGraph?.update({ historyContext: captureEditorHistoryContext() });
      }
      return changed;
    };
    const updateInspector = (element) => {
      const systemField = element.dataset.studioSystemField;
      const roleField = element.dataset.studioRoleField;
      const decisionField = element.dataset.studioDecisionField;
      const flowField = element.dataset.studioFlowField;
      const roleAsset = element.dataset.studioRoleAsset;
      const specialField = element.dataset.studioSpecialField;
      const harnessField = element.dataset.studioHarnessField || (element.dataset.studioRoleField === "harnessTemplate" ? "harnessTemplate" : "");
      if (harnessField === "harnessTemplate") {
        const role = authoring.roles[selection.roleId];
        if (!role) return false;
        const templateId = element.value.trim();
        selection.assets.executionBindings ||= { ogsContractVersion: 2, schemaVersion: 1, harnessTemplates: {}, roles: {} };
        const bindings = selection.assets.executionBindings;
        bindings.harnessTemplates ||= {};
        bindings.roles ||= {};
        if (!templateId) {
          delete bindings.roles[role.roleId];
          delete role.harnessTemplate;
          delete role.backend;
          delete role.modelId;
          delete role.modelRef;
          delete role.modelSelectionSource;
        } else {
          const template = bindings.harnessTemplates[templateId];
          if (!template) return false;
          bindings.roles[role.roleId] = { kind: "harness", harnessTemplate: templateId };
          role.harnessTemplate = templateId;
          role.bindingKind = "harness";
          delete role.backend;
          delete role.modelId;
          delete role.modelRef;
          delete role.modelSelectionSource;
        }
        modelSelectionDirty = true;
        markDesignDirty(state.locale === "en" ? "Harness binding modified." : "Harness 绑定已修改");
        return true;
      }
      if (specialField === "startDispatchMode") {
        authoring.system.startDispatch = element.value === "random_n"
          ? { mode: "random_n", count: Math.min(Math.max(1, authoring.system.startDispatch?.count || 1), Object.values(authoring.flows || {}).filter((flow) => flow.fromRoleId === "__system_start__").length) }
          : { mode: "all" };
      } else if (specialField === "startDispatchCount") {
        const count = Number(element.value);
        const candidates = Object.values(authoring.flows || {}).filter((flow) => flow.fromRoleId === "__system_start__").length;
        if (!Number.isInteger(count) || count < 1 || count > candidates) return false;
        authoring.system.startDispatch = { mode: "random_n", count };
      } else if (specialField === "endJoinMode") {
        authoring.system.endJoin = element.value === "quorum_of"
          ? { mode: "quorum_of", min: Math.min(Math.max(1, authoring.system.endJoin?.min || 1), Math.max(1, new Set(Object.values(authoring.flows || {}).filter((flow) => flow.toRoleId === "__system_end__").map((flow) => flow.fromRoleId)).size)) }
          : { mode: "all_of" };
      } else if (specialField === "endJoinMin") {
        const count = Number(element.value);
        const terminalRoles = new Set(Object.values(authoring.flows || {}).filter((flow) => flow.toRoleId === "__system_end__").map((flow) => flow.fromRoleId)).size;
        if (!Number.isInteger(count) || count < 1 || count > terminalRoles) return false;
        authoring.system.endJoin = { mode: "quorum_of", min: count };
      } else if (systemField) {
        authoring.system[systemField] = element.value;
      } else if (roleField) {
        const role = authoring.roles[selection.roleId];
        if (!role) return false;
        if (roleField === "harnessTemplate") return false;
        if (roleField === "contextMap") {
          const parsed = readJsonField(element, {});
          if (!parsed.ok || !parsed.value || typeof parsed.value !== "object" || Array.isArray(parsed.value)
            || Object.entries(parsed.value).some(([key, value]) => !key.trim() || typeof value !== "string" || !value.trim())) return false;
          role.contextMap = parsed.value;
        } else if (roleField === "reviewEnabled") {
          role.review = element.checked ? { ...role.review, mode: "required", timeoutAction: role.review?.timeoutAction || "pause", terminateScope: role.review?.terminateScope || "branch" } : undefined;
          syncRoleReviewAuthority(role);
        } else if (roleField.startsWith("review")) {
          const review = { ...(role.review || {}), mode: "required" };
          if (roleField === "reviewTimeout") {
            const value = element.value === "" ? undefined : Number(element.value);
            if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) return false;
            review.timeoutSeconds = value;
          }
          if (roleField === "reviewTimeoutAction") review.timeoutAction = element.value;
          if (roleField === "reviewTarget") review.reworkTargetRoleId = element.value || undefined;
          if (roleField === "reviewReworkMax") {
            const value = element.value === "" ? undefined : Number(element.value);
            if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) return false;
            review.reworkMax = value;
          }
          if (roleField === "reviewTerminateScope") review.terminateScope = element.value;
          role.review = review;
          syncRoleReviewAuthority(role);
        } else if (["joinMin", "loopMax"].includes(roleField)) {
          const value = element.value === "" ? undefined : Number(element.value);
          const valid = value === undefined || (Number.isSafeInteger(value) && (roleField === "loopMax" ? value > 0 : value >= 1));
          if (!valid) return false;
          role[roleField] = value;
        } else if (["routingMode", "joinMode"].includes(roleField)) {
          if (element.value) role[roleField] = element.value;
          else delete role[roleField];
        } else if (roleField === "modelRef") {
          const [backend, modelId] = element.value ? JSON.parse(element.value) : [];
          role.backend = typeof backend === "string" ? backend : undefined;
          role.modelId = typeof modelId === "string" ? modelId : undefined;
          delete role.modelRef;
          role.modelSelectionSource = "role";
          modelSelectionDirty = true;
        } else if (roleField === "title") {
          const title = element.value.trim().slice(0, 80);
          if (element.value !== title) element.value = title;
          role.title = title || undefined;
          syncRoleTitlePresentation();
        } else {
          role[roleField] = element.value || undefined;
        }
      } else if (decisionField) {
        const role = authoring.roles[selection.roleId];
        if (!role) return false;
        selection.assets.roles ||= {};
        selection.assets.roles[selection.roleId] ||= {};
        let roleContract = {};
        try { roleContract = JSON.parse(selection.assets.roles[selection.roleId]["role.json"] || "{}"); }
        catch { return false; }
        roleContract.outputs = roleContract.outputs && typeof roleContract.outputs === "object" && !Array.isArray(roleContract.outputs) ? roleContract.outputs : {};
        const criteria = studioDecisionCriteriaFromContract(roleContract);
        const row = element.closest("[data-studio-decision-row]");
        const currentId = row?.dataset.studioDecisionId || "";
        const index = currentId ? criteria.findIndex((criterion) => criterion.id === currentId) : Number(row?.dataset.studioDecisionIndex);
        if (!Number.isSafeInteger(index) || !criteria[index]) return false;
        if (decisionField === "id") {
          const value = element.value.trim();
          if (value && !/^[A-Za-z_][A-Za-z0-9_.-]{0,79}$/.test(value)) return false;
          criteria[index].id = value;
          if (row) row.dataset.studioDecisionId = value;
        } else if (decisionField === "description") {
          criteria[index].description = element.value.trim();
        } else if (decisionField === "severity") {
          if (!["required", "advisory", "critical"].includes(element.value)) return false;
          criteria[index].severity = element.value;
          if (element.value === "advisory") criteria[index].failureAction = "rework";
          if (element.value === "critical") criteria[index].failureAction = "reject";
        } else if (decisionField === "failureAction") {
          if (!["rework", "reject"].includes(element.value)) return false;
          if (criteria[index].severity === "advisory" && element.value === "reject") return false;
          if (criteria[index].severity === "critical" && element.value === "rework") return false;
          criteria[index].failureAction = element.value;
        } else if (decisionField === "evidenceHint") {
          criteria[index].evidenceHint = element.value.trim();
        } else return false;
        criteria.sort((left, right) => left.id.localeCompare(right.id));
        roleContract.outputs.decisionCriteria = criteria.map((criterion) => criterion.evidenceHint
          ? criterion
          : { id: criterion.id, description: criterion.description, severity: criterion.severity, failureAction: criterion.failureAction });
        const nextJson = JSON.stringify(roleContract, null, 2);
        selection.assets.roles[selection.roleId]["role.json"] = nextJson;
        pendingRoleAssets.add(`${selection.roleId}/role.json`);
        syncRoleDecisionOutputSchema(selection.roleId, criteria);
        const rawEditor = inspector?.querySelector('[data-studio-role-asset="role.json"]');
        if (rawEditor && document.activeElement !== rawEditor) rawEditor.value = nextJson;
        markDesignDirty(state.locale === "en" ? "Quality criteria have unsaved changes." : "审核标准有未保存的修改。");
        return true;
      } else if (flowField) {
        const flow = resolveStudioSelectedFlow(authoring, selection);
        if (!flow) return false;
        if (flowField === "condition") {
          const parsed = readJsonField(element, undefined);
          if (!parsed.ok) return false;
          if (parsed.value === undefined) delete flow.condition;
          else flow.condition = parsed.value;
        } else if (flowField === "priority") {
          flow.priority = element.value === "" ? undefined : Number(element.value);
        } else if (flowField === "runtimeOnlyErrorFlow") {
          flow.runtimeOnlyErrorFlow = element.checked;
        } else if (flowField === "eventType") {
          if (flow.fromRoleId === "__system_start__") {
            flow.eventType = "START";
            markDesignDirty("有未保存的专业配置修改");
            return true;
          }
          const previousEventType = flow.eventType;
          const previousDefaultZh = STUDIO_BUSINESS_EVENT_TYPES.find((item) => item.value === previousEventType)?.zh
            || (previousEventType === "ERROR" ? "运行时错误" : undefined);
          const previousDefaultEn = STUDIO_BUSINESS_EVENT_TYPES.find((item) => item.value === previousEventType)?.en
            || (previousEventType === "ERROR" ? "Runtime error" : undefined);
          const currentLabel = flow.label?.trim();
          const nextDefaultLabel = STUDIO_BUSINESS_EVENT_TYPES.find((item) => item.value === element.value)?.[state.locale === "en" ? "en" : "zh"]
            || STUDIO_ROUTING_ERROR_EVENT_TYPES.find((item) => item.value === element.value)?.[state.locale === "en" ? "en" : "zh"]
            || localizedEventLabel(element.value, copy);
          if (!currentLabel || currentLabel === previousEventType || currentLabel === previousDefaultZh || currentLabel === previousDefaultEn) {
            flow.label = nextDefaultLabel;
            const labelInput = inspector?.querySelector('[data-studio-flow-field="label"]');
            if (labelInput) labelInput.value = nextDefaultLabel;
          }
          try {
            const manifest = JSON.parse(selection.assets.contracts || '{"version":1,"contracts":[]}');
            const contract = manifest.contracts?.find((item) => item?.kind === "flow"
              && item.match?.fromRoleId === flow.fromRoleId
              && item.match?.eventType === flow.eventType
              && item.match?.toRoleId === studioContractTargetRoleId(flow.toRoleId));
            if (contract) {
              contract.match.eventType = element.value;
              selection.assets.contracts = JSON.stringify(manifest, null, 2);
              contractsDirty = true;
              authoring.system.handoffContracts = ".ogs/contracts/handoff.json";
            }
          } catch { /* The manifest editor remains available for correcting invalid JSON. */ }
          flow.eventType = element.value;
          syncFlowPresentation(flow);
          const headingIconContainer = inspector?.querySelector(".studio-inspector-heading");
          if (headingIconContainer) {
            const currentIcon = headingIconContainer.querySelector(".studio-flow-contract-icon");
            if (currentIcon) {
              const temp = document.createElement("div");
              temp.innerHTML = renderStudioFlowContractIcon(flow, authoring, selection?.assets?.contracts, state.locale);
              const newIcon = temp.firstElementChild;
              if (newIcon) headingIconContainer.replaceChild(newIcon, currentIcon);
            }
          }
        } else {
          flow[flowField] = element.value;
        }
      } else if (roleAsset && selection.roleId) {
        selection.assets.roles[selection.roleId] ||= {};
        if (roleAsset === "role.json") {
          try {
            const parsed = JSON.parse(element.value);
            if (parsed?.constraints && Object.hasOwn(parsed.constraints, "allowedTools")) {
              delete parsed.constraints.allowedTools;
              element.value = JSON.stringify(parsed, null, 2);
            }
          } catch { /* Keep raw contract editing available while JSON is incomplete. */ }
        }
        selection.assets.roles[selection.roleId][roleAsset] = element.value;
        pendingRoleAssets.add(`${selection.roleId}/${roleAsset}`);
      } else if (element.dataset.studioAsset === "contracts") {
        selection.assets.contracts = element.value;
        contractsDirty = true;
        authoring.system.handoffContracts = ".ogs/contracts/handoff.json";
      } else if (element.dataset.studioContractSchema) {
        selection.assets.contractSchemas ||= {};
        selection.assets.contractSchemas[element.dataset.studioContractSchema] = element.value;
        pendingContractSchemas.add(element.dataset.studioContractSchema);
      } else return false;
      markDesignDirty("有未保存的专业配置修改");
      return true;
    };
    const syncContextMapFromRows = () => {
      const role = authoring.roles[selection.roleId];
      if (!role) return false;
      const mappings = {};
      for (const row of inspector.querySelectorAll("[data-studio-context-row]")) {
        const target = row.querySelector("[data-studio-context-target]")?.value.trim() || "";
        const source = row.querySelector("[data-studio-context-source]")?.value || "";
        const path = row.querySelector("[data-studio-context-path]")?.value.trim() || "";
        const optional = row.querySelector("[data-studio-context-optional]")?.checked === true;
        if (!/^[a-zA-Z0-9_]+$/.test(target) || Object.hasOwn(mappings, target)) return false;
        if (path && !/^[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*$/.test(path)) return false;
        const optionalAllowed = source === "direct.data" || /^source\([A-Za-z0-9._:-]+\)\.(?:content|event|data)$/.test(source) || source.startsWith("global.human_review.current");
        if (optional && !optionalAllowed) return false;
        mappings[target] = `${source}${path ? `.${path}` : ""}${optional ? "?" : ""}`;
      }
      role.contextMap = mappings;
      const advanced = inspector.querySelector('[data-studio-role-field="contextMap"]');
      if (advanced) advanced.value = JSON.stringify(mappings, null, 2);
      markDesignDirty("有未保存的上下文映射修改");
      return true;
    };
    renderInspector();
    inspector?.addEventListener("focusout", () => { editorHistoryFieldActive = false; });
    const recordInspectorEdit = () => {
      if (editorHistoryFieldActive) return;
      editorHistoryFieldActive = true;
      recordEditorHistory();
    };
    inspector?.addEventListener("input", (event) => {
      const element = event.target;
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement)) return;
      recordInspectorEdit();
      if (element.dataset.studioContractField) return;
      if (element.closest("[data-studio-context-row]")) {
        const row = element.closest("[data-studio-context-row]");
        const pathInput = row?.querySelector("[data-studio-context-path]");
        const targetInput = row?.querySelector("[data-studio-context-target]");
        if (element === pathInput && targetInput) {
          const currentTarget = targetInput.value.trim();
          const currentPath = pathInput.value.trim();
          if (currentPath && (!currentTarget || /^new_field(?:_\d+)?$/.test(currentTarget))) {
            const leaf = currentPath.split(".").pop();
            if (leaf && /^[a-zA-Z0-9_]+$/.test(leaf)) {
              targetInput.value = leaf;
            }
          }
        }
        if (!syncContextMapFromRows()) setEditorState(state.locale === "en" ? "Check the mapping fields and keep target names unique." : "请检查映射字段，并确保目标字段不重复。");
        return;
      }
      if (!updateInspector(element)) {
        setEditorState(state.locale === "en" ? "Invalid JSON or Context Map; fix the field before saving." : "JSON 或上下文映射格式无效，请修正后再保存。");
      }
    });
    inspector?.addEventListener("change", (event) => {
      const element = event.target;
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement)) return;
      recordInspectorEdit();
      if (element.closest("[data-studio-context-row]")) {
        const row = element.closest("[data-studio-context-row]");
        if (element.matches("[data-studio-context-source]")) {
          const newSource = element.value;
          const pathInput = row.querySelector("[data-studio-context-path]");
          const optionalCheckbox = row.querySelector("[data-studio-context-optional]");
          const roleId = selection?.roleId || "";
          const safeBaseId = `studio-context-paths-${roleId.replace(/[^a-zA-Z0-9_]/g, "_")}-${newSource.replace(/[^a-zA-Z0-9_]/g, "_")}`;
          const datalist = inspector.querySelector(`#${CSS.escape(safeBaseId)}`);
          if (pathInput) {
            if (datalist) {
              pathInput.setAttribute("list", safeBaseId);
            } else {
              pathInput.removeAttribute("list");
            }
            const pathAllowed = newSource === "direct.data" || (newSource.startsWith("source(") && newSource.endsWith(".data")) || newSource === "global.user_profile" || newSource.startsWith("global.human_review.current.previous_output");
            pathInput.placeholder = pathAllowed
              ? (state.locale === "en" ? "Select or enter property, e.g. issue.id" : "选择或输入属性，如 issue.id")
              : (state.locale === "en" ? "Not applicable" : "不可用");
          }
          if (optionalCheckbox) {
            const optionalAllowed = newSource === "direct.data" || /^source\([A-Za-z0-9._:-]+\)\.(?:content|event|data)$/.test(newSource) || newSource.startsWith("global.human_review.current");
            optionalCheckbox.disabled = !optionalAllowed;
            if (!optionalAllowed) optionalCheckbox.checked = false;
          }
        }
        if (!syncContextMapFromRows()) setEditorState(state.locale === "en" ? "Check the mapping fields and keep target names unique." : "请检查映射字段，并确保目标字段不重复。");
        return;
      }
      const contractField = element.dataset.studioContractField;
      if (contractField && selection.flowId) {
        const flow = Object.values(authoring.flows || {}).find((item) => item.flowId === selection.flowId);
        if (!flow) return;
        let manifest;
        try { manifest = JSON.parse(selection.assets.contracts || '{"version":1,"contracts":[]}'); }
        catch { setEditorState(state.locale === "en" ? "The transition contract JSON is invalid. Fix it before editing." : "流转契约 JSON 无效，请修正后再编辑。"); return; }
        if (manifest.version !== 1 || !Array.isArray(manifest.contracts)) { setEditorState(state.locale === "en" ? "The transition contract must contain version: 1 and a contracts array." : "流转契约必须包含 version: 1 和 contracts 数组。"); return; }
        let contract = manifest.contracts.find((item) => item?.kind === "flow" && item.match?.fromRoleId === flow.fromRoleId && item.match?.eventType === flow.eventType && item.match?.toRoleId === studioContractTargetRoleId(flow.toRoleId));
        if (!contract) {
          const schemaName = String(flow.flowId).replace(/[^a-zA-Z0-9_.-]/g, "-");
          contract = { kind: "flow", match: { fromRoleId: flow.fromRoleId, eventType: flow.eventType, toRoleId: studioContractTargetRoleId(flow.toRoleId) }, schema: `schemas/${schemaName}.json`, onViolation: "FAIL" };
          manifest.contracts.push(contract);
        }
        if (contractField === "id") contract.id = element.value.trim() || flow.flowId;
        if (contractField === "schema") {
          contract.schema = element.value.trim();
          const schemaEditor = inspector.querySelector("[data-studio-contract-schema]");
          if (schemaEditor) {
            schemaEditor.dataset.studioContractSchema = contract.schema;
            schemaEditor.value = selection.assets.contractSchemas?.[contract.schema] || '{\n  "type": "object"\n}';
            schemaEditor.previousElementSibling?.querySelector("span")?.replaceChildren(document.createTextNode(contract.schema));
          }
        }
        if (contractField === "onViolation") contract.onViolation = element.value;
        selection.assets.contracts = JSON.stringify(manifest, null, 2);
        contractsDirty = true;
        authoring.system.handoffContracts = ".ogs/contracts/handoff.json";
        markDesignDirty("有未保存的流程契约修改");
        return;
      }
      if (element.dataset.studioContractSchema) {
        updateInspector(element);
        return;
      }
      if (!updateInspector(element)) return;
      if (element.dataset.studioRoleField === "harnessTemplate" || element.dataset.studioRoleField === "reviewEnabled"
        || element.dataset.studioRoleField === "joinMode" || element.dataset.studioSpecialField) renderInspector();
    });
    inspector?.addEventListener("click", (event) => {
      const orderMove = event.target.closest("[data-studio-route-order-move]");
      if (orderMove) {
        moveRouteOrderRow(orderMove.closest("[data-studio-route-order-item]"), orderMove.dataset.studioRouteOrderMove);
        return;
      }
      const deleteFlow = event.target.closest("[data-studio-flow-delete]");
      if (deleteFlow && selection.flowId) {
        const flow = Object.values(authoring.flows || {}).find((item) => item.flowId === selection.flowId);
        if (!flow) return;
        const result = deleteStudioAuthoringFlow(authoring, canvas, flow);
        let manifest;
        try { manifest = JSON.parse(selection.assets.contracts || '{"version":1,"contracts":[]}'); } catch { manifest = { version: 1, contracts: [] }; }
        const removedContracts = (manifest.contracts || []).filter((item) => item?.kind === "flow" && item.match?.fromRoleId === flow.fromRoleId && item.match?.eventType === flow.eventType && item.match?.toRoleId === studioContractTargetRoleId(flow.toRoleId));
        manifest.contracts = (manifest.contracts || []).filter((item) => !removedContracts.includes(item));
        selection.assets.contracts = JSON.stringify(manifest, null, 2);
        contractsDirty = removedContracts.length > 0;
        for (const contract of removedContracts) {
          if (contract.schema && !manifest.contracts.some((item) => item?.schema === contract.schema)) {
            delete selection.assets.contractSchemas?.[contract.schema];
            pendingContractSchemas.add(contract.schema);
          }
        }
        setStudioSelection();
        authoring = result.authoring;
        canvas = result.canvas;
        updateStudioGraph?.update({
          authoring,
          canvas,
          viewModel: undefined,
          selectedRoleId: "",
          selectedFlowKey: "",
          historyContext: captureEditorHistoryContext()
        });
        renderInspector();
        renderAssetNavigator();
        showAssetPanel("list");
        markDesignDirty(state.locale === "en" ? "Flow deleted." : "关系已删除。");
        return;
      }
      if (event.target.closest("[data-studio-decision-add]")) {
        recordEditorHistory();
        if (!selection.roleId) return;
        selection.assets.roles ||= {};
        selection.assets.roles[selection.roleId] ||= {};
        let roleContract = {};
        try { roleContract = JSON.parse(selection.assets.roles[selection.roleId]["role.json"] || "{}"); }
        catch { setEditorState(state.locale === "en" ? "Repair role.json before adding a quality criterion." : "请先修正 role.json，再添加审核条件。"); return; }
        roleContract.outputs = roleContract.outputs && typeof roleContract.outputs === "object" && !Array.isArray(roleContract.outputs) ? roleContract.outputs : {};
        const criteria = studioDecisionCriteriaFromContract(roleContract);
        let id = "criterion_1";
        let suffix = 2;
        while (criteria.some((criterion) => criterion.id === id)) id = `criterion_${suffix++}`;
        criteria.push({ id, description: "", severity: "required", failureAction: "rework", evidenceHint: "" });
        criteria.sort((left, right) => left.id.localeCompare(right.id));
        roleContract.outputs.decisionCriteria = criteria.map((criterion) => criterion.evidenceHint
          ? criterion
          : { id: criterion.id, description: criterion.description, severity: criterion.severity, failureAction: criterion.failureAction });
        selection.assets.roles[selection.roleId]["role.json"] = JSON.stringify(roleContract, null, 2);
        pendingRoleAssets.add(`${selection.roleId}/role.json`);
        syncRoleDecisionOutputSchema(selection.roleId, criteria);
        markDesignDirty(state.locale === "en" ? "Quality criteria have unsaved changes." : "审核标准有未保存的修改。");
        renderInspector();
        inspector.querySelector(`[data-studio-decision-id="${CSS.escape(id)}"] [data-studio-decision-field="description"]`)?.focus();
        return;
      }
      const decisionRemove = event.target.closest("[data-studio-decision-remove]");
      if (decisionRemove) {
        recordEditorHistory();
        if (!selection.roleId) return;
        const row = decisionRemove.closest("[data-studio-decision-row]");
        const criterionId = row?.dataset.studioDecisionId || "";
        selection.assets.roles ||= {};
        selection.assets.roles[selection.roleId] ||= {};
        let roleContract = {};
        try { roleContract = JSON.parse(selection.assets.roles[selection.roleId]["role.json"] || "{}"); }
        catch { setEditorState(state.locale === "en" ? "Repair role.json before removing a quality criterion." : "请先修正 role.json，再删除审核条件。"); return; }
        roleContract.outputs = roleContract.outputs && typeof roleContract.outputs === "object" && !Array.isArray(roleContract.outputs) ? roleContract.outputs : {};
        const criteria = studioDecisionCriteriaFromContract(roleContract).filter((criterion) => criterion.id !== criterionId);
        if (criteria.length) roleContract.outputs.decisionCriteria = criteria.sort((left, right) => left.id.localeCompare(right.id));
        else delete roleContract.outputs.decisionCriteria;
        selection.assets.roles[selection.roleId]["role.json"] = JSON.stringify(roleContract, null, 2);
        pendingRoleAssets.add(`${selection.roleId}/role.json`);
        markDesignDirty(state.locale === "en" ? "Quality criteria have unsaved changes." : "审核标准有未保存的修改。");
        renderInspector();
        return;
      }
      const remove = event.target.closest("[data-studio-context-remove]");
      if (remove) {
        remove.closest("[data-studio-context-row]")?.remove();
        syncContextMapFromRows();
        return;
      }
      if (event.target.closest("[data-studio-context-suggest]")) {
        recordEditorHistory();
        const role = authoring.roles[selection.roleId];
        if (!role) return;
        const incomingFlows = Object.values(authoring.flows || {}).filter((flow) => flow.toRoleId === role.roleId && flow.fromRoleId && !flow.fromRoleId.startsWith("__system_"));
        const incomingEvents = [...new Set(incomingFlows.map((flow) => flow.eventType).filter(Boolean))];
        if (incomingEvents.length < 2 || role.joinMode === "quorum_of") return;
        role.contextMap ||= {};
        const contractInfo = studioRoleInputContractInfo(selection, role.roleId);
        let resolved = 0;
        const addMapping = (key, value, aliases = []) => {
          const target = studioContextTargetFor(contractInfo, key, aliases);
          if (!target) return false;
          resolved += 1;
          if (!Object.hasOwn(role.contextMap, target)) {
            role.contextMap[target] = value;
          }
          return true;
        };
        if (role.joinMode === "all_of") {
          for (const source of [...new Set(incomingFlows.map((flow) => flow.fromRoleId))]) {
            const safeSource = source.replace(/[^A-Za-z0-9_]/g, "_");
            const key = `${safeSource}_event`;
            const target = studioContextTargetFor(contractInfo, key, [`event_${safeSource}`]);
            if (!target) continue;
            let suffix = 2;
            let actualTarget = target;
            while (Object.hasOwn(role.contextMap, actualTarget) && role.contextMap[actualTarget] !== `source(${source}).event`) {
              actualTarget = `${safeSource}_${suffix++}_event`;
              if (contractInfo?.strict && !Object.hasOwn(contractInfo.properties, actualTarget)) {
                actualTarget = "";
                break;
              }
            }
            if (actualTarget) resolved += 1;
            if (actualTarget && !Object.hasOwn(role.contextMap, actualTarget)) {
              role.contextMap[actualTarget] = `source(${source}).event`;
            }
          }
        } else {
          addMapping("incoming_event", "direct.event", ["event", "incomingEvent"]);
          addMapping("decision_reason", "direct.data.decisionReason?", ["decisionReason", "reason"]);
          addMapping("required_changes", "direct.data.requiredChanges?", ["requiredChanges", "changes"]);
        }
        if (contractInfo?.strict && resolved === 0) {
          setEditorState(state.locale === "en"
            ? "Declare the incoming event fields in the role_input schema before generating mappings."
            : "请先在 role_input Schema 中声明入站事件字段，再生成映射。 ");
          return;
        }
        markDesignDirty(state.locale === "en" ? "Incoming event mappings have unsaved changes." : "入站事件映射有未保存的修改。");
        renderInspector();
        return;
      }
      if (event.target.closest("[data-studio-event-rules-suggest]")) {
        const role = authoring.roles[selection.roleId];
        if (!role) return;
        const incomingEvents = [...new Set(Object.values(authoring.flows || {})
          .filter((flow) => flow.toRoleId === role.roleId && flow.fromRoleId && !flow.fromRoleId.startsWith("__system_"))
          .map((flow) => flow.eventType).filter(Boolean))];
        if (incomingEvents.length < 2 || role.joinMode === "quorum_of") return;
        selection.assets.roles ||= {};
        selection.assets.roles[selection.roleId] ||= {};
        const currentPrompt = String(selection.assets.roles[selection.roleId]["prompt.md"] || "");
        const eventInputs = Object.entries(role.contextMap || {})
          .filter(([, selector]) => typeof selector === "string" && (/^direct\.event\??$/.test(selector) || /^source\([A-Za-z0-9._:-]+\)\.event\??$/.test(selector)))
          .map(([field]) => `input.${field}`)
          .sort((left, right) => left.localeCompare(right));
        const block = studioIncomingEventRulesBlock(incomingEvents, state.locale === "en" ? "en" : "zh-CN", eventInputs);
        const blockPattern = /<!-- ogs:event-rules:start -->[\s\S]*?<!-- ogs:event-rules:end -->/;
        const nextPrompt = blockPattern.test(currentPrompt)
          ? currentPrompt.replace(blockPattern, block)
          : `${currentPrompt.trimEnd()}${currentPrompt.trim() ? "\n\n" : ""}${block}\n`;
        if (nextPrompt === currentPrompt) return;
        const confirmed = typeof window.confirm !== "function" || window.confirm(state.locale === "en"
          ? "Add the generated event rules to this role prompt? Existing event rules will be replaced."
          : "将生成的入站事件规则加入当前角色提示词？已有规则块会被替换。 ");
        if (!confirmed) return;
        recordEditorHistory();
        selection.assets.roles[selection.roleId]["prompt.md"] = nextPrompt;
        pendingRoleAssets.add(`${selection.roleId}/prompt.md`);
        const rawEditor = inspector?.querySelector('[data-studio-role-asset="prompt.md"]');
        if (rawEditor) rawEditor.value = nextPrompt;
        markDesignDirty(state.locale === "en" ? "Prompt event rules have unsaved changes." : "入站事件规则有未保存的修改。");
        renderInspector();
        return;
      }
      if (event.target.closest("[data-studio-role-input-contract-add]")) {
        recordEditorHistory();
        if (!authoring.system.handoffMode) {
          setEditorState(state.locale === "en" ? "Choose a handoff mode before adding a contract." : "添加契约前，请先选择交接模式。");
          return;
        }
        const roleId = inspector.querySelector("[data-studio-role-input-contract-role]")?.value || "";
        const schemaPath = inspector.querySelector("[data-studio-role-input-contract-schema]")?.value.trim() || "";
        if (!authoring.roles?.[roleId] || !schemaPath || schemaPath.startsWith("/") || schemaPath.split("/").some((part) => !part || part === "." || part === ".." || !/^[a-zA-Z0-9_.-]+$/.test(part)) || !schemaPath.endsWith(".json")) {
          setEditorState(state.locale === "en" ? "Choose a role and a safe relative JSON Schema path." : "请选择角色，并填写安全的相对 JSON Schema 路径。");
          return;
        }
        let manifest;
        try { manifest = JSON.parse(selection.assets.contracts || '{"version":1,"contracts":[]}'); }
        catch { setEditorState(state.locale === "en" ? "Repair the contract manifest JSON before adding an entry." : "请先修正契约清单 JSON，再添加条目。"); return; }
        if (manifest.version !== 1 || !Array.isArray(manifest.contracts)) {
          setEditorState(state.locale === "en" ? "The contract manifest must contain version 1 and a contracts array." : "契约清单必须包含 version: 1 和 contracts 数组。");
          return;
        }
        let contract = manifest.contracts.find((item) => item?.kind === "role_input" && item.match?.roleId === roleId);
        if (!contract) { contract = { id: `role-input-${roleId}`, kind: "role_input", match: { roleId }, onViolation: "FAIL" }; manifest.contracts.push(contract); }
        contract.match ||= { roleId };
        contract.schema = schemaPath;
        contract.onViolation ||= "FAIL";
        selection.assets.contracts = JSON.stringify(manifest, null, 2);
        selection.assets.contractSchemas ||= {};
        selection.assets.contractSchemas[schemaPath] ||= '{\n  "type": "object",\n  "properties": {}\n}';
        pendingContractSchemas.add(schemaPath);
        contractsDirty = true;
        authoring.system.handoffContracts = ".ogs/contracts/handoff.json";
        markDesignDirty(state.locale === "en" ? "Role input contract has unsaved changes." : "角色输入契约有未保存的修改。");
        renderInspector();
        const schemaEditor = inspector.querySelector(`[data-studio-contract-schema="${CSS.escape(schemaPath)}"]`);
        schemaEditor?.closest("details")?.setAttribute("open", "");
        schemaEditor?.focus();
        return;
      }
      if (event.target.closest("[data-studio-context-add]")) {
        recordEditorHistory();
        const role = authoring.roles[selection.roleId];
        if (!role) return;
        role.contextMap ||= {};
        let key = "new_field";
        let suffix = 2;
        while (Object.hasOwn(role.contextMap, key)) key = `new_field_${suffix++}`;
        role.contextMap[key] = "global.task";
        markDesignDirty("有未保存的上下文映射修改");
        renderInspector();
        inspector.querySelector(`[data-studio-context-target][value="${CSS.escape(key)}"]`)?.focus();
      }
    });
    renderAssetNavigator();
    const showUnsavedDebugNotice = () => {
      const message = state.locale === "en"
        ? "Save the unsaved graph changes from the graph toolbar before starting a debug run."
        : "请先点击图谱工具栏中的“保存”保存未提交的图谱修改，再开始调试。";
      const result = $("#team-simulation-result");
      if (result) result.innerHTML = `<p class="run-error" role="alert">${esc(message)}</p>`;
      setEditorState(message);
    };
    syncRuntimeDualCore = ({ active = true, preference = "balanced", maximize = "", microOpen = runtimeMicroOpen } = {}) => {
      const runtimeWorkbench = stage.closest(".studio-design-workbench");
      const runtimeGraphPanel = stage.closest(".project-graph-preview");
      const runtimeDebugPanel = runtimeWorkbench?.querySelector("#team-debug-dialog");
      const runtimeConfigPanel = runtimeWorkbench?.querySelector("#studio-asset-drawer");
      if (!runtimeWorkbench || !runtimeGraphPanel || !runtimeDebugPanel) return;
      const runtimeControls = runtimeWorkbench?.querySelectorAll("[data-runtime-dual-controls]") || [];
      if (!active) {
        runtimeWorkbench._studioRuntimeResizeObserver?.disconnect();
        runtimeWorkbench._studioRuntimeResizeObserver = null;
        if (runtimeWorkbenchClassSnapshot) runtimeWorkbench.className = runtimeWorkbenchClassSnapshot;
        else runtimeWorkbench.classList.remove("studio-run-dual-core", "is-runtime-dual-core");
        if (runtimeGraphPanelClassSnapshot) runtimeGraphPanel.className = runtimeGraphPanelClassSnapshot;
        if (runtimeDebugPanelClassSnapshot) runtimeDebugPanel.className = runtimeDebugPanelClassSnapshot;
        runtimeConfigPanel?.classList.remove("studio-run-micro-panel", "is-runtime-config-panel", "is-runtime-micro-closed", "is-open");
        setRuntimeConfigReadOnly(false);
        const restoredEditorActions = runtimeConfigPanel?.querySelector(".studio-asset-editor-actions");
        if (restoredEditorActions && runtimeConfigEditorActionsHiddenSnapshot != null) restoredEditorActions.hidden = runtimeConfigEditorActionsHiddenSnapshot;
        const restoredHint = restoredEditorActions?.querySelector(".form-hint");
        if (restoredHint && runtimeConfigHintTextSnapshot != null) restoredHint.textContent = runtimeConfigHintTextSnapshot;
        if (runtimeConfigPanelClassSnapshot) runtimeConfigPanel.className = runtimeConfigPanelClassSnapshot;
        if (runtimeConfigPanelAriaHiddenSnapshot == null) runtimeConfigPanel?.removeAttribute("aria-hidden");
        else runtimeConfigPanel?.setAttribute("aria-hidden", runtimeConfigPanelAriaHiddenSnapshot);
        if (runtimeConfigPanelAriaReadonlySnapshot == null) runtimeConfigPanel?.removeAttribute("aria-readonly");
        else runtimeConfigPanel?.setAttribute("aria-readonly", runtimeConfigPanelAriaReadonlySnapshot);
        delete runtimeWorkbench.dataset.layoutPreference;
        delete runtimeWorkbench.dataset.maximizeMode;
        runtimeWorkbench.style.removeProperty("--studio-runtime-split");
        if (runtimePanelStyleSnapshot) {
          for (const [element, style] of [[runtimeWorkbench, runtimePanelStyleSnapshot.workbench], [runtimeDebugPanel, runtimePanelStyleSnapshot.debug], [runtimeConfigPanel, runtimePanelStyleSnapshot.config]]) {
            if (!element) continue;
            if (style == null) element.removeAttribute("style");
            else element.setAttribute("style", style);
          }
        }
        runtimePanelStyleSnapshot = null;
        runtimeWorkbenchClassSnapshot = null;
        runtimeGraphPanelClassSnapshot = null;
        runtimeDebugPanelClassSnapshot = null;
        runtimeConfigPanelClassSnapshot = null;
        runtimeConfigPanelAriaHiddenSnapshot = null;
        runtimeConfigPanelAriaReadonlySnapshot = null;
        runtimeConfigEditorActionsHiddenSnapshot = null;
        runtimeConfigHintTextSnapshot = null;
        runtimeMicroOpen = true;
        runtimeSidePanel = "debug";
        runtimeControls.forEach((controls) => { controls.hidden = true; });
        runtimeDebugPanel.querySelectorAll("[data-runtime-panel-maximize]").forEach((button) => button.classList.remove("is-maximized"));
        updateStudioGraph?.fitViewport?.();
        return;
      }
      if (!runtimePanelStyleSnapshot) {
        runtimePanelStyleSnapshot = { workbench: runtimeWorkbench.getAttribute("style"), debug: runtimeDebugPanel.getAttribute("style"), config: runtimeConfigPanel?.getAttribute("style") };
        runtimeWorkbenchClassSnapshot = runtimeWorkbench.className;
        runtimeGraphPanelClassSnapshot = runtimeGraphPanel.className;
        runtimeDebugPanelClassSnapshot = runtimeDebugPanel.className;
        runtimeConfigPanelClassSnapshot = runtimeConfigPanel?.className || null;
        runtimeConfigPanelAriaHiddenSnapshot = runtimeConfigPanel?.getAttribute("aria-hidden");
        runtimeConfigPanelAriaReadonlySnapshot = runtimeConfigPanel?.getAttribute("aria-readonly");
        const editorActions = runtimeConfigPanel?.querySelector(".studio-asset-editor-actions");
        runtimeConfigEditorActionsHiddenSnapshot = editorActions?.hidden ?? null;
        runtimeConfigHintTextSnapshot = editorActions?.querySelector(".form-hint")?.textContent ?? null;
      }
      runtimeMicroOpen = microOpen !== false;
      const activeSidePanel = runtimeSidePanel === "config" ? "config" : "debug";
      runtimeWorkbench.classList.add("studio-run-dual-core", "is-runtime-dual-core");
      observeStudioRuntimeLayout(runtimeWorkbench);
      const assetDrawer = runtimeWorkbench.querySelector("#studio-asset-drawer");
      if (assetDrawer?.classList.contains("is-right-docked")) {
        runtimeWorkbench.studioUndockPanel?.(assetDrawer, "asset");
      }
      runtimeWorkbench.dataset.layoutPreference = preference;
      if (!runtimeWorkbench.style.getPropertyValue("--studio-runtime-split")) {
        runtimeWorkbench.style.setProperty("--studio-runtime-split", "50%");
      }
      if (maximize) runtimeWorkbench.dataset.maximizeMode = maximize;
      else delete runtimeWorkbench.dataset.maximizeMode;
      runtimeGraphPanel.classList.add("studio-run-macro-panel");
      runtimeDebugPanel.classList.toggle("studio-run-micro-panel", activeSidePanel === "debug");
      runtimeDebugPanel.classList.toggle("is-runtime-micro-closed", !runtimeMicroOpen || activeSidePanel !== "debug");
      runtimeDebugPanel.classList.remove("is-right-docked", "is-maximized");
      for (const prop of ["left", "top", "right", "bottom", "width", "height", "inset", "transform"]) runtimeDebugPanel.style.removeProperty(prop);
      runtimeDebugPanel.setAttribute("aria-hidden", String(!runtimeMicroOpen || activeSidePanel !== "debug"));
      runtimeDebugPanel.classList.toggle("is-open", runtimeMicroOpen && activeSidePanel === "debug");
      runtimeConfigPanel?.classList.toggle("studio-run-micro-panel", activeSidePanel === "config");
      runtimeConfigPanel?.classList.toggle("is-runtime-config-panel", activeSidePanel === "config");
      runtimeConfigPanel?.classList.toggle("is-runtime-micro-closed", !runtimeMicroOpen || activeSidePanel !== "config");
      runtimeConfigPanel?.classList.toggle("is-open", runtimeMicroOpen && activeSidePanel === "config");
      runtimeConfigPanel?.setAttribute("aria-hidden", String(!runtimeMicroOpen || activeSidePanel !== "config"));
      if (activeSidePanel === "config") setRuntimeConfigReadOnly(true);
      runtimeControls.forEach((controls) => { controls.hidden = false; });
      runtimeWorkbench.querySelectorAll("[data-runtime-panel-maximize]").forEach((button) => {
        const isActive = button.dataset.runtimePanelMaximize === maximize;
        button.classList.toggle("is-maximized", isActive);
        button.setAttribute("aria-pressed", String(isActive));
      });
      window.setTimeout(() => {
        window.dispatchEvent(new Event("resize"));
        updateStudioGraph?.fitViewport?.();
      }, 60);
    };
    switchStudioSidePanel = (panel = null) => {
      const runtimeWorkbench = stage.closest(".studio-design-workbench");
      const isRuntime = runtimeWorkbench?.classList.contains("is-runtime-dual-core");
      if (!isRuntime) return false;
      const next = panel === "config" ? "config" : panel === "debug" ? "debug" : null;
      runtimeSidePanel = next || "debug";
      if (next === "config") {
        setRuntimeConfigReadOnly(true);
        const showProperties = assetPanelView === "properties";
        assetListView && (assetListView.hidden = showProperties);
        propertyView && (propertyView.hidden = !showProperties);
        assetBack && (assetBack.hidden = !showProperties);
        debugPanel?.classList.remove("is-open");
        debugPanel?.setAttribute("aria-hidden", "true");
        assetDrawer?.classList.add("is-open");
        assetDrawer?.setAttribute("aria-hidden", "false");
        assetToggle()?.setAttribute("aria-expanded", "true");
      } else if (next === "debug") {
        setRuntimeConfigReadOnly(false);
        assetDrawer?.classList.remove("is-open");
        assetDrawer?.setAttribute("aria-hidden", "true");
        assetToggle()?.setAttribute("aria-expanded", "false");
        debugPanel?.classList.add("is-open");
        debugPanel?.setAttribute("aria-hidden", "false");
        setDebugView("run");
      } else {
        setRuntimeConfigReadOnly(false);
        assetDrawer?.classList.remove("is-open");
        assetDrawer?.setAttribute("aria-hidden", "true");
        debugPanel?.classList.remove("is-open");
        debugPanel?.setAttribute("aria-hidden", "true");
      }
      syncRuntimeDualCore?.({
        active: true,
        preference: runtimeWorkbench.dataset.layoutPreference || "balanced",
        maximize: runtimeWorkbench.dataset.maximizeMode || "",
        microOpen: next !== null
      });
      return true;
    };
    if (workbench) workbench._studioRuntimeSwitchSidePanel = (panel) => switchStudioSidePanel?.(panel);
    const ensureRuntimeDualCoreControls = () => {
      const runtimeWorkbench = stage.closest(".studio-design-workbench");
      const runtimeGraphPanel = stage.closest(".project-graph-preview");
      const runtimeDebugPanel = runtimeWorkbench?.querySelector("#team-debug-dialog");
      if (!runtimeGraphPanel || !runtimeDebugPanel) return;
      const graphHead = runtimeGraphPanel.querySelector(":scope > .panel-head");
      if (graphHead && !graphHead.querySelector("[data-runtime-dual-controls]")) {
        graphHead.insertAdjacentHTML("beforeend", `<div class="studio-runtime-dual-controls" data-runtime-dual-controls hidden><button type="button" class="studio-panel-maximize-btn" data-runtime-panel-maximize="macro" aria-pressed="false" title="${state.locale === "en" ? "Maximize Macro Graph" : "最大化宏观图谱"}" aria-label="${state.locale === "en" ? "Maximize Macro Graph" : "最大化宏观图谱"}">⛶</button></div>`);
        graphHead.querySelector("[data-runtime-panel-maximize]")?.addEventListener("click", () => {
          const current = runtimeWorkbench?.dataset.maximizeMode;
          syncRuntimeDualCore({ preference: runtimeWorkbench?.dataset.layoutPreference || "balanced", maximize: current === "macro" ? "" : "macro" });
        });
      }
      if (!runtimeWorkbench?.querySelector("[data-runtime-split-handle]")) {
        runtimeWorkbench?.insertAdjacentHTML("beforeend", `<button type="button" class="studio-runtime-split-handle" data-runtime-split-handle aria-label="${state.locale === "en" ? "Resize graph and chat panels" : "调整图谱和群聊面板宽度"}" title="${state.locale === "en" ? "Resize graph and chat panels" : "调整图谱和群聊面板宽度"}"><span aria-hidden="true"></span></button>`);
        const splitHandle = runtimeWorkbench?.querySelector("[data-runtime-split-handle]");
        let splitDrag = null;
        let runtimeSplitRaf = null;
        splitHandle?.addEventListener("pointerdown", (event) => {
          if (isCompactPanelViewport()) return;
          runtimeWorkbench.classList.add("is-split-dragging");
          const bounds = runtimeWorkbench.getBoundingClientRect();
          splitDrag = { pointerId: event.pointerId, left: bounds.left, width: bounds.width };
          splitHandle.setPointerCapture(event.pointerId);
          event.preventDefault();
        });
        splitHandle?.addEventListener("pointermove", (event) => {
          if (!splitDrag || event.pointerId !== splitDrag.pointerId) return;
          const ratio = Math.min(0.7, Math.max(0.3, (event.clientX - splitDrag.left) / splitDrag.width));
          runtimeWorkbench.style.setProperty("--studio-runtime-split", `${Math.round(ratio * 100)}%`);
          if (!runtimeSplitRaf) {
            runtimeSplitRaf = window.requestAnimationFrame(() => {
              runtimeSplitRaf = null;
              updateStudioGraph?.fitViewport?.();
            });
          }
        });
        const finishSplitDrag = (event) => {
          if (splitDrag?.pointerId === event.pointerId) {
            splitDrag = null;
            runtimeWorkbench.classList.remove("is-split-dragging");
            if (runtimeSplitRaf) {
              window.cancelAnimationFrame(runtimeSplitRaf);
              runtimeSplitRaf = null;
            }
            updateStudioGraph?.fitViewport?.();
          }
        };
        splitHandle?.addEventListener("pointerup", finishSplitDrag);
        splitHandle?.addEventListener("pointercancel", finishSplitDrag);
        splitHandle?.addEventListener("keydown", (event) => {
          const delta = event.shiftKey ? 0.08 : 0.04;
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const current = Number.parseFloat(getComputedStyle(runtimeWorkbench).getPropertyValue("--studio-runtime-split")) || 50;
          const next = Math.min(70, Math.max(30, current + (event.key === "ArrowRight" ? delta * 100 : -delta * 100)));
          runtimeWorkbench.style.setProperty("--studio-runtime-split", `${next}%`);
          updateStudioGraph?.fitViewport?.();
        });
      }
      const debugActions = runtimeDebugPanel.querySelector(":scope > .team-debug-panel-head .team-debug-panel-actions");
      if (debugActions && !debugActions.querySelector("[data-runtime-dual-controls]")) {
        debugActions.insertAdjacentHTML("afterbegin", `<div class="studio-runtime-dual-controls" data-runtime-dual-controls hidden><button type="button" class="studio-panel-maximize-btn" data-runtime-panel-maximize="micro" aria-pressed="false" title="${state.locale === "en" ? "Maximize Micro Chat" : "最大化微观群聊"}" aria-label="${state.locale === "en" ? "Maximize Micro Chat" : "最大化微观群聊"}">⛶</button></div>`);
        debugActions.querySelector("[data-runtime-panel-maximize]")?.addEventListener("click", () => {
          const current = runtimeWorkbench?.dataset.maximizeMode;
          syncRuntimeDualCore({ preference: runtimeWorkbench?.dataset.layoutPreference || "balanced", maximize: current === "micro" ? "" : "micro" });
        });
      }
    };
    ensureRuntimeDualCoreControls();
    state.showTeamGraphUnsavedDebugNotice = showUnsavedDebugNotice;
    const simulateTeam = async (input, mode = "dry-run") => {
      const prompt = String(input || "").trim();
      if (!prompt) {
        setEditorState(state.locale === "en" ? "Enter a task to debug." : "请输入本次调试任务。");
        return false;
      }
      if (dirty) {
        showUnsavedDebugNotice();
        state.teamStudioDialog?.("run");
        return false;
      }
      const runGeneration = (state._studioRunGeneration || 0) + 1;
      state._studioRunGeneration = runGeneration;
      setEditorState(state.locale === "en" ? "Checking role model readiness…" : "正在检查角色模型配置…");
      const ready = await confirmTeamRuntimeReadiness(projectId, authoring, pageRequest);
      if (state._studioRunGeneration !== runGeneration) return false;
      if (!ready) {
        if (isCurrentRequest(pageRequest)) setEditorState(state.locale === "en" ? "Debug run cancelled; configure the listed roles and try again." : "调试已取消；请配置提示中的角色后重试。");
        return false;
      }
      const abortController = new AbortController();
      state._activeSimulationAbort = abortController;
      let simulationFinished = false;
      let activeSimulationId = "";
      const runtimeLockToken = `${runGeneration}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
      state._studioRuntimeLockToken = runtimeLockToken;
      const ownsRuntimePanel = () => state._studioRunGeneration === runGeneration
        && (!activeSimulationId || state.studioActiveRun?.simulationId === activeSimulationId);
      const releaseRuntimeUi = () => {
        if (state._studioRuntimeLockToken !== runtimeLockToken) return false;
        if (stage.isConnected) updateStudioGraph?.update({ runtimeLock: false, readOnly: false });
        if (hud) hud.hidden = true;
        syncDebugRunButton(simulationFinished ? "terminal" : "idle");
        if (simulationFinished) clearStudioActiveRun(activeSimulationId);
        if (state.studioActiveRun?.simulationId === activeSimulationId) state.studioActiveRun = null;
        delete state._studioRuntimeLockToken;
        return true;
      };
      const result = $("#team-simulation-result");
      setDebugView("run");
      syncDebugRunButton("running");
      ensureRuntimeDualCoreControls();
      syncRuntimeDualCore({ active: true, preference: "balanced" });
      updateStudioGraph?.setRuntimeProgress([]);
      updateStudioGraph?.update({ runtimeLock: true, readOnly: false });
      if (result) result.innerHTML = `<p class="form-status" role="status">${state.locale === "en" ? "Studio debug run in progress…" : "Studio 调试运行中…"}</p>`;
      setEditorState(state.locale === "en" ? "Studio debug run in progress…" : "Studio 调试运行中…");
      let hud = stage?.querySelector(".studio-runtime-hud");
      if (!hud && stage) {
        hud = document.createElement("div");
        hud.className = "studio-runtime-hud";
        hud.innerHTML = `<span class="studio-runtime-hud-pulse" aria-hidden="true"></span><span class="studio-runtime-hud-metrics"><span class="studio-hud-timer">00:00</span><span class="studio-hud-status">${state.locale === "en" ? "Running" : "运行中"}</span></span><button type="button" class="studio-runtime-hud-btn" data-studio-hud-focus><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/></svg><span>${state.locale === "en" ? "Focus active" : "聚焦活跃节点"}</span></button>`;
        stage.append(hud);
      }
      if (hud) hud.hidden = false;
      const startTime = Date.now();
      let lastActiveRoleId = "";
      const hudTimer = setInterval(() => {
        if (!hud || hud.hidden) return;
        const elapsedSec = Math.floor((Date.now() - startTime) / 1000);
        const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
        const secs = String(elapsedSec % 60).padStart(2, "0");
        const timerEl = hud.querySelector(".studio-hud-timer");
        if (timerEl) timerEl.textContent = `${mins}:${secs}`;
      }, 1000);
      const focusBtn = hud?.querySelector("[data-studio-hud-focus]");
      const onFocusClick = () => {
        if (lastActiveRoleId) updateStudioGraph?.focusRoleNode?.(lastActiveRoleId);
      };
      focusBtn?.addEventListener("click", onFocusClick);
      try {
        const teamResponse = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}`);
        const team = await teamResponse.json();
        if (!teamResponse.ok) throw new Error(team.error || "无法读取团队版本身份");
        const teamId = team.teamId || team.teamRootId || team.projectId;
        const teamVersionId = team.teamVersionId || team.projectId;
        const response = await pageFetch(`/api/v2/teams/${encodeURIComponent(teamId)}/versions/${encodeURIComponent(teamVersionId)}/simulations`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ prompt, locale: state.locale, mode })
        });
        const payload = await response.json();
        if (!isCurrentRequest(pageRequest)) return false;
        if (!response.ok) throw new Error(payload.error || (state.locale === "en" ? "Team debug run failed." : "团队调试失败。"));
        let simulation = payload.simulation || {};
        activeSimulationId = simulation.simulationId || "";
        state.studioActiveRun = { teamId, teamVersionId, simulationId: simulation.simulationId };
        writeStudioActiveRun(state.studioActiveRun);
        let simulationState = payload.state || {};
        let cursor = 0;
        const transcript = [];
        const roleCards = new Map();
        const pendingHandoffs = new Map();
        const roleDefinitions = Object.values(authoring.roles || authoring.seats || {});
        const roleName = (roleId) => roleDefinitions.find((role) => role.roleId === roleId || role.id === roleId)?.name
          || roleDefinitions.find((role) => role.roleId === roleId || role.id === roleId)?.title
          || (roleId === "__system_start__" ? (state.locale === "en" ? "Start" : "开始")
            : roleId === "__system_end__" ? (state.locale === "en" ? "End" : "结束") : roleId);
        const eventActivationKey = (item) => item.executionId || `${item.roleId || ""}:${item.branchId || ""}:${item.loopIteration || 1}`;
        const eventLabel = (item) => {
          const english = state.locale === "en";
          const role = roleName(item.roleId || "");
          const labels = {
            "role_waiting": english ? `${role} is working` : `${role} 正在工作中`,
            "role_retry_scheduled": english ? `${role} will retry (attempt ${item.attempt || "?"}/${item.maxAttempts || "?"})` : `${role} 将重试（第 ${item.attempt || "?"}/${item.maxAttempts || "?"} 次）`,
            "join_activated": english ? `Join activated for ${role}` : `${role} 汇聚已启动`,
            "join_quorum_reached": english ? `Join condition met for ${role}` : `${role} 已满足汇聚条件`,
            "join_late_arrival_ignored": english ? `Late result ignored at ${role}` : `${role} 忽略了迟到结果`,
            "human_review_requested": english ? `Review requested for ${role}` : `${role} 已提交人工审核`,
            "human_review_approved": english ? `Review approved for ${role}` : `${role} 说同意`,
            "human_review_rework_requested": english ? `Rework requested for ${role}` : `${role} 说请再改改`,
            "human_review_rejected": english ? `Review rejected and routed for ${role}` : `${role} 说不同意，已转交`,
            "human_review_decision_rejected": english ? `Review decision rejected for ${role}` : `${role} 的审核决定是不同意`,
            "human_review_paused": english ? `Run paused for review` : "运行已暂停，等待审核",
            "human_review_terminated": english ? `Run terminated during review` : "审核终止了运行",
            "human_review_expired": english ? `Review timed out` : "审核已超时",
            "run_waiting": english ? `Run is waiting: ${item.reason || "external decision"}` : `运行正在等待：${item.reason || "外部决策"}`,
            "run_stopping": english ? "Run is stopping after the active transition" : "当前流转结束后将停止运行",
            "run_stopped": english ? "Run stopped" : "运行已停止",
            "run_terminated": english ? "Run terminated" : "运行已终止"
          };
          return labels[item.type] || String(item.type || "event").replaceAll("_", " ");
        };
        const drawTranscript = (events = []) => {
          if (!result || !ownsRuntimePanel()) return;
          let panel = result.querySelector(".team-simulation-result");
          if (!panel) {
            result.innerHTML = `<div class="team-simulation-result"><div class="panel-head"><strong>${state.locale === "en" ? "Debug trace" : "调试过程"}</strong><span class="status-chip running">${esc(studioSimulationStatus("running"))}</span></div><div class="team-debug-transcript-wrap"><ol class="team-debug-transcript" aria-live="polite"></ol><button type="button" class="team-debug-new-messages" hidden>${state.locale === "en" ? "↓ New messages" : "↓ 有新消息"}</button></div><p class="form-hint">${state.locale === "en" ? "The debug panel stays visible while this run is active. Use Stop to end it." : "调试运行期间面板保持显示；点击“停止”可结束任务。"}</p>${studioRuntimeAuditDrawerMarkup(state.locale)}</div>`;
            panel = result.querySelector(".team-simulation-result");
          }
          bindStudioRuntimeAuditDrawer(result, updateStudioGraph, roleName);
          const list = panel.querySelector(".team-debug-transcript");
          const chip = panel.querySelector(".status-chip");
          const transcriptFollow = bindStudioTranscriptSmartScroll(panel);
          const wasAtBottom = list.dataset.userReading !== "true" && list.scrollHeight - list.scrollTop - list.clientHeight <= 56;
          appendStudioUserPrompt(list, prompt);
          const addSection = (card, label, value, className = "") => {
            if (!value) return;
            const bubbleBody = card.querySelector(".team-debug-bubble-body") || card.querySelector(".team-debug-bubble") || card;
            let section = bubbleBody.querySelector(`[data-debug-section="${className || label}"]`);
            if (className === "output") {
              const template = document.createElement("template");
              template.innerHTML = studioTranscriptSectionMarkup(label, value);
              const nextSection = template.content.firstElementChild;
              if (!nextSection) return;
              nextSection.dataset.debugSection = className || label;
              if (section) section.replaceWith(nextSection);
              else bubbleBody.append(nextSection);
              bindStudioMessageMore(nextSection);
              return;
            }
            if (!section) {
              section = document.createElement("section");
              section.dataset.debugSection = className || label;
              section.innerHTML = `<details><summary>${esc(label)}</summary><pre></pre></details>`;
              bubbleBody.append(section);
            }
            section.querySelector("pre").textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
          };
          const appendRuntimeFailure = (failure, details = {}) => {
            const message = studioSimulationErrorText(failure || details.message || (state.locale === "en" ? "The debug run failed." : "调试运行失败。"));
            const failureItem = document.createElement("li");
            failureItem.className = "team-debug-event team-debug-event-failure run-error";
            failureItem.dataset.eventType = "simulation.failed";
            const time = document.createElement("time");
            time.textContent = studioSimulationEventTime({ at: new Date().toISOString() });
            const label = document.createElement("strong");
            label.textContent = state.locale === "en" ? "Debug run failed" : "调试运行失败";
            const body = document.createElement("span");
            body.textContent = message;
            failureItem.append(time, label, body);
            if (details.errorCode || details.backend || details.modelId) {
              const diagnostic = document.createElement("small");
              diagnostic.textContent = [details.errorCode, details.backend, details.modelId].filter(Boolean).join(" · ");
              failureItem.append(diagnostic);
            }
            list.append(failureItem);
            const raw = { message: failure || details.message || message, ...details };
            const detailsBlock = document.createElement("details");
            detailsBlock.className = "team-debug-runtime-failure-details";
            detailsBlock.open = true;
            detailsBlock.innerHTML = `<summary>${state.locale === "en" ? "Failure details" : "失败诊断详情"}</summary><pre></pre>`;
            detailsBlock.querySelector("pre").textContent = typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
            failureItem.append(detailsBlock);
            list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
          };
          for (const item of events) {
            const flowEvent = item.type === "flow.activated";
            if (flowEvent) {
              appendStudioRuntimeHandoff(roleCards, item, roleName, pendingHandoffs);
              continue;
            }
            if (item.fromRoleId === "__system_start__" || item.toRoleId === "__system_end__" || item.eventType === "START") continue;
            if (item.roleId && (item.type === "role_waiting" || item.type === "role.started")) {
              lastActiveRoleId = item.roleId;
              const hudStatus = hud?.querySelector(".studio-hud-status");
              if (hudStatus) hudStatus.textContent = `${state.locale === "en" ? "Active" : "执行中"}: ${roleName(item.roleId)}`;
            }
            const eventType = String(item.type || "");
            if (eventType === "role_retry_scheduled" || eventType.startsWith("join_") || eventType.startsWith("human_review_") || eventType.startsWith("run_")) {
              const notice = document.createElement("li");
              notice.className = `team-debug-event team-debug-event-${eventType.replaceAll(".", "-")}`;
              notice.dataset.eventType = eventType;
              const time = document.createElement("time");
              time.textContent = studioSimulationEventTime(item);
              const message = document.createElement("span");
              message.textContent = eventLabel(item);
              notice.append(time, message);
              if (item.reason || item.errorCode || item.backoffMs) {
                const detail = document.createElement("small");
                detail.textContent = [item.reason, item.errorCode, item.backoffMs ? `${item.backoffMs} ms` : ""].filter(Boolean).join(" · ");
                notice.append(detail);
              }
              list.append(notice);
              continue;
            }
            if (item.type === "simulation.started") continue;
            if (item.type === "simulation.completed" || item.type === "simulation.failed" || item.type === "simulation.stopped") {
              if (chip) {
                const finalStatus = item.type === "simulation.completed" ? "completed" : item.type === "simulation.stopped" ? "stopped" : "failed";
                chip.className = `status-chip ${finalStatus}`;
                chip.textContent = studioSimulationStatus(finalStatus);
              }
              if (item.type === "simulation.failed") {
                appendRuntimeFailure(item.error || item.failure || item.errorEnvelope?.message, item.errorEnvelope || item);
              }
              continue;
            }
            if (item.type === "agent_event") {
              const key = eventActivationKey(item);
              let card = roleCards.get(key);
              if (!card) {
                const roleDef = roleDefinitions.find((r) => r.roleId === item.roleId || r.id === item.roleId) || {};
                const template = document.createElement("template");
                template.innerHTML = studioRuntimeRoleCardMarkup({ event: { ...item, status: "working" }, roleName: roleName(item.roleId || "system"), backend: item.backend || roleDef.backend || "", authoring, auditIndex: Math.max(0, transcript.indexOf(item)) });
                card = template.content.firstElementChild;
                if (!card) continue;
                card.dataset.executionKey = key;
                list.append(card);
                roleCards.set(key, card);
              }
              card._studioAuditItem = { ...(card._studioAuditItem || {}), ...item };
              card.dataset.status = "working";
              const statusSpan = card.querySelector(".team-debug-time-status") || card.querySelector("header span");
              if (statusSpan) statusSpan.textContent = studioAgentProgressSummary(item, state.locale);
              continue;
            }
            if (!String(item.type || "").startsWith("role.") && item.type !== "role_waiting") continue;
            const key = eventActivationKey(item);
            let card = roleCards.get(key);
            if (!card) {
              const roleDef = roleDefinitions.find((r) => r.roleId === item.roleId || r.id === item.roleId) || {};
              const backend = item.backend || roleDef.backend || "";
              const template = document.createElement("template");
              template.innerHTML = studioRuntimeRoleCardMarkup({ event: item, roleName: roleName(item.roleId || "system"), backend, authoring, auditIndex: Math.max(0, transcript.indexOf(item)) });
              card = template.content.firstElementChild;
              if (!card) continue;
              card.dataset.executionKey = key;
              list.append(card);
              roleCards.set(key, card);
              for (const handoff of pendingHandoffs.get(item.roleId) || []) appendStudioRuntimeHandoff(roleCards, handoff, roleName, pendingHandoffs);
              pendingHandoffs.delete(item.roleId);
            }
            card._studioAuditItem = { ...(card._studioAuditItem || {}), ...item };
            const status = item.type === "role_waiting" ? "working"
              : item.type === "role.started" ? "working"
              : item.type === "role.input_ready" ? "accepted"
              : item.type === "role.failed" ? "failed" : item.type === "role.skipped" ? "skipped" : "completed";
            card.dataset.status = status;
            const attempt = item.attempt ? ` · ${state.locale === "en" ? "attempt" : "尝试"} ${item.attempt}/${item.maxAttempts || "?"}` : "";
            const duration = item.durationMs !== undefined ? ` · ${Number(item.durationMs).toLocaleString(state.locale)} ms` : "";
            const statusSpan = card.querySelector(".team-debug-time-status") || card.querySelector("header span");
            if (statusSpan) {
              if (item.type === "role_waiting" || item.type === "role.started") {
                statusSpan.textContent = studioRoleWaitingSummary(item, state.locale);
              } else {
                statusSpan.textContent = `${studioSimulationEventTime(item)} · ${studioSimulationStatus(status)}${attempt}${duration}`;
              }
            }
            if (item.type === "role.input_ready" || item.inputContext) {
              addSection(card, state.locale === "en" ? "Input" : "收到的任务", item.inputContext, "input");
            }
            if (item.stdout || item.stdoutPreview || item.failure) {
              addSection(card, item.failure ? (state.locale === "en" ? "Failure" : "异常诊断") : (state.locale === "en" ? "Output" : "执行输出"), item.failure || item.stdout || item.stdoutPreview, "output");
            }
            const diagnostics = {
              ...(item.backend ? { backend: item.backend } : {}),
              ...(item.modelId ? { modelId: item.modelId } : {}),
              ...(item.harnessTemplate ? { harnessTemplate: item.harnessTemplate } : {}),
              ...(item.promptCalls ? { promptCalls: item.promptCalls } : {}),
              ...(item.estimatedInputTokens !== undefined ? { estimatedInputTokens: item.estimatedInputTokens } : {}),
              ...(item.estimatedOutputTokens !== undefined ? { estimatedOutputTokens: item.estimatedOutputTokens } : {}),
              ...(item.externalDataIsolated !== undefined ? { externalDataIsolated: item.externalDataIsolated } : {})
            };
            if (Object.keys(diagnostics).length) addSection(card, state.locale === "en" ? "Model and execution diagnostics" : "模型与执行诊断", diagnostics, "diagnostics");
            if (item.errorEnvelope) {
              addSection(card, state.locale === "en" ? "Failure details" : "失败诊断详情", item.errorEnvelope, "diagnostic");
            }
          }
          if (wasAtBottom) {
            list.dataset.hasPendingMessages = "false";
            list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
          } else if (events.length) transcriptFollow?.showPendingMessages();
          if (ownsRuntimePanel()) updateStudioGraph?.setRuntimeProgress(transcript);
        };
        const endpoint = `/api/v2/teams/${encodeURIComponent(teamId)}/versions/${encodeURIComponent(teamVersionId)}/simulations`;
        while (true) {
          if (abortController.signal.aborted) break;
          const eventsResponse = await pageFetch(`${endpoint}/${encodeURIComponent(simulation.simulationId)}/events?afterCursor=${cursor}`, { signal: abortController.signal });
          const eventPayload = await eventsResponse.json();
          if (!eventsResponse.ok) throw new Error(eventPayload.error || "读取运行事件失败");
          const incomingEvents = runtimeEventsFromPayload(eventPayload);
          transcript.push(...incomingEvents);
          cursor = Number(eventPayload.cursor || cursor);
          drawTranscript(incomingEvents);
          if (eventPayload.done) break;
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
        const detailResponse = await pageFetch(`${endpoint}/${encodeURIComponent(simulation.simulationId)}`);
        const detailPayload = await detailResponse.json();
        if (!detailResponse.ok) throw new Error(detailPayload.error || "读取运行状态失败");
        simulation = detailPayload.simulation || simulation;
        simulationState = detailPayload.state || simulationState;
        simulationFinished = simulation.status !== "running";
        if (ownsRuntimePanel()) syncDebugRunButton(simulation.status === "stopping" ? "stopping" : "idle");
        const auditTrail = simulationState.auditTrail || [];
        mergeStudioAuditTrail(roleCards, auditTrail);
        const noopRoles = auditTrail.filter((item) => String(item.status || "").toLowerCase() === "noop");
        const stopped = ["stopped", "stopping"].includes(String(simulation.status || "").toLowerCase()) || ["stopped", "stopping"].includes(String(simulationState.status || "").toLowerCase());
        const failed = !stopped && (simulation.status === "failed" || ["failed", "error"].includes(String(simulationState.status || "").toLowerCase()) || auditTrail.some((item) => String(item.status || "").toLowerCase() === "failed"));
        const output = simulationState.finalOutputsByRoleId
          ? Object.entries(simulationState.finalOutputsByRoleId).flatMap(([roleId, outputs]) => (outputs || []).map((item) => `${roleName(roleId)}: ${item.content || JSON.stringify(item.data || {})}`)).join("\n\n")
          : "";
        const hasOutput = typeof output === "string" && Boolean(output.trim());
        const succeeded = !stopped && !failed && hasOutput;
        const statusLabel = stopped
          ? (state.locale === "en" ? (simulation.status === "stopping" ? "Stopping" : "Stopped") : (simulation.status === "stopping" ? "正在停止" : "已停止"))
          : failed
          ? (state.locale === "en" ? "Debug run failed" : "调试失败")
          : !hasOutput
            ? (state.locale === "en" ? "No result produced" : "未产出结果")
            : noopRoles.length
              ? (state.locale === "en" ? "Partial result" : "部分完成")
              : (state.locale === "en" ? "Debug run complete" : "调试完成");
        const evidenceHref = studioEvidenceBrowserUrl(teamVersionId, simulation.simulationId || "", simulation.teamId);
        let evidenceEntries = [];
        try {
          const evidenceResponse = await pageFetch(`${endpoint}/${encodeURIComponent(simulation.simulationId || "")}/evidence`, { signal: abortController.signal });
          if (evidenceResponse.ok) {
            const evidencePayload = await evidenceResponse.json();
            evidenceEntries = (Array.isArray(evidencePayload.entries) ? evidencePayload.entries : []).filter(isStudioEvidenceEntryVisible);
          }
        } catch (evidenceError) {
          if (isAbort(evidenceError)) throw evidenceError;
        }
        const emptyMessage = noopRoles.length
          ? (state.locale === "en" ? "No result was produced because one or more roles have no execution binding. Configure a model or execution profile for the listed roles, then retry." : "角色尚未配置执行绑定，因此没有生成结果。请为上方角色配置模型或执行配置后重试。")
          : (state.locale === "en" ? "The debug run returned no final result." : "调试未返回最终结果。");
        const terminalFailure = [...transcript].reverse().find((item) => item.type === "simulation.failed");
        const displayedFailure = studioSimulationErrorText(simulationState.error || simulation.failureSummary || terminalFailure?.error || emptyMessage);
        if (result && ownsRuntimePanel()) {
          drawTranscript();
          result.querySelector(".team-simulation-result > .form-hint")?.remove();
          const transcriptList = result.querySelector(".team-debug-transcript");
          const participantCount = new Set(auditTrail
            .filter((item) => item.roleId && String(item.status || "").toLowerCase() !== "noop")
            .map((item) => item.roleId)).size;
          const transitionCount = transcript.filter((item) => item.type === "flow.activated").length;
          transcriptList?.insertAdjacentHTML("beforeend", studioCollaborationSummaryMarkup({
            input: prompt,
            participantCount,
            transitionCount,
            output: hasOutput ? output : displayedFailure,
            evidenceEntries,
            evidenceHref,
            statusLabel,
            statusClass: succeeded && !noopRoles.length ? "completed" : "warning"
          }));
          const summary = transcriptList?.lastElementChild;
          bindStudioMessageMore(summary);
          transcriptList?.scrollTo({ top: transcriptList.scrollHeight, behavior: "smooth" });
        }
        if (ownsRuntimePanel()) setEditorState(stopped
          ? (state.locale === "en" ? (simulation.status === "stopping" ? "Stop requested; the debug run is finishing its current operation." : "Debug run stopped before completion.") : (simulation.status === "stopping" ? "已请求停止；当前操作完成后将结束调试。" : "调试运行已停止，未完成全部流程。"))
          : failed
          ? (state.locale === "en" ? "Debug run failed; review the role details and retry." : "调试失败；请检查角色执行信息后重试。")
          : !hasOutput
            ? emptyMessage
            : noopRoles.length
              ? (state.locale === "en" ? "A partial result was produced; some roles were not run." : "已生成部分结果；仍有角色未执行。")
          : (state.locale === "en" ? "Debug run completed." : "调试完成。"));
        return succeeded;
      } catch (error) {
        if (isAbort(error)) return false;
        const message = studioSimulationErrorText(error.message);
        if (ownsRuntimePanel()) {
          const list = result?.querySelector(".team-debug-transcript");
          if (list) {
            const failure = document.createElement("li");
            failure.className = "team-debug-event team-debug-event-failure run-error";
            failure.setAttribute("role", "alert");
            failure.textContent = message;
            list.append(failure);
            list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
          } else if (result) {
            result.innerHTML = `<p class="run-error" role="alert">${esc(message)}</p>`;
          }
          setEditorState(message);
        }
        return false;
      } finally {
        clearInterval(hudTimer);
        focusBtn?.removeEventListener("click", onFocusClick);
        // Keep the user's split ratio and panel state available after the run ends.
        releaseRuntimeUi();
        const preserveRun = !simulationFinished && pageRequest && !isCurrentRequest(pageRequest);
        if (!preserveRun && stage.isConnected && ownsRuntimePanel()) syncDebugRunButton(simulationFinished ? "terminal" : "idle");
        if (!preserveRun && state.studioActiveRun?.simulationId === activeSimulationId) state.studioActiveRun = null;
        if (state._activeSimulationAbort === abortController) state._activeSimulationAbort = null;
      }
    };
    state.runTeamStudioSimulation = simulateTeam;
    const updateStudioGraph = mountStudioGraph(stage, {
      mode: "product-edit",
      authoring,
      canvas,
      viewModel: payload.viewModel,
      readOnly: false,
      showTopologyOrder: true,
      showTechnicalDetails: true,
      initialLayoutMode: "flow",
      defaultAutoLayout: true,
      defaultAutoLayoutRequestId: 1,
      canSaveWorkbench: true,
      historyContext: captureEditorHistoryContext(),
      rolePackages: studioRolePackages,
      projectConfig: { modelCatalog: { models: discoveredModels } },
      labels: graphLabels[state.locale],
      commandFormLabels: graphFormLabels[state.locale],
      commandFormHost: workbench?.querySelector("#studio-command-form-host"),
      onCommandFormStateChange: ({ open }) => {
        const commandHost = workbench?.querySelector("#studio-command-form-host");
        if (open) showAssetPanel("properties");
        if (commandHost) commandHost.hidden = !open;
        if (inspector) inspector.hidden = open;
        if (assetBack) assetBack.hidden = open || assetPanelView !== "properties";
        const editorActions = assetDrawer?.querySelector(".studio-asset-editor-actions");
        if (editorActions) editorActions.hidden = open;
      },
      onSelectRole: (roleId) => {
        setStudioSelection({ roleId });
        updateStudioGraph?.update({ selectedRoleId: roleId, selectedFlowKey: "" });
        renderInspector();
        syncAssetNavigatorSelection();
        if (workbench?.classList.contains("is-runtime-dual-core")) {
          assetPanelView = "properties";
          switchStudioSidePanel?.("config");
          return;
        }
        showAssetPanel("properties", { focusInspector: false });
      },
      onSelectFlow: (flowKey) => {
        const flow = Object.values(authoring.flows || {}).find((item) => studioAuthoringFlowKey(item) === flowKey);
        if (!flow) {
          setStudioSelection();
          updateStudioGraph?.update({ selectedRoleId: "", selectedFlowKey: "" });
          renderInspector();
          syncAssetNavigatorSelection();
          return;
        }
        setStudioSelection({ flowKey, flowId: flow.flowId });
        updateStudioGraph?.update({ selectedRoleId: "", selectedFlowKey: flowKey });
        renderInspector();
        syncAssetNavigatorSelection();
        if (workbench?.classList.contains("is-runtime-dual-core")) {
          assetPanelView = "properties";
          switchStudioSidePanel?.("config");
          return;
        }
        showAssetPanel("properties", { focusInspector: false });
      },
      onOpenTeamAssets: () => showAssetPanel("list"),
      onClearSelection: () => {
        setStudioSelection();
        updateStudioGraph?.update({ selectedRoleId: "", selectedFlowKey: "" });
        renderInspector();
        syncAssetNavigatorSelection();
      },
      onChatGenerate: () => state.teamStudioDialog?.("assistant"),
      onOpenDebug: () => {
        state.teamStudioDialog?.("run");
        if (dirty) showUnsavedDebugNotice();
      },
      onQuickDebugRun: (input) => simulateTeam(input),
      onFocusDebugInput: () => { state.teamStudioDialog?.("run"); return true; },
      onStatusChange: setEditorState,
      onToast: (tone, message) => {
        setEditorState(message);
        if (tone === "error") showToast(message);
      },
      onApplyCommand: async (result) => {
        let convertedSourceAssets;
        const pendingSourceRole = result.repositoryRoleId ? studioSourceRolesByCommandId.get(result.repositoryRoleId) : undefined;
        if (pendingSourceRole && result.selectedRoleId) {
          const sourceResponse = await pageFetch(`/api/v2/studio/role-sources/${encodeURIComponent(pendingSourceRole.sourceId)}/roles/${encodeURIComponent(pendingSourceRole.roleKey)}/convert?commit=${encodeURIComponent(pendingSourceRole.commit)}`, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ roleId: result.selectedRoleId })
          });
          const sourcePayload = await sourceResponse.json();
          if (!sourceResponse.ok) throw new Error(sourcePayload.error || "Unable to convert the source role.");
          convertedSourceAssets = sourcePayload.result?.files || {};
        }
        authoring = result.authoring;
        canvas = result.canvas;
        if (result.historyContext) {
          const history = result.historyContext;
          selection.assets = history.assets || selection.assets;
          pendingRoleAssets.clear();
          for (const key of history.pendingRoleAssets || []) pendingRoleAssets.add(key);
          pendingContractSchemas.clear();
          for (const path of history.pendingContractSchemas || []) pendingContractSchemas.add(path);
          contractsDirty = Boolean(history.contractsDirty);
          modelSelectionDirty = Boolean(history.modelSelectionDirty);
        }
        workbench._studioCurrentTeamSnapshot = { authoring, assets: selection.assets, teamVersionDigest: projectDigest };
        const selectedFlow = result.selectedFlowKey
          ? Object.values(authoring.flows || {}).find((flow) => studioAuthoringFlowKey(flow) === result.selectedFlowKey)
          : null;
        const selectedRoleId = result.selectedFlowKey ? "" : result.selectedRoleId || "";
        setStudioSelection({ roleId: selectedRoleId, flowKey: result.selectedFlowKey || "", flowId: selectedFlow?.flowId || "" });
        if (result.repositoryRoleId) {
          const template = studioRoleTemplatesByCommandId.get(result.repositoryRoleId);
          if (template && result.selectedRoleId) {
            const templateResponse = await pageFetch(`/api/v2/studio/role-repository/${encodeURIComponent(template.roleId)}/versions/${encodeURIComponent(template.versionId)}`);
            const templatePayload = await templateResponse.json();
            if (!templateResponse.ok) throw new Error(templatePayload.error || "Unable to load role template assets.");
            selection.assets.roles ||= {};
            selection.assets.roles[result.selectedRoleId] = templatePayload.assets || {};
            for (const file of Object.keys(templatePayload.assets || {})) pendingRoleAssets.add(`${result.selectedRoleId}/${file}`);
          }
          if (convertedSourceAssets && result.selectedRoleId) {
            selection.assets.roles ||= {};
            selection.assets.roles[result.selectedRoleId] = convertedSourceAssets;
            for (const file of Object.keys(convertedSourceAssets)) pendingRoleAssets.add(`${result.selectedRoleId}/${file}`);
          }
        }
        updateStudioGraph?.update({
          authoring,
          canvas,
          viewModel: undefined,
          selectedRoleId,
          selectedFlowKey: result.selectedFlowKey || "",
          historyContext: result.historyContext || captureEditorHistoryContext()
        });
        renderInspector();
        renderAssetNavigator();
        dirty = true;
        setDirty("project-graph");
        setEditorState(state.locale === "en" ? "Unsaved structure changes." : "有未保存的结构修改");
        if (result.selectedRoleId || result.selectedFlowKey) showAssetPanel("properties");
      },
      onApplyCanvas: (nextCanvas) => {
        canvas = nextCanvas;
        dirty = true;
        setDirty("project-graph");
        setEditorState(state.locale === "en" ? "Unsaved layout changes." : "有未保存的布局修改");
      },
      onValidateWorkbench: async () => {
        syncAllRoleReviewAuthorities();
        let result;
        let validation;
        try {
          result = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}/design/validate`, {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ authoring })
          });
          validation = await result.json();
        } catch (error) {
          if (isAbort(error)) return;
          showStudioErrorDialog(error.message || (state.locale === "en" ? "Unable to validate the TeamVersion design." : "团队版本设计校验失败。"));
          return;
        }
        if (!isCurrentRequest(pageRequest)) return;
        const problemsDrawer = document.querySelector("#studio-problems-drawer");
        const problemsList = problemsDrawer?.querySelector(".studio-problems-list");
        const statusElement = $("#project-design-status");
        if (!result.ok || validation.ok === false) {
          const diagnostics = validation.diagnostics || [];
          const errorMsg = validation.error || diagnostics.map((item) => item.message).join("; ") || (state.locale === "en" ? "Structure validation failed." : "结构校验失败");
          showStudioErrorDialog(errorMsg);
          if (problemsDrawer && problemsList && diagnostics.length) {
            problemsList.innerHTML = diagnostics.map((d) => {
              const roleTag = d.roleId ? `<span class="problem-role-tag">${esc(d.roleId)}</span>` : "";
              const flowTag = d.flowKey ? `<span class="problem-role-tag">${esc(d.flowKey)}</span>` : "";
              return `<li class="studio-problem-item" data-problem-role="${esc(d.roleId || "")}" data-problem-flow="${esc(d.flowKey || "")}" tabindex="0"><span class="problem-icon">●</span><div class="problem-item-text"><span>${esc(d.message || d.code || "校验错误")}</span>${roleTag}${flowTag}</div></li>`;
            }).join("");
            problemsDrawer.hidden = false;
          }
          statusElement?.querySelector(".studio-problems-trigger")?.remove();
          return;
        }
        setEditorState(state.locale === "en" ? "Structure validation passed." : "结构校验通过");
        if (problemsDrawer) problemsDrawer.hidden = true;
        statusElement?.querySelector(".studio-problems-trigger")?.remove();
      },
      onSaveWorkbench: async () => {
        const reviewContractsChanged = syncAllRoleReviewAuthorities();
        if (!dirty && !reviewContractsChanged) { setEditorState(state.locale === "en" ? "There are no unsaved changes." : "没有待保存的修改"); return; }
        setEditorState(state.locale === "en" ? "Saving TeamVersion design…" : "正在保存团队设计…");
        let result;
        let saved;
        try {
          result = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}/save`, {
            method: "PUT", headers: { "content-type": "application/json" },
            body: JSON.stringify({ authoring, assets: selection.assets, expectedTeamVersionDigest: projectDigest })
          });
          saved = await result.json();
        } catch (error) {
          if (isAbort(error)) return;
          showStudioErrorDialog(error.message || (state.locale === "en" ? "Unable to save the TeamVersion design." : "团队版本设计保存失败。"));
          return;
        }
        if (!isCurrentRequest(pageRequest)) return;
        if (!result.ok) {
          showStudioErrorDialog(saved.error || "团队版本保存失败");
          return;
        }
        dirty = false;
        clearDirty("project-graph");
        pendingRoleAssets.clear();
        pendingContractSchemas.clear();
        contractsDirty = false;
        modelSelectionDirty = false;
        if (saved.createdDraft) {
          navigate(withCurrentSearch(`/studio/teams/${encodeURIComponent(saved.teamVersionId)}/design`));
          return;
        }
        projectDigest = saved.teamVersionDigest || saved.saveSnapshotDigest || projectDigest;
        if (saved.authoring) authoring = saved.authoring;
        workbench._studioCurrentTeamSnapshot = { authoring, assets: selection.assets, teamVersionDigest: projectDigest };
        updateStudioGraph?.update({ authoring, viewModel: undefined, selectedRoleId: selection.roleId, selectedFlowKey: selection.flowKey });
        renderInspector();
        renderAssetNavigator();
        syncAssetNavigatorSelection();
        setEditorState(saved.unchanged ? "内容未变化，无需创建新版本。" : (state.locale === "en" ? "Saved." : "已保存。"));
      },
      onQuickDebugRun: simulateTeam,
      onToggleFullscreen: async () => {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await stage.requestFullscreen();
      }
    });
    stage.removeAttribute("aria-busy");
    markStudioGraphReady(stage);
    setEditorState(state.locale === "en" ? "Team graph loaded and ready to edit." : "团队结构已加载，可以编辑。");
    const problemsDrawer = document.querySelector("#studio-problems-drawer");
    problemsDrawer?.querySelector("[data-problems-close]")?.addEventListener("click", () => {
      problemsDrawer.hidden = true;
    });
    stage._studioGraph = updateStudioGraph;
    problemsDrawer?.addEventListener("click", (event) => {
      const item = event.target.closest?.(".studio-problem-item");
      if (!item) return;
      const targetRole = item.dataset.problemRole;
      const targetFlow = item.dataset.problemFlow;
      if (targetRole) {
        selectedRoleId = targetRole;
        selectedFlowKey = "";
        updateStudioGraph?.update?.({ selectedRoleId: targetRole, selectedFlowKey: "" });
        renderInspector();
        showAssetPanel("properties");
      } else if (targetFlow) {
        selectedRoleId = "";
        selectedFlowKey = targetFlow;
        updateStudioGraph?.update?.({ selectedRoleId: "", selectedFlowKey: targetFlow });
        renderInspector();
        showAssetPanel("properties");
      }
    });
    void resumeStudioProgress(projectId, stage, updateStudioGraph, debugPanel, setDebugView, syncDebugRunButton, setEditorState, pageRequest, authoring);
  } catch (error) { if (isAbort(error)) return;
    stage.removeAttribute("aria-busy");
    stage.textContent = error.message || "Unable to load the project graph.";
    showStudioErrorDialog(error.message || (state.locale === "en" ? "Unable to load the project graph." : "团队结构加载失败。"));
  }
}

async function confirmTeamRuntimeReadiness(teamVersionId, authoring, pageRequest = state.activeRequest) {
  try {
    const fetchBounded = async (url, timeoutMs, options = {}) => {
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
      try {
        return await pageFetch(url, { ...options, signal: controller.signal });
      } catch (error) {
        if (timedOut) {
          const timeoutError = new Error(`Request timed out after ${timeoutMs}ms.`);
          timeoutError.code = "PLATFORM_REQUEST_TIMEOUT";
          throw timeoutError;
        }
        throw error;
      } finally {
        clearTimeout(timer);
      }
    };
    // Prefer the complete discovery snapshot so readiness sees backend and model
    // identity together. Fall back to the bounded UI projection when a slow CLI
    // keeps the aggregate endpoint pending.
    let discoveryResponse;
    try {
      discoveryResponse = await fetchBounded("/api/v2/platform/discovery", 3000);
    } catch (error) {
      if (isAbort(error)) throw error;
      discoveryResponse = await fetchBounded("/api/v2/platform/models", 5000);
    }
    const [designResponse, settingsResponse] = await Promise.all([
      authoring ? Promise.resolve(undefined) : pageFetch(`/api/v2/team-versions/${encodeURIComponent(teamVersionId)}/design`),
      pageFetch("/api/v2/platform/settings")
    ]);
    const discovery = await discoveryResponse.json();
    if (!discoveryResponse.ok) throw new Error(discovery.error || "Unable to discover runtime models.");
    const design = designResponse ? await designResponse.json() : undefined;
    if (designResponse && !designResponse.ok) throw new Error(design.error || "Unable to read the team model bindings.");
    const settingsPayload = await settingsResponse.json();
    if (!settingsResponse.ok) throw new Error(settingsPayload.error || "Unable to read the default model setting.");
    if (pageRequest && !isCurrentRequest(pageRequest)) return false;
    const roles = (authoring || design?.authoring)?.roles || {};
    const models = discovery.models || [];
    const settings = settingsPayload.settings || {};
    const configuredDefault = String(settings.defaultModel || "default");
    const defaultModel = configuredDefault === "default"
      ? models.find((item) => item.backend === settings.defaultProvider && item.runnable)
      : models.find((item) => item.runnable && item.backend === settings.defaultProvider && item.modelId === configuredDefault);
    const issues = [];
    const inheritedRoles = [];
    await Promise.all(Object.entries(roles).map(async ([roleId, role]) => {
      const harnessTemplate = role.harnessTemplate || role.executionBinding?.harnessTemplate || "";
      const modelRef = role.modelRef || (role.backend && role.modelId ? `${role.backend}/${role.modelId}` : "");
      if (!modelRef && defaultModel) {
        inheritedRoles.push(roleId);
        return;
      }
      if (!modelRef) {
        issues.push(`${roleId}: ${state.locale === "en" ? (harnessTemplate ? "Harness template has no runnable model" : "no Harness Template or model is configured") : (harnessTemplate ? "Harness 模板未配置可运行模型" : "未配置 Harness 模板或模型")}`);
        return;
      }
      const backend = role.backend || modelRef.split("/", 1)[0];
      const modelId = role.modelId || modelRef.slice(backend ? backend.length + 1 : 0);
      const model = models.find((item) => item.backend === backend && item.modelId === modelId && (item.status === "verified" || item.runnable === true));
      if (!model) {
        issues.push(`${roleId}: ${state.locale === "en" ? `runnable model ${modelRef || "is not selected"} was not discovered` : `未发现可运行模型 ${modelRef || "（尚未选择）"}`}`);
      }
    }));
    if (!issues.length && !inheritedRoles.length) return true;
    return confirmAction({
      title: issues.length
        ? (state.locale === "en" ? "Some team roles may not run" : "部分团队角色可能无法执行")
        : (state.locale === "en" ? "Use the platform default model?" : "使用平台默认模型运行？"),
      message: state.locale === "en"
        ? `${issues.length ? `${issues.join("\n")}\n` : ""}${inheritedRoles.length ? `Unbound roles: ${inheritedRoles.join(", ")}\n` : ""}Unbound roles use the selected platform default. Explicit role and project model settings keep priority.`
        : `${issues.length ? `${issues.join("\n")}\n` : ""}${inheritedRoles.length ? `未绑定模型：${inheritedRoles.join("、")}\n` : ""}未绑定角色会使用平台默认模型；角色和项目中已配置的模型优先。`,
      confirmLabel: state.locale === "en" ? "Continue anyway" : "仍然继续",
      cancelLabel: state.locale === "en" ? "Return to configure" : "返回配置"
    });
  } catch (error) {
    if (isAbort(error)) return false;
    if (pageRequest && !isCurrentRequest(pageRequest)) return false;
    return confirmAction({
      title: state.locale === "en" ? "Model readiness could not be checked" : "暂时无法确认模型状态",
      message: state.locale === "en"
        ? "Refresh Codex and OpenCode discovery in Platform settings, or continue without a readiness check."
        : "可到平台设置刷新 Codex 和 OpenCode 的发现结果，或跳过检查继续运行。",
      confirmLabel: state.locale === "en" ? "Continue without check" : "跳过检查并继续",
      cancelLabel: state.locale === "en" ? "Cancel" : "取消"
    });
  }
}

async function renderProjectStudio(projectId, pageRequest = state.activeRequest) {
  await renderProjectDraft(projectId, pageRequest);
  if (pageRequest && !isCurrentRequest(pageRequest)) return;
  if (state.studioRoute) {
    const tabs = `<div class="studio-workspace-tabs">${studioWorkspaceNav(projectId, "design")}</div>`;
    frameExistingPage($("#studio-view"), "B", "", tabs);
  }
  await renderProjectGraph(projectId, "project-graph-stage", false, pageRequest);
}

const runTeamGraphMounts = new Map();
function runtimeEventsFromPayload(eventsPayload) {
  return (eventsPayload?.events || []).map((entry) => {
    const record = entry?.record || entry || {};
    // Agent events have a nested provider event. Preserve the v2 envelope type
    // so the transcript can render a safe high level summary instead of the
    // provider's raw event as a graph/runtime event.
    if (record.type === "agent_event" || record.eventType === "agent_event") {
      return { ...record, type: "agent_event", agentEvent: record.event && typeof record.event === "object" ? record.event : undefined };
    }
    const event = record.event && typeof record.event === "object" ? record.event : record;
    return { ...record, ...event, type: event.type || record.type || record.eventType };
  }).filter((event) => typeof event.type === "string");
}
function mountRunTeamGraph(teamVersionId, eventsPayload, taskId = teamVersionId) {
  const root = $("#project-workspace-view");
  if (!root || !teamVersionId) return;
  let mount = runTeamGraphMounts.get(taskId);
  if (mount && !mount.stage.isConnected) {
    runTeamGraphMounts.delete(taskId);
    mount = null;
  }
  if (!mount) {
    const stageId = `project-run-graph-${createUuid()}`;
    root.insertAdjacentHTML("beforeend", `<section class="project-panel project-graph-preview run-team-graph"><div class="panel-head"><div><span class="section-kicker">已选团队 · 任务 ${esc(taskId)}</span><h2>团队协作结构</h2><p class="form-status">只读图谱，用于查看此运行经过的角色与交接。</p></div><span class="status-chip">只读</span></div><div id="${esc(stageId)}" class="graph-stage studio-graph-island" role="img" aria-label="Selected team collaboration graph"></div></section>`);
    const stage = root.querySelector(`#${CSS.escape(stageId)}`);
    if (!stage) return;
    mount = { stage, ready: renderProjectGraph(teamVersionId, stageId, true), events: runtimeEventsFromPayload(eventsPayload) };
    runTeamGraphMounts.set(taskId, mount);
  }
  mount.events = runtimeEventsFromPayload(eventsPayload);
  void Promise.resolve(mount.ready).then((graph) => {
    if (!mount.stage.isConnected) return;
    if (graph?.setRuntimeProgress) graph.setRuntimeProgress(mount.events);
    else window.OGSStudioGraphBundle?.setStudioX6RuntimeProgress?.(mount.stage, mount.events);
  });
}

function projectRunStatusLabel(status) {
  if (state.locale === "en") {
    return ({ waiting_review: "Waiting review", paused: "Paused", pause_requested: "Pausing safely", running: "Running", planning: "Preparing", completed: "Completed", failed: "Failed", cancelled: "Cancelled", cancel_requested: "Waiting for active branches to finish" })[status] || status || "Completed";
  }
  return ({ waiting_review: "等待人工审核", paused: "已安全暂停", pause_requested: "正在等待当前分支安全结束", running: "运行中", planning: "准备运行", completed: "已完成", failed: "运行失败", cancelled: "已取消", cancel_requested: "正在等待当前分支安全结束" })[status] || status || "已完成";
}

async function renderProjectDraft(projectId, pageRequest = state.activeRequest) {
  if (pageRequest && !isCurrentRequest(pageRequest)) return;
  const root = state.studioRoute ? $("#studio-view") : $("#project-workspace-view");
  root?._studioDraftCleanup?.();
  if (root) root._studioDraftCleanup = null;
  if (state.studioRoute) {
    root.classList.add("studio-design-page");
    root.dataset.template = "B";
  } else {
    root.classList.remove("studio-design-page");
    delete root.dataset.template;
  }
  const loading = `<div class="project-loading">${state.locale === "en" ? "Loading team version…" : "正在读取团队版本…"}</div>`;
  root.innerHTML = state.studioRoute
    ? `<section class="page-frame" data-template="B" data-fit><div class="page-frame-body" data-layout-scroll>${loading}</div></section>`
    : loading;
  try {
    const response = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}`); const project = await response.json(); if (!response.ok) throw new Error(project.error || (state.locale === "en" ? "Team version not found." : "团队版本不存在。"));
    state.studioTeamVersion = project;
    const confirmed = project.teamVersionStatus === "trained";
    const adjustmentParams = new URLSearchParams(window.location.search);
    const collaborationProjectId = adjustmentParams.get("collaborationProjectId");
    if (collaborationProjectId) {
      root.insertAdjacentHTML("afterbegin", `<p class="form-hint" role="status">此设计来自 OGS Projects 项目调整。检查并练成后返回项目显式挂载新版本。</p>`);
    }
    const designBackUrl = collaborationProjectId ? `/projects/${encodeURIComponent(collaborationProjectId)}/teams` : state.studioRoute ? "/studio" : "/projects";
    const designBackLabel = state.locale === "en" ? (collaborationProjectId ? "Back to project" : state.studioRoute ? "Team repository" : "Back to project") : (collaborationProjectId ? "返回项目" : state.studioRoute ? "团队仓库" : "返回项目");
    const designTeamId = project.teamId || project.teamRootId || projectId;
    root.innerHTML = `<section class="page-heading page-frame-header"><div><a class="detail-back" href="${designBackUrl}" data-route="${designBackUrl}">← ${designBackLabel}</a><div class="eyebrow">OGS Studio · ${esc(designTeamId)}</div><h1>${esc(project.name)} <span class="version-badge">v${project.teamVersionNumber || 1}</span></h1><p>${esc(project.overview || (state.locale === "en" ? "Team orchestration and asset design workbench" : "团队编排与资产设计工作台"))}</p></div><span class="status-chip ${confirmed ? "trained" : "draft"}">${confirmed ? (state.locale === "en" ? "Trained" : "已练成") : (state.locale === "en" ? "In design" : "设计中")}</span><span class="project-status ${confirmed ? "confirmed" : "draft"}" hidden>${confirmed ? "团队版本已练成" : "团队设计中，可继续调整"}</span></section><nav class="project-steps team-only"><a class="project-step active" href="#team"><span>01</span><strong>团队设计</strong><small>${confirmed ? "已练成版本" : "编辑与验证中"}</small></a></nav><section class="project-grid draft-grid"><article class="project-panel project-editor-panel" id="team"><div class="panel-head"><div><span class="section-kicker">团队资产</span><h2>定义团队职责</h2></div><span class="count-badge">${confirmed ? "TRAINED" : "DESIGN"}</span></div><form id="project-edit-form" class="compact-form"><label>团队名称<input name="name" value="${esc(project.name)}" required maxlength="120"></label><label>团队目标<textarea name="overview" rows="7" maxlength="4000" required>${esc(project.overview || "")}</textarea><span class="field-hint">${esc(copy[state.locale].targetHint)}</span></label><div class="form-actions"><button class="secondary-button" type="submit">保存微调</button>${confirmed ? '<button id="reconfirm-project" class="secondary-button" type="button">另存为新版本</button>' : `<button id="confirm-project" class="primary-button" type="button">${esc(copy[state.locale].trainTeam)}</button>`}</div><p class="form-status" id="project-edit-status"></p></form></article><article class="project-panel project-preview-panel"><div class="panel-head"><div><span class="section-kicker">版本信息</span><h2>团队版本</h2></div><span class="status-chip">${confirmed ? "已练成" : "设计中"}</span></div><div class="preview-list"><div><strong>版本状态</strong><span>${confirmed ? "已练成，可挂载到项目" : "未练成，不能挂载到项目"}</span></div><div><strong>工程资产</strong><span>图谱、角色绑定、角色资产包、上下文映射与流程契约</span></div></div><p class="preview-note">团队工程配置由 Studio 管理；项目通过任务挂载已练成版本，并在各次运行中保存协作过程与产物。</p></article></section>`;
    if (confirmed) {
      const trainedStatus = root.querySelector(".page-heading > .status-chip");
      if (trainedStatus) trainedStatus.textContent = state.locale === "en" ? "Trained" : "已练成";
    }
    const versionChip = root.querySelector(".project-preview-panel .status-chip");
    if (versionChip) {
      versionChip.textContent = confirmed ? "已练成" : "设计中";
      versionChip.classList.add(confirmed ? "trained" : "draft");
    }
    if (state.studioRoute) {
      root.classList.add("studio-design-page");
      root.querySelector(".project-steps")?.remove();
      const editorPanel = root.querySelector(".project-editor-panel");
      const metadataForm = editorPanel?.querySelector("#project-edit-form");
      const releaseAction = metadataForm?.querySelector("#confirm-project, #reconfirm-project");
      const heading = root.querySelector(".page-heading");
      releaseAction?.remove();
      if (state.studioRoute) addStudioWorkspaceNav(root, projectId, "design");
      const teamStatus = heading?.querySelector(".project-status");
      if (teamStatus) teamStatus.textContent = confirmed ? `已练成 · v${project.teamVersionNumber || 1}` : "设计中";
      editorPanel?.remove();
      root.querySelector(".project-preview-panel")?.remove();
      root.querySelector(".project-grid")?.remove();
      root.insertAdjacentHTML("beforeend", '<div class="studio-design-workbench-host" id="studio-workbench-host"></div>');
      metadataForm?.remove();
    } else {
      root.classList.remove("studio-design-page");
    }
    const previewVersion = root.querySelector(".project-preview-panel .preview-list > div:first-child span");
    if (previewVersion) previewVersion.textContent = confirmed ? "已练成版本" : "未练成，仅在 OGS Studio 中可见";
    const previewAssets = root.querySelector(".project-preview-panel .preview-list > div:nth-child(2) span");
    if (previewAssets) previewAssets.textContent = state.locale === "en"
      ? "Topology, role bindings, role packages, Context Map, and flow contracts"
      : "图谱拓扑、角色绑定、角色资产包、上下文映射和流程契约";
    const previewNote = root.querySelector(".project-preview-panel .preview-note");
    if (previewNote) previewNote.textContent = "团队只负责结构、角色和协作方式。";
    if (collaborationProjectId) {
      root.querySelector(".page-heading")?.insertAdjacentHTML("afterend", `<p class="form-hint" role="status">${state.locale === "en" ? "This in-design version is from a project team adjustment. Review and train it, then return to the project to mount it." : "此设计中版本来自 OGS Projects 项目调整。检查并练成后返回项目显式挂载。"}</p>`);
    }
    const graphStatusMarkup = state.studioRoute
      ? `<span class="project-status ${confirmed ? "confirmed" : "draft"}">${confirmed ? "团队版本已练成" : "团队设计中，可继续调整"}</span>`
      : "";
    const graphMarkup = `<section class="project-panel project-graph-preview"><div class="panel-head"><div><span class="section-kicker">OGS Studio · 架构编排</span><h2>团队协作图谱</h2><p id="project-design-status" class="form-status" role="status" aria-live="polite"><span class="studio-graph-status-text">正在加载可编辑团队结构</span></p></div></div><div id="project-graph-stage" class="graph-stage studio-graph-island" role="application" aria-label="Editable team collaboration graph"></div><p class="preview-note">此处编辑团队拓扑；选择角色或流程可打开对应属性。静态校验不代表模型服务或凭据已连通。</p>${graphStatusMarkup}</section>`;
    if (state.studioRoute) root.querySelector("#studio-workbench-host")?.insertAdjacentHTML("beforeend", graphMarkup);
    else root.querySelector(".project-grid")?.insertAdjacentHTML("beforebegin", graphMarkup);
    const graphPanel = root.querySelector(".project-graph-preview");
    let workbench = null;
    let debugPanel = null;
    let panelDockStates = {
      build: { docked: false, floatingBounds: null },
      asset: { docked: false, floatingBounds: null },
      debug: { docked: false, floatingBounds: null }
    };
    let activeDockPanel = null;
    let compactPanelMode = isCompactPanelViewport();
    let undockPanelForDrag = () => {};
    let dockPanelAfterDrag = () => false;
    let syncPanelDockLayout = () => {};
    let assetDrawer = null;
    let assetToggle = null;
    let buildPanel = null;
    if (graphPanel) {
      graphPanel.querySelector(".section-kicker")?.remove();
      graphPanel.querySelector(".studio-canvas-actions .status-chip")?.remove();
      const graphStatus = graphPanel.querySelector("#project-design-status");
      graphStatus?.classList.add("studio-graph-status-bar");
      graphPanel.querySelector("#project-graph-stage")?.after(graphStatus);
      graphPanel.querySelector(".preview-note")?.remove();
      const studioStatus = state.studioRoute ? graphPanel.querySelector(":scope > .project-status") : null;
      if (studioStatus) {
        root.querySelector(".page-heading .project-status")?.remove();
        if (!graphStatus.querySelector(".studio-graph-status-text")) {
          const textSpan = document.createElement("span");
          textSpan.className = "studio-graph-status-text";
          textSpan.textContent = graphStatus.textContent || "";
          graphStatus.replaceChildren(textSpan);
        }
        graphStatus?.append(document.createTextNode(" · "), studioStatus);
      }
      workbench = document.createElement("section");
      workbench.className = "studio-design-workbench";
      workbench.dataset.layoutMode = compactPanelMode ? "compact" : "desktop";
      workbench.dataset.layoutPreference = "structure-focus";
      if (state.studioRoute) root.querySelector("#studio-workbench-host")?.append(workbench);
      else graphPanel.before(workbench);
      workbench.append(graphPanel);
      workbench.insertAdjacentHTML("beforeend", '<aside id="studio-asset-drawer" class="studio-asset-drawer" aria-label="团队配置" aria-hidden="true"><div class="studio-asset-drawer-head" tabindex="0" aria-label="拖动团队配置面板"><button type="button" class="studio-asset-back" data-studio-assets-back hidden aria-label="返回团队配置">←</button><strong>团队配置</strong><button type="button" id="studio-asset-drawer-close" class="close-button" aria-label="关闭团队配置">×</button></div><div id="studio-assets-list-view"><div class="studio-asset-tabs" role="tablist" aria-label="团队配置"><button type="button" role="tab" id="studio-assets-roles-tab" aria-controls="studio-assets-roles" aria-selected="true">角色</button><button type="button" role="tab" id="studio-assets-flows-tab" aria-controls="studio-assets-flows" aria-selected="false">流转</button><button type="button" role="tab" id="studio-assets-global-tab" aria-controls="studio-assets-global" aria-selected="false">全局</button></div><section id="studio-assets-roles" role="tabpanel" aria-labelledby="studio-assets-roles-tab" class="studio-asset-list"></section><section id="studio-assets-flows" role="tabpanel" aria-labelledby="studio-assets-flows-tab" class="studio-asset-list" hidden></section><section id="studio-assets-global" role="tabpanel" aria-labelledby="studio-assets-global-tab" class="studio-asset-list" hidden></section></div><div id="studio-assets-property-view" hidden><div id="studio-command-form-host" hidden></div><section class="studio-property-inspector" id="studio-property-inspector" aria-label="团队配置属性"></section><div class="studio-asset-editor-actions"><span class="form-hint">保存会写入当前团队版本</span><button type="button" class="primary-button" data-studio-save-workspace>保存团队</button></div></div></aside><aside id="team-debug-dialog" class="team-debug-panel" aria-label="调试" aria-hidden="true"><header class="team-debug-panel-head" tabindex="0" aria-label="拖动调试面板"><div><strong>调试</strong><span class="team-debug-run-state" data-debug-run-state></span></div><div class="team-debug-panel-actions"><button class="primary-button" id="team-simulation-run" type="button">开始调试</button><button class="close-button" type="button" data-team-debug-close aria-label="关闭调试面板">×</button></div></header><div class="debug-view-tabs" role="tablist" aria-label="调试视图"><button type="button" role="tab" data-debug-view="config" aria-selected="true">配置</button><button type="button" role="tab" data-debug-view="run" aria-selected="false">运行过程</button></div><div class="team-debug-panel-content"><div class="debug-config-view" data-debug-view-panel="config"><label class="assistant-input-label"><span>调试任务</span><textarea id="team-simulation-input" rows="3" maxlength="4000" placeholder="描述本次要验证的任务"></textarea></label><label class="assistant-input-label"><span>补充资料（可选）</span><textarea id="team-simulation-materials" rows="3" maxlength="8000" placeholder="粘贴背景、原始文本、要求或其他测试数据"></textarea></label><fieldset class="debug-mode-choice" id="team-simulation-mode"><legend>运行方式</legend><label><input type="radio" name="studioSimulationMode" value="dry-run" checked><span data-debug-mode-label="dry-run">仿真</span><small data-debug-mode-description="dry-run">仅预览流程，不调用模型</small></label><label><input type="radio" name="studioSimulationMode" value="sandbox"><span data-debug-mode-label="sandbox">沙箱</span><small data-debug-mode-description="sandbox">调用真实模型，但运行在隔离环境</small></label><p class="form-hint">任务与补充资料将合并作为本次输入；调试使用当前团队版本快照，运行记录独立保存。</p></fieldset></div><div class="debug-run-view" data-debug-view-panel="run" hidden><div id="team-simulation-result" aria-live="polite"></div></div></div></aside>');
      workbench.insertAdjacentHTML("beforeend", '<aside id="team-build-panel" class="studio-asset-drawer studio-build-panel" aria-label="AI 构建" aria-hidden="true"><header class="studio-asset-drawer-head team-build-panel-head" tabindex="0" aria-label="拖动 AI 构建面板"><strong>AI 构建</strong><button class="close-button" type="button" data-team-build-close aria-label="关闭 AI 构建">×</button></header><div class="studio-build-panel-content"><section id="team-assistant" class="team-assistant-panel"></section></div></aside>');
      workbench.insertAdjacentHTML("beforeend", '<aside id="studio-problems-drawer" class="studio-problems-drawer" aria-label="诊断问题" hidden><div class="studio-problems-head"><div class="studio-problems-title"><span class="problem-icon">⚠️</span><strong>' + (state.locale === "en" ? "Problems & Diagnostics" : "结构校验问题与诊断") + '</strong></div><button type="button" class="close-button" data-problems-close aria-label="' + (state.locale === "en" ? "Close problems" : "关闭诊断面板") + '">×</button></div><ul class="studio-problems-list"></ul></aside>');
      workbench.insertAdjacentHTML("beforeend", `<button type="button" class="studio-dock-split-handle" data-studio-dock-split-handle aria-label="${state.locale === "en" ? "Resize canvas and docked sidebar" : "调整画布与侧边栏宽度"}" title="${state.locale === "en" ? "Resize canvas and docked sidebar" : "调整画布与侧边栏宽度"}"><span aria-hidden="true"></span></button>`);
      workbench.addEventListener("click", (event) => {
        const action = event.target.closest?.("[data-studio-graph-action]");
        if (!action) return;
        const actionName = action.dataset.studioGraphAction;
        if (actionName !== "assets" && actionName !== "debug-run") return;
        if (workbench?.classList.contains("is-runtime-dual-core")) {
          window.setTimeout(() => workbench._studioRuntimeSwitchSidePanel?.(actionName === "assets" ? "config" : "debug"), 0);
          return;
        }
        window.setTimeout(() => {
          if (isCompactPanelViewport() && actionName === "assets") {
            buildPanel?.classList.remove("is-open");
            buildPanel?.setAttribute("aria-hidden", "true");
            debugPanel?.classList.remove("is-open");
            debugPanel?.setAttribute("aria-hidden", "true");
          }
          const panel = actionName === "assets" ? assetDrawer : debugPanel;
          panel?.classList.add("is-open");
          panel?.setAttribute("aria-hidden", "false");
        }, 0);
      });
      const inspector = workbench.querySelector("#studio-property-inspector");
      assetDrawer = workbench.querySelector("#studio-asset-drawer");
      debugPanel = workbench.querySelector("#team-debug-dialog");
      buildPanel = workbench.querySelector("#team-build-panel");
      const ensurePanelMaximizeButton = (panel, label) => {
        if (!panel) return null;
        const header = panel.querySelector("header, .studio-asset-drawer-head");
        if (!header || header.querySelector("[data-panel-maximize]")) return header?.querySelector("[data-panel-maximize]") || null;
        const existingClose = header.querySelector(":scope > .close-button");
        const actions = header.querySelector(".team-debug-panel-actions") || header.querySelector(".studio-panel-head-actions") || (() => {
          const node = document.createElement("div");
          node.className = "studio-panel-head-actions";
          if (existingClose) node.append(existingClose);
          header.append(node);
          return node;
        })();
        if (existingClose && existingClose.parentElement !== actions) actions.append(existingClose);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "studio-panel-maximize";
        button.dataset.panelMaximize = "";
        button.setAttribute("aria-pressed", "false");
        button.setAttribute("aria-label", label);
        button.title = label;
        button.textContent = "⛶";
        actions.insertBefore(button, actions.querySelector(".close-button") || null);
        return button;
      };
      const ensurePanelDockButton = (panel, key, { dockLabel, floatLabel } = {}) => {
        if (!panel) return null;
        const header = panel.querySelector("header, .studio-asset-drawer-head");
        if (!header || header.querySelector("[data-panel-dock]")) return header?.querySelector("[data-panel-dock]") || null;
        const existingClose = header.querySelector(":scope > .close-button");
        const actions = header.querySelector(".team-debug-panel-actions") || header.querySelector(".studio-panel-head-actions") || (() => {
          const node = document.createElement("div");
          node.className = "studio-panel-head-actions";
          if (existingClose) node.append(existingClose);
          header.append(node);
          return node;
        })();
        if (existingClose && existingClose.parentElement !== actions) actions.append(existingClose);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "studio-panel-dock-btn";
        button.dataset.panelDock = key;
        const dLabel = dockLabel || (state.locale === "en" ? "Dock to right" : "停靠至右侧");
        const fLabel = floatLabel || (state.locale === "en" ? "Float panel" : "浮动面板");
        const isCurrentlyDocked = panelDockStates[key]?.docked || panel.classList.contains("is-right-docked");
        button.setAttribute("aria-pressed", String(isCurrentlyDocked));
        button.setAttribute("aria-label", isCurrentlyDocked ? fLabel : dLabel);
        button.title = isCurrentlyDocked ? fLabel : dLabel;
        button.textContent = isCurrentlyDocked ? "❐" : "⇥";
        const maxBtn = actions.querySelector("[data-panel-maximize]");
        actions.insertBefore(button, maxBtn || actions.querySelector(".close-button") || null);
        button.addEventListener("click", (e) => {
          e.stopPropagation();
          workbench.studioTogglePanelDock?.(panel, key);
        });
        return button;
      };
      const assetMaximizeButton = ensurePanelMaximizeButton(assetDrawer, state.locale === "en" ? "Maximize team configuration" : "最大化团队配置");
      const buildMaximizeButton = ensurePanelMaximizeButton(buildPanel, state.locale === "en" ? "Maximize AI build" : "最大化 AI 构建");
      const debugMaximizeButton = ensurePanelMaximizeButton(debugPanel, state.locale === "en" ? "Maximize debug panel" : "最大化调试面板");
      const assetDockButton = ensurePanelDockButton(assetDrawer, "asset", {
        dockLabel: state.locale === "en" ? "Dock team configuration" : "停靠团队配置",
        floatLabel: state.locale === "en" ? "Float team configuration" : "浮动团队配置"
      });
      const buildDockButton = ensurePanelDockButton(buildPanel, "build", {
        dockLabel: state.locale === "en" ? "Dock AI build" : "停靠 AI 构建",
        floatLabel: state.locale === "en" ? "Float AI build" : "浮动 AI 构建"
      });
      const debugDockButton = ensurePanelDockButton(debugPanel, "debug", {
        dockLabel: state.locale === "en" ? "Dock debug panel" : "停靠调试面板",
        floatLabel: state.locale === "en" ? "Float debug panel" : "浮动调试面板"
      });
      [assetDrawer, buildPanel, debugPanel].forEach((panel) => panel?.setAttribute("data-floating-panel-controller", "true"));
      const resizePanel = (panel, handle, minWidth, minHeight, key) => {
        if (!panel || !handle || panel.dataset.floatingPanelController === "true") return;
        let resizeState = null;
        const applySize = (width, height, anchor = null) => {
          const host = workbench.getBoundingClientRect();
          const bounds = panel.getBoundingClientRect();
          const left = Math.max(0, anchor?.left ?? bounds.left - host.left - workbench.clientLeft);
          const top = Math.max(0, anchor?.top ?? bounds.top - host.top - workbench.clientTop);
          const maxWidth = Math.max(1, workbench.clientWidth - left - 12);
          const maxHeight = Math.max(1, workbench.clientHeight - top - 12);
          const nextWidth = Math.min(Math.max(Math.min(minWidth, maxWidth), width), maxWidth);
          const nextHeight = Math.min(Math.max(Math.min(minHeight, maxHeight), height), maxHeight);
          panel.style.left = `${left}px`;
          panel.style.top = `${top}px`;
          panel.style.right = "auto";
          panel.style.width = `${nextWidth}px`;
          panel.style.height = `${nextHeight}px`;
        };
        handle.addEventListener("pointerdown", (event) => {
          const bounds = panel.getBoundingClientRect();
          const host = workbench.getBoundingClientRect();
          resizeState = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: bounds.left - host.left - workbench.clientLeft, top: bounds.top - host.top - workbench.clientTop, width: bounds.width, height: bounds.height };
          handle.setPointerCapture(event.pointerId);
          event.preventDefault();
          event.stopPropagation();
        });
        handle.addEventListener("pointermove", (event) => {
          if (!resizeState || event.pointerId !== resizeState.pointerId) return;
          if (panel.classList.contains("is-right-docked")) {
            const nextWidth = Math.min(520, Math.max(minWidth, resizeState.width - (event.clientX - resizeState.x)));
            workbench.style.setProperty("--studio-panel-dock-width", `${nextWidth}px`);
            panelDockStates[key].floatingBounds = { ...panelDockStates[key].floatingBounds, width: nextWidth };
            return;
          }
          applySize(resizeState.width + event.clientX - resizeState.x, resizeState.height + event.clientY - resizeState.y, resizeState);
        });
        const finishResize = (event) => { if (resizeState?.pointerId === event.pointerId) resizeState = null; };
        handle.addEventListener("pointerup", finishResize);
        handle.addEventListener("pointercancel", finishResize);
        handle.addEventListener("keydown", (event) => {
          const delta = event.shiftKey ? 48 : 16;
          const changes = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] };
          if (!changes[event.key]) return;
          event.preventDefault();
          const bounds = panel.getBoundingClientRect();
          if (panel.classList.contains("is-right-docked")) {
            const nextWidth = Math.min(520, Math.max(minWidth, bounds.width + changes[event.key][0]));
            workbench.style.setProperty("--studio-panel-dock-width", `${nextWidth}px`);
            panelDockStates[key].floatingBounds = { ...panelDockStates[key].floatingBounds, width: nextWidth };
            return;
          }
          applySize(bounds.width + changes[event.key][0], bounds.height + changes[event.key][1]);
        });
      };
      const assetResizeHandle = document.createElement("button");
      assetResizeHandle.type = "button";
      assetResizeHandle.className = "studio-panel-resize-handle";
      assetResizeHandle.setAttribute("aria-label", state.locale === "en" ? "Resize team configuration panel" : "调整团队配置面板大小");
      assetResizeHandle.title = state.locale === "en" ? "Resize panel" : "调整面板大小";
      assetResizeHandle.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 13 13 5M9 13l4-4M13 9v4H9"></path></svg>';
      assetDrawer?.append(assetResizeHandle);
      const buildResizeHandle = document.createElement("button");
      buildResizeHandle.type = "button";
      buildResizeHandle.className = "studio-panel-resize-handle";
      buildResizeHandle.setAttribute("aria-label", state.locale === "en" ? "Resize AI Build panel" : "调整 AI 构建面板大小");
      buildResizeHandle.title = state.locale === "en" ? "Resize panel" : "调整面板大小";
      buildResizeHandle.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 13 13 5M9 13l4-4M13 9v4H9"></path></svg>';
      buildPanel?.append(buildResizeHandle);
      const debugResizeHandle = document.createElement("button");
      debugResizeHandle.type = "button";
      debugResizeHandle.className = "studio-panel-resize-handle";
      debugResizeHandle.setAttribute("aria-label", state.locale === "en" ? "Resize debug panel" : "调整调试面板大小");
      debugResizeHandle.title = state.locale === "en" ? "Resize panel" : "调整面板大小";
      debugResizeHandle.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 13 13 5M9 13l4-4M13 9v4H9"></path></svg>';
      debugPanel?.append(debugResizeHandle);
      const triggerCanvasRefit = () => {
        const stage = workbench?.querySelector("#project-graph-stage");
        if (stage) {
          stage._studioGraph?.fitViewport?.();
          window.OGSStudioGraphBundle?.fitStudioX6Viewport?.(stage);
        }
        window.requestAnimationFrame(() => {
          if (stage) {
            stage._studioGraph?.fitViewport?.();
            window.OGSStudioGraphBundle?.fitStudioX6Viewport?.(stage);
          }
        });
      };
      const updateDockButtons = () => {
        for (const key of ["asset", "debug", "build"]) {
          const panel = key === "build" ? buildPanel : key === "asset" ? assetDrawer : debugPanel;
          const btn = panel?.querySelector("[data-panel-dock]");
          if (!btn) continue;
          const isDocked = panelDockStates[key]?.docked && panel.classList.contains("is-right-docked");
          const dLabel = key === "asset"
            ? (state.locale === "en" ? "Dock team configuration" : "停靠团队配置")
            : key === "build"
              ? (state.locale === "en" ? "Dock AI build" : "停靠 AI 构建")
              : (state.locale === "en" ? "Dock debug panel" : "停靠调试面板");
          const fLabel = key === "asset"
            ? (state.locale === "en" ? "Float team configuration" : "浮动团队配置")
            : key === "build"
              ? (state.locale === "en" ? "Float AI build" : "浮动 AI 构建")
              : (state.locale === "en" ? "Float debug panel" : "浮动调试面板");
          btn.setAttribute("aria-pressed", String(isDocked));
          btn.setAttribute("aria-label", isDocked ? fLabel : dLabel);
          btn.title = isDocked ? fLabel : dLabel;
          btn.textContent = isDocked ? "❐" : "⇥";
        }
      };
      const syncDockLayout = () => {
        const compact = isCompactPanelViewport();
        compactPanelMode = compact;
        workbench.dataset.layoutMode = compact ? "compact" : "desktop";
        workbench.classList.remove("is-build-docked", "is-asset-docked", "is-debug-docked");
        workbench.style.removeProperty("--studio-panel-dock-width");
        for (const panel of [buildPanel, assetDrawer, debugPanel]) {
          panel?.classList.remove("is-right-docked");
          if (compact && panel) {
            ["left", "top", "right", "bottom", "width", "height"].forEach((property) => panel.style.removeProperty(property));
          }
        }
        if (compact) {
          for (const key of Object.keys(panelDockStates)) panelDockStates[key].docked = false;
          activeDockPanel = null;
          updateDockButtons();
          return;
        }
        if (!activeDockPanel || !panelDockStates[activeDockPanel]?.docked) {
          updateDockButtons();
          return;
        }
        const panel = activeDockPanel === "build" ? buildPanel : activeDockPanel === "asset" ? assetDrawer : debugPanel;
        if (!panel) {
          updateDockButtons();
          return;
        }
        const dockState = panelDockStates[activeDockPanel];
        const host = workbench.getBoundingClientRect();
        const minWidth = 320;
        const preferredWidth = dockState.floatingBounds?.width || (activeDockPanel === "build" ? 420 : activeDockPanel === "asset" ? 340 : 360);
        const maxWidth = Math.max(minWidth, host.width - 420);
        const dockWidth = Math.min(Math.max(minWidth, preferredWidth), Math.min(560, maxWidth));
        workbench.classList.add(`is-${activeDockPanel}-docked`);
        workbench.style.setProperty("--studio-panel-dock-width", `${dockWidth}px`);
        panel.classList.add("is-right-docked");
        updateDockButtons();

        const dockBoundary = host.width - dockWidth;
        let cascadeOffset = 0;
        for (const otherKey of ["asset", "build", "debug"]) {
          if (otherKey === activeDockPanel) continue;
          const otherPanel = otherKey === "build" ? buildPanel : otherKey === "asset" ? assetDrawer : debugPanel;
          if (otherPanel && otherPanel.classList.contains("is-open") && !otherPanel.classList.contains("is-right-docked")) {
            const otherRect = otherPanel.getBoundingClientRect();
            const otherLeft = otherPanel.style.left ? parseFloat(otherPanel.style.left) : (otherRect.left - host.left);
            const otherWidth = otherRect.width || (otherKey === "build" ? 420 : otherKey === "asset" ? 340 : 360);
            if (isNaN(otherLeft) || otherLeft + otherWidth > dockBoundary) {
              const safeLeft = Math.max(20, Math.round(dockBoundary - otherWidth - 16 - cascadeOffset));
              const safeTop = Math.max(20, Math.round(48 + cascadeOffset));
              otherPanel.style.left = `${safeLeft}px`;
              otherPanel.style.top = `${safeTop}px`;
              otherPanel.style.right = "auto";
              cascadeOffset += 44;
              if (panelDockStates[otherKey]) {
                panelDockStates[otherKey].floatingBounds = {
                  ...panelDockStates[otherKey].floatingBounds,
                  left: safeLeft,
                  top: safeTop,
                  width: otherWidth,
                  height: otherRect.height || 480
                };
              }
            }
          }
        }
      };
      syncPanelDockLayout = (key) => {
        if (key !== null && !panelDockStates[key]?.docked) {
          if (activeDockPanel && panelDockStates[activeDockPanel]?.docked) {
            syncDockLayout();
          }
          triggerCanvasRefit();
          return;
        }
        const previousKey = activeDockPanel;
        if (previousKey && previousKey !== key && key !== null && panelDockStates[previousKey]?.docked) {
          const prevPanel = previousKey === "build" ? buildPanel : previousKey === "asset" ? assetDrawer : debugPanel;
          if (prevPanel) {
            panelDockStates[previousKey].docked = false;
            prevPanel.classList.remove("is-right-docked");
            const host = workbench.getBoundingClientRect();
            const prevBounds = panelDockStates[previousKey].floatingBounds || {
              left: Math.max(20, host.width - (previousKey === "build" ? 440 : previousKey === "asset" ? 360 : 380) - 24),
              top: 48,
              width: previousKey === "build" ? 420 : previousKey === "asset" ? 340 : 360,
              height: 480
            };
            prevPanel.style.left = `${Math.max(0, prevBounds.left)}px`;
            prevPanel.style.top = `${Math.max(0, prevBounds.top)}px`;
            prevPanel.style.right = "auto";
            prevPanel.style.width = `${prevBounds.width}px`;
            prevPanel.style.height = `${prevBounds.height}px`;
          }
        }
        activeDockPanel = key;
        syncDockLayout();
        triggerCanvasRefit();
      };
      workbench.studioSyncPanelDockLayout = syncPanelDockLayout;
      const undockPanel = (panel, key) => {
        const dockState = panelDockStates[key];
        if (!dockState) return;
        dockState.docked = false;
        panel.classList.remove("is-right-docked");
        const host = workbench.getBoundingClientRect();
        const bounds = panel.getBoundingClientRect();
        const width = dockState.floatingBounds?.width || bounds.width || (key === "build" ? 420 : key === "asset" ? 340 : 360);
        const height = dockState.floatingBounds?.height || bounds.height || 480;
        const left = dockState.floatingBounds?.left ?? Math.max(20, host.width - width - 24);
        const top = dockState.floatingBounds?.top ?? 48;
        panel.style.left = `${Math.max(0, left)}px`;
        panel.style.top = `${Math.max(0, top)}px`;
        panel.style.right = "auto";
        panel.style.width = `${width}px`;
        panel.style.height = `${height}px`;
        if (activeDockPanel === key) {
          activeDockPanel = null;
          syncDockLayout();
        }
        updateDockButtons();
        triggerCanvasRefit();
      };
      const dockPanel = async (panel, key) => {
        const dockState = panelDockStates[key];
        if (!dockState) return;
        await panel?._studioPanelController?.restoreMaximized?.();
        panel?.classList.remove("is-maximized");
        const host = workbench.getBoundingClientRect();
        const bounds = panel.getBoundingClientRect();
        dockState.floatingBounds = {
          left: bounds.left - host.left,
          top: bounds.top - host.top,
          width: bounds.width,
          height: bounds.height
        };
        dockState.docked = true;
        panel.style.left = "";
        panel.style.top = "";
        panel.style.right = "";
        panel.style.width = "";
        panel.style.height = "";
        syncPanelDockLayout(key);
      };
      const togglePanelDock = async (panel, key) => {
        if (!panel) return;
        const isDocked = panelDockStates[key]?.docked && panel.classList.contains("is-right-docked");
        if (isDocked) undockPanel(panel, key);
        else await dockPanel(panel, key);
      };
      workbench.studioUndockPanel = undockPanel;
      workbench.studioDockPanel = dockPanel;
      workbench.studioTogglePanelDock = togglePanelDock;
      undockPanelForDrag = (panel, key) => {
        const dockState = panelDockStates[key];
        if (!dockState?.docked) return;
        const bounds = panel.getBoundingClientRect();
        const host = workbench.getBoundingClientRect();
        dockState.docked = false;
        panel.classList.remove("is-right-docked");
        panel.style.left = `${Math.max(0, bounds.left - host.left)}px`;
        panel.style.top = `${Math.max(0, bounds.top - host.top)}px`;
        panel.style.right = "auto";
        panel.style.width = `${dockState.floatingBounds?.width || bounds.width}px`;
        panel.style.height = `${dockState.floatingBounds?.height || bounds.height}px`;
        syncPanelDockLayout(null);
      };
      dockPanelAfterDrag = (panel, key) => {
        const host = workbench.getBoundingClientRect();
        const bounds = panel.getBoundingClientRect();
        if (host.right - bounds.right > 44) return false;
        const dockState = panelDockStates[key];
        panel?._studioPanelController?.restoreMaximized?.();
        panel?.classList.remove("is-maximized");
        dockState.floatingBounds = {
          left: bounds.left - host.left,
          top: bounds.top - host.top,
          width: bounds.width,
          height: bounds.height
        };
        dockState.docked = true;
        panel.style.left = "";
        panel.style.top = "";
        panel.style.right = "";
        panel.style.width = "";
        panel.style.height = "";
        syncPanelDockLayout(key);
        return true;
      };
      const dockSplitHandle = workbench.querySelector("[data-studio-dock-split-handle]");
      let dockSplitDrag = null;
      let dockSplitRaf = null;
      dockSplitHandle?.addEventListener("pointerdown", (event) => {
        if (isCompactPanelViewport()) return;
        if (!activeDockPanel || !panelDockStates[activeDockPanel]?.docked) return;
        workbench.classList.add("is-split-dragging");
        const host = workbench.getBoundingClientRect();
        dockSplitDrag = { pointerId: event.pointerId, hostRight: host.right, hostWidth: host.width };
        dockSplitHandle.setPointerCapture?.(event.pointerId);
        event.preventDefault();
      });
      const onDockSplitPointerMove = (event) => {
        if (!dockSplitDrag || event.pointerId !== dockSplitDrag.pointerId) return;
        const minWidth = 320;
        const maxWidth = Math.max(minWidth, dockSplitDrag.hostWidth - 420);
        const nextWidth = Math.min(maxWidth, Math.max(minWidth, dockSplitDrag.hostRight - event.clientX));
        workbench.style.setProperty("--studio-panel-dock-width", `${nextWidth}px`);
        if (activeDockPanel && panelDockStates[activeDockPanel]) {
          panelDockStates[activeDockPanel].floatingBounds = {
            ...panelDockStates[activeDockPanel].floatingBounds,
            width: nextWidth
          };
        }
        if (!dockSplitRaf) {
          dockSplitRaf = window.requestAnimationFrame(() => {
            dockSplitRaf = null;
            triggerCanvasRefit();
          });
        }
      };
      dockSplitHandle?.addEventListener("pointermove", onDockSplitPointerMove);
      window.addEventListener("pointermove", onDockSplitPointerMove);
      const finishDockSplitDrag = (event) => {
        if (dockSplitDrag?.pointerId === event.pointerId) {
          dockSplitDrag = null;
          workbench.classList.remove("is-split-dragging");
          if (dockSplitRaf) {
            window.cancelAnimationFrame(dockSplitRaf);
            dockSplitRaf = null;
          }
          triggerCanvasRefit();
        }
      };
      dockSplitHandle?.addEventListener("pointerup", finishDockSplitDrag);
      dockSplitHandle?.addEventListener("pointercancel", finishDockSplitDrag);
      window.addEventListener("pointerup", finishDockSplitDrag);
      dockSplitHandle?.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        if (!activeDockPanel || !panelDockStates[activeDockPanel]?.docked) return;
        event.preventDefault();
        const delta = event.shiftKey ? 48 : 16;
        const host = workbench.getBoundingClientRect();
        const current = Number.parseFloat(getComputedStyle(workbench).getPropertyValue("--studio-panel-dock-width")) || 360;
        const minWidth = 320;
        const maxWidth = Math.max(minWidth, host.width - 420);
        const nextWidth = Math.min(maxWidth, Math.max(minWidth, current + (event.key === "ArrowLeft" ? delta : -delta)));
        workbench.style.setProperty("--studio-panel-dock-width", `${nextWidth}px`);
        if (activeDockPanel && panelDockStates[activeDockPanel]) {
          panelDockStates[activeDockPanel].floatingBounds = {
            ...panelDockStates[activeDockPanel].floatingBounds,
            width: nextWidth
          };
        }
        triggerCanvasRefit();
      });
      assetToggle = graphPanel.querySelector('[data-studio-graph-action="assets"]');
      assetToggle?.addEventListener("click", () => {
        if (!assetDrawer) return;
        if (workbench?.classList.contains("is-runtime-dual-core")) {
          assetPanelView = "list";
          workbench._studioRuntimeSwitchSidePanel?.("config");
          return;
        }
        if (isCompactPanelViewport()) {
          buildPanel?.classList.remove("is-open");
          buildPanel?.setAttribute("aria-hidden", "true");
          debugPanel?.classList.remove("is-open");
          debugPanel?.setAttribute("aria-hidden", "true");
        }
        assetDrawer.classList.add("is-open");
        assetDrawer.setAttribute("aria-hidden", "false");
        syncPanelDockLayout("asset");
        assetToggle.setAttribute("aria-expanded", "true");
      });
      if (assetDrawer) assetDrawer.querySelector(".studio-asset-drawer-head strong").textContent = state.locale === "en" ? "Team configuration" : "团队配置";
      if (assetToggle) assetToggle.setAttribute("aria-expanded", "false");
      assetDrawer?.querySelector("#studio-assets-roles-tab")?.replaceChildren(document.createTextNode(state.locale === "en" ? "Roles" : "角色"));
      assetDrawer?.querySelector("#studio-assets-flows-tab")?.replaceChildren(document.createTextNode(state.locale === "en" ? "Transitions" : "流转"));
      assetDrawer?.querySelector("#studio-assets-global-tab")?.replaceChildren(document.createTextNode(state.locale === "en" ? "Global" : "全局"));
      assetDrawer?.setAttribute("aria-label", state.locale === "en" ? "Team configuration" : "团队配置");
      assetDrawer?.querySelector("#studio-asset-drawer-close")?.setAttribute("aria-label", state.locale === "en" ? "Close team configuration" : "关闭团队配置");
      assetDrawer?.querySelector(".studio-asset-back")?.setAttribute("aria-label", state.locale === "en" ? "Back to team configuration" : "返回团队配置");
      assetDrawer?.querySelector(".studio-asset-drawer-head")?.setAttribute("aria-label", state.locale === "en" ? "Drag team configuration panel. Use arrow keys to move." : "拖动团队配置面板；也可使用方向键移动。");
      assetDrawer?.querySelector(".studio-asset-editor-actions .form-hint")?.replaceChildren(document.createTextNode(state.locale === "en" ? "Saves changes to the current in-design TeamVersion." : "保存会写入当前设计中的团队版本"));
      assetDrawer?.querySelector("[data-studio-save-workspace]")?.replaceChildren(document.createTextNode(state.locale === "en" ? "Save team" : "保存团队"));
      workbench.querySelector("#studio-asset-drawer-close")?.addEventListener("click", () => {
        workbench.dispatchEvent(new CustomEvent("studio-command-dismiss"));
        if (workbench.classList.contains("is-runtime-dual-core")) {
          workbench._studioRuntimeSwitchSidePanel?.(null);
          workbench.querySelector('[data-studio-graph-action="assets"]')?.setAttribute("aria-expanded", "false");
          return;
        }
        assetDrawer?.classList.remove("is-open");
        assetDrawer?.setAttribute("aria-hidden", "true");
        if (activeDockPanel === "asset") syncPanelDockLayout(null);
        workbench.querySelector('[data-studio-graph-action="assets"]')?.setAttribute("aria-expanded", "false");
        workbench.querySelector('[data-studio-graph-action="assets"]')?.focus();
      });
      assetDrawer?.querySelector("[data-studio-assets-back]")?.addEventListener("click", () => {
        workbench.dispatchEvent(new CustomEvent("studio-assets-show", { detail: { view: "list" } }));
        assetDrawer?.querySelector('#studio-assets-roles [data-studio-asset-role], #studio-assets-flows [data-studio-asset-flow]')?.focus({ preventScroll: true });
      });
      assetDrawer?.querySelector("[data-studio-save-workspace]")?.addEventListener("click", () => {
        graphPanel.querySelector('[data-studio-graph-action="save"]')?.click();
      });
      const assetTabs = [...workbench.querySelectorAll('.studio-asset-tabs [role="tab"]')];
      assetTabs.forEach((tab, index) => {
        tab.addEventListener("click", () => {
          const selected = tab.getAttribute("aria-controls");
          assetTabs.forEach((item) => item.setAttribute("aria-selected", String(item === tab)));
          workbench.querySelectorAll(".studio-asset-list").forEach((panel) => { panel.hidden = panel.id !== selected; });
          const selectedGlobalView = selected === "studio-assets-global" ? workbench.querySelector("#studio-assets-global") : null;
          if (selectedGlobalView && !selectedGlobalView.dataset.loaded && !selectedGlobalView.dataset.loading) {
            selectedGlobalView.dataset.loading = "true";
            void renderStudioSystemSettings(projectId, pageRequest, selectedGlobalView, {
              teamVersion: state.studioTeamVersion,
              readCurrent: () => workbench._studioCurrentTeamSnapshot || {},
              onSaved: (detail) => workbench.dispatchEvent(new CustomEvent("studio-global-settings-saved", { detail }))
            }).finally(() => {
              delete selectedGlobalView.dataset.loading;
              if (selectedGlobalView.querySelector("[data-system-field]")) selectedGlobalView.dataset.loaded = "true";
            });
          }
        });
        tab.addEventListener("keydown", (event) => {
          if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
          event.preventDefault();
          const next = assetTabs[(index + (event.key === "ArrowRight" ? 1 : assetTabs.length - 1)) % assetTabs.length];
          next.focus();
          next.click();
        });
      });
      assetDrawer?.setAttribute("aria-hidden", "true");
      const dragHandle = assetDrawer?.querySelector(".studio-asset-drawer-head");
      if (assetDrawer?.dataset.floatingPanelController !== "true") {
      let dragState = null;
      const moveAssetPanel = (left, top) => {
        if (!assetDrawer || !workbench) return;
        const host = workbench.getBoundingClientRect();
        const panel = assetDrawer.getBoundingClientRect();
        const maxLeft = Math.max(0, host.width - panel.width);
        const maxTop = Math.max(0, host.height - panel.height);
        assetDrawer.style.left = `${Math.min(maxLeft, Math.max(0, left))}px`;
        assetDrawer.style.top = `${Math.min(maxTop, Math.max(0, top))}px`;
        assetDrawer.style.right = "auto";
      };
      dragHandle?.addEventListener("pointerdown", (event) => {
        if (event.target.closest("button")) return;
        undockPanelForDrag(assetDrawer, "asset");
        const host = workbench.getBoundingClientRect();
        const panel = assetDrawer.getBoundingClientRect();
        dragState = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: panel.left - host.left, top: panel.top - host.top };
        dragHandle.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      dragHandle?.addEventListener("pointermove", (event) => {
        if (!dragState || event.pointerId !== dragState.pointerId) return;
        moveAssetPanel(dragState.left + event.clientX - dragState.x, dragState.top + event.clientY - dragState.y);
      });
      const finishDrag = (event) => {
        if (dragState?.pointerId !== event.pointerId) return;
        dragState = null;
        dockPanelAfterDrag(assetDrawer, "asset");
      };
      dragHandle?.addEventListener("pointerup", finishDrag);
      dragHandle?.addEventListener("pointercancel", finishDrag);
      dragHandle?.addEventListener("keydown", (event) => {
        if (event.target.closest("button")) return;
        const delta = event.shiftKey ? 48 : 16;
        const moves = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] };
        if (!moves[event.key]) return;
        event.preventDefault();
        const host = workbench.getBoundingClientRect();
        const panel = assetDrawer.getBoundingClientRect();
        moveAssetPanel(panel.left - host.left + moves[event.key][0], panel.top - host.top + moves[event.key][1]);
      });
      }
      const buildDragHandle = buildPanel?.querySelector(".team-build-panel-head");
      if (buildPanel?.dataset.floatingPanelController !== "true") {
      let buildDrag = null;
      const moveBuildPanel = (left, top) => {
        if (!buildPanel || !workbench) return;
        const host = workbench.getBoundingClientRect();
        const panel = buildPanel.getBoundingClientRect();
        buildPanel.style.left = `${Math.min(Math.max(0, host.width - panel.width), Math.max(0, left))}px`;
        buildPanel.style.top = `${Math.min(Math.max(0, host.height - panel.height), Math.max(0, top))}px`;
        buildPanel.style.right = "auto";
      };
      buildDragHandle?.addEventListener("pointerdown", (event) => {
        if (event.target.closest("button")) return;
        undockPanelForDrag(buildPanel, "build");
        const host = workbench.getBoundingClientRect();
        const panel = buildPanel.getBoundingClientRect();
        buildDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: panel.left - host.left, top: panel.top - host.top };
        buildDragHandle.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      buildDragHandle?.addEventListener("pointermove", (event) => {
        if (!buildDrag || event.pointerId !== buildDrag.pointerId) return;
        moveBuildPanel(buildDrag.left + event.clientX - buildDrag.x, buildDrag.top + event.clientY - buildDrag.y);
      });
      const finishBuildDrag = (event) => {
        if (buildDrag?.pointerId !== event.pointerId) return;
        buildDrag = null;
        dockPanelAfterDrag(buildPanel, "build");
      };
      buildDragHandle?.addEventListener("pointerup", finishBuildDrag);
      buildDragHandle?.addEventListener("pointercancel", finishBuildDrag);
      buildDragHandle?.addEventListener("keydown", (event) => {
        const delta = event.shiftKey ? 48 : 16;
        const moves = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] };
        if (!moves[event.key]) return;
        event.preventDefault();
        const host = workbench.getBoundingClientRect();
        const panel = buildPanel.getBoundingClientRect();
        undockPanelForDrag(buildPanel, "build");
        moveBuildPanel(panel.left - host.left + moves[event.key][0], panel.top - host.top + moves[event.key][1]);
      });
      }
      const panelControllers = [
        createFloatingPanelController({
          panel: assetDrawer,
          host: workbench,
          header: assetDrawer?.querySelector(".studio-asset-drawer-head"),
          resizeHandle: assetDrawer?.querySelector(".studio-panel-resize-handle"),
          maximizeButton: assetMaximizeButton,
          minWidth: 320,
          minHeight: 300,
          isDocked: () => panelDockStates.asset?.docked,
          onUndock: () => undockPanelForDrag(assetDrawer, "asset"),
          onDrop: () => dockPanelAfterDrag(assetDrawer, "asset"),
          onResizeDock: (deltaX, startWidth) => {
            const nextWidth = Math.min(560, Math.max(320, startWidth - deltaX));
            workbench.style.setProperty("--studio-panel-dock-width", `${nextWidth}px`);
            panelDockStates.asset.floatingBounds = { ...panelDockStates.asset.floatingBounds, width: nextWidth };
            triggerCanvasRefit();
          },
          labels: { maximize: state.locale === "en" ? "Maximize team configuration" : "最大化团队配置", restore: state.locale === "en" ? "Restore team configuration" : "还原团队配置" },
          enableDrag: !isCompactPanelViewport(),
          enableResize: true
        }),
        createFloatingPanelController({
          panel: buildPanel,
          host: workbench,
          header: buildPanel?.querySelector(".team-build-panel-head"),
          resizeHandle: buildPanel?.querySelector(".studio-panel-resize-handle"),
          maximizeButton: buildMaximizeButton,
          minWidth: 320,
          minHeight: 320,
          isDocked: () => panelDockStates.build?.docked,
          onUndock: () => undockPanelForDrag(buildPanel, "build"),
          onDrop: () => dockPanelAfterDrag(buildPanel, "build"),
          onResizeDock: (deltaX, startWidth) => {
            const nextWidth = Math.min(560, Math.max(320, startWidth - deltaX));
            workbench.style.setProperty("--studio-panel-dock-width", `${nextWidth}px`);
            panelDockStates.build.floatingBounds = { ...panelDockStates.build.floatingBounds, width: nextWidth };
            triggerCanvasRefit();
          },
          labels: { maximize: state.locale === "en" ? "Maximize AI build" : "最大化 AI 构建", restore: state.locale === "en" ? "Restore AI build" : "还原 AI 构建" },
          enableDrag: !isCompactPanelViewport(),
          enableResize: true
        }),
        createFloatingPanelController({
          panel: debugPanel,
          host: workbench,
          header: debugPanel?.querySelector(".team-debug-panel-head"),
          resizeHandle: debugPanel?.querySelector(".studio-panel-resize-handle"),
          maximizeButton: debugMaximizeButton,
          minWidth: 320,
          minHeight: 320,
          isDocked: () => panelDockStates.debug?.docked,
          onUndock: () => undockPanelForDrag(debugPanel, "debug"),
          onDrop: () => dockPanelAfterDrag(debugPanel, "debug"),
          onResizeDock: (deltaX, startWidth) => {
            const nextWidth = Math.min(560, Math.max(320, startWidth - deltaX));
            workbench.style.setProperty("--studio-panel-dock-width", `${nextWidth}px`);
            panelDockStates.debug.floatingBounds = { ...panelDockStates.debug.floatingBounds, width: nextWidth };
            triggerCanvasRefit();
          },
          labels: { maximize: state.locale === "en" ? "Maximize debug panel" : "最大化调试面板", restore: state.locale === "en" ? "Restore debug panel" : "还原调试面板" },
          enableDrag: !isCompactPanelViewport(),
          enableResize: true,
          fullscreen: true
        })
      ];
      workbench._studioPanelControllers = panelControllers;
      [
        [assetDrawer, panelControllers[0]],
        [buildPanel, panelControllers[1]],
        [debugPanel, panelControllers[2]]
      ].forEach(([panel, controller]) => {
        if (panel && controller) panel._studioPanelController = controller;
      });
      let panelLayoutSyncRaf = null;
      let lastWorkbenchSize = { width: workbench.clientWidth, height: workbench.clientHeight };
      const syncResponsivePanelLayout = () => {
        panelLayoutSyncRaf = null;
        const nextSize = { width: workbench.clientWidth, height: workbench.clientHeight };
        if (nextSize.width === lastWorkbenchSize.width && nextSize.height === lastWorkbenchSize.height && compactPanelMode === isCompactPanelViewport()) return;
        lastWorkbenchSize = nextSize;
        syncDockLayout();
        triggerCanvasRefit();
      };
      const scheduleResponsivePanelLayout = () => {
        if (panelLayoutSyncRaf !== null) return;
        panelLayoutSyncRaf = window.requestAnimationFrame?.(syncResponsivePanelLayout) || window.setTimeout(syncResponsivePanelLayout, 0);
      };
      const compactPanelMedia = window.matchMedia?.(`(max-width: ${compactPanelBreakpointPx()}px)`);
      compactPanelMedia?.addEventListener?.("change", scheduleResponsivePanelLayout);
      compactPanelMedia?.addListener?.(scheduleResponsivePanelLayout);
      const panelLayoutObserver = typeof ResizeObserver === "function" ? new ResizeObserver((entries) => {
        if (entries.some((entry) => entry.target === workbench)) scheduleResponsivePanelLayout();
      }) : null;
      panelLayoutObserver?.observe(workbench);
      root._studioDraftCleanup = () => {
        compactPanelMedia?.removeEventListener?.("change", scheduleResponsivePanelLayout);
        compactPanelMedia?.removeListener?.(scheduleResponsivePanelLayout);
        panelLayoutObserver?.disconnect();
        if (panelLayoutSyncRaf !== null) {
          window.cancelAnimationFrame?.(panelLayoutSyncRaf);
          window.clearTimeout(panelLayoutSyncRaf);
          panelLayoutSyncRaf = null;
        }
        if (dockSplitRaf) {
          window.cancelAnimationFrame(dockSplitRaf);
          dockSplitRaf = null;
        }
        dockSplitDrag = null;
        workbench.classList.remove("is-split-dragging");
        window.removeEventListener("pointermove", onDockSplitPointerMove);
        window.removeEventListener("pointerup", finishDockSplitDrag);
        panelControllers.forEach((controller) => controller?.destroy?.());
        workbench._studioPanelControllers = [];
        delete workbench._studioRuntimeSwitchSidePanel;
      };
    }
    const confirmedStatus = root.querySelector(".page-heading .project-status");
    if (confirmedStatus) {
      const status = teamStatusMeta(project.teamVersionStatus);
      confirmedStatus.textContent = status.label;
      confirmedStatus.title = status.hint;
    }
    const previewStatus = root.querySelector(".project-preview-panel .status-chip");
    if (previewStatus) previewStatus.textContent = teamStatusMeta(project.teamVersionStatus).label;
    const editorTitle = root.querySelector(".project-editor-panel .panel-head h2");
    if (editorTitle) editorTitle.textContent = state.locale === "en" ? "Define responsibilities and collaboration" : "定义职责与协作方式";
    root.querySelector(".project-editor-panel .section-kicker")?.replaceChildren(document.createTextNode(state.locale === "en" ? "Team configuration" : "团队配置"));
    localizeStudioDesignPage(root, state.locale, { confirmed, version: project.teamVersionNumber || 1 });
    if (state.studioRoute) {
      const graphStatus = root.querySelector("#project-design-status");
      const studioStatus = root.querySelector(".project-graph-preview > .project-status, #project-design-status .project-status");
      if (graphStatus && studioStatus && !graphStatus.contains(studioStatus)) {
        if (!graphStatus.querySelector(".studio-graph-status-text")) {
          const textSpan = document.createElement("span");
          textSpan.className = "studio-graph-status-text";
          textSpan.textContent = graphStatus.textContent || "";
          graphStatus.replaceChildren(textSpan);
        }
        graphStatus.append(document.createTextNode(" · "), studioStatus);
      }
    }
    buildPanel = workbench?.querySelector("#team-build-panel") || null;
    const buildOpenButton = graphPanel.querySelector('[data-studio-graph-action="chat-generate"]');
    debugPanel = workbench?.querySelector("#team-debug-dialog") || null;
    const setDebugView = (view) => {
      const next = view === "run" ? "run" : "config";
      debugPanel?.querySelectorAll("[data-debug-view]").forEach((tab) => {
        const active = tab.dataset.debugView === next;
        tab.setAttribute("aria-selected", String(active));
        tab.classList.toggle("active", active);
      });
      debugPanel?.querySelectorAll("[data-debug-view-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.debugViewPanel !== next;
      });
    };
    const syncDebugRunButton = (status = "idle") => {
      const button = debugPanel?.querySelector("#team-simulation-run");
      const stateLabel = debugPanel?.querySelector("[data-debug-run-state]");
      if (!button) return;
      const running = status === "running" || status === "stopping";
      button.dataset.running = String(running);
      button.classList.toggle("danger-button", running);
      button.classList.toggle("is-stopping", status === "stopping");
      button.disabled = status === "stopping" || status === "checking" || status === "unknown";
      button.textContent = status === "stopping"
        ? (state.locale === "en" ? "Stopping…" : "正在停止…")
        : status === "checking"
          ? (state.locale === "en" ? "Checking run…" : "正在确认运行状态…")
          : status === "unknown"
            ? (state.locale === "en" ? "Refresh to check status" : "刷新以确认状态")
        : running
          ? (state.locale === "en" ? "Stop" : "停止")
          : status === "terminal"
            ? (state.locale === "en" ? "Debug again" : "重新调试")
            : (state.locale === "en" ? "Start debug run" : "开始调试");
      if (stateLabel) stateLabel.textContent = running
        ? (status === "stopping" ? (state.locale === "en" ? "stopping" : "正在停止") : (state.locale === "en" ? "running" : "运行中"))
        : "";
    };
    debugPanel?.querySelectorAll("[data-debug-view]").forEach((tab) => tab.addEventListener("click", () => setDebugView(tab.dataset.debugView)));
    setDebugView("config");
    const debugOpenButton = graphPanel.querySelector('[data-studio-graph-action="debug-run"]');
    const debugCloseButton = debugPanel?.querySelector("[data-team-debug-close]");
    const moveDebugPanel = (left, top) => {
      if (!debugPanel || !workbench) return;
      const host = workbench.getBoundingClientRect();
      const panel = debugPanel.getBoundingClientRect();
      debugPanel.style.left = `${Math.min(Math.max(0, host.width - panel.width), Math.max(0, left))}px`;
      debugPanel.style.top = `${Math.min(Math.max(0, host.height - panel.height), Math.max(0, top))}px`;
      debugPanel.style.right = "auto";
    };
    const closeDebugPanel = ({ focus = true } = {}) => {
      debugPanel?.classList.remove("is-open");
      debugPanel?.setAttribute("aria-hidden", "true");
      if (activeDockPanel === "debug") syncPanelDockLayout(null);
      if (typeof syncRuntimeDualCore === "function" && workbench?.classList.contains("is-runtime-dual-core")) {
        workbench._studioRuntimeSwitchSidePanel?.(null);
      }
      debugOpenButton?.setAttribute("aria-expanded", "false");
      if (focus && debugOpenButton?.isConnected) debugOpenButton.focus({ preventScroll: true });
    };
    const openDebugPanel = () => {
      if (workbench?.classList.contains("is-runtime-dual-core")) {
        workbench._studioRuntimeSwitchSidePanel?.("debug");
        debugOpenButton?.setAttribute("aria-expanded", "true");
        $("#team-simulation-input")?.focus({ preventScroll: true });
        return;
      }
      if (isCompactPanelViewport()) {
        buildPanel?.classList.remove("is-open");
        buildPanel?.setAttribute("aria-hidden", "true");
        assetDrawer?.classList.remove("is-open");
        assetDrawer?.setAttribute("aria-hidden", "true");
        assetToggle?.setAttribute("aria-expanded", "false");
      }
      debugPanel?.classList.add("is-open");
      syncPanelDockLayout("debug");
      debugPanel?.setAttribute("aria-hidden", "false");
      if (typeof syncRuntimeDualCore === "function" && workbench?.classList.contains("is-runtime-dual-core")) {
        syncRuntimeDualCore({ active: true, preference: workbench.dataset.layoutPreference || "balanced", maximize: workbench.dataset.maximizeMode || "", microOpen: true });
        setDebugView("run");
      }
      debugOpenButton?.setAttribute("aria-expanded", "true");
      if (state.isTeamGraphDirty?.()) state.showTeamGraphUnsavedDebugNotice?.();
      $("#team-simulation-input")?.focus({ preventScroll: true });
    };
    debugOpenButton?.addEventListener("click", () => openDebugPanel());
    const debugHead = debugPanel?.querySelector(".team-debug-panel-head");
    if (debugPanel?.dataset.floatingPanelController !== "true") {
    let debugDrag = null;
    debugHead?.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button")) return;
      undockPanelForDrag(debugPanel, "debug");
      const host = workbench.getBoundingClientRect();
      const panel = debugPanel.getBoundingClientRect();
      debugDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: panel.left - host.left, top: panel.top - host.top };
      debugHead.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    debugHead?.addEventListener("pointermove", (event) => {
      if (!debugDrag || event.pointerId !== debugDrag.pointerId) return;
      moveDebugPanel(debugDrag.left + event.clientX - debugDrag.x, debugDrag.top + event.clientY - debugDrag.y);
    });
    const finishDebugDrag = (event) => {
      if (debugDrag?.pointerId !== event.pointerId) return;
      debugDrag = null;
      dockPanelAfterDrag(debugPanel, "debug");
    };
    debugHead?.addEventListener("pointerup", finishDebugDrag);
    debugHead?.addEventListener("pointercancel", finishDebugDrag);
    debugHead?.addEventListener("keydown", (event) => {
      if (event.target.closest("button")) return;
      const delta = event.shiftKey ? 48 : 16;
      const moves = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] };
      if (!moves[event.key]) return;
      event.preventDefault();
      const host = workbench.getBoundingClientRect();
      const panel = debugPanel.getBoundingClientRect();
      moveDebugPanel(panel.left - host.left + moves[event.key][0], panel.top - host.top + moves[event.key][1]);
    });
    }
    debugCloseButton?.addEventListener("click", () => closeDebugPanel());
    debugPanel?.querySelector(".team-debug-panel-head strong")?.replaceChildren(document.createTextNode(state.locale === "en" ? "Debug" : "调试"));
    let assistantReady = false;
    state.teamStudioDialog = (tab = "assistant") => {
      if (tab === "run") openDebugPanel();
      else {
        if (isCompactPanelViewport()) {
          closeDebugPanel({ focus: false });
          assetDrawer?.classList.remove("is-open");
          assetDrawer?.setAttribute("aria-hidden", "true");
          assetToggle?.setAttribute("aria-expanded", "false");
        }
        buildPanel?.classList.add("is-open");
        buildPanel?.setAttribute("aria-hidden", "false");
        syncPanelDockLayout("build");
        buildOpenButton?.setAttribute("aria-expanded", "true");
      }
      if (tab !== "run" && !assistantReady) {
        assistantReady = true;
        void renderTeamAssistant(projectId, project, pageRequest);
      }
      if (tab === "run") $("#team-simulation-input")?.focus();
      else $("#team-assistant-input")?.focus();
    };
    if (new URLSearchParams(location.search).get("teamCoach") === "1") queueMicrotask(() => state.teamStudioDialog("assistant"));
    root.querySelector("[data-team-build-close]")?.addEventListener("click", () => {
      buildPanel?.classList.remove("is-open");
      buildPanel?.setAttribute("aria-hidden", "true");
      if (activeDockPanel === "build") syncPanelDockLayout(null);
      buildOpenButton?.setAttribute("aria-expanded", "false");
      buildOpenButton?.focus({ preventScroll: true });
    });
    root.querySelector("#team-simulation-run")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      if (button.dataset.debugState === "terminal") {
        state.studioActiveRun = null;
        clearStudioActiveRun();
        setDebugView("config");
        const result = root.querySelector("#team-simulation-result");
        if (result) result.replaceChildren();
        syncDebugRunButton("idle");
      }
      if (button.dataset.running === "true") {
        if (!state.studioActiveRun) return;
        syncDebugRunButton("stopping");
        try {
          const stopResponse = await pageFetch(`/api/v2/teams/${encodeURIComponent(state.studioActiveRun.teamId)}/versions/${encodeURIComponent(state.studioActiveRun.teamVersionId)}/simulations/${encodeURIComponent(state.studioActiveRun.simulationId)}/stop`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: state.locale === "en" ? "Stopped from Studio" : "从 Studio 请求停止" }) });
          const stopPayload = await stopResponse.json();
          if (!stopResponse.ok) throw new Error(stopPayload.error || (state.locale === "en" ? "Unable to stop the run." : "停止运行失败。"));
        } catch (error) {
          if (isAbort(error)) return;
          syncDebugRunButton("running");
          showToast(error.message || (state.locale === "en" ? "Unable to stop the run." : "停止运行失败。"));
        }
        return;
      }
      const input = $("#team-simulation-input");
      if (!input?.value.trim()) { input?.focus(); return; }
      const mode = root.querySelector('input[name="studioSimulationMode"]:checked')?.value || "dry-run";
      const materials = $("#team-simulation-materials")?.value.trim() || "";
      const prompt = materials
        ? `${input.value.trim()}\n\n${state.locale === "en" ? "Additional materials:" : "补充资料："}\n${materials}`
        : input.value.trim();
      button.disabled = true;
      try { await state.runTeamStudioSimulation?.(prompt, mode); }
      finally { if (button.isConnected && button.dataset.running !== "true") button.disabled = false; }
    });
    const projectEditForm = $("#project-edit-form");
    $("#reconfirm-project")?.remove();
    bindDirtyForm(projectEditForm, () => setDirty("project-form"));
    projectEditForm?.addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const result = await pageFetch(`/api/v2/team-versions/${encodeURIComponent(projectId)}/save`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: form.get("name"), overview: form.get("overview"), expectedMetadataDigest: project.expectedMetadataDigest }) }); const payload = await result.json(); if (!isCurrentRequest(pageRequest)) return; $("#project-edit-status").textContent = result.ok ? (payload.unchanged ? "内容未变化，无需创建新版本。" : "已保存，团队版本处于设计中。") : (payload.error || (state.locale === "en" ? "Unable to save team information." : "保存失败")); if (result.ok) { clearDirty("project-form"); if (payload.createdDraft) { navigate(withCurrentSearch(`/studio/teams/${encodeURIComponent(payload.teamVersionId)}/design`)); return; } await renderProjectStudio(projectId, pageRequest); } });
    const mountReleasedVersion = async (button = null) => {
      const status = $("#team-mount-status");
      if (!collaborationProjectId) return false;
      if (button) button.disabled = true;
      status.hidden = false;
      status.textContent = state.locale === "en" ? "Team version trained. Mounting it to the project…" : "团队版本已练成，正在挂载到项目…";
      try {
        const currentResponse = await pageFetch(`/api/v2/projects/${encodeURIComponent(collaborationProjectId)}/teams`);
        const current = await currentResponse.json();
        if (!currentResponse.ok) throw new Error(current.error || (state.locale === "en" ? "Unable to load the project's team configuration." : "无法读取项目团队配置"));
        const sourceTeamId = project.teamId || project.teamRootId || teamVersionId;
        const nextTeamVersionIds = (current.mountedTeams || [])
          .filter((item) => (item.teamId || item.teamVersionId) !== sourceTeamId)
          .map((item) => item.teamVersionId);
        nextTeamVersionIds.push(teamVersionId);
        const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(collaborationProjectId)}/teams`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ teamVersionIds: nextTeamVersionIds })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || (state.locale === "en" ? "Mount failed." : "挂载失败"));
        clearDirty("project-form");
        status.textContent = state.locale === "en" ? "Team version trained and mounted." : "团队版本已练成并挂载。";
        navigate(`/projects/${encodeURIComponent(collaborationProjectId)}`);
        return true;
      } catch (error) {
        if (isAbort(error)) return false;
        status.textContent = state.locale === "en" ? `Team version trained but not mounted: ${error.message || "Mount failed."}` : `团队版本已练成，但尚未挂载：${error.message || "挂载失败"}`;
        if (button) button.disabled = false;
        return false;
      }
    };
    const mountStatus = document.createElement("p");
    mountStatus.id = "team-mount-status";
    mountStatus.className = state.studioRoute ? "form-status studio-mount-status" : "form-status";
    mountStatus.setAttribute("role", "status");
    mountStatus.setAttribute("aria-live", "polite");
    mountStatus.hidden = true;
    if (state.studioRoute) {
      const workspaceNav = root.querySelector(".studio-workspace-nav");
      if (workspaceNav) workspaceNav.after(mountStatus);
      else root.append(mountStatus);
    } else {
      $("#project-edit-status")?.after(mountStatus);
    }
    if (collaborationProjectId && adjustmentParams.get("mount") === "1" && confirmed) {
      void mountReleasedVersion({ disabled: false });
    }
    const confirm = $("#confirm-project"); confirm?.addEventListener("click", () => navigate(`/studio/teams/${encodeURIComponent(projectId)}/train${location.search}`));
    if (collaborationProjectId && adjustmentParams.get("adjust") === "1") state.teamStudioDialog?.("assistant");
  } catch (error) { if (isAbort(error)) return; root.innerHTML = `<div class="run-error">${esc(error.message || (state.locale === "en" ? "Unable to load the team design." : "团队设计读取失败。"))}</div>`; }
}

function projectTaskStatusLabel(status) {
  if (state.locale === "en") {
    return ({ queued: "Queued", running: "Running", planning: "Preparing", pause_requested: "Pausing", waiting_review: "Waiting review", paused: "Paused", completed: "Completed", failed: "Failed", cancel_requested: "Cancelling", cancelled: "Cancelled", deleted: "Deleted" })[status] || status || "Queued";
  }
  return ({ queued: "待执行", running: "处理中", planning: "准备处理中", pause_requested: "正在暂停", waiting_review: "待人工审核", paused: "已暂停，可继续", completed: "已完成", failed: "处理失败", cancel_requested: "正在取消", cancelled: "已取消", deleted: "已删除" })[status] || status || "待执行";
}

function teamStudioErrorMarkup(message) {
  const detail = String(message || "团队操作暂时不可用");
  if (detail.includes("TEAM_ASSISTANT_MODEL_UNAVAILABLE")) {
    return '部署环境尚未发现可运行的 OpenCode 模型。请确认 OpenCode 已安装并配置 API provider，再到<a href="/platform" data-route="/platform">平台设置</a>刷新底座与模型后重试。';
  }
  if (detail.includes("TEAM_ASSISTANT_UNAVAILABLE") || /fetch failed/i.test(detail)) {
    return `团队教练无法连接 Visualizer。请启动 Visualizer，或在启动 Team Site 时将 OGS_VIS_URL 配置为可访问的服务地址。<br><small>${esc(detail)}</small> <a href="/platform" data-route="/platform">检查运行底座与模型</a>`;
  }
  return esc(detail);
}

function runProgress(run) {
  return computeRunProgress(run);
}

function runEventSummary(eventsPayload) {
  const en = state.locale === "en";
  return (eventsPayload?.events || []).slice(-4).reverse().map((entry) => {
    const record = entry?.record || entry || {};
    const rawEvent = record.event || record.type || record.status || "";
    const eventLabel = humanizeRunEvent(rawEvent, state.locale);
    const role = record.roleId || record.roleName || record.nodeId || (en ? "Runner" : "运行器");
    const detail = record.message || record.summary || record.error || record.selectedEvent || "";
    return `<li title="${esc(rawEvent)}"><strong>${esc(role)}</strong><span>${esc(eventLabel)}${detail ? ` · ${esc(detail)}` : ""}</span></li>`;
  }).join("");
}

function projectRunDecisionEvents(eventsPayload) {
  return runtimeEventsFromPayload(eventsPayload).filter((event) =>
    event.type === "flow.activated"
    || ["route_decision", "start_dispatch_selected", "join_quorum_reached", "join_activated", "join_late_arrival_ignored", "join_timed_out", "join_source_outcome_rejected", "loop_budget_decision", "loop_exhausted", "failure_handled"].includes(event.type)
    || event.type.startsWith("human_review_")
  );
}

function renderTaskRunDetail(detail, run, eventsPayload) {
  if (!detail || !run) return;
  const en = state.locale === "en";
  const t = (english, chinese) => (en ? english : chinese);
  const status = run.state?.status || run.status || "planning";
  const progress = runProgress(run);
  const mode = run.plan?.executionPolicy?.mode || run.mode || "dry-run";
  const events = runEventSummary(eventsPayload);
  const runtimeEvents = runtimeEventsFromPayload(eventsPayload);
  const concurrency = [...runtimeEvents].reverse().find((event) => event.type === "branch_dispatch_summary");
  const failure = run.state?.error || run.error || "";
  const isFailed = status === "failed" || status === "cancelled";
  const progressStateClass = isFailed ? "is-failed" : status === "completed" ? "is-completed" : status === "paused" || status === "waiting_review" ? "is-paused" : "is-running";
  const progressText = isFailed ? t(`Interrupted (${progress}%)`, `执行中断 (${progress}%)`) : `${progress}%`;
  const debugEvents = projectRunDecisionEvents(eventsPayload);
  const debugHistory = debugEvents.length
    ? `<details class="task-run-debug-history"><summary>${en ? `Debug history · ${debugEvents.length} decisions and transitions` : `调试历史 · ${debugEvents.length} 项决策与流转`}</summary><ul class="studio-event-list">${studioRuntimeEventListMarkup(debugEvents, (roleId) => roleId)}</ul></details>`
    : "";
  let fullResult;
  try { fullResult = detail.dataset.fullResult ? JSON.parse(detail.dataset.fullResult) : null; } catch { fullResult = detail.dataset.fullResult || ""; }
  const fullResultHtml = fullResult?.finalOutputsByRoleId
    ? renderRoleOutputs(fullResult.finalOutputsByRoleId, fullResult.finalOutputRoleOrder, t("No text output", "无文本输出"))
    : (typeof fullResult === "string" ? `<pre>${esc(fullResult)}</pre>` : "");
  const outputSummary = String(run.outputSummary || run.task?.outputSummary || "").trim();
  const outputSummaryHtml = outputSummary
    ? `<section class="task-run-output"><strong>${t("Output summary", "结果摘要")}</strong><pre>${esc(outputSummary)}</pre></section>`
    : "";
  const concurrencyHtml = concurrency
    ? (() => {
      const configured = Number(concurrency.configuredMaxInFlight);
      const peak = Number(concurrency.peakExecutions ?? concurrency.peakModelExecutions);
      const configuredLabel = Number.isFinite(configured) ? String(configured) : "—";
      const peakLabel = Number.isFinite(peak) ? String(peak) : "—";
      const observed = concurrency.physicalConcurrencyObserved === true || peak > 1;
      const queueHint = Number.isFinite(configured) && Number.isFinite(peak) && configured > peak
        ? t("Some branches waited for available capacity.", "部分分支等待可用运行容量。")
        : "";
      return `<section class="task-run-concurrency" aria-label="${t("Parallel execution", "并发执行")}"><strong>${t("Parallel execution", "并发执行")}</strong><div class="task-run-concurrency-grid"><span><small>${t("Configured limit", "配置上限")}</small><b>${esc(configuredLabel)}</b></span><span><small>${t("Observed peak", "实际峰值")}</small><b>${esc(peakLabel)}</b></span><span><small>${t("Observed", "执行方式")}</small><b>${observed ? t("Parallel", "已并行") : t("Serial", "串行")}</b></span></div>${queueHint ? `<p>${esc(queueHint)}</p>` : ""}</section>`;
    })()
    : "";
  const workspaceUrl = professionalWorkspaceUrl(run.owner?.projectId || detail.dataset.projectId, run.runId);
  const projectId = run.owner?.projectId || detail.dataset.projectId;
  const showWorkspaceLink = workspaceUrl && location.pathname !== `/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(run.runId)}`;
  const shouldRestoreDeepLinkFocus = document.activeElement === document.body;
  mountRunTeamGraph(detail.dataset.teamVersionId || run.teamVersionId || run.task?.teamVersionId, eventsPayload, detail.dataset.taskId || run.taskId);
  detail.dataset.runStatus = status;
  detail.innerHTML = `<div class="task-run-detail-head"><strong class="task-run-status">${esc(projectRunStatusLabel(status))}</strong><span class="task-run-mode-label run-mode-chip">${mode === "sandbox" ? t("Isolated run", "隔离运行") : t("Flow preview", "流程预览")}</span><span class="task-run-progress-label ${progressStateClass}">${esc(progressText)}</span></div>${failure ? `<p class="task-run-failure task-failure-banner" role="status"><strong>${t("Failure reason:", "失败原因：")}</strong> ${esc(failure)}</p>` : ""}${workspaceUrl ? `<p class="task-run-workspace-link"><a class="text-button" href="${esc(workspaceUrl)}"${/^https?:\/\//.test(workspaceUrl) ? ' target="_blank" rel="noopener"' : ""}>${t("Inspect full workflow", "查看全流程")}</a></p>` : ""}<div class="task-run-progress ${progressStateClass}" role="progressbar" aria-label="${t("Run progress", "运行进度")}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div>${concurrencyHtml}<ul class="task-run-events">${events || `<li><span>${t("No recent events yet", "暂无事件摘要")}</span></li>`}</ul>${outputSummaryHtml}<section class="task-run-output"><strong>${t("Full output", "完整结果")}</strong>${fullResultHtml || `<button class="text-button" type="button" data-load-run-result>${t("Load full output", "读取完整结果")}</button>`}</section><p class="form-status task-run-error" role="status" aria-live="polite"></p>`;
  restoreDeepLinkedRunFocus(detail, run.runId, shouldRestoreDeepLinkFocus);
  if (debugHistory) detail.querySelector(".task-run-events")?.insertAdjacentHTML("afterend", debugHistory);
  if (!showWorkspaceLink) detail.querySelector(".task-run-workspace-link")?.remove();
  detail.querySelector("[data-load-run-result]")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(detail.dataset.projectId)}/tasks/${encodeURIComponent(detail.dataset.taskId)}/runs/${encodeURIComponent(run.runId)}/result`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || t("Unable to load full output.", "完整结果读取失败"));
      if (detail.dataset.selectedRunId !== run.runId) return;
      detail.dataset.fullResult = payload.available ? JSON.stringify(payload.result) : JSON.stringify(t("Full output is unavailable; only the output summary is recorded.", "完整结果暂不可用；当前仅显示结果摘要。"));
      renderTaskRunDetail(detail, run, eventsPayload);
    } catch (error) {
      if (detail.dataset.selectedRunId !== run.runId) return;
      renderTaskRunError(detail, error);
      button.disabled = false;
    }
  });
}

function renderTaskRunError(detail, error) {
  if (!detail) return;
  const en = state.locale === "en";
  const status = detail.querySelector(".task-run-error");
  if (error?.status === 404) {
    detail.dataset.runStatus = "missing";
    const progressLabel = detail.querySelector(".task-run-progress-label");
    const events = detail.querySelector(".task-run-events");
    if (progressLabel) progressLabel.textContent = en ? "Missing record" : "记录缺失";
    if (events) events.innerHTML = `<li><span>${en ? "Run evidence is no longer available" : "运行证据已不存在"}</span></li>`;
    if (status) status.textContent = en ? "This run record no longer exists. Create a new task to run again." : "此运行记录已不存在。请新建任务并重新运行。";
    return;
  }
  if (status) status.textContent = error?.message || (en ? "Unable to refresh run status; retrying..." : "运行状态读取失败，将继续重试。");
}

function renderMissingRunDetail(detail) {
  if (!detail) return;
  const en = state.locale === "en";
  detail.dataset.runStatus = "missing";
  detail.innerHTML = `<div class="task-run-detail-head"><strong class="task-run-status">${en ? "Run record missing" : "运行记录缺失"}</strong><span class="task-run-progress-label">${en ? "Evidence unavailable" : "证据不可用"}</span></div><p class="task-run-error" role="status">${en ? "This run record no longer exists. Create a new task to run again." : "此运行记录已不存在。请新建任务并重新运行。"}</p>`;
}

function taskActionErrorMessage(message) {
  const en = state.locale === "en";
  if (String(message || "").includes("PROJECT_NOT_READY")) return en ? "The mounted team did not pass readiness checks. Fix the blockers in Team & Settings before starting." : "当前团队未通过运行就绪检查。请先修复运行配置中的阻塞项，再重新开始。";
  if (String(message || "").includes("PROJECT_SCHEMA_UNSUPPORTED")) return en ? "This project uses a legacy schema and cannot accept new tasks. Create a new project with a trained v2 team." : "此项目使用旧结构，当前版本不支持继续添加任务。请创建新项目并选择最新版团队。";
  return message || (en ? "Task action failed." : "任务操作失败");
}

function projectReadinessIssueMessage(issue) {
  const message = String(issue?.message || issue?.code || "");
  if (/Unsupported metadata key ["']entry\.role["']/.test(message)) {
    return state.locale === "en"
      ? 'This team uses a legacy entry configuration. Recreate the team using the current "Start" edge, train a new version, and mount it again.'
      : "团队使用旧版入口配置。请按当前“开始”连线重新创建团队、练成新版本并重新挂载。";
  }
  return message;
}

function taskActionMarkup(task) {
  const en = state.locale === "en";
  const t = (english, chinese) => (en ? english : chinese);
  const actions = [];
  const allowedActions = new Set(Array.isArray(task.allowedActions) ? task.allowedActions : []);
  const defaultMode = defaultTaskRunMode(task);
  if (allowedActions.has("start") || allowedActions.has("retry")) actions.push(`<label class="task-run-mode"><span>${t("Run mode", "运行方式")}</span><select data-task-mode="${esc(task.taskId)}"><option value="dry-run"${defaultMode === "dry-run" ? " selected" : ""}>${t("Flow preview", "流程预览")}</option><option value="sandbox"${defaultMode === "sandbox" ? " selected" : ""}>${t("Isolated run", "隔离运行")}</option></select></label>`);
  if (allowedActions.has("start")) actions.push(`<button class="secondary-button" type="button" data-task-action="start" data-task-id="${esc(task.taskId)}">${t("Start", "开始处理")}</button>`);
  if (allowedActions.has("retry")) actions.push(`<button class="secondary-button" type="button" data-task-action="retry" data-task-id="${esc(task.taskId)}">${t("Retry task", "重试此任务")}</button>`);
  if (allowedActions.has("pause")) actions.push(`<button class="secondary-button" type="button" data-task-action="pause" data-task-id="${esc(task.taskId)}">${t("Pause", "暂停")}</button>`);
  if (allowedActions.has("resume")) actions.push(`<button class="secondary-button" type="button" data-task-action="resume" data-task-id="${esc(task.taskId)}">${t("Resume", "继续")}</button>`);
  if (allowedActions.has("review")) actions.push(`<button class="secondary-button" type="button" data-task-action="review" data-task-id="${esc(task.taskId)}">${t("Human review", "人工审核")}</button>`);
  if (allowedActions.has("cancel")) actions.push(`<button class="secondary-button danger-button" type="button" data-task-action="cancel" data-task-id="${esc(task.taskId)}">${t("Cancel", "取消")}</button>`);
  if (allowedActions.has("delete")) actions.push(`<button class="text-button task-delete-button" type="button" data-task-action="delete" data-task-id="${esc(task.taskId)}">${t("Delete", "删除")}</button>`);
  if (task.status !== "deleted") actions.push(`<button class="text-button" type="button" data-task-schedule="${esc(task.taskId)}">${t("Schedule", "定时")}</button>`);
  if (Array.isArray(task.runIds) && task.runIds.length) actions.push(`<button class="text-button" type="button" data-task-attempts="${esc(task.taskId)}">${t("Run history", "第几次运行")}</button>`);
  return `${actions.join("")}<p class="form-status task-action-status" role="status" aria-live="polite"></p>`;
}

async function openTaskReview(projectId, taskId, task = {}) {
  const pageRequest = state.activeRequest;
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const dialog = document.createElement("dialog");
  dialog.className = "task-review-dialog";
  dialog.innerHTML = `<form method="dialog" class="task-review-form"><div class="panel-head"><div><span class="section-kicker">任务审核</span><h2>确认这次交付</h2></div><button class="text-button" value="cancel" aria-label="关闭">关闭</button></div><label>审核结果<select name="decision"><option value="approve">同意并继续</option><option value="rework">请再改改</option><option value="terminate">不同意并终止</option></select></label><label>给执行团队的反馈<textarea name="comment" rows="5" maxlength="4000" placeholder="说清楚同意条件、需要修改的内容或终止原因"></textarea></label><p class="form-status" id="task-review-status" role="status" aria-live="polite"></p><div class="form-actions"><button class="secondary-button" value="cancel">取消</button><button class="primary-button" value="submit">提交审核</button></div></form>`;
  document.body.append(dialog);
  let releaseTrap;
  let releaseScroll;
  const cleanup = () => {
    releaseTrap?.();
    releaseScroll?.();
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    dialog.remove();
    if (activeTaskReviewClose === closeDialog) activeTaskReviewClose = null;
  };
  const closeDialog = (returnValue = "cancel") => {
    if (dialog.open) dialog.close(returnValue);
    else cleanup();
  };
  activeTaskReviewClose = closeDialog;
  dialog.showModal();
  releaseScroll = lockBodyScroll();
  releaseTrap = trapFocus(dialog, { initial: "select", onEscape: () => dialog.close("cancel") });
  const form = dialog.querySelector("form");
  const status = dialog.querySelector("#task-review-status");
  const context = document.createElement("section");
  context.className = "task-review-context";
  context.setAttribute("aria-live", "polite");
  context.innerHTML = '<p class="empty-note">Loading review request and Run events...</p>';
  form.querySelector("label")?.before(context);
  let reviews = [];
  let reviewIdSelect = null;
  try {
    const contextResponse = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/review`);
    const reviewContext = await contextResponse.json();
    if (!contextResponse.ok) throw new Error(reviewContext.error || "Unable to load review context.");
    reviews = reviewContext.reviews || [];
    const reviewSelect = document.createElement("label");
    reviewSelect.innerHTML = '<span>Review request</span><select name="reviewId"></select>';
    reviewIdSelect = reviewSelect.querySelector("select");
    reviewIdSelect.innerHTML = reviews.length ? reviews.map((review) => `<option value="${esc(review.reviewId)}">${esc(review.roleId || review.reviewId)} · ${esc(review.currentStatus)}${review.recoveryDecision ? " · recovery" : ""}</option>`).join("") : '<option value="">Latest task feedback</option>';
    form.querySelector("[name=decision]")?.closest("label")?.before(reviewSelect);
    const decisionSelect = form.querySelector("[name=decision]");
    const commentInput = form.querySelector("[name=comment]");
    const submitReview = form.querySelector('button[value="submit"]');
    const targetRoleLabel = document.createElement("label");
    targetRoleLabel.innerHTML = '<span>目标角色</span><select name="targetRoleId"></select>';
    const additionalBudgetLabel = document.createElement("label");
    additionalBudgetLabel.innerHTML = '<span>新增循环预算</span><input name="additionalBudget" type="number" min="1" step="1" />';
    form.querySelector("[name=comment]")?.closest("label")?.before(targetRoleLabel, additionalBudgetLabel);
    const updateReviewActions = () => {
      const selectedReview = reviews.find((review) => review.reviewId === reviewIdSelect.value);
      const recovering = Boolean(selectedReview?.recoveryDecision);
      const allowed = recovering ? [selectedReview.recoveryDecision] : selectedReview?.allowedDecisions || [];
      const previousDecision = decisionSelect.value;
      const focusWillBeDisabled = !allowed.length && document.activeElement === decisionSelect;
      decisionSelect.innerHTML = allowed.length
        ? allowed.map((decision) => `<option value="${esc(decision)}">${esc(({ approve: "Approve and continue", rework: "Return for revision", terminate: "Terminate", continue: "Continue with budget", reject: "Reject and route" })[decision] || decision)}</option>`).join("")
        : '<option value="" selected>No actions are available for this review request</option>';
      if (allowed.includes(previousDecision)) decisionSelect.value = previousDecision;
      if (recovering) {
        decisionSelect.value = selectedReview.recoveryDecision;
        commentInput.value = selectedReview.recoveryComment || "";
        commentInput.disabled = true;
      } else {
        commentInput.disabled = false;
      }
      decisionSelect.disabled = allowed.length === 0 || recovering;
      reviewIdSelect.disabled = recovering;
      const budget = selectedReview?.loopBudget || {};
      const targetRoles = decisionSelect.value === "rework"
        ? budget.reworkTargetRoleIds || []
        : decisionSelect.value === "reject"
          ? budget.rejectTargetRoleIds || []
          : budget.targetRoleIds || [];
      targetRoleLabel.hidden = selectedReview?.kind !== "loop_budget";
      additionalBudgetLabel.hidden = selectedReview?.kind !== "loop_budget" || decisionSelect.value === "reject" || decisionSelect.value === "terminate";
      const targetSelect = targetRoleLabel.querySelector("select");
      targetSelect.innerHTML = targetRoles.map((roleId) => `<option value="${esc(roleId)}">${esc(roleId)}</option>`).join("");
      targetSelect.disabled = targetRoles.length === 0 || recovering;
      additionalBudgetLabel.querySelector("input").disabled = additionalBudgetLabel.hidden || recovering;
      if (submitReview) submitReview.disabled = allowed.length === 0;
      if (focusWillBeDisabled) form.querySelector('button[value="cancel"]')?.focus({ preventScroll: true });
    };
    reviewIdSelect.addEventListener("change", updateReviewActions);
    updateReviewActions();
    let events = [];
    if (reviewContext.runId) {
      const eventsPayload = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/runs/${encodeURIComponent(reviewContext.runId)}/events?limit=100`).then((item) => item.json());
      events = eventsPayload.events || [];
    }
    const reviewRows = reviews.map((review) => `<section><strong>${esc(review.roleId || "Review role")} · ${esc(review.currentStatus)}</strong><p>${esc(review.selectedEvent || "Human review checkpoint")}</p>${review.draftResult ? `<pre>${esc(JSON.stringify(review.draftResult, null, 2))}</pre>` : ""}${review.humanReviewContext ? `<pre>${esc(JSON.stringify(review.humanReviewContext, null, 2))}</pre>` : ""}</section>`).join("");
    const eventRows = events.slice(-12).reverse().map((entry) => {
      const record = entry.record || entry;
      return `<li><strong>${esc(record.roleId || record.nodeId || record.type || "Run event")}</strong> ${esc(record.message || record.summary || record.event || record.status || "Updated")}</li>`;
    }).join("");
    context.innerHTML = `<p class="panel-intro">Task ${esc(task.taskNumber || taskId)} · Run ${esc(reviewContext.runId || task.currentRunId || "n/a")} · ${esc(task.teamName || "Team")}</p>${reviews.some((review) => review.recoveryDecision) ? '<p class="form-status">A review decision was recorded; retry the same decision to finish Task recovery.</p>' : ""}${reviewRows || '<p class="empty-note">No active review request was returned. A decision cannot be submitted.</p>'}<h3>Recent events</h3><ul>${eventRows || "<li>No Run events available.</li>"}</ul>`;
  } catch (error) {
    const decisionSelect = form.querySelector("[name=decision]");
    const focusWillBeDisabled = document.activeElement === decisionSelect;
    decisionSelect.replaceChildren(new Option("No active review request", ""));
    decisionSelect.disabled = true;
    const submitReview = form.querySelector('button[value="submit"]');
    if (submitReview) submitReview.disabled = true;
    if (focusWillBeDisabled) form.querySelector('button[value="cancel"]')?.focus({ preventScroll: true });
    if (!isAbort(error)) context.innerHTML = `<p class="run-error">${esc(error.message || "Unable to load review context.")}</p>`;
  }
  form.addEventListener("submit", async (event) => {
    if (event.submitter?.value !== "submit") return;
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form).entries());
    const selectedReview = reviews.find((review) => review.reviewId === reviewIdSelect?.value);
    if (selectedReview?.recoveryDecision) {
      payload.reviewId = selectedReview.reviewId;
      payload.decision = selectedReview.recoveryDecision;
      payload.comment = selectedReview.recoveryComment || "";
    }
    if (!payload.reviewId) delete payload.reviewId;
    if (selectedReview?.kind !== "loop_budget") {
      delete payload.targetRoleId;
      delete payload.additionalBudget;
    } else if (!payload.targetRoleId) {
      delete payload.targetRoleId;
    }
    try {
      const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) { status.textContent = result.error || "审核提交失败"; return; }
      dialog.close("submit");
      if (isCurrentRequest(pageRequest)) {
        await renderProjectRun(projectId, pageRequest);
        const taskRow = $("#project-workspace-view")?.querySelector(`.task-record-row:has([data-task-id="${CSS.escape(String(taskId))}"])`);
        const taskStatus = taskRow?.querySelector(".status-chip");
        taskStatus?.setAttribute("tabindex", "-1");
        taskStatus?.focus({ preventScroll: true });
      }
    } catch (error) {
      if (isAbort(error)) return;
      status.textContent = error.message || "审核提交失败";
    }
  });
  dialog.addEventListener("close", cleanup, { once: true });
}

function scheduleTimeZoneParts(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
}

function scheduleLocalInputToUtc(value, timezone) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) throw new Error(state.locale === "en" ? "Enter a valid date and time." : "请输入有效的日期和时间。");
  const [, year, month, day, hour, minute] = match;
  const naive = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), 0);
  const naiveDate = new Date(naive);
  if (!Number.isFinite(naive) || naiveDate.getUTCFullYear() !== Number(year) || naiveDate.getUTCMonth() !== Number(month) - 1 || naiveDate.getUTCDate() !== Number(day) || naiveDate.getUTCHours() !== Number(hour) || naiveDate.getUTCMinutes() !== Number(minute)) {
    throw new Error(state.locale === "en" ? "Enter a valid date and time." : "请输入有效的日期和时间。");
  }
  const offsetAt = (candidate) => {
    const parts = scheduleTimeZoneParts(new Date(candidate), timezone);
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) - candidate;
  };
  const first = naive - offsetAt(naive);
  const utc = naive - offsetAt(first);
  const result = new Date(utc);
  if (Number.isNaN(result.getTime())) throw new Error(state.locale === "en" ? "Enter a valid date and time." : "请输入有效的日期和时间。");
  return result.toISOString();
}

function scheduleUtcToLocalInput(value, timezone) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = scheduleTimeZoneParts(date, timezone);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

async function openTaskSchedule(projectId, taskId, task = {}) {
  const en = state.locale === "en";
  const dialog = document.createElement("dialog");
  dialog.className = "task-review-dialog";
  dialog.innerHTML = `<form method="dialog" class="task-review-form"><div class="panel-head"><div><span class="section-kicker">${en ? "Task schedule" : "任务定时"}</span><h2>${en ? `Schedule Task #${task.taskNumber || taskId}` : `设置任务 #${task.taskNumber || taskId} 定时`}</h2></div><button class="text-button" value="cancel">${en ? "Close" : "关闭"}</button></div><label>${en ? "Schedule type" : "计划类型"}<select name="kind"><option value="once">${en ? "Once" : "一次"}</option><option value="daily">${en ? "Daily" : "每天"}</option><option value="weekly">${en ? "Weekly" : "每周"}</option></select></label><label data-schedule-once>${en ? "Run at" : "执行时间"}<input name="runAt" type="datetime-local"></label><label data-schedule-time hidden>${en ? "Time (HH:mm)" : "时间（HH:mm）"}<input name="timeOfDay" type="time"></label><label data-schedule-weekday hidden>${en ? "Weekday (0 Sunday)" : "星期（0 表示周日）"}<input name="weekday" type="number" min="0" max="6" value="1"></label><label>${en ? "Timezone" : "时区"}<input name="timezone" value="Asia/Shanghai" required></label><p class="form-status" data-schedule-status role="status" aria-live="polite"></p><div class="form-actions"><button class="secondary-button" value="cancel">${en ? "Cancel" : "取消"}</button><button class="primary-button" value="submit">${en ? "Save schedule" : "保存定时"}</button></div></form>`;
  document.body.append(dialog);
  dialog.showModal();
  const form = dialog.querySelector("form");
  const kind = form.elements.kind;
  const sync = () => { const once = kind.value === "once"; form.querySelector("[data-schedule-once]").hidden = !once; form.querySelector("[data-schedule-time]").hidden = once; form.querySelector("[data-schedule-weekday]").hidden = kind.value !== "weekly"; };
  kind.addEventListener("change", sync); sync();
  let activeSchedule = null;
  const scheduleSummary = document.createElement("p");
  scheduleSummary.className = "form-status schedule-summary";
  form.prepend(scheduleSummary);
  const scheduleActions = document.createElement("div");
  scheduleActions.className = "form-actions schedule-controls";
  const toggleSchedule = document.createElement("button");
  toggleSchedule.type = "button";
  toggleSchedule.className = "secondary-button";
  const deleteSchedule = document.createElement("button");
  deleteSchedule.type = "button";
  deleteSchedule.className = "secondary-button danger-button";
  deleteSchedule.textContent = en ? "Delete schedule" : "删除定时";
  scheduleActions.append(toggleSchedule, deleteSchedule);
  form.prepend(scheduleActions);
  const renderScheduleControls = () => {
    if (!activeSchedule) {
      scheduleSummary.textContent = en ? "No schedule configured." : "尚未配置定时。";
      toggleSchedule.hidden = true;
      deleteSchedule.hidden = true;
      return;
    }
    const next = activeSchedule.nextRunAt ? new Date(activeSchedule.nextRunAt).toLocaleString(state.locale) : (en ? "none" : "无");
    scheduleSummary.textContent = `${activeSchedule.enabled ? (en ? "Enabled" : "已启用") : (en ? "Paused" : "已暂停")} · ${en ? "Next" : "下次"}: ${next} · ${en ? "Last" : "最近"}: ${activeSchedule.lastResult || (en ? "none" : "无")}`;
    toggleSchedule.hidden = false;
    toggleSchedule.textContent = activeSchedule.enabled ? (en ? "Pause schedule" : "暂停定时") : (en ? "Enable schedule" : "启用定时");
    deleteSchedule.hidden = false;
  };
  toggleSchedule.addEventListener("click", async () => {
    if (!activeSchedule) return;
    try {
    const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/schedules/${encodeURIComponent(activeSchedule.scheduleId)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled: !activeSchedule.enabled }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || (en ? "Unable to update schedule." : "更新定时失败。"));
    activeSchedule = result;
    renderScheduleControls();
    } catch (error) {
      dialog.querySelector("[data-schedule-status]").textContent = error.message;
    }
  });
  deleteSchedule.addEventListener("click", async () => {
    if (!activeSchedule || !window.confirm(en ? "Delete this schedule?" : "删除这个定时吗？")) return;
    try {
    const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/schedules/${encodeURIComponent(activeSchedule.scheduleId)}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || (en ? "Unable to delete schedule." : "删除定时失败。"));
    activeSchedule = null;
    renderScheduleControls();
    } catch (error) {
      dialog.querySelector("[data-schedule-status]").textContent = error.message;
    }
  });
  renderScheduleControls();
  try {
    const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/schedules`);
    const payload = await response.json();
    activeSchedule = payload.schedules?.find((item) => item.enabled) || payload.schedules?.[0] || null;
    if (activeSchedule) {
      kind.value = activeSchedule.kind || "once";
      form.elements.timezone.value = activeSchedule.timezone || "Asia/Shanghai";
      if (activeSchedule.kind === "once") form.elements.runAt.value = scheduleUtcToLocalInput(activeSchedule.runAt, form.elements.timezone.value);
      else form.elements.timeOfDay.value = activeSchedule.timeOfDay || "09:00";
      if (activeSchedule.kind === "weekly") form.elements.weekday.value = activeSchedule.weekday ?? 1;
      sync();
    }
    renderScheduleControls();
  } catch (error) { dialog.querySelector("[data-schedule-status]").textContent = error.message; }
  form.addEventListener("submit", async (event) => {
    if (event.submitter?.value !== "submit") return;
    event.preventDefault();
    const status = dialog.querySelector("[data-schedule-status]");
    try {
      const timezone = String(form.elements.timezone.value || "").trim();
      if (!timezone) throw new Error(en ? "Enter an IANA timezone." : "请输入 IANA 时区。");
      // Validate the timezone before converting the form value. This also
      // keeps datetime-local independent from the browser's own timezone.
      scheduleTimeZoneParts(new Date(), timezone);
      const payload = { kind: kind.value, timezone };
      if (kind.value === "once") payload.runAt = scheduleLocalInputToUtc(form.elements.runAt.value, timezone);
      else {
        if (!form.elements.timeOfDay.value) throw new Error(en ? "Enter a time of day." : "请输入每天执行时间。");
        payload.timeOfDay = form.elements.timeOfDay.value;
        if (kind.value === "weekly") payload.weekday = Number(form.elements.weekday.value);
      }
      const endpoint = activeSchedule
        ? `/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/schedules/${encodeURIComponent(activeSchedule.scheduleId)}`
        : `/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/schedules`;
      const response = await pageFetch(endpoint, { method: activeSchedule ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, ...(activeSchedule ? { enabled: true } : {}) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || (en ? "Unable to save schedule." : "保存定时失败。"));
      activeSchedule = result;
      dialog.close("saved");
      showToast(en ? "Schedule saved." : "定时已保存。");
    } catch (error) { status.textContent = error.message; }
  });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
}

async function openTaskAttempts(projectId, taskId, task = {}) {
  const en = state.locale === "en";
  const dialog = document.createElement("dialog");
  dialog.className = "task-review-dialog task-attempts-dialog";
  dialog.innerHTML = `<form method="dialog" class="task-review-form"><div class="panel-head"><div><span class="section-kicker">${en ? "Run history" : "运行记录"}</span><h2>${en ? `Run history for Task #${task.taskNumber || taskId}` : `任务 #${task.taskNumber || taskId} 的运行记录`}</h2></div><button class="text-button" value="cancel">${en ? "Close" : "关闭"}</button></div><div data-attempts-list><p class="empty-note">${en ? "Loading run history..." : "正在读取运行记录..."}</p></div><section data-attempt-diff hidden><h3>${en ? "Compare runs" : "对比运行结果"}</h3><div class="form-actions"><label>${en ? "First run" : "第一次运行"}<select data-attempt-left></select></label><label>${en ? "Second run" : "第二次运行"}<select data-attempt-right></select></label></div><div data-attempt-diff-body class="attempt-diff-body"></div></section></form></dialog>`;
  document.body.append(dialog);
  dialog.showModal();
  const list = dialog.querySelector("[data-attempts-list]");
  const diffSection = dialog.querySelector("[data-attempt-diff]");
  const left = dialog.querySelector("[data-attempt-left]");
  const right = dialog.querySelector("[data-attempt-right]");
  const diffBody = dialog.querySelector("[data-attempt-diff-body]");
  try {
    const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/attempts`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || (en ? "Unable to load attempts." : "无法读取尝试记录。"));
    const attempts = payload.attempts || [];
    list.innerHTML = attempts.length ? `<div class="material-list">${attempts.map((item) => `<div class="material-row"><strong>${en ? "Attempt" : "尝试"} ${esc(item.attemptNumber)} · ${esc(item.runId)}</strong><span>${esc(item.status || "unknown")} · ${esc(item.mode || "unknown")} · ${esc(item.updatedAt ? new Date(item.updatedAt).toLocaleString(state.locale) : "")}</span><small>${esc(item.outputSummary || item.input || "")}</small></div>`).join("")}</div>` : `<p class="empty-note">${en ? "No attempts yet." : "暂无尝试记录。"}</p>`;
    if (attempts.length >= 2) {
      diffSection.hidden = false;
      const options = attempts.map((item) => `<option value="${esc(item.runId)}">${en ? "Attempt" : "尝试"} ${esc(item.attemptNumber)} · ${esc(item.runId)}</option>`).join("");
      left.innerHTML = options; right.innerHTML = options; right.selectedIndex = 1;
      const detailCache = new Map();
      const loadDetail = async (runId) => {
        if (!detailCache.has(runId)) {
          const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/runs/${encodeURIComponent(runId)}`);
          detailCache.set(runId, response.ok ? await response.json() : {});
        }
        return detailCache.get(runId);
      };
      const renderDiff = async () => {
        const [a, b] = await Promise.all([loadDetail(left.value), loadDetail(right.value)]);
        const fields = [
          [en ? "Input" : "输入", a.task?.input || a.input || "", b.task?.input || b.input || ""],
          [en ? "TeamVersion" : "TeamVersion", a.teamVersionId || a.owner?.teamVersionId || "", b.teamVersionId || b.owner?.teamVersionId || ""],
          [en ? "Mode" : "执行模式", a.plan?.executionPolicy?.mode || "", b.plan?.executionPolicy?.mode || ""],
          [en ? "Status" : "状态", a.state?.status || "", b.state?.status || ""],
          [en ? "Output" : "输出摘要", a.task?.outputSummary || "", b.task?.outputSummary || ""]
        ];
        diffBody.innerHTML = `<div class="attempt-diff-grid">${fields.map(([label, first, second]) => `<div class="attempt-diff-label">${esc(label)}</div><div>${esc(String(first))}</div><div>${esc(String(second))}</div>`).join("")}</div>`;
      };
      left.addEventListener("change", () => void renderDiff()); right.addEventListener("change", () => void renderDiff());
      await renderDiff();
    }
  } catch (error) { list.innerHTML = `<p class="form-status" role="status">${esc(error.message || String(error))}</p>`; }
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
}

let activeTaskReviewClose = null;
function closeActiveDialogs() {
  closeDrawer();
  closeMobileNav();
  closeTopbarMore();
  activeTaskReviewClose?.("route");
  document.querySelector("#collaboration-task-dialog[open]")?.close();
  document.querySelector("[data-release-viewer][open]")?.close();
}

async function renderCollaborationProject(projectId, project, pageRequest = state.activeRequest) {
  if (pageRequest && !isCurrentRequest(pageRequest)) return;
  pageRequest?.runPollers?.forEach((stop) => stop());
  pageRequest?.runPollers?.clear();
  const root = $("#project-workspace-view");
  const en = state.locale === "en";
  const t = (english, chinese) => (en ? english : chinese);
  const teams = project.mountedTeams || [];
  const tasks = (project.taskRecords || []).filter((task) => !task.deletedAt && task.status !== "deleted");
  const taskById = new Map(tasks.map((task) => [task.taskId, task]));
  const orderedTasks = tasks.slice().sort((left, right) => {
    const leftTime = Date.parse(left.createdAt || "") || 0;
    const rightTime = Date.parse(right.createdAt || "") || 0;
    return rightTime - leftTime || Number(right.taskNumber || 0) - Number(left.taskNumber || 0);
  });
  const taskCapacity = project.taskCapacity || { capacity: 1, used: 0, available: 1, activeTasks: [] };
  const materials = project.materials?.materials || [];
  const terminalRefreshes = pageRequest?.terminalRunRefreshes || (pageRequest ? (pageRequest.terminalRunRefreshes = new Set()) : new Set());
  const hashToTab = {
    "#project-run-panel": "tasks",
    "#project-releases-panel": "outputs",
    "#project-resources-panel": "materials",
    "#project-info-panel": "teams",
    "#project-team-heading": "teams"
  };
  const initialTab = hashToTab[location.hash] || "tasks";
  const taskPromptMarkup = (task) => {
    const raw = String(task.input || "");
    const shouldCollapse = raw.length > 180 || raw.split("\n").length > 3;
    if (!shouldCollapse) return `<p class="task-prompt-text">${esc(raw)}</p>`;
    return `<div class="task-prompt-collapsible" data-prompt-collapsed="true"><p class="task-prompt-text task-prompt-clamped">${esc(raw)}</p><button class="text-button task-prompt-toggle" type="button" data-toggle-prompt aria-expanded="false">${t("Show full request", "展开全部")}</button></div>`;
  };
  root.innerHTML = `<section class="page-heading project-summary-bar"><div class="project-summary-main"><a class="detail-back" href="/projects" data-route="/projects">← ${t("Collaboration projects", "协作项目")}</a><div class="project-summary-title-row"><h1>${esc(project.name)}</h1><span class="project-status confirmed">${teams.length} ${t("teams", "个团队版本")} · ${tasks.length} ${t("tasks", "个任务")}</span><button class="status-chip project-readiness-pill" type="button" data-summary-readiness-pill>${t("Checking readiness...", "检查就绪状态...")}</button></div><p class="project-summary-overview">${esc(project.overview || t("Organize collaboration tasks and outputs in this project.", "按任务推进项目协作与产物交付。"))}</p></div><div class="project-summary-actions"><a class="secondary-button" href="/projects/${encodeURIComponent(projectId)}/teams" data-route="/projects/${encodeURIComponent(projectId)}/teams">${t("Manage teams", "管理团队")}</a><button class="primary-button" type="button" data-open-task-dialog ${teams.length ? "" : "disabled"}>${t("New task", "新增任务")}</button></div></section><nav class="project-section-nav project-tabs" role="tablist" aria-label="${t("Project sections", "项目区段")}"><a role="tab" href="#project-run-panel" data-project-tab="tasks" aria-controls="project-run-panel" aria-selected="${initialTab === "tasks"}">${t("Tasks & Runs", "任务与运行")}<span class="tab-count">${tasks.length}</span></a><a role="tab" href="#project-releases-panel" data-project-tab="outputs" aria-controls="project-releases-panel" aria-selected="${initialTab === "outputs"}">${t("Outputs", "协作产物")}<span class="tab-count" data-tab-output-count>0</span></a><a role="tab" href="#project-resources-panel" data-project-tab="materials" aria-controls="project-resources-panel" aria-selected="${initialTab === "materials"}">${t("Materials", "生产资料")}<span class="tab-count">${materials.length}</span></a><a role="tab" href="#project-info-panel" data-project-tab="teams" aria-controls="project-info-panel" aria-selected="${initialTab === "teams"}">${t("Team & Settings", "团队与配置")}<span class="tab-count">${teams.length}</span></a></nav><div class="project-detail-sections collaboration-project-grid"><section id="project-run-panel" class="project-panel task-list-panel project-run-panel project-tab-panel" data-tab-panel="tasks" role="tabpanel"${initialTab === "tasks" ? "" : " hidden"}><div class="panel-head"><div><span class="section-kicker">${t("Tasks & Runs", "任务与运行")}</span><h2>${t("Task queue & run history", "运行信息")}</h2></div><button class="primary-button" type="button" data-open-task-dialog ${teams.length ? "" : "disabled"}>${t("New task", "新增任务")}</button></div><p class="panel-intro">${t("Each task binds to one mounted team version; one task runs at a time per project.", "每项任务绑定一个团队版本；同一项目一次运行一个任务，其他任务可先加入清单。")}</p><div class="task-capacity-summary" data-task-capacity></div><div class="material-list project-task-list">${orderedTasks.length ? orderedTasks.map((task) => `<div class="material-row task-record-row" data-task-record="${esc(task.taskId)}"><div class="task-record-main"><div class="task-title-line"><strong>${t("Task", "任务")} #${esc(task.taskNumber)} · ${esc(task.teamName || t("Team", "团队"))}</strong><time datetime="${esc(task.createdAt || "")}">${esc(task.createdAt ? new Date(task.createdAt).toLocaleString(state.locale) : `${t("Task", "任务")} #${task.taskNumber}`)}</time></div>${taskPromptMarkup(task)}${task.outputSummary ? `<p class="task-output-summary"><strong>${t("Role output summary:", "Role 输出摘要：")}</strong>${esc(task.outputSummary)}</p>` : ""}<div class="task-record-meta"><span class="status-chip ${task.status}">${esc(projectTaskStatusLabel(task.status))}</span>${task.currentRunId ? `<span>Run ${esc(task.currentRunId)}</span>` : ""}${task.review?.comment ? `<span>${t("Feedback:", "反馈：")}${esc(task.review.comment)}</span>` : ""}</div>${task.status === "failed" && task.lastError ? `<p class="task-run-last-error task-failure-banner" role="status">${esc(task.lastError)}</p>` : ""}${task.currentRunId ? `<div class="task-run-detail" data-run-id="${esc(task.currentRunId)}" data-team-version-id="${esc(task.teamVersionId || "")}"><div class="task-run-detail-head"><strong class="task-run-status">${esc(projectRunStatusLabel(task.status))}</strong><span class="task-run-progress-label">${t("Loading...", "正在读取...")}</span></div><div class="task-run-progress" role="progressbar" aria-label="${t("Run progress", "运行进度")}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span style="width:0%"></span></div><ul class="task-run-events"><li><span>${t("Loading run events...", "正在读取运行事件...")}</span></li></ul><p class="form-status task-run-error" role="status" aria-live="polite"></p></div>` : ""}</div><div class="task-record-actions">${taskActionMarkup(task)}</div></div>`).join("") : `<p class="empty-note">${t("No tasks yet. Create a task to start collaborating.", "还没有任务记录。点击右上角“新增任务”开始协作。")}</p>`}</div><dialog class="task-review-dialog" id="collaboration-task-dialog"><form id="collaboration-task-form" class="task-review-form"><div class="panel-head"><div><span class="section-kicker">${t("New task", "新增任务")}</span><h2>${t("Schedule a collaboration task", "安排一项工作")}</h2></div><button class="text-button" type="button" data-close-task-dialog aria-label="${t("Close", "关闭")}">${t("Close", "关闭")}</button></div><label>${t("Mounted team", "执行团队")}<select name="teamVersionId" required>${teams.map((team) => `<option value="${esc(team.teamVersionId)}">${esc(team.teamName)} · v${team.teamVersionNumber || 1}</option>`).join("")}</select></label><label>${t("Task request", "任务内容")}<textarea name="input" required rows="5" maxlength="4000" placeholder="${t("Describe the goal and deliverables for this task", "描述这次需要完成的具体工作")}"></textarea></label><p class="form-status" id="collaboration-task-status" role="status" aria-live="polite"></p><div class="form-actions"><button class="secondary-button" type="button" data-close-task-dialog>${t("Cancel", "取消")}</button><button class="primary-button" type="submit">${t("Add to queue", "添加到清单")}</button></div></form></dialog></section><section id="project-resources-panel" class="project-panel project-resources-panel project-tab-panel" data-tab-panel="materials" role="tabpanel"${initialTab === "materials" ? "" : " hidden"}><div class="panel-head"><div><span class="section-kicker">${t("Project files", "项目文件")}</span><h2>${t("Materials", "生产资料")}</h2></div><span class="count-badge">${materials.length}</span></div><p class="panel-intro">${t("Project materials are shared with tasks running in this project.", "生产资料属于当前项目，供任务执行时使用。")}</p><form id="project-material-form" class="material-upload-form"><div class="form-actions"><label class="secondary-button material-upload-button">${t("Upload files", "上传文件")}<input id="project-material-file-input" type="file" multiple hidden accept=".md,.txt,.json,.yaml,.yml,.csv,text/markdown,text/plain,application/json,text/csv"></label><label class="secondary-button material-upload-button">${t("Import folder", "导入文件夹")}<input id="project-material-folder-input" type="file" multiple webkitdirectory directory hidden accept=".md,.txt,.json,.yaml,.yml,.csv,text/markdown,text/plain,application/json,text/csv"></label></div><small>${t("Supports batch files and folder imports with relative paths; up to 200 files or 8 MB per batch.", "支持批量文件和文件夹导入，保留文件夹相对路径；单批最多 200 个文件、8 MB。")}</small><p class="form-status" id="project-material-status" role="status" aria-live="polite"></p></form><div class="material-list">${materials.length ? materials.map((item) => `<div class="material-row"><strong>${esc(item.filename)}</strong><span>${esc(materialStatusLabel(item.status))} · ${esc(formatBytesCompact(item.size || 0) || `${item.size || 0} bytes`)}</span></div>`).join("") : `<p class="empty-note">${t("No project materials uploaded yet.", "还没有生产资料。")}</p>`}</div></section><section id="project-info-panel" class="project-panel project-info-panel project-tab-panel" data-tab-panel="teams" role="tabpanel"${initialTab === "teams" ? "" : " hidden"}><div class="panel-head"><div><span class="section-kicker">${t("Project overview", "项目概况")}</span><h2>${t("Project details & mounted teams", "项目信息与团队配置")}</h2></div></div><p class="project-overview-text">${esc(project.overview || t("No overview provided yet.", "尚未填写项目概要。"))}</p><div class="project-readiness-panel"><div class="panel-head"><div><span class="section-kicker">${t("Readiness check", "运行检查")}</span><h3>${t("Team readiness", "团队就绪情况")}</h3></div></div><div data-project-readiness><p class="empty-note">${t("Checking mounted teams...", "正在检查已挂载团队...")}</p></div></div><div id="project-team-heading" class="panel-head project-team-heading"><div><span class="section-kicker">${t("Execution teams", "执行团队")}</span><h3>${t("Mounted versions", "已挂载版本")}</h3></div><span class="count-badge">${teams.length}</span></div><div class="material-list project-team-list">${teams.length ? teams.map((team) => `<div class="material-row team-mount-row"><div><strong>${esc(team.teamName || t("Team", "团队"))}</strong><span>v${team.teamVersionNumber || 1} · ${esc(team.status || t("Available", "可用"))}</span></div><button class="text-button" type="button" data-team-adjust="${esc(team.teamVersionId)}">${t("Edit team", "编辑团队")}</button></div>`).join("") : `<p class="empty-note">${t("No team mounted yet.", "尚未挂载团队。")}</p>`}</div><div class="form-actions"><a class="secondary-button" href="/projects/${encodeURIComponent(projectId)}/teams" data-route="/projects/${encodeURIComponent(projectId)}/teams">${t("Manage team versions", "管理团队版本")}</a></div><p class="panel-intro">${t("Opening the editor does not create a version; a draft is created only on your first saved change and mounted after training.", "打开编辑不会新建版本；首次保存实际修改时才创建设计中版本，练成后再将其挂载到项目。")}</p></section></div>`;

  const activateTab = (tabId, { updateHash = true, scrollToPanel = false } = {}) => {
    const validTab = ["tasks", "outputs", "materials", "teams"].includes(tabId) ? tabId : "tasks";
    root.querySelectorAll("[data-project-tab]").forEach((tab) => {
      const selected = tab.dataset.projectTab === validTab;
      tab.setAttribute("aria-selected", String(selected));
      if (selected) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
    root.querySelectorAll("[data-tab-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.tabPanel !== validTab;
    });
    const activePanel = root.querySelector(`[data-tab-panel="${validTab}"]`);
    if (updateHash && activePanel?.id) history.replaceState(null, "", `#${activePanel.id}`);
    if (scrollToPanel && activePanel) {
      const scrollContainer = root.closest(".page-content") || document.scrollingElement;
      if (scrollContainer) {
        const targetTop = activePanel.getBoundingClientRect().top;
        const containerTop = scrollContainer === document.scrollingElement ? 0 : scrollContainer.getBoundingClientRect().top;
        scrollContainer.scrollTo({ top: scrollContainer.scrollTop + targetTop - containerTop, behavior: "smooth" });
      }
    }
  };
  root.querySelectorAll("[data-project-tab]").forEach((link) => link.addEventListener("click", (event) => {
    event.preventDefault();
    activateTab(link.dataset.projectTab, { updateHash: true, scrollToPanel: false });
  }));
  root.querySelector("[data-summary-readiness-pill]")?.addEventListener("click", () => {
    activateTab("teams", { updateHash: true, scrollToPanel: true });
  });
  root.querySelectorAll("[data-toggle-prompt]").forEach((button) => button.addEventListener("click", () => {
    const box = button.closest(".task-prompt-collapsible");
    const paragraph = box?.querySelector(".task-prompt-text");
    if (!box || !paragraph) return;
    const collapsed = box.dataset.promptCollapsed === "true";
    box.dataset.promptCollapsed = String(!collapsed);
    paragraph.classList.toggle("task-prompt-clamped", !collapsed);
    button.setAttribute("aria-expanded", String(collapsed));
    button.textContent = collapsed ? t("Collapse", "收起") : t("Show full request", "展开全部");
  }));
  for (const task of orderedTasks) {
    const detail = root.querySelector(`[data-task-record="${CSS.escape(task.taskId)}"] .task-run-detail`);
    if (detail) {
      detail.dataset.taskId = task.taskId;
      detail.dataset.teamVersionId = task.teamVersionId || "";
    }
  }
  root.querySelectorAll('.team-link[data-route^="/teams/"]').forEach((link) => link.setAttribute("data-pro-only", ""));
  const collaborationGrid = root.querySelector(".collaboration-project-grid");
  if (collaborationGrid) {
    const boundary = en
      ? "This check does not verify external network access or credentials. Sandbox Run checks again on the server."
      : "此检查不代表外部网络或凭据已连通。隔离运行启动时服务端会重新检查。";
    const readinessPanel = collaborationGrid.querySelector(".project-readiness-panel");
    const summaryPill = root.querySelector("[data-summary-readiness-pill]");
    pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/readiness`).then((response) => response.json().then((payload) => ({ response, payload }))).then(({ response, payload }) => {
      if (!isCurrentRequest(pageRequest) || !readinessPanel.isConnected) return;
      const target = readinessPanel.querySelector("[data-project-readiness]");
      if (!response.ok) {
        target.textContent = payload.error || t("Readiness check failed.", "就绪检查失败。");
        if (summaryPill) { summaryPill.textContent = t("Check failed", "检查失败"); summaryPill.className = "status-chip failed project-readiness-pill"; }
        return;
      }
      const issues = [...(payload.blockers || []), ...(payload.warnings || [])];
      const stateLabel = payload.canDryRun ? t("Ready", "可运行") : t("Blocked", "存在阻塞");
      if (summaryPill) {
        summaryPill.textContent = payload.canDryRun ? t("Teams ready", "团队可运行") : t(`Blocked (${(payload.blockers || []).length})`, `存在阻塞 (${(payload.blockers || []).length})`);
        summaryPill.className = `status-chip ${payload.canDryRun ? "completed" : "failed"} project-readiness-pill`;
      }
      target.innerHTML = `<p class="status-chip ${payload.canDryRun ? "completed" : "failed"}">${stateLabel}</p>${issues.length
        ? `<ul>${issues.map((issue) => { const team = teams.find((item) => item.teamVersionId === issue.teamVersionId); return `<li>${esc(team ? `${team.teamName} · v${team.teamVersionNumber || 1}: ` : "")}${esc(projectReadinessIssueMessage(issue))}</li>`; }).join("")}</ul>`
        : `<p>${t("All mounted teams passed static configuration checks.", "所有已挂载团队均通过静态配置检查。")}</p>`}<p class="panel-intro">${boundary}</p>`;
    }).catch((error) => {
      if (isCurrentRequest(pageRequest) && !isAbort(error) && readinessPanel) {
        readinessPanel.querySelector("[data-project-readiness]").textContent = error.message;
        if (summaryPill) { summaryPill.textContent = t("Check failed", "检查失败"); summaryPill.className = "status-chip failed project-readiness-pill"; }
      }
    });

    const activeTask = taskCapacity.activeTasks?.[0];
    const capacityNotice = document.createElement("p");
    capacityNotice.className = "panel-intro task-capacity-notice";
    capacityNotice.setAttribute("role", "status");
    capacityNotice.textContent = taskCapacity.available > 0
      ? (en ? `Execution slots ${taskCapacity.used}/${taskCapacity.capacity} · ready to run queued tasks.` : `执行槽位 ${taskCapacity.used}/${taskCapacity.capacity}，可开始排队任务。`)
      : (en ? `Execution slot occupied by Task #${activeTask?.taskNumber ?? "?"} (${projectTaskStatusLabel(activeTask?.status)}).` : `执行槽位已满，由任务 #${activeTask?.taskNumber ?? "?"}（${projectTaskStatusLabel(activeTask?.status)}）占用。`);
    collaborationGrid.querySelector("[data-task-capacity]")?.replaceChildren(capacityNotice);
    if (taskCapacity.available <= 0) {
      collaborationGrid.querySelectorAll('[data-task-action="start"], [data-task-action="retry"]').forEach((button) => {
        button.disabled = true;
        button.title = t("Project execution slot is occupied", "项目执行槽位正被占用");
      });
    }
  }
  if (collaborationGrid) {
    const section = document.createElement("article");
    section.className = "project-panel project-releases-panel project-tab-panel";
    section.id = "project-releases-panel";
    section.dataset.tabPanel = "outputs";
    section.setAttribute("role", "tabpanel");
    section.hidden = initialTab !== "outputs";
    section.innerHTML = `<div class="panel-head"><div><span class="section-kicker">${t("Collaboration records", "协作记录")}</span><h2>${t("Collaboration outputs", "协作产物")}</h2></div><span class="count-badge" data-release-count>0</span></div><p class="panel-intro">${t("Files produced by completed runs are collected here; inspect execution events and role outputs under Tasks & Runs.", "这里汇总各次团队运行形成的文件产物；过程、角色输出和审阅记录见对应任务运行。")}</p><div class="material-list" data-release-list><p class="empty-note">${t("Loading collaboration outputs...", "正在读取协作产物...")}</p></div><dialog class="task-review-dialog release-viewer output-viewer-dialog" data-release-viewer><div class="output-viewer-shell"><header class="output-viewer-header"><div><span class="section-kicker">${t("Collaboration outputs", "协作产物")}</span><h3 data-release-title></h3><p class="output-viewer-subtitle" data-release-meta></p></div><button class="text-button" type="button" data-close-release>${t("Close", "关闭")}</button></header><div class="output-viewer-body"><aside class="output-file-sidebar" aria-label="${t("Output files", "产物文件列表")}"><div class="output-file-list" data-output-file-list></div><details class="output-system-files" data-output-system-group hidden><summary data-output-system-summary>${t("System & config files", "系统 / 配置文件")}</summary><div class="output-file-list" data-output-system-list></div></details></aside><section class="output-preview-pane"><div class="output-preview-toolbar"><div class="output-preview-file-info"><strong data-release-path></strong><span data-release-file-size></span></div><div class="output-preview-actions"><div class="output-mode-toggle" data-markdown-toggle hidden><button type="button" class="text-button" data-preview-mode="rendered" aria-pressed="true">${t("Preview", "预览")}</button><button type="button" class="text-button" data-preview-mode="raw" aria-pressed="false">${t("Source", "源码")}</button></div><button class="secondary-button" type="button" data-copy-release hidden>${t("Copy", "复制")}</button><button class="primary-button" type="button" data-download-release>${t("Download file", "下载文件")}</button></div></div><div class="output-preview-stage" data-release-stage><pre class="task-run-output" data-release-content></pre></div></section></div></div></dialog>`;
    collaborationGrid.append(section);
    const list = section.querySelector("[data-release-list]");
    pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/collaboration-outputs`).then(async (response) => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load collaboration outputs.");
      return payload;
    }).then((payload) => {
      if (!isCurrentRequest(pageRequest) || !section.isConnected) return;
      const outputs = Array.isArray(payload.outputs) ? payload.outputs : [];
      const availableCount = outputs.filter((item) => item.availability === "available").length;
      section.querySelector("[data-release-count]").textContent = String(availableCount);
      const tabCount = root.querySelector("[data-tab-output-count]");
      if (tabCount) tabCount.textContent = String(availableCount);
      const outputsByRun = new Map(outputs.map((item) => [`${item.taskId}:${item.runId}`, item]));
      list.innerHTML = outputs.length ? outputs.slice().reverse().map((item) => {
        const ownerTask = taskById.get(item.taskId);
        const taskSnippet = ownerTask?.input ? String(ownerTask.input).trim().slice(0, 72) + (ownerTask.input.trim().length > 72 ? "…" : "") : "";
        const title = ownerTask
          ? `${t("Task", "任务")} #${ownerTask.taskNumber}${ownerTask.teamName ? ` · ${ownerTask.teamName}` : ""}`
          : `${t("Task", "任务")} ${item.taskId}`;
        const shortCommit = item.commit ? String(item.commit).slice(0, 8) : "";
        const createdText = item.createdAt ? new Date(item.createdAt).toLocaleString(state.locale) : "";
        const statusText = item.availability === "available"
          ? t("Available", "可查看")
          : item.availability === "unavailable"
            ? t("Unavailable", "暂不可用")
            : t("Processing", "处理中");
        return `<div class="material-row release-row"><div class="release-row-main"><strong>${esc(title)}</strong>${taskSnippet ? `<p class="release-task-snippet">${esc(taskSnippet)}</p>` : ""}<div class="release-row-meta"><span>${t("Attempt", "尝试")} ${esc(item.attemptNumber)} · Run ${esc(item.runId)}${createdText ? ` · ${esc(createdText)}` : ""}</span>${shortCommit ? `<button type="button" class="commit-copy-chip" data-copy-commit="${esc(item.commit)}" title="${esc(item.commit)}">${esc(shortCommit)} · ${t("Copy commit", "复制提交号")}</button>` : ""}</div></div>${item.availability === "available" ? `<button class="secondary-button" type="button" data-open-output="${esc(item.taskId)}" data-run-id="${esc(item.runId)}">${t("View outputs", "查看产物")}</button>` : `<span class="status-chip ${item.availability === "unavailable" ? "failed" : ""}">${esc(statusText)}</span>`}</div>`;
      }).join("") : `<p class="empty-note">${t("No collaboration outputs yet.", "还没有协作产物。")}</p>`;
      list.querySelectorAll("[data-copy-commit]").forEach((button) => button.addEventListener("click", async () => {
        try {
          await navigator.clipboard?.writeText(button.dataset.copyCommit || "");
          showToast(t("Commit hash copied.", "已复制提交哈希。"));
        } catch {
          showToast(button.dataset.copyCommit || "");
        }
      }));
      for (const item of outputs.filter((output) => output.availability === "available")) {
        const taskRow = root.querySelector(`[data-task-record="${CSS.escape(item.taskId)}"]`);
        const currentRunId = taskRow?.querySelector(".task-run-detail")?.dataset.runId;
        if (currentRunId !== item.runId) continue;
        const taskMeta = taskRow.querySelector(".task-record-meta");
        if (taskMeta && !taskMeta.querySelector("[data-task-output-link]")) {
          taskMeta.insertAdjacentHTML("beforeend", `<a class="task-published-release" data-task-output-link href="#project-releases-panel">${t("Outputs ready", "已有协作产物")}</a>`);
        }
        const summary = taskRow.querySelector(".task-output-summary");
        if (summary && !taskRow.querySelector("[data-task-output-summary-status]")) {
          summary.insertAdjacentHTML("afterend", `<p class="task-release-summary-status" data-task-output-summary-status role="status"><span>${en ? "Collaboration outputs are ready for this run" : "该 Run 已形成协作产物"}</span><a href="#project-releases-panel">${en ? "View outputs" : "查看协作产物"}</a><span>${en ? "Role summary above; full execution history is in the run record." : "下方为 Role 输出摘要；运行过程和协作记录可在 Run 历史中查看。"}</span></p>`);
        }
      }
      root.querySelectorAll('a[href="#project-releases-panel"]').forEach((link) => link.addEventListener("click", (event) => {
        const target = section;
        const scrollContainer = root.closest(".page-content") || document.scrollingElement;
        if (!target || !scrollContainer) return;
        event.preventDefault();
        activateTab("outputs", { updateHash: false, scrollToPanel: false });
        history.replaceState(null, "", "#project-releases-panel");
        const targetTop = target.getBoundingClientRect().top;
        const containerTop = scrollContainer === document.scrollingElement ? 0 : scrollContainer.getBoundingClientRect().top;
        scrollContainer.scrollTo({ top: scrollContainer.scrollTop + targetTop - containerTop, behavior: "smooth" });
      }));
      list.querySelectorAll("[data-open-output]").forEach((button) => button.addEventListener("click", async () => {
        const dialog = section.querySelector("[data-release-viewer]");
        const fileListBox = dialog.querySelector("[data-output-file-list]");
        const systemGroup = dialog.querySelector("[data-output-system-group]");
        const systemSummary = dialog.querySelector("[data-output-system-summary]");
        const systemListBox = dialog.querySelector("[data-output-system-list]");
        const stage = dialog.querySelector("[data-release-stage]");
        const pathLabel = dialog.querySelector("[data-release-path]");
        const sizeLabel = dialog.querySelector("[data-release-file-size]");
        const markdownToggle = dialog.querySelector("[data-markdown-toggle]");
        const copyButton = dialog.querySelector("[data-copy-release]");
        const downloadButton = dialog.querySelector("[data-download-release]");
        const taskId = button.dataset.openOutput;
        const runId = button.dataset.runId;
        const item = outputsByRun.get(`${taskId}:${runId}`);
        if (!item) return;
        try {
          const runOutputUrl = `/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/runs/${encodeURIComponent(runId)}/outputs`;
          const response = await pageFetch(runOutputUrl);
          const result = await response.json();
          if (!isCurrentRequest(pageRequest)) return;
          if (!response.ok) throw new Error(result.error || "Unable to read collaboration output.");
          const allFiles = Array.isArray(result.files) ? result.files : [];
          const defaultFile = pickDefaultOutputFile(allFiles);
          if (!defaultFile?.path) throw new Error(t("This collaboration output has no readable file.", "此次协作产物没有可读取的文件。"));
          const { businessFiles, systemFiles } = partitionCollaborationOutputFiles(allFiles);
          const ownerTask = taskById.get(taskId);
          dialog.querySelector("[data-release-title]").textContent = ownerTask
            ? `${t("Task", "任务")} #${ownerTask.taskNumber} · Run ${item.runId}`
            : `Run ${item.runId}`;
          dialog.querySelector("[data-release-meta]").textContent = [
            `${allFiles.length} ${t("files", "个文件")}`,
            item.commit ? `Commit ${String(item.commit).slice(0, 8)}` : ""
          ].filter(Boolean).join(" · ");

          const renderFileButtons = (files) => files.map((file) => `<button type="button" class="output-file-item" data-output-file-path="${esc(file.path)}"><span class="output-file-name">${esc(file.path)}</span><small>${esc(formatBytesCompact(file.size))}</small></button>`).join("");
          fileListBox.innerHTML = businessFiles.length
            ? renderFileButtons(businessFiles)
            : `<p class="empty-note output-empty-note">${t("Only system files in this run.", "此次运行仅包含系统配置文件。")}</p>`;
          if (systemFiles.length) {
            systemGroup.hidden = false;
            systemGroup.open = businessFiles.length === 0;
            systemSummary.textContent = en ? `System & config files (${systemFiles.length})` : `系统 / 配置文件 (${systemFiles.length})`;
            systemListBox.innerHTML = renderFileButtons(systemFiles);
          } else {
            systemGroup.hidden = true;
            systemListBox.innerHTML = "";
          }

          let activeTextContent = "";
          let activePreviewMode = "rendered";
          let loadToken = 0;

          const selectFile = async (file) => {
            const token = ++loadToken;
            const filePath = file.path;
            const fileUrl = `${runOutputUrl}/files/${filePath.split("/").map(encodeURIComponent).join("/")}`;
            const kind = detectOutputPreviewKind(filePath, file.mediaType);
            dialog.querySelectorAll("[data-output-file-path]").forEach((btn) => {
              btn.setAttribute("aria-current", btn.dataset.outputFilePath === filePath ? "true" : "false");
            });
            pathLabel.textContent = filePath;
            sizeLabel.textContent = formatBytesCompact(file.size);
            markdownToggle.hidden = kind !== "markdown";
            copyButton.hidden = true;
            activeTextContent = "";
            activePreviewMode = "rendered";
            markdownToggle.querySelectorAll("[data-preview-mode]").forEach((btn) => {
              btn.setAttribute("aria-pressed", String(btn.dataset.previewMode === "rendered"));
            });
            downloadButton.onclick = () => {
              const anchor = document.createElement("a");
              anchor.href = `${fileUrl}?download=1`;
              anchor.download = filePath.split("/").at(-1) || "collaboration-output";
              anchor.click();
            };

            if (kind === "image") {
              const isSvg = /\.svg$/i.test(filePath) || String(file.mediaType || "").toLowerCase().split(";", 1)[0].trim() === "image/svg+xml";
              const openImageLink = isSvg ? "" : `<a class="text-button" href="${esc(fileUrl)}" target="_blank" rel="noopener">${t("Open image in new tab", "在新标签页查看大图")}</a>`;
              stage.innerHTML = `<div class="output-image-preview"><img src="${esc(fileUrl)}" alt="${esc(filePath)}">${openImageLink}</div>`;
              return;
            }
            if (kind === "binary") {
              stage.innerHTML = `<div class="output-binary-placeholder"><strong>${esc(filePath)}</strong><p>${t("Binary files cannot be previewed inline. Download the file to inspect it locally.", "二进制文件暂不支持在线预览，请下载后在本地查看。")}</p></div>`;
              return;
            }

            stage.innerHTML = `<p class="project-loading">${t("Loading file content...", "正在读取文件内容...")}</p>`;
            const fileResponse = await pageFetch(fileUrl);
            if (token !== loadToken || !isCurrentRequest(pageRequest)) return;
            if (fileResponse.status === 413) {
              stage.innerHTML = `<div class="output-binary-placeholder"><strong>${esc(filePath)}</strong><p>${t("This file exceeds the 2 MB inline preview limit. Use Download file to inspect it.", "该文件超过 2 MB 在线预览上限，请点击“下载文件”查看完整内容。")}</p></div>`;
              return;
            }
            if (!fileResponse.ok) {
              const errPayload = await fileResponse.json().catch(() => ({}));
              throw new Error(errPayload.error || t("Unable to read collaboration output file.", "读取产物文件失败。"));
            }
            activeTextContent = await fileResponse.text();
            if (token !== loadToken || !isCurrentRequest(pageRequest)) return;
            copyButton.hidden = false;
            const renderTextStage = () => {
              if (kind === "markdown" && activePreviewMode === "rendered") {
                stage.innerHTML = `<article class="output-markdown-preview">${renderStudioMarkdown(activeTextContent)}</article>`;
              } else {
                stage.innerHTML = `<pre class="task-run-output" data-release-content></pre>`;
                stage.querySelector("[data-release-content]").textContent = activeTextContent;
              }
            };
            markdownToggle.querySelectorAll("[data-preview-mode]").forEach((btn) => {
              btn.onclick = () => {
                activePreviewMode = btn.dataset.previewMode;
                markdownToggle.querySelectorAll("[data-preview-mode]").forEach((other) => {
                  other.setAttribute("aria-pressed", String(other.dataset.previewMode === activePreviewMode));
                });
                renderTextStage();
              };
            });
            copyButton.onclick = async () => {
              try {
                await navigator.clipboard?.writeText(activeTextContent);
                showToast(t("File content copied.", "已复制文件内容。"));
              } catch {
                showToast(t("Copy failed.", "复制失败。"));
              }
            };
            renderTextStage();
          };

          const filesByPath = new Map(allFiles.map((file) => [file.path, file]));
          dialog.querySelectorAll("[data-output-file-path]").forEach((fileBtn) => {
            fileBtn.addEventListener("click", () => {
              const targetFile = filesByPath.get(fileBtn.dataset.outputFilePath);
              if (targetFile) void selectFile(targetFile).catch((error) => { if (!isAbort(error)) showToast(error.message); });
            });
          });
          dialog.showModal();
          await selectFile(defaultFile);
        } catch (error) { if (!isAbort(error)) showToast(error.message || t("Unable to read collaboration output.", "无法读取协作产物。")); }
      }));
      section.querySelector("[data-close-release]")?.addEventListener("click", () => section.querySelector("[data-release-viewer]").close());
    }).catch((error) => { if (isCurrentRequest(pageRequest) && !isAbort(error)) list.innerHTML = `<p class="run-error">${esc(error.message)}</p>`; });
  }
  if (collaborationGrid && teams.length) {
    collaborationGrid.querySelectorAll("[data-team-adjust]").forEach((button) => button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/team-adjustments`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ teamVersionId: button.dataset.teamAdjust })
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || t("Unable to open team editor.", "无法打开团队编辑"));
        navigate(`/studio/teams/${encodeURIComponent(payload.teamVersion.teamVersionId || payload.sourceTeamVersionId)}/design?collaborationProjectId=${encodeURIComponent(projectId)}&adjust=1&edit=1`);
      } catch (error) {
        if (isAbort(error)) return;
        showToast(error.message || t("Unable to open team editor.", "无法打开团队编辑"));
        button.disabled = false;
      }
    }));
  }
  for (const task of tasks) {
    const row = root.querySelector(`.task-record-row:has([data-task-id="${CSS.escape(String(task.taskId))}"])`);
    const main = row?.querySelector(".task-record-main");
    const attempts = task.runAttempts || [];
    if (main && attempts.length > 1) {
      main.insertAdjacentHTML("beforeend", `<ol class="task-attempt-timeline" aria-label="${t("Task attempts", "任务尝试记录")}">${attempts.map((attempt) => `<li class="${attempt.isCurrent ? "current" : "historical"}"><button class="task-attempt-select" type="button" data-attempt-run-id="${esc(attempt.runId)}" aria-pressed="${attempt.isCurrent ? "true" : "false"}"><span>${t("Attempt", "尝试")} ${attempt.attemptNumber}</span><span>${esc(projectRunStatusLabel(attempt.status))}</span><span>${attempt.isCurrent ? t("Current", "当前尝试") : t("Historical", "历史尝试")}</span><span>${attempt.mode === "sandbox" ? t("Isolated run", "隔离运行") : attempt.mode === "dry-run" ? t("Flow preview", "流程预览") : t("Unknown mode", "运行方式未知")}</span></button></li>`).join("")}</ol>`);
    }
    const detail = task.currentRunId && root.querySelector(`[data-run-id="${CSS.escape(String(task.currentRunId))}"]`);
    if (!detail) continue;
    detail.dataset.projectId = projectId;
    detail.dataset.taskId = task.taskId;
    detail.dataset.selectedRunId = task.currentRunId;
    if (task.runEvidenceMissing) {
      renderMissingRunDetail(detail);
      continue;
    }
    const actionPanel = row?.querySelector(".task-record-actions");
    const attemptButtons = [...(row?.querySelectorAll("[data-attempt-run-id]") || [])];
    let attemptRequestId = 0;
    const selectAttempt = async (attempt) => {
      const requestId = ++attemptRequestId;
      detail.dataset.selectedRunId = attempt.runId;
      if (actionPanel) actionPanel.hidden = !attempt.isCurrent;
      for (const button of attemptButtons) {
        const selected = button.dataset.attemptRunId === attempt.runId;
        button.setAttribute("aria-pressed", String(selected));
        button.closest("li")?.classList.toggle("selected", selected);
      }
      if (attempt.evidenceAvailable === false) {
        renderMissingRunDetail(detail);
        return;
      }
      detail.dataset.fullResult = "";
      detail.innerHTML = `<p class="task-run-loading" role="status">${t("Loading attempt...", "正在读取这次尝试...")}</p>`;
      try {
        const base = `/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(task.taskId)}/runs/${encodeURIComponent(attempt.runId)}`;
        const [runResponse, eventsResponse] = await Promise.all([pageFetch(base), pageFetch(`${base}/events`)]);
        const [run, events] = await Promise.all([runResponse.json(), eventsResponse.json()]);
        if (!runResponse.ok) throw new Error(run.error || t("Unable to load run record.", "运行记录读取失败"));
        if (!eventsResponse.ok) throw new Error(events.error || t("Unable to load run events.", "运行事件读取失败"));
        if (requestId !== attemptRequestId || !isCurrentRequest(pageRequest)) return;
        renderTaskRunDetail(detail, {
          ...run,
          outputSummary: attempt.outputSummary || "",
          task: { outputSummary: attempt.outputSummary || "" }
        }, events);
      } catch (error) {
        if (requestId === attemptRequestId && isCurrentRequest(pageRequest)) {
          detail.innerHTML = `<p class="task-run-error" role="status">${esc(error.message || t("Unable to load run record.", "运行记录读取失败"))}</p>`;
        }
      }
    };
    for (const button of attemptButtons) {
      button.addEventListener("click", () => {
        const attempt = attempts.find((item) => item.runId === button.dataset.attemptRunId);
        if (attempt) void selectAttempt(attempt);
      });
    }
    if (actionPanel) actionPanel.hidden = false;
    const stop = createRunPoller({
      projectId,
      taskId: task.taskId,
      runId: task.currentRunId,
      request: pageFetch,
      isCurrent: () => isCurrentRequest(pageRequest),
      onUpdate: ({ run, events }) => {
        if (detail.dataset.selectedRunId !== task.currentRunId) return;
        renderTaskRunDetail(detail, run, events);
        const status = run.state?.status || run.status;
        if (isTerminalRunStatus(status) && !terminalRefreshes.has(task.currentRunId)) {
          terminalRefreshes.add(task.currentRunId);
          void renderProjectRun(projectId, pageRequest);
        }
      },
      onError: (error) => renderTaskRunError(detail, error)
    });
    pageRequest?.runPollers?.add(stop);
  }
  const collaborationTaskForm = $("#collaboration-task-form");
  const collaborationTaskDialog = $("#collaboration-task-dialog");
  bindDirtyForm(collaborationTaskForm, () => setDirty("collaboration-task-form"));
  root.querySelectorAll("[data-open-task-dialog]").forEach((button) => button.addEventListener("click", () => collaborationTaskDialog?.showModal()));
  collaborationTaskDialog?.querySelectorAll("[data-close-task-dialog]").forEach((button) => button.addEventListener("click", () => collaborationTaskDialog.close()));
  const uploadMaterials = async (event) => {
    const input = event.currentTarget;
    const files = [...(input.files || [])];
    input.value = "";
    if (!files.length) return;
    setDirty("project-materials");
    const status = $("#project-material-status");
    status.textContent = en ? `Reading ${files.length} file(s)...` : `正在读取 ${files.length} 个文件...`;
    try {
      const payload = { files: await Promise.all(files.map(async (file) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        const chunkSize = 0x8000;
        for (let offset = 0; offset < bytes.length; offset += chunkSize) binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
        return { filename: file.webkitRelativePath || file.name, content: btoa(binary), contentType: file.type || "application/octet-stream", encoding: "base64" };
      })) };
      if (!isCurrentRequest(pageRequest)) return;
      const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/materials`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || t("Material upload failed.", "资料上传失败"));
      clearDirty("project-materials");
      await renderProjectRun(projectId, pageRequest);
    } catch (error) { if (isAbort(error)) return; status.textContent = error.message || t("Material upload failed.", "资料上传失败"); }
  };
  $("#project-material-file-input")?.addEventListener("change", uploadMaterials);
  $("#project-material-folder-input")?.addEventListener("change", uploadMaterials);
  $("#project-material-file-input")?.removeAttribute("accept");
  $("#project-material-folder-input")?.removeAttribute("accept");
  collaborationTaskForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = $("#collaboration-task-status");
    const submit = form.querySelector("button[type=submit]");
    const payload = Object.fromEntries(new FormData(form).entries());
    payload.idempotencyKey = createUuid();
    submit.disabled = true;
    status.textContent = t("Adding task...", "正在添加任务...");
    try {
      const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}/tasks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!isCurrentRequest(pageRequest)) return;
      if (!response.ok) { status.textContent = taskActionErrorMessage(result.error); return; }
      clearDirty("collaboration-task-form");
      collaborationTaskDialog.close();
      form.reset();
      await renderProjectRun(projectId, pageRequest);
    } catch (error) {
      if (isAbort(error)) return;
      if (isCurrentRequest(pageRequest)) status.textContent = error.message || t("Task creation failed.", "任务创建失败");
    } finally {
      if (submit.isConnected) submit.disabled = false;
    }
  });
  root.querySelectorAll("[data-task-schedule]").forEach((button) => button.addEventListener("click", () => {
    const taskId = button.dataset.taskSchedule;
    const task = tasks.find((item) => item.taskId === taskId);
    void openTaskSchedule(projectId, taskId, task);
  }));
  root.querySelectorAll("[data-task-attempts]").forEach((button) => button.addEventListener("click", () => {
    const taskId = button.dataset.taskAttempts;
    const task = tasks.find((item) => item.taskId === taskId);
    void openTaskAttempts(projectId, taskId, task);
  }));
  root.querySelectorAll("[data-task-action]").forEach((button) => button.addEventListener("click", async () => {
    const action = button.dataset.taskAction;
    const taskId = button.dataset.taskId;
    const task = tasks.find((item) => item.taskId === taskId);
    if (action === "review") { await openTaskReview(projectId, taskId, task); return; }
    if (action === "delete") {
      const confirmed = await confirmAction({
        title: t("Delete task record?", "删除任务记录？"),
        message: t("The task will be hidden from the list while its run snapshots remain preserved.", "删除后任务将从清单隐藏，运行快照仍会保留。"),
        confirmLabel: t("Delete", "删除"),
        cancelLabel: t("Cancel", "取消")
      });
      if (!confirmed) return;
    }
    button.disabled = true;
    const requestedMode = root.querySelector(`[data-task-mode="${CSS.escape(taskId)}"]`)?.value || "dry-run";
    const rowStatus = button.closest(".task-record-row")?.querySelector(".task-action-status");
    try {
      if (["start", "retry"].includes(action)) {
        const ready = await confirmTeamRuntimeReadiness(task?.teamVersionId, undefined, pageRequest);
        if (!ready) {
          if (rowStatus && isCurrentRequest(pageRequest)) rowStatus.textContent = en ? "Run cancelled; review the team role model bindings before retrying." : "已取消运行；请检查团队角色模型配置后重试。";
          return;
        }
      }
      const endpoint = action === "delete"
        ? `/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`
        : action === "retry"
          ? `/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/retry`
          : `/api/v2/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/${action}`;
      const response = await pageFetch(endpoint, {
        method: action === "delete" ? "DELETE" : "POST",
        headers: { "content-type": "application/json" },
        body: action === "delete" ? undefined : ["start", "retry"].includes(action)
          ? JSON.stringify({ mode: requestedMode, idempotencyKey: createUuid() })
          : "{}"
      });
      const result = await response.json();
      if (!isCurrentRequest(pageRequest)) return;
      if (!response.ok) {
        if (response.status === 409 && String(result.error || "").includes("PROJECT_TASK_CONCURRENCY_LIMIT")) {
          await renderProjectRun(projectId, pageRequest);
          showToast(en ? "Project task state was refreshed. The execution slot is occupied." : "项目状态已刷新，当前执行槽位已被占用。");
          return;
        }
        if (rowStatus) rowStatus.textContent = taskActionErrorMessage(result.error);
        return;
      }
      await renderProjectRun(projectId, pageRequest);
    } catch (error) {
      if (isAbort(error)) return;
      if (isCurrentRequest(pageRequest)) {
        if (rowStatus) rowStatus.textContent = taskActionErrorMessage(error.message);
        else showToast(error.message || t("Task action failed.", "任务操作失败"));
      }
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }));
}

async function renderProjectRun(projectId, pageRequest = state.activeRequest) {
  if (pageRequest && !isCurrentRequest(pageRequest)) return;
  const workspaceRoot = $("#project-workspace-view");
  const diagnosticMatch = location.pathname.match(/^\/projects\/([a-z0-9-]+)\/runs\/([A-Za-z0-9._-]+)$/);
  const focusedDiagnosticRunId = diagnosticMatch?.[1] === projectId
    ? [...workspaceRoot.querySelectorAll("[data-run-id]")].find((item) => item.dataset.runId === diagnosticMatch[2] && item === document.activeElement)?.dataset.runId
    : undefined;
  const root = $("#project-workspace-view"); root.innerHTML = '<div class="project-loading">正在读取运行工作区...</div>';
  try {
    const response = await pageFetch(`/api/v2/projects/${encodeURIComponent(projectId)}`); const project = await response.json(); if (!response.ok) throw new Error(project.error || "项目不存在");
    if (project.projectType === "collaboration") {
      await renderCollaborationProject(projectId, project, pageRequest);
      if (focusedDiagnosticRunId && isCurrentRequest(pageRequest)) {
        const detail = [...root.querySelectorAll("[data-run-id]")].find((item) => item.dataset.runId === focusedDiagnosticRunId);
        detail?.setAttribute("tabindex", "-1");
        detail?.focus({ preventScroll: true });
      }
      return;
    }
    navigate(`/studio/teams/${encodeURIComponent(projectId)}/design`);
  } catch (error) { if (isAbort(error)) return; root.innerHTML = `<div class="run-error">${esc(error.message || "运行工作区读取失败")}</div>`; }
}

function syncRoute() {
  disposeStudioGraphs();
  hideStudioHistoryNavigation();
  const pageRequest = beginPageRequest();
  const currentPath = location.pathname.replace(/\/$/, "") || "/";
  const path = currentPath;
  const landing = path === "/";
  $("#landing-view")?.classList.toggle("hidden", !landing);
  if (landing) {
    $("#app-shell").classList.add("hidden");
    if (!$("#landing-case-grid")?.children?.length) renderCases();
    return;
  }
  state.studioRoute = path === "/studio" || path.startsWith("/studio/");
  $("#app-shell").classList.remove("hidden");
  const detailMatch = path.match(/^\/cases\/([a-z0-9-]+)$/);
  if (detailMatch) {
    const item = state.cases.find((entry) => entry.id === detailMatch[1]);
    if (item) { $$(".main-area > .page-content").forEach((page) => page.classList.add("hidden")); $("#case-detail-view").classList.remove("hidden"); state.selected = item.id; renderDetail(item); return; }
    history.replaceState({}, "", "/teams"); router.syncCurrentPath(); syncRoute(); return;
  }
  if (path === "/studio/new") {
    setView("new-project");
    renderPageFrame($("#new-project-view"), "E", renderNewProject(pageRequest));
    return;
  }
  if (path === "/studio/roles") {
    setView("studio");
    renderPageFrame($("#studio-view"), "A", renderSharedResourcePage($("#studio-view"), "roles", state.locale, navigate));
    return;
  }
  if (path === "/projects/new") {
    setView("new-project");
    renderPageFrame($("#new-project-view"), "E", renderProjectCreate(pageRequest));
    return;
  }
  const runDiagnosticMatch = path.match(/^\/projects\/([a-z0-9-]+)\/runs\/([A-Za-z0-9._-]+)$/);
  if (runDiagnosticMatch) {
    setView("project-workspace");
    renderPageFrame($("#project-workspace-view"), "B", renderProjectRun(runDiagnosticMatch[1], pageRequest)).then(() => {
      if (!isCurrentRequest(pageRequest)) return;
      const detail = [...document.querySelectorAll("[data-run-id]")].find((item) => item.dataset.runId === runDiagnosticMatch[2]);
      detail?.setAttribute("tabindex", "-1");
      detail?.focus({ preventScroll: true });
      detail?.scrollIntoView({ block: "center" });
    });
    return;
  }
  const studioDesignMatch = path.match(/^\/studio\/teams\/([a-z0-9-]+)\/design$/);
  if (studioDesignMatch) {
    setView("studio");
    renderPageFrame($("#studio-view"), "B", renderProjectStudio(studioDesignMatch[1], pageRequest));
    return;
  }
  const studioInfoMatch = path.match(/^\/studio\/teams\/([a-z0-9-]+)\/info$/);
  if (studioInfoMatch) {
    setView("studio");
    renderPageFrame($("#studio-view"), "D", renderStudioTeamInfo(studioInfoMatch[1], pageRequest));
    return;
  }
  const studioReleaseMatch = path.match(/^\/studio\/teams\/([a-z0-9-]+)\/train$/);
  if (studioReleaseMatch) {
    setView("studio");
    renderPageFrame($("#studio-view"), "D", renderStudioReleaseGate(studioReleaseMatch[1], pageRequest));
    return;
  }
  const studioEvidenceMatch = path.match(/^\/studio\/teams\/([a-z0-9-]+)\/run\/([a-z0-9-]+)\/evidence$/);
  if (studioEvidenceMatch) {
    setView("studio");
    renderPageFrame($("#studio-view"), "C", renderStudioEvidencePage(studioEvidenceMatch[1], studioEvidenceMatch[2], pageRequest));
    return;
  }
  const studioRunDetailMatch = path.match(/^\/studio\/teams\/([a-z0-9-]+)\/run\/([a-z0-9-]+)$/);
  if (studioRunDetailMatch) {
    setView("studio");
    renderPageFrame($("#studio-view"), "C", renderStudioRunDetail(studioRunDetailMatch[1], studioRunDetailMatch[2], pageRequest));
    return;
  }
  const studioRunMatch = path.match(/^\/studio\/teams\/([a-z0-9-]+)\/run$/);
  if (studioRunMatch) {
    setView("studio");
    renderPageFrame($("#studio-view"), "C", renderStudioRunPage(studioRunMatch[1], pageRequest));
    return;
  }
  const projectTeamsMatch = path.match(/^\/projects\/([a-z0-9-]+)\/teams$/);
  if (projectTeamsMatch) {
    setView("project-workspace");
    renderPageFrame($("#project-workspace-view"), "B", renderProjectTeams(projectTeamsMatch[1], pageRequest));
    return;
  }
  const projectRunMatch = path.match(/^\/projects\/([a-z0-9-]+)$/);
  if (projectRunMatch) {
    setView("project-workspace");
    renderPageFrame($("#project-workspace-view"), "B", renderProjectRun(projectRunMatch[1], pageRequest));
    return;
  }
  if (path === "/teams" && new URLSearchParams(location.search).has("team")) {
    const id = new URLSearchParams(location.search).get("team");
    if (state.cases.some((entry) => entry.id === id)) state.selected = id;
  }
  if (path === "/projects") { state.view = "projects"; void renderCollaborationProjects(pageRequest); }
  else if (path === "/teams") { state.view = "workspace"; void renderProjectLibrary(pageRequest); }
  else if (path === "/studio") { state.view = "studio"; renderPageFrame($("#studio-view"), "A", renderStudioOverview(pageRequest)); }
  else if (path === "/platform/role-sources") { state.view = "platform"; renderPageFrame($("#platform-view"), "D", renderPlatformRoleSources($("#platform-view"), state.locale)); }
  else if (path === "/platform/harnesses") { state.view = "platform"; renderHarnessRepository(); }
  else if (path === "/platform/models") { history.replaceState({}, "", "/platform/harnesses"); state.view = "platform"; renderHarnessRepository(); }
  else if (path === "/platform") { state.view = "platform"; renderPageFrame($("#platform-view"), "D", renderPlatformConfig(pageRequest)); }
  else if (path === "/examples") state.view = "examples";
  else if (path === "/history") { state.view = "history"; const historyView = $("#history-view"); if (historyView) historyView.dataset.template = "A"; void renderHistory(pageRequest); }
  else if (path === "/examples") frameExistingPage($("#examples-view"), "A");
  setView(state.view);
  if (!["/projects", "/teams", "/studio", "/studio/roles", "/platform", "/platform/models", "/platform/harnesses", "/platform/role-sources", "/examples", "/history"].includes(path) && !detailMatch && !projectRunMatch && !projectTeamsMatch && !studioDesignMatch && !studioInfoMatch && !studioReleaseMatch && !studioRunMatch && !studioRunDetailMatch && !/^\/studio\/teams\/[a-z0-9-]+\/run\/[a-z0-9-]+\/evidence$/.test(path) && path !== "/studio/new" && path !== "/projects/new") { history.replaceState({}, "", "/projects"); router.syncCurrentPath(); syncRoute(); }
}
let drawerReleaseTrap;
let drawerReleaseScroll;
function openDrawer(trigger = document.activeElement) {
  const drawer = $("#run-drawer");
  if (!drawer) return;
  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  if (!drawerReleaseTrap) {
    drawer._trigger = trigger instanceof HTMLElement ? trigger : null;
    drawerReleaseScroll = lockBodyScroll("drawer-open");
    drawerReleaseTrap = trapFocus(drawer.querySelector(".drawer-panel"), { initial: "[data-close-drawer]", onEscape: closeDrawer });
  }
}
function closeDrawer() {
  const drawer = $("#run-drawer");
  if (!drawer) return;
  drawer.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  drawerReleaseTrap?.();
  drawerReleaseScroll?.();
  drawerReleaseTrap = null;
  drawerReleaseScroll = null;
  const trigger = drawer._trigger;
  drawer._trigger = null;
  if (trigger?.isConnected) trigger.focus({ preventScroll: true });
}
function renderRoleOutputs(outputMap, roleOrder, emptyLabel) {
  if (!outputMap || typeof outputMap !== "object") return `<p>${esc(emptyLabel)}</p>`;
  const orderedRoleIds = [...new Set([...(Array.isArray(roleOrder) ? roleOrder : []), ...Object.keys(outputMap)])];
  const groups = orderedRoleIds.filter((roleId) => Array.isArray(outputMap[roleId])).map((roleId) => {
    const outputs = outputMap[roleId].map((output, index) => {
      const parts = [];
      if (typeof output?.content === "string" && output.content) parts.push(`<pre>${esc(output.content)}</pre>`);
      if (output?.data && typeof output.data === "object") parts.push(`<pre>${esc(JSON.stringify(output.data, null, 2))}</pre>`);
      if (!parts.length) parts.push(`<p>${esc(emptyLabel)}</p>`);
      return `<div class="run-role-output-item">${outputMap[roleId].length > 1 ? `<strong>第 ${index + 1} 次输出</strong>` : ""}${parts.join("")}</div>`;
    }).join("");
    return `<section class="run-role-output"><h4>${esc(roleId)}</h4>${outputs}</section>`;
  }).join("");
  return groups || `<p>${esc(emptyLabel)}</p>`;
}

function openRun(result, item, prompt, id = createUuid()) {
  const audit = result.auditTrail || [];
  const outputMap = result.finalOutputsByRoleId || {};
  const dryRun = Object.values(outputMap).flat().some((output) => typeof output?.content === "string" && output.content.startsWith("[dry-run]"));
  const content = dryRun ? `<p>${esc(copy[state.locale].dryOutput)}</p>` : renderRoleOutputs(outputMap, result.finalOutputRoleOrder, copy[state.locale].noOutput);
  const title = dryRun ? copy[state.locale].runResult : copy[state.locale].finalDelivery;
  const timeline = audit.map((entry) => `<div class="timeline-item"><span class="timeline-marker"></span><div class="timeline-copy"><strong>${esc(text(item.roles.find((role) => role.id === entry.roleId)?.label) || copy[state.locale].fallbackEvent)} · ${esc(labelEvent(entry.selectedEvent))}</strong><span>${esc(copy[state.locale].roleStatus)}${entry.durationMs ? ` · ${Math.round(entry.durationMs)} ms` : ""}</span></div></div>`).join("");
  $("#run-content").innerHTML = `<section class="run-summary"><div class="run-summary-top"><h3>${esc(text(item.title))}</h3><span class="run-mode">${esc(copy[state.locale].simulation)}</span></div><div class="run-metrics"><div><strong>${audit.length}</strong><span>${esc(copy[state.locale].rolesCompleted)}</span></div><div><strong>${esc(result.summary?.totalTransitions ?? audit.length)}</strong><span>${esc(copy[state.locale].transitions)}</span></div><div><strong>${(result.durationMs / 1000).toFixed(1)}s</strong><span>${esc(copy[state.locale].elapsed)}</span></div></div><h3 class="output-heading">${esc(title)}</h3><div class="run-output">${content}</div></section><section class="timeline"><h3>${esc(copy[state.locale].timeline)}</h3><div class="timeline-list">${timeline}</div></section><p class="run-disclaimer">${esc(copy[state.locale].footerNote)}</p>`;
  openDrawer();
  if (id) state.history = [{ id, caseId: item.id, prompt, title: text(item.title), durationMs: result.durationMs, status: result.status, createdAt: new Date().toISOString(), result }, ...state.history.filter((entry) => entry.id !== id)].slice(0, 12);
}
async function runSelected() {
  const item = state.cases.find((entry) => entry.id === state.selected);
  const prompt = $("#task-input").value.trim();
  if (!prompt) { $("#task-input").focus(); showToast(copy[state.locale].inputRequired); return; }
  const button = $("#run-button"); button.disabled = true;
  const trigger = document.activeElement;
  $("#run-content").innerHTML = `<div class="run-loading"><span class="spinner"></span><span>${esc(copy[state.locale].running)}</span></div>`; openDrawer(trigger);
  try {
    const response = await pageFetch("/api/v2/demo-runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ caseId: item.id, prompt, locale: state.locale }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || copy[state.locale].networkError);
    if (result.status !== "done") throw new Error(`${copy[state.locale].runFailed}: ${result.status || "unknown"}`);
    openRun(result, item, prompt);
    clearDirty("task-input");
  } catch (error) { if (isAbort(error)) return; $("#run-content").innerHTML = `<div class="run-error">${esc(error.message || copy[state.locale].networkError)}</div>`; }
  finally { button.disabled = false; }
}
async function renderHistory() {
  const root = $("#history-list"); if (!root) return;
  root.innerHTML = '<div class="project-loading">正在读取项目运行记录...</div>';
  try {
    const response = await pageFetch("/api/v2/projects/runs/recent?limit=50"); const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "无法读取运行记录");
    state.recentRuns = payload.runs || [];
    if (!state.recentRuns.length) { root.innerHTML = `<div class="history-empty"><strong>${esc(copy[state.locale].noHistory)}</strong></div>`; return; }
    root.innerHTML = state.recentRuns.map((run) => {
      const restoreProjectId = run.owner?.projectId;
      const workspaceUrl = professionalWorkspaceUrl(restoreProjectId, run.runId);
      const workspaceIsInternal = workspaceUrl.startsWith("/");
      const mode = run.mode === "sandbox" ? (state.locale === "en" ? "Isolated run" : "隔离运行") : (state.locale === "en" ? "Preview" : "流程预览");
      const status = projectRunStatusLabel(run.status || "记录");
      return `<article class="history-row"><span class="history-icon">O</span><div class="history-main"><div class="history-title-line"><strong>${esc(run.teamName || "团队")} <span class="version-badge">v${run.teamVersionNumber || 1}</span></strong><span class="history-status">${esc(status)}</span></div><p><span class="history-tag">${esc(run.projectName || "项目")}</span><span class="history-tag">${esc((copy[state.locale].runRound || "任务 {round}").replace("{round}", String(run.taskNumber ?? run.roundNumber ?? "-")))}</span><span class="history-tag">${esc(mode)}</span></p><small>${run.updatedAt ? new Date(run.updatedAt).toLocaleString(state.locale) : ""}</small></div><div class="history-actions"><a class="text-button" href="/projects/${encodeURIComponent(restoreProjectId)}" data-route="/projects/${encodeURIComponent(restoreProjectId)}">${esc(copy[state.locale].historyRestore)}</a><a class="text-button" href="${esc(workspaceUrl)}"${workspaceIsInternal ? ' data-route="' + esc(workspaceUrl) + '"' : ' target="_blank" rel="noopener"'}>${esc(copy[state.locale].advancedWorkspace)}</a></div></article>`;
    }).join("");
  } catch (error) { if (isAbort(error)) return; root.innerHTML = `<div class="run-error">${esc(error.message || "无法读取运行记录")}</div>`; }
}
function showToast(message) { const toast = $("#toast"); toast.textContent = message; toast.classList.add("show"); setTimeout(() => toast.classList.remove("show"), 2300); }
function setProductMode(mode, persist = true) {
  const normalized = mode === "professional" ? "professional" : "normal";
  document.documentElement.dataset.productMode = normalized;
  const toggle = $("#product-mode-toggle");
  if (toggle) {
    const currentLabel = state.locale === "en" ? (normalized === "professional" ? "Pro" : "Normal") : (normalized === "professional" ? "专业" : "普通");
    const targetLabel = state.locale === "en" ? (normalized === "professional" ? "normal" : "professional") : (normalized === "professional" ? "普通" : "专业");
    const actionLabel = state.locale === "en" ? `Switch to ${targetLabel} mode` : `切换到${targetLabel}模式`;
    toggle.querySelector("[data-product-mode-label]").textContent = currentLabel;
    toggle.setAttribute("aria-pressed", String(normalized === "professional"));
    toggle.setAttribute("aria-label", `${actionLabel} · ${state.locale === "en" ? `Current: ${currentLabel}` : `当前：${currentLabel}`}`);
    toggle.setAttribute("title", actionLabel);
  }
  if (persist) try { localStorage.setItem("ogs.product-mode", normalized); } catch {}
}
function syncNavigationLabels() {
  $$('.primary-nav .nav-item').forEach((link) => {
    const label = link.querySelector("[data-i18n]")?.textContent?.trim();
    if (label) {
      link.title = label;
      link.setAttribute("aria-label", label);
    }
  });
  const shell = $("#app-shell");
  const historyToggle = $("#studio-history-nav-toggle");
  if (historyToggle) {
    const expanded = historyToggle.getAttribute("aria-expanded") === "true";
    const label = state.locale === "en"
      ? (expanded ? "Collapse debug history" : "Expand debug history")
      : (expanded ? "收起调试历史" : "展开调试历史");
    historyToggle.title = label;
    historyToggle.setAttribute("aria-label", label);
    historyToggle.querySelector("span:last-child").textContent = state.locale === "en" ? "Debug history" : "调试历史";
  }
  const collapsed = shell?.dataset.nav === "collapsed";
  const label = state.locale === "en"
    ? (collapsed ? "Expand sidebar" : "Collapse sidebar")
    : (collapsed ? "展开侧栏" : "收起侧栏");
  const collapse = $("#sidebar-collapse");
  if (collapse) {
    collapse.title = label;
    collapse.setAttribute("aria-label", label);
    collapse.setAttribute("aria-expanded", String(!collapsed));
    collapse.querySelector("span").textContent = collapsed ? "›" : "‹";
  }
  const mobileToggle = $("#mobile-nav-toggle");
  if (mobileToggle) {
    const open = shell?.dataset.mobileNav === "open";
    mobileToggle.setAttribute("aria-label", state.locale === "en" ? (open ? "Close navigation" : "Open navigation") : (open ? "关闭导航" : "打开导航"));
  }
}
function setNavCollapsed(collapsed, persist = true) {
  const shell = $("#app-shell");
  if (!shell) return;
  shell.dataset.nav = collapsed ? "collapsed" : "expanded";
  if (persist) {
    try {
      localStorage.setItem(navStorageKey, collapsed ? "collapsed" : "expanded");
      navPreferenceStored = true;
    } catch {
      navPreferenceStored = false;
    }
  }
  syncNavigationLabels();
}
function initializeNavigationState() {
  let saved;
  try { saved = localStorage.getItem(navStorageKey); } catch {}
  navPreferenceStored = saved === "collapsed" || saved === "expanded";
  setNavCollapsed(navPreferenceStored ? saved === "collapsed" : window.innerWidth < 1200, false);
  $("#app-shell")?.setAttribute("data-mobile-nav", "closed");
}
function hideStudioHistoryNavigation() {
  const button = $("#studio-history-nav-toggle");
  if (!button) return;
  button.hidden = true;
  button._studioHistorySplit = null;
  button.onclick = null;
  button.setAttribute("aria-expanded", "false");
}
function normalizeStudioRuntimeSplit(container) {
  if (!container?.isConnected) return;
  const raw = Number.parseFloat(getComputedStyle(container).getPropertyValue("--studio-runtime-split"));
  const next = Math.min(70, Math.max(30, Number.isFinite(raw) ? raw : 50));
  const value = `${next}%`;
  if (container.style.getPropertyValue("--studio-runtime-split") !== value) {
    container.style.setProperty("--studio-runtime-split", value);
  }
}
function observeStudioRuntimeLayout(container) {
  if (!container || typeof ResizeObserver !== "function") return;
  container._studioRuntimeResizeObserver?.disconnect();
  const observer = new ResizeObserver(() => normalizeStudioRuntimeSplit(container));
  observer.observe(container);
  container._studioRuntimeResizeObserver = observer;
  normalizeStudioRuntimeSplit(container);
}
function closeMobileNav() {
  const shell = $("#app-shell");
  if (shell?.dataset.mobileNav !== "open") return;
  shell.dataset.mobileNav = "closed";
  $("#mobile-nav-toggle")?.setAttribute("aria-expanded", "false");
  const scrim = $("#sidebar-scrim");
  if (scrim) scrim.hidden = true;
  mobileNavReleaseTrap?.();
  mobileNavReleaseTrap = undefined;
  mobileNavReleaseScroll?.();
  mobileNavReleaseScroll = undefined;
  syncNavigationLabels();
}
function openMobileNav() {
  if (window.innerWidth >= 768) return;
  const shell = $("#app-shell");
  const sidebar = $("#primary-sidebar");
  if (!shell || !sidebar || shell.dataset.mobileNav === "open") return;
  shell.dataset.mobileNav = "open";
  $("#mobile-nav-toggle")?.setAttribute("aria-expanded", "true");
  const scrim = $("#sidebar-scrim");
  if (scrim) scrim.hidden = false;
  mobileNavReleaseScroll = lockBodyScroll("nav-open");
  mobileNavReleaseTrap = trapFocus(sidebar, { initial: 'a[data-route]', onEscape: closeMobileNav });
  syncNavigationLabels();
}
function setTopbarMoreOpen(open) {
  const preferences = $(".topbar-preferences");
  const toggle = $("#topbar-more-toggle");
  if (!preferences || !toggle) return;
  preferences.classList.toggle("is-open", open);
  toggle.setAttribute("aria-expanded", String(open));
}
function closeTopbarMore() { setTopbarMoreOpen(false); }
function bindNavigationControls() {
  $("#sidebar-collapse")?.addEventListener("click", () => {
    setNavCollapsed($("#app-shell")?.dataset.nav !== "collapsed");
  });
  $("#mobile-nav-toggle")?.addEventListener("click", () => {
    if ($("#app-shell")?.dataset.mobileNav === "open") closeMobileNav();
    else openMobileNav();
  });
  $("#sidebar-scrim")?.addEventListener("click", closeMobileNav);
  $("#topbar-more-toggle")?.addEventListener("click", () => {
    const expanded = $("#topbar-more-toggle").getAttribute("aria-expanded") === "true";
    setTopbarMoreOpen(!expanded);
  });
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || !event.target.closest(".topbar-preferences")) closeTopbarMore();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeTopbarMore();
      const problemsDrawer = document.querySelector("#studio-problems-drawer:not([hidden])");
      if (problemsDrawer) problemsDrawer.hidden = true;
      const evidenceDrawer = document.querySelector("#studio-simulation-evidence-drawer:not([hidden])");
      if (evidenceDrawer) {
        evidenceDrawer.hidden = true;
        evidenceDrawer.classList.remove("is-open");
        document.querySelector('[aria-controls="studio-simulation-evidence-drawer"]')?.setAttribute("aria-expanded", "false");
      }
      const closeAssetBtn = document.querySelector("#studio-asset-drawer:not([aria-hidden='true']) #studio-asset-drawer-close");
      if (closeAssetBtn) closeAssetBtn.click();
      const closeDebugBtn = document.querySelector("#team-debug-dialog:not([aria-hidden='true']) [data-team-debug-close]");
      if (closeDebugBtn) closeDebugBtn.click();
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      const studioSave = document.querySelector("[data-studio-save-workspace]:not([disabled])");
      if (studioSave && studioSave.offsetParent !== null) {
        event.preventDefault();
        studioSave.click();
        return;
      }
      const activeForm = document.querySelector(".page-content:not(.hidden) form:not([inert])");
      const submitBtn = activeForm?.querySelector('button[type="submit"]:not([disabled])');
      if (submitBtn) {
        event.preventDefault();
        submitBtn.click();
      }
    }
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      const debugRunBtn = document.querySelector("#team-simulation-run:not([disabled])");
      if (debugRunBtn && debugRunBtn.offsetParent !== null) {
        event.preventDefault();
        debugRunBtn.click();
      }
    }
    if ((event.metaKey || event.ctrlKey) && event.key === "0") {
      const resetViewBtn = document.querySelector('[data-studio-graph-action="reset-view"]');
      if (resetViewBtn) {
        event.preventDefault();
        resetViewBtn.click();
      }
    }
  });
  window.electronAPI?.onMenuCommand?.((command) => {
    const actions = {
      "menu-save-draft": [
        '[data-studio-graph-action="save"]:not([disabled])',
        "[data-studio-save-workspace]:not([disabled])"
      ],
      "menu-run-debug": ["#team-simulation-run:not([disabled])"],
      "menu-reset-view": ['[data-studio-graph-action="reset-view"]']
    };
    for (const selector of actions[command] || []) {
      const action = document.querySelector(selector);
      if (action) {
        action.click();
        break;
      }
    }
  });
  window.addEventListener("resize", () => {
    if (!navPreferenceStored) setNavCollapsed(window.innerWidth < 1200, false);
    if (window.innerWidth >= 768) closeMobileNav();
    if (window.innerWidth > 767) closeTopbarMore();
    document.querySelectorAll(".studio-run-dual-core, .studio-design-workbench.is-runtime-dual-core").forEach(normalizeStudioRuntimeSplit);
  });
}
// Run actions are rendered with the response that created the run. Keeping the
// run ID in the result avoids deriving control state from human-readable text.
async function init() {
  beginPageRequest();
  await loadCopy();
  ensureViewElements();
  window.addEventListener("beforeunload", (event) => {
    if (!isDirty()) return;
    event.preventDefault();
    event.returnValue = "";
  });
  let savedTheme = "light";
  try { savedTheme = localStorage.getItem(themeStorageKey) === "dark" ? "dark" : "light"; } catch {}
  applySiteTheme(savedTheme, false);
  let savedMode = "normal";
  try { savedMode = localStorage.getItem("ogs.product-mode") === "professional" ? "professional" : "normal"; } catch {}
  setProductMode(savedMode, false);
  initializeNavigationState();
  bindNavigationControls();
  const response = await pageFetch("/api/v2/cases"); if (!response.ok) throw new Error("Unable to load team cases.");
  const payload = await response.json();
  state.cases = payload.cases || [];
  state.eventLabels = payload.eventLabels || {};
  state.selected = state.cases[0]?.id;
  router.install();
  $("#locale-toggle")?.addEventListener("click", () => { state.locale = state.locale === "zh-CN" ? "en" : "zh-CN"; try { localStorage.setItem("ogs-locale", state.locale); } catch {} applyLocale(); });
  $("#landing-locale")?.addEventListener("click", () => { state.locale = state.locale === "zh-CN" ? "en" : "zh-CN"; try { localStorage.setItem("ogs-locale", state.locale); } catch {} applyLocale(); });
  $$('[data-site-theme-choice]').forEach((button) => button.addEventListener("click", () => applySiteTheme(button.dataset.siteThemeChoice)));
  $("#site-theme-toggle")?.addEventListener("click", () => applySiteTheme(document.documentElement.dataset.visualizerTheme === "dark" ? "light" : "dark"));
  $("#product-mode-toggle")?.addEventListener("click", () => setProductMode(document.documentElement.dataset.productMode === "professional" ? "normal" : "professional"));
  $("#task-input")?.addEventListener("input", () => { updateCount(); setDirty("task-input"); }); $("#run-button")?.addEventListener("click", runSelected);
  $("#edit-task-button")?.addEventListener("click", () => { $("#task-input")?.focus(); $("#workspace-view")?.scrollTo({ top: 0, behavior: "smooth" }); });
  $("#clear-history")?.addEventListener("click", () => { state.history = []; try { localStorage.removeItem("ogs-run-history"); } catch {} renderHistory(); });
  $$('[data-close-drawer]').forEach((element) => element.addEventListener("click", closeDrawer));
  applyLocale();
  const team = new URLSearchParams(location.search).get("team"); if (team && state.cases.some((item) => item.id === team)) state.selected = team;
  if (!isProjectRoute() && $("#task-input")) selectCase(state.selected);
  updateCount();
}
export { openDrawer, closeDrawer, openTaskReview };

export function bootstrap() {
  return init().catch((error) => { document.body.innerHTML = `<main class="fatal-error">${esc(error.message)}</main>`; });
}
