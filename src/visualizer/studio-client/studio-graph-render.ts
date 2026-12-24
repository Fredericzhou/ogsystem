import type { Edge, Graph, Node } from "@antv/x6";

import type { GraphViewModel, GraphViewModelEdge, GraphViewModelNode } from "../studio-contracts.js";
import { roleColorForId } from "../role-color.js";
import {
  formatStudioEdgeLabel,
  formatStudioEdgeSummaryLabel,
  formatStudioEdgeTopologyLabel,
  formatStudioEdgeDisplayLabel,
  isCycleTopologyEdge,
  studioEdgeSemanticColor,
  studioEdgeSemanticBg,
  estimateStudioEdgeSummaryLabelWidth,
  STUDIO_EDGE_SUMMARY_LABEL_MAX_WIDTH
} from "../studio-edge-semantics.js";
import {
  formatStudioNodeLabel,
  type LayoutEdgeBundle,
  type LayoutEdgeRouting,
  type LayoutPortSpec,
  type LayoutProjection,
  type LayoutSide
} from "./semantic-layout-projection.js";
import { studioRoleMarkerVisible, studioRoleMonogram } from "./studio-role-marker.js";
import { resolveStudioRoleAvatarDataUris } from "./studio-role-avatar.js";

export {
  formatStudioEdgeLabel,
  formatStudioEdgeSummaryLabel,
  formatStudioEdgeTopologyLabel
} from "../studio-edge-semantics.js";

function diagnosticBadgeText(severity: GraphViewModelNode["diagnostic"] extends infer T
  ? T extends { severity: infer S }
    ? S
    : never
  : never): string {
  return severity === "error" ? "!" : "?";
}

function isDarkTheme(): boolean {
  return document.documentElement.dataset.visualizerTheme === "dark";
}

function nodeStroke(node: GraphViewModelNode): string {
  if (node.diagnostic?.severity === "error") return "#f87171";
  if (node.diagnostic?.severity === "warning") return "#fbbf24";
  if (node.kind === "specialRole") return isDarkTheme() ? "#64748b" : "#91aa9d";
  if (node.roleSeat) return roleColorForId(node.roleId, isDarkTheme() ? "dark" : "light").accent;
  return isDarkTheme() ? "#52677e" : "#55798c";
}

function edgeStroke(edge: GraphViewModelEdge): string {
  return studioEdgeSemanticColor(edge, isDarkTheme());
}

function isLoopEdge(edge: GraphViewModelEdge): boolean {
  return edge.channel === "loop"
    || edge.channel === "feedback"
    || isCycleTopologyEdge(edge)
    || edge.source === edge.target;
}

function nodeLabel(node: GraphViewModelNode): string {
  return formatStudioNodeLabel(node);
}

type StudioEdgeTerminal = NonNullable<Edge.Metadata["source"]>;
type StudioEdgeRouting = {
  source: StudioEdgeTerminal;
  target: StudioEdgeTerminal;
  router: NonNullable<Edge.Metadata["router"]>;
  connector: NonNullable<Edge.Metadata["connector"]>;
  vertices: NonNullable<Edge.Metadata["vertices"]>;
};
const STUDIO_EDGE_ORTH_ROUTER: StudioEdgeRouting["router"] = {
  name: "orth",
  args: { padding: 18 }
};
const STUDIO_EDGE_CONNECTOR: StudioEdgeRouting["connector"] = {
  name: "rounded",
  args: { radius: 10 }
};
const STUDIO_BOUNDARY_CONNECTION_POINT = {
  name: "boundary",
  args: { offset: 0 }
} as const;
const STUDIO_PORT_BODY_RADIUS = {
  out: 3.5,
  in: 2.5
} as const;

export function projectionRouting(routing: LayoutEdgeRouting): StudioEdgeRouting {
  const toTerminal = (
    value: LayoutEdgeRouting["source"],
    direction: LayoutPortSpec["direction"]
  ): StudioEdgeTerminal => value.port
    ? {
        cell: value.cell,
        port: value.port,
        // Always anchor to the port center and step outward to the visible port
        // circle rim along the route's true normal. Omitting `anchor` falls back
        // to X6's horizontal `midSide`, which drags top/bottom terminals 7px left
        // to the hit-circle boundary.
        anchor: { name: "center" },
        connectionPoint: {
          name: "anchor",
          args: { offset: STUDIO_PORT_BODY_RADIUS[direction] }
        }
      }
    : {
        cell: value.cell,
        anchor: {
          name: value.side,
          args: value.offset
            ? value.side === "top" || value.side === "bottom" ? { dx: value.offset } : { dy: value.offset }
            : {}
        },
        connectionPoint: STUDIO_BOUNDARY_CONNECTION_POINT
      };
  return {
    source: toTerminal(routing.source, "out"),
    target: toTerminal(routing.target, "in"),
    // A projection with vertices already owns the route. Letting X6 run a
    // second router here can add terminal loops or undo ELK's channel lanes.
    router: routing.routePoints.length > 0
      ? { name: "normal", args: {} }
      : routing.router as NonNullable<Edge.Metadata["router"]>,
    connector: routing.connector as NonNullable<Edge.Metadata["connector"]>,
    vertices: routing.routePoints
  };
}

export function renderStudioGraphViewModel(
  graph: Graph,
  viewModel: GraphViewModel,
  projection: LayoutProjection,
  options: { showTechnicalDetails?: boolean; teamKey?: string; avatarSet?: string; roleIds?: readonly string[] } = {}
): void {
  const showTechnicalDetails = options.showTechnicalDetails !== false;
  const roleIds = options.roleIds?.length
    ? options.roleIds
    : viewModel.nodes.filter((node) => node.roleSeat).map((node) => node.roleId);
  const avatarByRoleId = resolveStudioRoleAvatarDataUris(options.teamKey || "ogs", roleIds, options.avatarSet);
  const projectedNodes = viewModel.nodes.map((node) => {
    const layout = projection.nodes.find((candidate) => candidate.id === node.id);
    return layout ? { ...node, layout } : node;
  });
  const projectedViewModel = { ...viewModel, nodes: projectedNodes };
  const routingByEdgeId = new Map(projection.edges.map((edge) => [edge.id, projectionRouting(edge.routing)]));
  const portsByNodeId = projectionPortsByNode(projection);
  graph.batchUpdate("studio-projection", () => {
    const nextNodeIds = new Set(projectedViewModel.nodes.map((node) => node.id));
    const sccGroups = buildSccGroups(projectedViewModel.nodes, projectedViewModel.edges, graph);
    for (const group of sccGroups) nextNodeIds.add(group.id);
    const nextEdgeIds = new Set(viewModel.edges.map((edge) => edge.id));
    for (const bundle of projection.bundles) nextEdgeIds.add(bundle.id);

    for (const cell of graph.getCells()) {
      if (cell.isNode() && !nextNodeIds.has(cell.id)) {
        cell.remove();
      }
      if (cell.isEdge() && !nextEdgeIds.has(cell.id)) {
        cell.remove();
      }
    }

    for (const node of projectedViewModel.nodes) {
      const existing = graph.getCellById(node.id);
      if (existing?.isNode()) {
        updateStudioNode(existing, node, portsByNodeId.get(node.id), avatarByRoleId[node.roleId]);
      } else {
        graph.addNode(studioNodeMetadata(node, portsByNodeId.get(node.id), avatarByRoleId[node.roleId]));
      }
    }

    for (const group of sccGroups) {
      const existing = graph.getCellById(group.id);
      if (existing?.isNode()) updateSccGroup(existing, group);
      else graph.addNode(sccGroupMetadata(group));
    }

    for (const bundle of projection.bundles) {
      const existing = graph.getCellById(bundle.id);
      if (existing?.isEdge()) updateBundleEdge(existing, bundle);
      else graph.addEdge(bundleEdgeMetadata(bundle));
    }

    for (const edge of viewModel.edges) {
      const existing = graph.getCellById(edge.id);
      if (existing?.isEdge()) {
        updateStudioEdge(existing, edge, routingByEdgeId.get(edge.id), undefined, showTechnicalDetails);
      } else {
        const added = graph.addEdge(studioEdgeMetadata(edge, routingByEdgeId.get(edge.id), showTechnicalDetails));
        studioEdgeLabelSignatureByCell.set(added, studioEdgeLabelSignature(edge, showTechnicalDetails));
      }
    }

    // Edge terminals must be rebound while the previous ports still exist.
    // Remove obsolete ports only after every business edge has its new stable
    // endpoint, otherwise X6 can rewrite the edge to a node boundary.
    for (const node of projectedViewModel.nodes) {
      const cell = graph.getCellById(node.id);
      if (!cell?.isNode()) continue;
      finalizeStudioNodePorts(cell, node, portsByNodeId.get(node.id));
    }

  });
  // X6 updates the SVG geometry after the batch completes. Wait for two paint
  // frames so node and edge bounds are final before calculating label offsets.
  // A pass token prevents a stale render from overwriting newer labels.
  scheduleStudioEdgeLabelPosition(graph, viewModel.edges, showTechnicalDetails);
}

function bundleStroke(channel: string): string {
  if (channel === "error") return "#b7791f";
  if (channel === "join") return "#8064b5";
  if (channel === "loop" || channel === "feedback") return isDarkTheme() ? "#38bdf8" : "#168477";
  return isDarkTheme() ? "#94a3b8" : "#64748b";
}

function bundleEdgeMetadata(bundle: LayoutEdgeBundle): Edge.Metadata {
  return {
    id: bundle.id,
    source: bundle.trunk[0],
    target: bundle.trunk[bundle.trunk.length - 1],
    zIndex: 0,
    data: { studioLayoutBundle: bundle },
    attrs: {
      line: {
        stroke: bundleStroke(bundle.channel),
        strokeWidth: 3.2,
        strokeLinecap: "round",
        targetMarker: null,
        pointerEvents: "none"
      }
    },
    vertices: bundle.trunk.slice(1, -1),
    router: { name: "normal", args: {} },
    connector: STUDIO_EDGE_CONNECTOR
  };
}

function updateBundleEdge(cell: Edge, bundle: LayoutEdgeBundle): void {
  cell.setSource(bundle.trunk[0]);
  cell.setTarget(bundle.trunk[bundle.trunk.length - 1]);
  cell.setVertices(bundle.trunk.slice(1, -1));
  cell.setData({ studioLayoutBundle: bundle });
  cell.attr(bundleEdgeMetadata(bundle).attrs ?? {});
  cell.setRouter({ name: "normal", args: {} });
  cell.setConnector(STUDIO_EDGE_CONNECTOR);
}

export function isStudioLayoutBundleEdge(edge: Edge): boolean {
  const data = edge.getData() as { studioLayoutBundle?: unknown } | undefined;
  return Boolean(data?.studioLayoutBundle);
}

export function isStudioLayoutJunction(node: Node): boolean {
  const data = node.getData() as { studioLayoutJunction?: unknown } | undefined;
  return Boolean(data?.studioLayoutJunction);
}

export function studioNodePortId(node: Node | null | undefined, direction: LayoutPortSpec["direction"]): string | undefined {
  const ids = node?.getPorts()
    .map((port) => String(port.id ?? ""))
    .filter((id) => id.startsWith(`${direction}-`)) ?? [];
  const preferredSide = direction === "out" ? "right" : "left";
  return ids.sort((left, right) => {
    const leftPreferred = left.startsWith(`${direction}-${preferredSide}-`);
    const rightPreferred = right.startsWith(`${direction}-${preferredSide}-`);
    if (leftPreferred !== rightPreferred) return leftPreferred ? -1 : 1;
    return left.localeCompare(right);
  })[0];
}

type SccGroup = {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  memberIds: string[];
  paddingX: number;
  paddingY: number;
  color: { fill: string; stroke: string; label: string };
};

const SCC_GROUP_PADDING_X = 12;
const SCC_GROUP_PADDING_Y = 64;

export function studioSccGroupGeometry(args: {
  members: readonly { id: string; x: number; y: number; width: number; height: number }[];
  obstacles: readonly { id: string; x: number; y: number; width: number; height: number }[];
  paddingX?: number;
  paddingY?: number;
}): { x: number; y: number; width: number; height: number; paddingX: number; paddingY: number } | undefined {
  if (!args.members.length) return undefined;
  const left = Math.min(...args.members.map((node) => node.x));
  const top = Math.min(...args.members.map((node) => node.y));
  const right = Math.max(...args.members.map((node) => node.x + node.width));
  const bottom = Math.max(...args.members.map((node) => node.y + node.height));
  let paddingX = args.paddingX ?? SCC_GROUP_PADDING_X;
  let paddingY = args.paddingY ?? SCC_GROUP_PADDING_Y;
  for (const obstacle of args.obstacles) {
    const gapX = Math.max(obstacle.x - right, left - (obstacle.x + obstacle.width), 0);
    const gapY = Math.max(obstacle.y - bottom, top - (obstacle.y + obstacle.height), 0);
    if (gapX < paddingX && gapY < paddingY) {
      // Keep the larger free gap as the separating axis and tighten the other margin.
      if (gapX >= gapY) paddingX = Math.min(paddingX, gapX);
      else paddingY = Math.min(paddingY, gapY);
    }
  }
  return {
    x: left - paddingX,
    y: top - paddingY,
    width: right - left + paddingX * 2,
    height: bottom - top + paddingY * 2,
    paddingX,
    paddingY
  };
}

const SCC_COLORS = [
  { fill: "rgba(45, 212, 191, 0.025)", stroke: "rgba(45, 212, 191, 0.38)", label: "#7fbdb4" },
  { fill: "rgba(96, 165, 250, 0.025)", stroke: "rgba(96, 165, 250, 0.38)", label: "#8eafd0" },
  { fill: "rgba(251, 191, 36, 0.025)", stroke: "rgba(251, 191, 36, 0.38)", label: "#c6ae71" },
  { fill: "rgba(192, 132, 252, 0.025)", stroke: "rgba(192, 132, 252, 0.38)", label: "#b39acb" }
];
const SCC_DARK_COLORS = [
  { fill: "rgba(45, 212, 191, 0.035)", stroke: "rgba(45, 212, 191, 0.34)", label: "#7fbdb4" },
  { fill: "rgba(96, 165, 250, 0.035)", stroke: "rgba(96, 165, 250, 0.34)", label: "#8eafd0" },
  { fill: "rgba(251, 191, 36, 0.035)", stroke: "rgba(251, 191, 36, 0.34)", label: "#c6ae71" },
  { fill: "rgba(192, 132, 252, 0.035)", stroke: "rgba(192, 132, 252, 0.34)", label: "#b39acb" }
];

function buildSccGroups(
  nodes: readonly GraphViewModelNode[],
  edges: readonly GraphViewModelEdge[],
  graph: Graph
): SccGroup[] {
  const groups = new Map<string, GraphViewModelNode[]>();
  for (const node of nodes) {
    if (!node.topologyComponentId?.startsWith("SCC-")) continue;
    groups.set(node.topologyComponentId, [...(groups.get(node.topologyComponentId) ?? []), node]);
  }
  return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([componentId, members], index) => {
    const memberIds = members.map((node) => node.id).sort();
    const memberSet = new Set(memberIds);
    const majorOrder = edges
      .find((edge) => memberSet.has(edge.source) && memberSet.has(edge.target) && edge.topologyOrder?.includes("."))
      ?.topologyOrder?.split(".", 1)[0];
    const label = majorOrder ? `${componentId} · ${majorOrder}` : componentId;
    const geometry = studioSccGroupGeometry({
      members: members.map((node) => ({ id: node.id, ...node.layout })),
      obstacles: nodes
        .filter((node) => !memberIds.includes(node.id))
        .map((node) => ({ id: node.id, ...node.layout }))
    })!;
    return {
      id: `__ogs-scc-${componentId}`,
      label,
      ...geometry,
      memberIds,
      color: (isDarkTheme() ? SCC_DARK_COLORS : SCC_COLORS)[index % SCC_COLORS.length]
    };
  });
}

function sccGroupMetadata(group: SccGroup): Node.Metadata {
  return {
    id: group.id,
    x: group.x,
    y: group.y,
    width: group.width,
    height: group.height,
    zIndex: 0,
    shape: "rect",
    markup: [{ tagName: "rect", selector: "body" }, { tagName: "text", selector: "label" }],
    attrs: sccGroupAttrs(group),
    data: {
      studioSccGroup: {
        memberIds: group.memberIds,
        paddingX: group.paddingX,
        paddingY: group.paddingY,
        lastPosition: { x: group.x, y: group.y }
      }
    },
    interacting: true
  };
}

function sccGroupAttrs(group: SccGroup): Node.Metadata["attrs"] {
  return {
    body: { fill: group.color.fill, stroke: group.color.stroke, strokeWidth: 1.2, strokeDasharray: "5 7", rx: 12, ry: 12 },
    label: { text: group.label, refX: 12, refY: 6, textAnchor: "start", textVerticalAnchor: "top", fill: group.color.label, fontSize: 10, fontWeight: 700 }
  };
}

function updateSccGroup(cell: Node, group: SccGroup): void {
  cell.setData({
    studioSccGroup: {
      memberIds: group.memberIds,
      paddingX: group.paddingX,
      paddingY: group.paddingY,
      lastPosition: { x: group.x, y: group.y }
    }
  });
  cell.position(group.x, group.y);
  cell.resize(group.width, group.height);
  cell.attr(sccGroupAttrs(group));
}

export function isStudioSccGroup(node: Node): boolean {
  const data = node.getData() as { studioSccGroup?: unknown } | undefined;
  return Boolean(data?.studioSccGroup);
}

/** Keeps each non-embedded SCC annotation aligned with the nodes it describes. */
export function alignStudioSccGroups(graph: Graph): void {
  const nodes = graph.getNodes();
  for (const group of nodes.filter(isStudioSccGroup)) {
    const data = group.getData() as { studioSccGroup?: { memberIds?: unknown; paddingX?: unknown; paddingY?: unknown } } | undefined;
    const memberIds = Array.isArray(data?.studioSccGroup?.memberIds)
      ? data.studioSccGroup.memberIds.filter((id): id is string => typeof id === "string")
      : [];
    const members = memberIds
      .map((id) => graph.getCellById(id))
      .filter((cell): cell is Node => Boolean(cell?.isNode() && !isStudioSccGroup(cell)));
    if (!members.length) continue;
    const geometry = studioSccGroupGeometry({
      members: members.map((member) => ({ id: member.id, ...member.getPosition(), ...member.getSize() })),
      obstacles: nodes
        .filter((node) => !memberIds.includes(node.id) && !isStudioSccGroup(node))
        .map((node) => ({ id: node.id, ...node.getPosition(), ...node.getSize() })),
      paddingX: Number.isFinite(data?.studioSccGroup?.paddingX) ? Number(data.studioSccGroup.paddingX) : undefined,
      paddingY: Number.isFinite(data?.studioSccGroup?.paddingY) ? Number(data.studioSccGroup.paddingY) : undefined
    });
    if (!geometry) continue;
    group.position(geometry.x, geometry.y);
    group.resize(geometry.width, geometry.height);
    group.setData({
      studioSccGroup: {
        memberIds,
        paddingX: geometry.paddingX,
        paddingY: geometry.paddingY,
        lastPosition: { x: geometry.x, y: geometry.y }
      }
    });
  }
}

export function studioSccGroupMembers(node: Node): string[] {
  const data = node.getData() as { studioSccGroup?: { memberIds?: unknown } } | undefined;
  return Array.isArray(data?.studioSccGroup?.memberIds)
    ? data.studioSccGroup.memberIds.filter((id): id is string => typeof id === "string")
    : [];
}

export function studioSccGroupPreviousPosition(node: Node): { x: number; y: number } | undefined {
  const data = node.getData() as { studioSccGroup?: { lastPosition?: { x?: unknown; y?: unknown } } } | undefined;
  const x = data?.studioSccGroup?.lastPosition?.x;
  const y = data?.studioSccGroup?.lastPosition?.y;
  return Number.isFinite(x) && Number.isFinite(y) ? { x: Number(x), y: Number(y) } : undefined;
}

type StudioPortSpec = LayoutPortSpec;

function portPosition(side: LayoutSide, offset: number): { name: LayoutSide; args: { dx?: number; dy?: number } } {
  return side === "top" || side === "bottom"
    ? { name: side, args: { dx: offset } }
    : { name: side, args: { dy: offset } };
}

function dynamicPortMarkup(): {
  tagName: "g";
  selector: "portRoot";
  children: [{ tagName: "circle"; selector: "hitCircle" }, { tagName: "circle"; selector: "bodyCircle" }];
} {
  return {
    tagName: "g",
    selector: "portRoot",
    children: [
      { tagName: "circle", selector: "hitCircle" },
      { tagName: "circle", selector: "bodyCircle" }
    ]
  };
}

function portAttrs(direction: LayoutPortSpec["direction"]): Record<string, unknown> {
  const dark = isDarkTheme();
  const accent = direction === "out" ? (dark ? "#67e8f9" : "#168477") : "#bae6fd";
  return {
    portRoot: {
      "data-studio-port": direction,
      magnet: true,
      "pointer-events": "none"
    },
    hitCircle: {
      r: 7,
      fill: "transparent",
      stroke: "transparent",
      "pointer-events": "all",
      "data-studio-port-hit": direction
    },
    bodyCircle: {
      r: STUDIO_PORT_BODY_RADIUS[direction],
      stroke: accent,
      strokeWidth: direction === "out" ? 1.5 : 1.25,
      fill: direction === "out" ? accent : "transparent",
      "pointer-events": "none",
      "data-studio-port-body": direction,
      "vector-effect": "non-scaling-stroke",
    }
  };
}

function connectionPortAttrs(direction: LayoutPortSpec["direction"]): Record<string, unknown> {
  const dark = isDarkTheme();
  return {
    circle: {
      r: 4,
      magnet: true,
      stroke: direction === "in" ? "#bae6fd" : (dark ? "#67e8f9" : "#168477"),
      strokeWidth: 1.5,
      fill: dark ? "#07111f" : "#f7faf8",
      "vector-effect": "non-scaling-stroke",
      "data-studio-port": "connect"
    }
  };
}

function connectionPortSpecs(): StudioPortSpec[] {
  return (["top", "right", "bottom", "left"] as const).map((side) => ({
    id: `connect-${side}`,
    direction: "out",
    side,
    offset: 0
  }));
}

function fallbackPortSpecs(node: GraphViewModelNode): StudioPortSpec[] {
  if (!node.roleSeat) return [];
  return [
    { id: "in-fallback", direction: "in", side: "left", offset: 0 },
    { id: "out-fallback", direction: "out", side: "right", offset: 0 }
  ];
}

function studioNodeMetadata(node: GraphViewModelNode, ports?: readonly StudioPortSpec[], avatarHref?: string): Node.Metadata {
  return {
    id: node.id,
    x: node.layout.x,
    y: node.layout.y,
    width: node.layout.width,
    height: node.layout.height,
    zIndex: 2,
    shape: "rect",
    markup: [
      { tagName: "rect", selector: "body", className: "studio-node-body" },
      { tagName: "title", selector: "nodeTitle" },
      { tagName: "image", selector: "roleAvatar", className: "studio-role-avatar" },
      { tagName: "rect", selector: "roleMarkerBadge", className: "studio-role-marker-badge" },
      { tagName: "text", selector: "roleMarkerText", className: "studio-role-marker-text" },
      { tagName: "text", selector: "label" },
      { tagName: "text", selector: "description" },
      { tagName: "circle", selector: "diagnosticBadge" },
      { tagName: "text", selector: "diagnosticText" }
    ],
    data: { studioNode: node },
    attrs: studioNodeAttrs(node, avatarHref),
    ports: studioNodePorts(node, ports)
  };
}

function nodeFill(node: GraphViewModelNode, roleColor?: ReturnType<typeof roleColorForId>): string {
  if (node.roleSeat) return roleColor?.fill ?? (isDarkTheme() ? "#101c2d" : "#ffffff");
  if (isDarkTheme()) return node.kind === "specialRole" ? "#152235" : "#101c2d";
  if (node.kind === "specialRole") return "#f1f7f3";
  return "#ffffff";
}

function studioNodeAttrs(node: GraphViewModelNode, avatarHref?: string): Node.Metadata["attrs"] {
  const dark = isDarkTheme();
  const showRoleMarker = studioRoleMarkerVisible(node);
  const showAvatar = showRoleMarker && Boolean(avatarHref);
  const roleColor = node.roleSeat ? roleColorForId(node.roleId, dark ? "dark" : "light") : undefined;
  const markerX = 28;
  const markerY = 10;
  return {
    body: {
      rx: node.kind === "specialRole" ? 20 : 8,
      ry: node.kind === "specialRole" ? 20 : 8,
      fill: nodeFill(node, roleColor),
      stroke: nodeStroke(node),
      strokeWidth: node.kind === "specialRole" ? 1.2 : 1.5,
      strokeDasharray: node.kind === "specialRole" ? "6 4" : ""
    },
    nodeTitle: {
      text: showRoleMarker ? formatStudioNodeLabel(node) : ""
    },
    roleAvatar: {
      x: 8,
      y: 4,
      width: 36,
      height: 36,
      "xlink:href": avatarHref || "",
      href: avatarHref || "",
      preserveAspectRatio: "xMidYMid slice",
      visibility: showAvatar ? "visible" : "hidden",
      "pointer-events": "none"
    },
    roleMarkerBadge: {
      x: markerX - 22,
      y: markerY - 12,
      width: 44,
      height: 24,
      rx: 8,
      ry: 8,
      fill: roleColor?.accent ?? "none",
      fillOpacity: 1,
      stroke: roleColor?.accent ?? "none",
      strokeOpacity: 0.85,
      strokeWidth: 1.6,
      visibility: showAvatar ? "hidden" : showRoleMarker ? "visible" : "hidden"
    },
    roleMarkerText: {
      x: markerX - node.layout.width / 2,
      y: markerY - node.layout.height / 2 + 3.5,
      text: node.roleSeat ? studioRoleMonogram(node.label, node.roleId) : "",
      textAnchor: "middle",
      fontSize: 11,
      fontWeight: 700,
      fill: roleColor?.ink ?? (dark ? "#e5eefb" : "#243b32"),
      visibility: showAvatar ? "hidden" : showRoleMarker ? "visible" : "hidden"
    },
    label: {
      text: showRoleMarker ? node.label : nodeLabel(node),
      ...(showRoleMarker ? {
        x: 64 - node.layout.width / 2,
        y: 0,
        textAnchor: "start",
        textVerticalAnchor: "middle"
      } : {}),
      fill: node.kind === "specialRole" ? (dark ? "#dbeafe" : "#165f50") : (dark ? "#e5eefb" : "#243b32"),
      fontSize: node.kind === "specialRole" ? 14 : 13,
      fontWeight: 650,
      textWrap: {
        width: node.layout.width - (showRoleMarker ? 68 : 18),
        height: node.description ? 24 : node.layout.height - 12,
        ellipsis: true
      }
    },
    description: {
      text: node.description || "",
      x: 64 - node.layout.width / 2,
      y: 23,
      textAnchor: "start",
      textVerticalAnchor: "middle",
      fill: dark ? "#8fa1c3" : "#52665e",
      fontSize: 11,
      fontWeight: 450,
      textWrap: {
        width: node.layout.width - 70,
        height: 36,
        ellipsis: true
      },
      visibility: node.description ? "visible" : "hidden"
    },
    diagnosticBadge: {
      cx: node.layout.width - 14,
      cy: 14,
      r: 9,
      fill: node.diagnostic?.severity === "error" ? "#c9674b" : "#bc8b39",
      stroke: node.diagnostic?.severity === "error" ? "#f87171" : "#fbbf24",
      strokeWidth: 1.2,
      visibility: node.roleSeat && node.diagnostic ? "visible" : "hidden"
    },
    diagnosticText: {
      x: node.layout.width - 14,
      y: 18,
      textAnchor: "middle",
      fontSize: 11,
      fontWeight: 700,
      fill: "#ffffff",
      text: node.diagnostic ? diagnosticBadgeText(node.diagnostic.severity) : "",
      visibility: node.roleSeat && node.diagnostic ? "visible" : "hidden"
    }
  };
}

function studioNodePorts(node: GraphViewModelNode, projectedPorts?: readonly StudioPortSpec[]): Node.Metadata["ports"] {
  const specs = [...(projectedPorts ?? [])];
  if (node.roleSeat || node.kind === "specialRole") {
    for (const fallback of fallbackPortSpecs(node)) {
      if (!specs.some((spec) => spec.direction === fallback.direction)) specs.push(fallback);
    }
    for (const port of connectionPortSpecs()) {
      if (!specs.some((spec) => spec.id === port.id)) specs.push(port);
    }
  }
  specs.sort((left, right) => left.id.localeCompare(right.id));
  const groups = Object.fromEntries(specs.map((spec) => {
    if (spec.id.startsWith("connect-")) {
      const attrs = connectionPortAttrs(spec.direction);
      const circle = attrs.circle as Record<string, unknown>;
      return [spec.id, {
        position: portPosition(spec.side, spec.offset),
        attrs: { ...attrs, circle: { ...circle, "data-studio-connect-port": spec.id } }
      }];
    }
    return [spec.id, {
      position: portPosition(spec.side, spec.offset),
      markup: dynamicPortMarkup(),
      attrs: portAttrs(spec.direction)
    }];
  }));
  return {
    groups,
    items: specs.map((spec) => ({ id: spec.id, group: spec.id }))
  };
}

function updateStudioNode(cell: Node, node: GraphViewModelNode, projectedPorts?: readonly StudioPortSpec[], avatarHref?: string): void {
  cell.setData({ studioNode: node });
  cell.position(node.layout.x, node.layout.y);
  cell.resize(node.layout.width, node.layout.height);
  cell.attr(studioNodeAttrs(node, avatarHref));
  const nextPorts = studioNodePorts(node, projectedPorts);
  const currentPorts = cell.getPorts();
  const missingPorts = nextPorts.items.filter((port) => !cell.hasPort(String(port.id ?? "")));
  const currentGroups = (cell.getProp("ports") as { groups?: Record<string, unknown> } | undefined)?.groups ?? {};
  cell.setProp("ports", {
    groups: { ...currentGroups, ...nextPorts.groups },
    // Retain stale ports until all edge terminals have been rebound.
    items: [...currentPorts, ...missingPorts]
  });
}

function finalizeStudioNodePorts(cell: Node, node: GraphViewModelNode, projectedPorts?: readonly StudioPortSpec[]): void {
  const nextPorts = studioNodePorts(node, projectedPorts);
  const expectedPortIds = new Set(nextPorts.items.map((port) => String(port.id ?? "")));
  const stalePorts = cell.getPorts()
    .map((port) => String(port.id ?? ""))
    .filter((id) => id && !expectedPortIds.has(id));
  if (stalePorts.length) cell.removePorts(stalePorts);
  cell.setProp("ports", {
    groups: nextPorts.groups,
    items: cell.getPorts()
  });
}

function projectionPortsByNode(projection: LayoutProjection): Map<string, StudioPortSpec[]> {
  const portsByNodeId = new Map<string, Map<string, StudioPortSpec>>();
  for (const edge of projection.edges) {
    for (const [direction, terminal] of [["out", edge.routing.source], ["in", edge.routing.target]] as const) {
      if (!terminal.port) continue;
      const ports = portsByNodeId.get(terminal.cell) ?? new Map<string, StudioPortSpec>();
      ports.set(terminal.port, {
        id: terminal.port,
        direction,
        side: terminal.side,
        offset: terminal.offset
      });
      portsByNodeId.set(terminal.cell, ports);
    }
  }
  return new Map([...portsByNodeId.entries()].map(([nodeId, ports]) => [
    nodeId,
    [...ports.values()].sort((left, right) => left.id.localeCompare(right.id))
  ]));
}

function studioEdgeMetadata(
  edge: GraphViewModelEdge,
  routing?: StudioEdgeRouting,
  showTechnicalDetails = true
): Edge.Metadata {
  return {
    id: edge.id,
    source: routing?.source ?? { cell: edge.source },
    target: routing?.target ?? { cell: edge.target },
    // Keep visible business routes below role content. The graph click bridge
    // resolves edge geometry when a node captures the browser hit target.
    zIndex: 1,
    data: { studioEdge: edge },
    labels: studioEdgeLabels(edge, undefined, showTechnicalDetails),
    attrs: studioEdgeAttrs(edge),
    router: routing?.router,
    connector: routing?.connector ?? STUDIO_EDGE_CONNECTOR,
    vertices: routing?.vertices
  };
}

type StudioEdgeLabelPosition = { distance: number; offset: number };
type StudioEdgeLabelPositions = { summary: StudioEdgeLabelPosition; topology?: StudioEdgeLabelPosition };
type StudioLabelRect = { left: number; right: number; top: number; bottom: number };
type StudioEdgeLabelKind = "summary" | "topology";
const studioLabelPassByGraph = new WeakMap<Graph, number>();
const studioEdgeLabelSignatureByCell = new WeakMap<Edge, string>();

function studioEdgeLabelSignature(
  edge: GraphViewModelEdge,
  showTechnicalDetails: boolean
): string {
  return JSON.stringify(studioEdgeLabels(edge, undefined, showTechnicalDetails).map((label) => {
    const withoutPosition = { ...label } as Record<string, unknown>;
    delete withoutPosition.position;
    return withoutPosition;
  }));
}

function scheduleStudioEdgeLabelPosition(
  graph: Graph,
  edges: readonly GraphViewModelEdge[],
  showTechnicalDetails: boolean
): void {
  const pass = (studioLabelPassByGraph.get(graph) ?? 0) + 1;
  studioLabelPassByGraph.set(graph, pass);
  let attempts = 0;
  const run = (): void => {
    if (studioLabelPassByGraph.get(graph) !== pass) return;
    if (!studioEdgeLabelsReady(graph, edges)) {
      if (attempts >= 5) return;
      attempts += 1;
      setTimeout(run, 40);
      return;
    }
    positionStudioEdgeLabels(graph, edges, showTechnicalDetails);
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      run();
      // X6 can finish a route update one task after the paint that rendered
      // the nodes. Recheck once after that task without creating a render loop.
      setTimeout(run, 40);
    }));
  } else {
    run();
  }
}

function studioEdgeLabelsReady(graph: Graph, edges: readonly GraphViewModelEdge[]): boolean {
  return edges.every((edge) => {
    const cell = graph.getCellById(edge.id);
    if (!cell?.isEdge()) return false;
    const view = graph.findViewByCell(cell) as unknown as StudioEdgeViewGeometry | null;
    const path = view?.container.querySelector<SVGPathElement>("path[marker-end]");
    const label = view?.container.querySelector<SVGGElement>(".x6-edge-label text");
    if (!path || !label || path.getTotalLength() <= 1) return false;
    const bounds = label.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0;
  });
}

function positionStudioEdgeLabels(graph: Graph, edges: readonly GraphViewModelEdge[], showTechnicalDetails: boolean): void {
  const visibleNodes = Array.from(graph.container.querySelectorAll<SVGGElement>(".x6-node[data-cell-id]"))
    .filter((node) => !node.getAttribute("data-cell-id")?.startsWith("__ogs-scc-"))
    .map((node) => {
      const bounds = node.getBoundingClientRect();
      return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom };
    });
  const ordered = edges.map((edge) => ({
    edge,
    width: estimateStudioEdgeSummaryLabelWidth(formatStudioEdgeDisplayLabel(edge, showTechnicalDetails))
  })).sort((left, right) => right.width - left.width || left.edge.id.localeCompare(right.edge.id));
  const canvasBounds = graph.container.getBoundingClientRect();
  const viewport: StudioLabelRect = {
    left: canvasBounds.left,
    right: canvasBounds.right,
    top: canvasBounds.top,
    bottom: canvasBounds.bottom
  };
  const reservations: StudioLabelRect[] = [];

  // Topology labels are separate from the flow summary label. Position them
  // first so both kinds of labels share the same node and label reservations.
  for (const { edge } of ordered) {
    const hasTopologyLabel = Boolean(formatStudioEdgeTopologyLabel(edge)) &&
      estimateStudioEdgeSummaryLabelWidth(formatStudioEdgeDisplayLabel(edge, showTechnicalDetails)) <= STUDIO_EDGE_SUMMARY_LABEL_MAX_WIDTH;
    if (!hasTopologyLabel) continue;
    const defaultLabels = studioEdgeLabels(edge, undefined, showTechnicalDetails);
    const defaultPosition = defaultLabels[0]?.position as StudioEdgeLabelPosition | undefined;
    const position = findStudioEdgeLabelPosition(
      graph,
      edge,
      0,
      "topology",
      visibleNodes,
      reservations,
      viewport,
      defaultPosition?.offset ?? -15,
      showTechnicalDetails
    );
    if (position) reservations.push(position.bounds);
  }

  for (const { edge } of ordered) {
    const topologyLabel = Boolean(formatStudioEdgeTopologyLabel(edge)) &&
      estimateStudioEdgeSummaryLabelWidth(formatStudioEdgeDisplayLabel(edge, showTechnicalDetails)) <= STUDIO_EDGE_SUMMARY_LABEL_MAX_WIDTH;
    const labelIndex = topologyLabel ? 1 : 0;
    const defaultLabels = studioEdgeLabels(edge, undefined, showTechnicalDetails);
    const defaultPosition = defaultLabels[labelIndex]?.position as StudioEdgeLabelPosition | undefined;
    const position = findStudioEdgeLabelPosition(
      graph,
      edge,
      labelIndex,
      "summary",
      visibleNodes,
      reservations,
      viewport,
      defaultPosition?.offset ?? 0,
      showTechnicalDetails
    );
    if (!position) continue;
    reservations.push(position.bounds);
  }
}

function findStudioEdgeLabelPosition(
  graph: Graph,
  edge: GraphViewModelEdge,
  labelIndex: number,
  labelKind: StudioEdgeLabelKind,
  obstacles: readonly StudioLabelRect[],
  reserved: readonly StudioLabelRect[],
  viewport: StudioLabelRect,
  preferredOffset: number,
  showTechnicalDetails: boolean
): { position: StudioEdgeLabelPosition; bounds: StudioLabelRect } | undefined {
  const cell = graph.getCellById(edge.id);
  if (!cell?.isEdge()) return undefined;
  const view = graph.findViewByCell(cell) as unknown as StudioEdgeViewGeometry | null;
  const path = view?.container.querySelector<SVGPathElement>("path[marker-end]");
  const label = view?.container.querySelector<SVGGElement>(`.x6-edge-label[data-index="${labelIndex}"]`);
  const matrix = path?.getScreenCTM();
  if (!view || !path || !label || !matrix) return undefined;
  (view as unknown as { updateLabelPositions?: () => void }).updateLabelPositions?.();
  const length = path.getTotalLength();
  if (length <= 1) return undefined;
  const labelSize = label.getBoundingClientRect();
  const currentLabels = cell.getLabels();
  const currentPosition = currentLabels[labelIndex]?.position as StudioEdgeLabelPosition | undefined;
  const width = labelSize.width + 4;
  const nodeClearance = width > 80 ? 6 : 0;
  const collisionObstacles = obstacles.map((obstacle) => ({
    left: obstacle.left - nodeClearance,
    right: obstacle.right + nodeClearance,
    top: obstacle.top - nodeClearance,
    bottom: obstacle.bottom + nodeClearance
  }));
  // The rendered SVG text is the authoritative geometry. The estimate is only
  // useful before X6 has laid out a label; once labelsReady is true, using the
  // estimate can reserve several phantom lines and reject the clear positions
  // below a role node. Keep a conservative padding around the measured box.
  const height = labelSize.height + 8;
  const preferredFraction = Number.isFinite(currentPosition?.distance) ? currentPosition.distance : 0.5;
  const fractions = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0.05, 0.95, 0.02, 0.98];
  // Keep labels attached to their route. Long-range offsets avoid collisions
  // visually, but make a flow label read as if it belongs to another edge.
  const offsetRange = isCycleTopologyEdge(edge) ? 12 : 24;
  const offsets = [...new Set([
    preferredOffset,
    0,
    preferredOffset + offsetRange,
    preferredOffset - offsetRange,
    preferredOffset + 32,
    preferredOffset - 32
  ])];
  const candidates = fractions.flatMap((fraction) => {
    const distance = length * fraction;
    const point = path.getPointAtLength(distance);
    const before = path.getPointAtLength(Math.max(0, distance - 2));
    const after = path.getPointAtLength(Math.min(length, distance + 2));
    const screenPoint = new DOMPoint(point.x, point.y).matrixTransform(matrix);
    const tangentLength = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    // X6 positive offsets follow the path-local tangent rotated by +90 degrees.
    // Map that local normal through the screen CTM exactly once for collision scoring.
    const localNormal = {
      x: -(after.y - before.y) / tangentLength,
      y: (after.x - before.x) / tangentLength
    };
    const screenNormal = {
      x: matrix.a * localNormal.x + matrix.c * localNormal.y,
      y: matrix.b * localNormal.x + matrix.d * localNormal.y
    };
    return offsets.map((offset) => {
      const x = screenPoint.x + screenNormal.x * offset;
      const y = screenPoint.y + screenNormal.y * offset;
      return {
        position: { distance: fraction, offset },
        bounds: { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 },
        fraction,
        offset
      };
    });
  });
  const currentCandidate = currentPosition && candidates.find((candidate) =>
    candidate.position.distance === currentPosition.distance && candidate.position.offset === currentPosition.offset
  );
  const liveBounds = label.getBoundingClientRect();
  const calibration = currentCandidate && liveBounds.width > 0 && liveBounds.height > 0
    ? {
        x: liveBounds.left + liveBounds.width / 2 - (currentCandidate.bounds.left + currentCandidate.bounds.right) / 2,
        y: liveBounds.top + liveBounds.height / 2 - (currentCandidate.bounds.top + currentCandidate.bounds.bottom) / 2
      }
    : { x: 0, y: 0 };
  const calibratedCandidates = candidates.map((candidate) => ({
    ...candidate,
    bounds: {
      left: candidate.bounds.left + calibration.x,
      right: candidate.bounds.right + calibration.x,
      top: candidate.bounds.top + calibration.y,
      bottom: candidate.bounds.bottom + calibration.y
    }
  }));
  const intersects = (left: StudioLabelRect, right: StudioLabelRect) =>
    left.left < right.right && right.left < left.right && left.top < right.bottom && right.top < left.bottom;
  const predictedScore = (candidate: typeof calibratedCandidates[number]) =>
     collisionObstacles.filter((obstacle) => intersects(candidate.bounds, obstacle)).length * 10000 +
    reserved.filter((obstacle) => intersects(candidate.bounds, obstacle)).length * 1000 +
    (candidate.bounds.left < viewport.left || candidate.bounds.right > viewport.right ||
      candidate.bounds.top < viewport.top || candidate.bounds.bottom > viewport.bottom ? 10000 : 0) +
       Math.abs(candidate.fraction - preferredFraction) * 10 + Math.abs(candidate.offset - preferredOffset) * 0.01;
  const setPosition = (position: StudioEdgeLabelPosition): void => {
    const liveLabels = cell.getLabels();
    const livePosition = liveLabels[labelIndex]?.position as StudioEdgeLabelPosition | undefined;
    if (livePosition?.distance === position.distance && livePosition.offset === position.offset) return;
    // Update only the position field. setLabels() rebuilds every SVG label and
    // leaves locators observing a detached node during the positioning pass.
    // X6 treats a nested prop update as a transform-only label update, so the
    // label DOM remains stable while collision candidates are evaluated.
    cell.prop(["labels", String(labelIndex), "position"], position, { silent: true });
    const updatedView = graph.findViewByCell(cell) as unknown as StudioEdgeViewGeometry | null;
    updatedView?.updateLabelPositions?.();
  };
  const currentLabel = (): SVGGElement | null => {
    const currentView = graph.findViewByCell(cell) as unknown as StudioEdgeViewGeometry | null;
    return currentView?.container.querySelector<SVGGElement>(`.x6-edge-label[data-index="${labelIndex}"]`) ?? null;
  };
  const actualBounds = (): StudioLabelRect => {
    const measured = (currentLabel() ?? label).getBoundingClientRect();
    return {
      left: measured.left,
      right: measured.right,
      top: measured.top,
      bottom: measured.bottom
    };
  };
  const actualScore = (bounds: StudioLabelRect): number =>
    collisionObstacles.filter((obstacle) => intersects(bounds, obstacle)).length * 10000 +
    reserved.filter((obstacle) => intersects(bounds, obstacle)).length * 1000 +
    (bounds.left < viewport.left || bounds.right > viewport.right ||
      bounds.top < viewport.top || bounds.bottom > viewport.bottom ? 10000 : 0);
  const rankedCandidates = calibratedCandidates.slice().sort((left, right) => predictedScore(left) - predictedScore(right));
  if (!rankedCandidates.length) return undefined;
  const firstCandidate = rankedCandidates[0];
  setPosition(firstCandidate.position);
  const firstBounds = actualBounds();
  const firstScore = actualScore(firstBounds);
  if (firstScore === 0) return { position: firstCandidate.position, bounds: firstBounds };
  let selected: { candidate: typeof rankedCandidates[number]; bounds: StudioLabelRect; score: number } = {
    candidate: firstCandidate,
    bounds: firstBounds,
    score: firstScore
  };
  for (const candidate of rankedCandidates.slice(1, 16)) {
    setPosition(candidate.position);
    const bounds = actualBounds();
    const score = actualScore(bounds);
    if (score < selected.score) selected = { candidate, bounds, score };
    if (score === 0) break;
  }
  setPosition(selected.candidate.position);
  return { position: selected.candidate.position, bounds: selected.bounds };
}

function studioEdgeLabels(
  edge: GraphViewModelEdge,
  positions?: StudioEdgeLabelPositions,
  showTechnicalDetails = true
): Edge.Metadata["labels"] {
  const dark = isDarkTheme();
  const labels: NonNullable<Edge.Metadata["labels"]> = [];
  const summaryLabel = formatStudioEdgeDisplayLabel(edge, showTechnicalDetails);
  const topologyLabel = formatStudioEdgeTopologyLabel(edge);
  const hasWrappedSummaryLabel = estimateStudioEdgeSummaryLabelWidth(summaryLabel) > STUDIO_EDGE_SUMMARY_LABEL_MAX_WIDTH;
  const inlineTopologyLabel = hasWrappedSummaryLabel ? formatStudioEdgeTopologyLabel(edge) : "";
  const renderedSummaryLabel = inlineTopologyLabel ? `${inlineTopologyLabel} ${summaryLabel}` : summaryLabel;
  const summaryLabelHeight = Math.ceil(
    estimateStudioEdgeSummaryLabelWidth(renderedSummaryLabel) / STUDIO_EDGE_SUMMARY_LABEL_MAX_WIDTH
  ) * 20 + 12;
  const separateTopologyLabel = topologyLabel && !hasWrappedSummaryLabel;
  const topologyLabelOffset = 15;
  const summaryLabelOffset = separateTopologyLabel ? 9 : 0;
  const summaryPosition = positions?.summary ?? {
    distance: hasWrappedSummaryLabel ? 0.8 : 0.5,
    offset: summaryLabelOffset
  };
  const isCycle = isCycleTopologyEdge(edge);
  if (separateTopologyLabel) {
    labels.push({
      position: {
        distance: positions?.topology?.distance ?? 0.5,
        offset: positions?.topology?.offset ?? -topologyLabelOffset
      },
      markup: [
        { tagName: "rect", selector: "body", className: "studio-edge-label-body studio-edge-topology-body" },
        { tagName: "text", selector: "label", className: "studio-edge-topology-label" }
      ],
      attrs: {
        label: {
          text: topologyLabel,
          fill: isCycle ? (dark ? "#7dd3fc" : "#0f594b") : (dark ? "#e2e8f0" : "#274c5e"),
          fontSize: 10,
          fontWeight: 700,
          textAnchor: "middle",
          textVerticalAnchor: "middle"
        },
        body: {
          ref: "label",
          refWidth: "100%",
          refWidth2: 10,
          refHeight: "100%",
          refHeight2: 4,
          refX: -5,
          refY: -2,
          fill: isCycle ? (dark ? "#122b3a" : "#e6f7f3") : (dark ? "#1a283d" : "#eef4f7"),
          stroke: isCycle ? (dark ? "#38bdf8" : "#1b7662") : (dark ? "#64748b" : "#7fa5b6"),
          strokeWidth: 1.15,
          rx: 8,
          ry: 8
        }
      }
    });
  }
  labels.push({
    markup: [
      { tagName: "rect", selector: "body", className: "studio-edge-label-body" },
      { tagName: "text", selector: "label" }
    ],
    position: {
      distance: summaryPosition.distance,
      offset: summaryPosition.offset
    },
    attrs: {
      label: {
        text: renderedSummaryLabel,
        fill: dark ? "#e5eefb" : "#33483f",
        fontSize: 10,
        textWrap: {
          width: STUDIO_EDGE_SUMMARY_LABEL_MAX_WIDTH,
          height: summaryLabelHeight,
          ellipsis: false
        }
      },
      body: {
        fill: studioEdgeSemanticBg(edge, dark),
        stroke: studioEdgeSemanticColor(edge, dark),
        strokeWidth: 1.4,
        rx: 5,
        ry: 5
      }
    }
  });
  if (edge.diagnostic) {
    labels.push({
      position: {
        distance: 0.82,
        offset: -16
      },
      attrs: {
        label: {
          text: diagnosticBadgeText(edge.diagnostic.severity),
          fill: "#f8fafc",
          fontSize: 10,
          fontWeight: 700
        },
        body: {
          fill: edge.diagnostic.severity === "error" ? "#c9674b" : "#bc8b39",
          stroke: edge.diagnostic.severity === "error" ? "#f87171" : "#fbbf24",
          strokeWidth: 1
        }
      },
      markup: [
        { tagName: "rect", selector: "body" },
        { tagName: "text", selector: "label" }
      ]
    });
  }
  return labels;
}

function studioEdgeAttrs(edge: GraphViewModelEdge): Edge.Metadata["attrs"] {
  const stroke = edgeStroke(edge);
  const loopEdge = isLoopEdge(edge);
  return {
    line: {
      stroke,
      strokeWidth: loopEdge ? 2.2 : edge.participatesInJoin ? 2.4 : 1.7,
      strokeDasharray: loopEdge ? "7 5" : "",
      strokeLinecap: "round",
      targetMarker: {
        name: "block",
        width: loopEdge ? 14 : 12,
        height: loopEdge ? 10 : 9,
        fill: stroke,
        stroke,
        strokeWidth: 1
      }
    }
  };
}

function updateStudioEdge(
  cell: Edge,
  edge: GraphViewModelEdge,
  routing?: StudioEdgeRouting,
  labelPosition?: StudioEdgeLabelPosition,
  showTechnicalDetails = true
): void {
  cell.setData({ studioEdge: edge });
  const nextSource = routing?.source ?? { cell: edge.source };
  const nextTarget = routing?.target ?? { cell: edge.target };
  if (JSON.stringify(cell.getSource()) !== JSON.stringify(nextSource)) cell.setSource(nextSource);
  if (JSON.stringify(cell.getTarget()) !== JSON.stringify(nextTarget)) cell.setTarget(nextTarget);
  const nextLabels = studioEdgeLabels(edge, labelPosition, showTechnicalDetails);
  const labelSignature = studioEdgeLabelSignature(edge, showTechnicalDetails);
  // Projection refreshes are frequent (resize, theme, runtime overlay). Keep
  // existing label nodes and their collision-calculated positions when the
  // label content is unchanged; setLabels() otherwise rebuilds every SVG node.
  if (studioEdgeLabelSignatureByCell.get(cell) !== labelSignature) {
    cell.setLabels(nextLabels);
    studioEdgeLabelSignatureByCell.set(cell, labelSignature);
  }
  cell.attr(studioEdgeAttrs(edge));
  const nextRouter = routing?.router ?? STUDIO_EDGE_ORTH_ROUTER;
  const nextVertices = routing?.vertices ?? [];
  const nextConnector = routing?.connector ?? STUDIO_EDGE_CONNECTOR;
  if (JSON.stringify(cell.getRouter()) !== JSON.stringify(nextRouter)) cell.setRouter(nextRouter);
  if (JSON.stringify(cell.getVertices()) !== JSON.stringify(nextVertices)) cell.setVertices(nextVertices);
  if (JSON.stringify(cell.getConnector()) !== JSON.stringify(nextConnector)) cell.setConnector(nextConnector);
}
