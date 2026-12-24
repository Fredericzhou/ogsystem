/** Public business projection for NL2OGS authoring responses. */

export type InternalAuthoringResult = Record<string, unknown>;

export type UserAuthoringView = {
  goal: string;
  intentOptions: Array<Record<string, unknown>>;
  roles: Array<Record<string, unknown>>;
  flows: Array<Record<string, unknown>>;
  outputs: string[];
  permissionsSummary: string[];
  reviewPoints: string[];
  changes: Array<Record<string, unknown>>;
  riskLabel: "low" | "medium" | "high";
  nextActions: string[];
  proposalId?: string;
  expiresAt?: string;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Construct the only authoring shape that ordinary users may receive. */
export function toUserAuthoringView(value: InternalAuthoringResult | unknown): UserAuthoringView {
  const source = record(value);
  const intentOptions = Array.isArray(source.intentOptions) ? source.intentOptions.map((item) => {
    const option = record(item);
    return {
      ...(typeof option.group === "string" ? { group: option.group } : {}),
      ...(typeof option.recommended === "string" ? { recommended: option.recommended } : {}),
      alternatives: strings(option.alternatives),
      ...(typeof option.needsConfirmation === "boolean" ? { needsConfirmation: option.needsConfirmation } : {}),
      ...(typeof option.impact === "string" ? { impact: option.impact } : {})
    };
  }) : [];
  const roles = Array.isArray(source.roles) ? source.roles.map((item) => {
    const role = record(item);
    return { title: typeof role.title === "string" ? role.title : "团队角色", reviewRequired: role.reviewRequired === true };
  }) : [];
  const flows = Array.isArray(source.flows) ? source.flows.map((item) => {
    const flow = record(item);
    return {
      from: typeof flow.from === "string" ? flow.from : "上游角色",
      to: typeof flow.to === "string" ? flow.to : "下游角色",
      ...(typeof flow.description === "string" ? { description: flow.description } : {})
    };
  }) : [];
  const changes = Array.isArray(source.changes) ? source.changes.map((item) => {
    const change = record(item);
    return {
      ...(typeof change.type === "string" ? { type: change.type } : {}),
      ...(typeof change.summary === "string" ? { summary: change.summary } : {}),
      ...(typeof change.description === "string" ? { description: change.description } : {})
    };
  }) : [];
  const riskLabel = source.riskLabel === "high" || source.riskLabel === "medium" ? source.riskLabel : "low";
  return {
    goal: typeof source.goal === "string" ? source.goal : "",
    intentOptions,
    roles,
    flows,
    outputs: strings(source.outputs),
    permissionsSummary: strings(source.permissionsSummary),
    reviewPoints: strings(source.reviewPoints),
    changes,
    riskLabel,
    nextActions: strings(source.nextActions),
    ...(typeof source.proposalId === "string" ? { proposalId: source.proposalId } : {}),
    ...(typeof source.expiresAt === "string" ? { expiresAt: source.expiresAt } : {})
  };
}

export const projectBusinessUserView = toUserAuthoringView;
