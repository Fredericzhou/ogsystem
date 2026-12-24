type Translator = (key: string, vars?: Record<string, unknown>, fallback?: string) => string;
type RoleAvatarDataUri = (teamKey: string, roleId: string, attempt?: number, avatarSet?: string) => string;

export function asStudioChatList(value: unknown): any[] {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

export function studioChatCanApply(result: Record<string, any> | null | undefined): boolean {
  if (!result?.proposalId || result.validationStatus !== "passed") return false;
  const action = asStudioChatList(result.actions).find((item) => item && item.id === "apply-proposal");
  return Boolean(action?.enabled !== false);
}

export function studioChatModeLabel(mode: string | undefined, t: Translator): string {
  if (mode === "clarify") return t("studio.chat.mode.clarify", undefined, "needs input");
  if (mode === "review") return t("studio.chat.mode.review", undefined, "ready");
  if (mode === "draft" || mode === "patch") return t("studio.chat.mode.draft", undefined, "draft");
  return t("studio.chat.mode.idle", undefined, "idle");
}

export function studioChatRiskLabel(risk: string | undefined, t: Translator): string {
  if (risk === "high") return t("studio.chat.risk.high", undefined, "High risk");
  if (risk === "medium") return t("studio.chat.risk.medium", undefined, "Needs review");
  if (risk === "low") return t("studio.chat.risk.low", undefined, "Low risk");
  return "";
}

export function renderStudioChatPanelHtml(args: {
  state: Record<string, any>;
  t: Translator;
  escapeText: (value: unknown) => string;
  roleAvatarDataUri?: RoleAvatarDataUri;
  avatarSet?: string;
}): string {
  // Chat input stays draft-only until an explicit send/regenerate/apply action fires.
  const { state, t, escapeText, roleAvatarDataUri, avatarSet } = args;
  const result = state.studioChatResult;
  const disabled = state.actionBusy ? " disabled" : "";
  const chatBusy = state.actionBusy === "studio:team-coach";
  const messages = asStudioChatList(state.studioChatMessages);
  const teamKey = String(state.studioBridge?.authoring?.system?.systemId || "ogs");
  const selectedAvatarSet = avatarSet || String(state.studioBridge?.authoring?.system?.avatarSet || "");
  const questions = asStudioChatList(result?.questions);
  const assumptions = asStudioChatList(result?.assumptions);
  const warnings = [
    ...asStudioChatList(result?.warnings),
    ...asStudioChatList(result?.validationHints),
    ...(result?.safety?.blocked ? asStudioChatList(result?.safety?.reasons) : [])
  ];
  const diagnostics = asStudioChatList(result?.diagnostics);
  const selectedContext = state.studioBridgeSelectedRoleId
    ? t("studio.chat.contextRole", undefined, "selected role")
    : state.studioBridgeSelectedFlowKey
      ? t("studio.chat.contextFlow", undefined, "selected flow")
      : t("studio.chat.contextGraph", undefined, "whole team");
  const resultMode = result?.mode || "idle";
  const validationOk = result?.validationStatus === "passed";
  const hasResult = Boolean(result);
  const applyDisabled = !studioChatCanApply(result) || Boolean(state.actionBusy);
  const applyReason = result?.actions?.find((item: Record<string, any>) => item?.id === "apply-proposal")?.reason || "";
  const changeCount = Array.isArray(result?.userView?.changes) ? result.userView.changes.length : 0;
  const proposalLabel = result?.proposalId
    ? t("studio.chat.proposalStructure", undefined, "Proposal ready")
    : "";
  const messageHtml = messages.length
    ? messages.slice(-8).map((message) => {
        const isAssistant = message.role === "assistant";
        const messageRoleId = String(message.roleId || state.studioBridgeSelectedRoleId || (isAssistant ? "assistant" : "user"));
        const avatarSrc = roleAvatarDataUri?.(teamKey, messageRoleId, 0, selectedAvatarSet) || "";
        const avatar = avatarSrc
          ? '<img class="chat-avatar' + (isAssistant ? '' : ' is-user') + '" src="' + escapeText(avatarSrc) + '" alt="" aria-hidden="true">'
          : isAssistant
            ? '<div class="chat-avatar" style="background: var(--accent);" aria-hidden="true">✦</div>'
            : '<div class="chat-avatar is-user" aria-hidden="true">U</div>';
        return '<div class="chat-bubble-row event ' + (isAssistant ? "is-agent" : "is-user") + '">' +
          avatar +
          '<div class="chat-bubble-card">' +
            '<div class="chat-bubble-header event-top"><span>' + escapeText(isAssistant ? t("studio.chat.assistant", undefined, "assistant") : t("studio.chat.you", undefined, "you")) + '</span>' +
            '<span>' + escapeText(message.mode ? studioChatModeLabel(message.mode, t) : "") + '</span></div>' +
            '<strong>' + escapeText(message.text || "") + '</strong>' +
          '</div>' +
        '</div>';
      }).join("")
    : '<div class="hint">' + escapeText(t("studio.chat.emptyHistory", undefined, "Describe the system you want to generate or the selected graph item you want to adjust.")) + '</div>';
  const busyHtml = chatBusy
    ? '<div class="hint" role="status" aria-live="polite">' + escapeText(t("studio.chat.generating", undefined, "Generating Studio draft. You can close this panel while the request finishes.")) + '</div>'
    : "";
  const questionHtml = questions.length
    ? '<div class="event"><div class="event-top"><span>' + escapeText(t("studio.chat.questions", undefined, "questions")) + '</span><span>' + escapeText(String(questions.length)) + '</span></div><strong>' +
      escapeText(questions.join(" · ")) + '</strong></div>'
    : "";
  const assumptionHtml = assumptions.length
    ? '<div class="hint">' + escapeText(t("studio.chat.assumptions", undefined, "Assumptions")) + ": " + escapeText(assumptions.join(" · ")) + '</div>'
    : "";
  const warningHtml = warnings.length
    ? '<div class="hint">' + escapeText(t("studio.chat.warnings", undefined, "Warnings")) + ": " + escapeText(warnings.join(" · ")) + '</div>'
    : "";
  const uiSummary = result?.uiSummary;
  const uiSummarySection = (label: string, values: unknown[]) => {
    const items = values.filter(Boolean).map((item) => `<li>${escapeText(item)}</li>`).join("");
    return items ? `<div class="studio-chat-summary-group"><strong>${escapeText(label)}</strong><ul>${items}</ul></div>` : "";
  };
  const uiSummaryGroups = uiSummary && typeof uiSummary === "object"
    ? [
        uiSummarySection(t("studio.chat.summary.roles", undefined, "Roles"), uiSummary.roles || []),
        uiSummarySection(t("studio.chat.summary.flows", undefined, "Flow"), uiSummary.flows || []),
        uiSummarySection(t("studio.chat.summary.permissions", undefined, "Permissions and review"), [
          ...(uiSummary.permissions || []),
          ...(uiSummary.reviewPoints || [])
        ]),
        uiSummarySection(t("studio.chat.summary.changes", undefined, "Changes"), uiSummary.changes || [])
      ].join("")
    : "";
  const uiSummaryHtml = uiSummary
    ? `<section class="event studio-chat-user-summary"><div class="event-top"><span>${escapeText(t("studio.chat.preview", undefined, "Team design preview"))}</span><span>${escapeText(studioChatRiskLabel(result?.riskLevel, t))}</span></div><strong>${escapeText(uiSummary.goal || result?.summary || "")}</strong>${uiSummaryGroups}${uiSummary.nextActions?.length ? `<p class="hint">${escapeText(uiSummary.nextActions.join(" · "))}</p>` : ""}</section>`
    : "";
  const userView = result?.userView && typeof result.userView === "object" ? result.userView : undefined;
  const businessRoles = asStudioChatList(userView?.roles).map((role: any) => String(role?.title || "责任角色")).filter(Boolean);
  const businessFlows = asStudioChatList(userView?.flows).map((flow: any) => {
    const from = String(flow?.from || "上游角色");
    const to = String(flow?.to || "下游角色");
    const description = flow?.description ? `：${String(flow.description)}` : "";
    return `${from} → ${to}${description}`;
  });
  const businessGraphPreviewHtml = businessRoles.length || businessFlows.length
    ? '<section class="event studio-chat-business-graph"><div class="event-top"><span>' + escapeText(t("studio.chat.graphPreview", undefined, "Team relationship preview")) + '</span><span>' + escapeText(String(businessRoles.length)) + '</span></div>' +
      (businessRoles.length ? '<div class="studio-chat-graph-roles">' + businessRoles.map((role) => '<span class="status">' + escapeText(role) + '</span>').join("") + '</div>' : "") +
      (businessFlows.length ? '<ul>' + businessFlows.map((flow) => '<li>' + escapeText(flow) + '</li>').join("") + '</ul>' : "") +
      '</section>'
    : "";
  const intentOptions = asStudioChatList(userView?.intentOptions);
  const intentOptionsHtml = intentOptions.length
    ? '<section class="event studio-chat-intent-options"><div class="event-top"><span>' + escapeText(t("studio.chat.intentOptions", undefined, "Choose an option")) + '</span><span>' + escapeText(String(intentOptions.length)) + '</span></div>' +
      intentOptions.map((item: any) => {
        const group = String(item?.group || "方案选项");
        const recommended = String(item?.recommended || "");
        const alternatives = asStudioChatList(item?.alternatives);
        const values = [recommended, ...alternatives].filter(Boolean);
        return '<div class="studio-chat-intent-group"><strong>' + escapeText(group) + '</strong><div class="studio-chat-intent-buttons">' + values.map((value) => '<button class="button subtle" type="button" data-studio-intent-option data-intent-group="' + escapeText(group) + '" data-intent-value="' + escapeText(value) + '">' + escapeText(value) + '</button>').join("") + '</div></div>';
      }).join("") + '</section>'
    : "";
  const diagnosticHtml = diagnostics.length
    ? diagnostics.slice(0, 4).map((diagnostic) =>
        '<div class="event"><div class="event-top"><span>' + escapeText(String(diagnostic.code || diagnostic.severity || "diagnostic")) + '</span><span>' +
        escapeText(String(diagnostic.stage || "validate")) + '</span></div><strong>' + escapeText(String(diagnostic.message || diagnostic.code || "")) + '</strong></div>'
      ).join("")
    : hasResult
      ? '<div class="hint">' + escapeText(validationOk ? t("studio.chat.validationOk", undefined, "Preview validation passed.") : t("studio.chat.validationPending", undefined, "Preview validation is pending.")) + '</div>'
      : "";
  return [
    '<div class="studio-chat-panel structure-list' + (state.studioChatDialogOpen ? ' is-open' : '') + '" data-studio-bridge-region="chat"' + (state.studioChatDialogOpen ? ' role="region"' : ' hidden') + '>',
    '<div class="event"><div class="event-top"><span>' + escapeText(t("studio.chat.title", undefined, "Team Coach")) + '</span><span>' + escapeText(studioChatModeLabel(resultMode, t)) + '</span></div><strong>' +
      escapeText(t("studio.chat.subtitle", undefined, "Generate or adjust the Studio draft with natural language.")) +
      '</strong><div class="hint">' + escapeText(t("studio.chat.context", { context: selectedContext }, "Context: {context}")) + '</div></div>',
    state.studioChatCollapsed
      ? '<button class="button subtle" type="button" id="studio-chat-toggle">' + escapeText(t("studio.chat.expand", undefined, "Show chat")) + '</button>'
      : [
          '<div class="studio-chat-grid">',
          '<div class="structure-list">',
          messageHtml,
          busyHtml,
          '<label class="field full"><span>' + escapeText(t("studio.chat.prompt", undefined, "Prompt")) + '</span><textarea id="studio-chat-input" rows="4"' + disabled + ' placeholder="' + escapeText(t("studio.chat.placeholder", undefined, "Ask to generate a flow, refine the selected role, or fix diagnostics.")) + '">' + escapeText(state.studioChatDraftMessage || "") + '</textarea></label>',
          '<div class="toolbar-row compact"><div class="toolbar-group">',
          '<button class="button primary" type="button" id="studio-chat-send"' + disabled + '>' + escapeText(t("studio.chat.send", undefined, "Send")) + '</button>',
          '<button class="button subtle" type="button" id="studio-chat-regenerate"' + (state.actionBusy || !state.studioChatLastRequest ? " disabled" : "") + '>' + escapeText(t("studio.chat.regenerate", undefined, "Regenerate")) + '</button>',
          '<button class="button subtle" type="button" id="studio-chat-close">' + escapeText(t("action.cancel", undefined, "Cancel")) + '</button>',
          '<button class="button subtle" type="button" id="studio-chat-toggle">' + escapeText(t("studio.chat.collapse", undefined, "Hide chat")) + '</button>',
          '</div></div>',
          '</div>',
          '<div class="structure-list">',
          uiSummaryHtml,
          intentOptionsHtml,
          businessGraphPreviewHtml,
          '<div class="event"><div class="event-top"><span>' + escapeText(t("studio.chat.preview", undefined, "preview")) + '</span><span>' + escapeText(validationOk ? t("workbench.validationOk", undefined, "validation ok") : studioChatModeLabel(resultMode, t)) + '</span></div><strong>' +
            escapeText(result?.summary || t("studio.chat.noPreview", undefined, "No generated preview yet.")) + '</strong></div>',
          proposalLabel ? '<div class="studio-chat-proposal"><div class="studio-chat-proposal-mark" aria-hidden="true">&#10003;</div><div><strong>' + escapeText(proposalLabel) + '</strong><p>' + escapeText(changeCount ? `${changeCount} ${t("studio.chat.designChanges", undefined, "design changes ready for review")}.` : t("studio.chat.proposalHint", undefined, "The preview stays separate until you apply it to the design.")) + '</p></div></div>' : "",
          questionHtml,
          assumptionHtml,
          warningHtml,
          diagnosticHtml,
          applyReason ? '<div class="hint">' + escapeText(applyReason) + '</div>' : "",
          '<div class="toolbar-row compact"><div class="toolbar-group">',
          result?.proposalId ? '<button class="button subtle" type="button" id="studio-chat-save-version"' + (state.actionBusy ? " disabled" : "") + '>' + escapeText(t("studio.chat.saveVersion", undefined, "Save version")) + '</button>' : "",
          result?.proposalId && result?.status === "applied" ? '<button class="button subtle" type="button" id="studio-chat-undo"' + (state.actionBusy ? " disabled" : "") + '>' + escapeText(t("studio.chat.undo", undefined, "Undo applied version")) + '</button>' : "",
          '<button class="button primary" type="button" id="studio-chat-apply"' + (applyDisabled ? " disabled" : "") + '>' + escapeText(t("studio.chat.apply", undefined, "Apply to team draft")) + '</button>',
          '<button class="button subtle" type="button" id="studio-chat-refine"' + (state.actionBusy || !hasResult ? " disabled" : "") + '>' + escapeText(t("studio.chat.refine", undefined, "Refine")) + '</button>',
          '</div></div>',
          '</div>',
          '</div>'
        ].join(""),
    '</div>'
  ].join("");
}
