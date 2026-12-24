import { test, expect } from "@playwright/test";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { startVisualizationServer } from "../dist/visualizer/server.js";

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

async function setWorkbenchView(page: import("@playwright/test").Page, view: "bridge" | "source"): Promise<void> {
  const toggle = page.locator("[data-workbench-view-toggle]").last();
  await expect(toggle).toBeVisible();
  if (await toggle.getAttribute("data-workbench-view") !== view) {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute("data-workbench-view", view);
}

async function seedProject(workdir: string): Promise<void> {
  const repoRoot = process.cwd();
  await mkdir(path.resolve(workdir, ".ogs"), { recursive: true });
  await symlink(path.resolve(repoRoot, "og-roles"), path.resolve(workdir, "og-roles"), "dir");
  for (const file of [
    "runtime.json",
    "execution-bindings.json",
    "model-catalog.json",
    "laws.json",
    "user-profile.json"
  ]) {
    await symlink(path.resolve(repoRoot, ".ogs", file), path.resolve(workdir, ".ogs", file));
  }
  await writeFile(path.resolve(workdir, ".ogs", "capability-previews.json"), JSON.stringify({
    ogsContractVersion: 2,
    schemaVersion: 1,
    refreshedAt: "2026-11-16T00:00:00.000Z",
    backends: [{
      backendId: "codex",
      modelId: "gpt-6-luna",
      readiness: "ready",
      nativeTools: { status: "ready", verifiedTools: ["apply_patch", "exec_command"] }
    }]
  }, null, 2), "utf8");
  await writeFile(
    path.resolve(workdir, ".ogs", "project.json"),
    JSON.stringify({ projectId: "viz.studio.graph", createdAt: "2026-04-30T00:00:00.000Z" }, null, 2),
    "utf8"
  );
  await writeFile(
    path.resolve(workdir, "system.mmd"),
    [
      "flowchart TD",
      "%% system.id=viz.studio.graph",
      "%% system.version=1.0.0",
      "%% law.global=law.minimal.base",
      "start[开始] -->|START| analyst[Role:demo-analyst]",
      "analyst[Role:demo-analyst] -->|READY| end[结束]",
      ""
    ].join("\n"),
    "utf8"
  );
}

async function seedReviewProject(workdir: string): Promise<void> {
  await seedProject(workdir);
  await writeFile(
    path.resolve(workdir, "system.mmd"),
    [
      "flowchart TD",
      "%% system.id=viz.studio.graph",
      "%% system.version=1.0.0",
      "%% law.global=law.minimal.base",
      "%% review.mode.demo-analyst=required",
      "%% review.timeout.demo-analyst=3600",
      "%% review.timeout.action.demo-analyst=pause",
      "%% review.rework.target.demo-analyst=demo-analyst",
      "%% review.rework.max.demo-analyst=2",
      "%% review.terminate.scope.demo-analyst=branch",
      "start[开始] -->|START| analyst[Role:demo-analyst]",
      "analyst[Role:demo-analyst] -->|READY| end[结束]",
      ""
    ].join("\n"),
    "utf8"
  );
}

async function seedCyclicProject(workdir: string): Promise<void> {
  await seedProject(workdir);
  await writeFile(
    path.resolve(workdir, "system.mmd"),
    [
      "flowchart TD",
      "%% system.id=viz.studio.graph",
      "%% system.version=1.0.0",
      "%% law.global=law.minimal.base",
      "%% loop.max.demo-analyst=3",
      "start[开始] -->|START| analyst[Role:demo-analyst]",
      "analyst[Role:demo-analyst] -->|READY| intake[Role:demo-intake]",
      "intake[Role:demo-intake] -->|READY| analyst[Role:demo-analyst]",
      "intake[Role:demo-intake] -->|READY| end[结束]",
      ""
    ].join("\n"),
    "utf8"
  );
}

async function seedContractProject(workdir: string): Promise<void> {
  await seedProject(workdir);
  const contractsDir = path.resolve(workdir, ".ogs/contracts");
  await mkdir(contractsDir, { recursive: true });
  await writeFile(path.resolve(contractsDir, "handoff.contracts.json"), JSON.stringify({
    version: 1,
    contracts: [{
      id: "analyst.input.v1",
      kind: "role_input",
      match: { roleId: "demo-analyst" },
      schema: "analyst-input.schema.json",
      onViolation: "FAIL"
    }]
  }, null, 2), "utf8");
  await writeFile(path.resolve(contractsDir, "analyst-input.schema.json"), JSON.stringify({
    type: "object",
    properties: { request: { type: "string" } },
    required: ["request"],
    additionalProperties: false
  }, null, 2), "utf8");
  await writeFile(path.resolve(workdir, "system.mmd"), [
    "flowchart TD",
    "%% system.id=viz.studio.contracts",
    "%% system.version=1.0.0",
    "%% law.global=law.minimal.base",
    "%% context.map.demo-analyst.request=global.task",
    "%% handoff.mode=transition",
    "%% handoff.contracts=.ogs/contracts/handoff.contracts.json",
    "start[开始] -->|START| analyst[Role:demo-analyst]",
    "analyst[Role:demo-analyst] -->|READY| intake[Role:demo-intake]",
    "intake[Role:demo-intake] -->|READY| end[结束]",
    ""
  ].join("\n"), "utf8");
}

async function seedConditionalProject(workdir: string): Promise<void> {
  await seedProject(workdir);
  await mkdir(path.resolve(workdir, ".ogs/contracts"), { recursive: true });
  await writeFile(path.resolve(workdir, ".ogs/contracts/state.json"), JSON.stringify({ version: "2", type: "object" }), "utf8");
  await writeFile(path.resolve(workdir, ".ogs/semantics.yaml"), [
    "ogsContractVersion: 2",
    "version: '2'",
    "system:",
    "  systemId: viz.studio.graph",
    "  systemVersion: 1.0.0",
    "state:",
    "  schema: contracts/state.json",
    "roles: {}",
    "routes: []",
    ""
  ].join("\n"), "utf8");
}

async function startBrowserCompatibleVisualizationServer(workdir: string) {
  const browserBlockedPorts = new Set([6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697, 10080]);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
    const port = Number(new URL(started.url).port);
    if (!browserBlockedPorts.has(port)) return started;
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
  throw new Error("Could not allocate a browser-compatible visualizer port");
}

async function seedComplexMappingProject(workdir: string): Promise<void> {
  await seedProject(workdir);
  await writeFile(path.resolve(workdir, "system.mmd"), [
    "flowchart TD",
    "%% system.id=viz.studio.mapping-uat",
    "%% system.version=1.0.0",
    "%% law.global=law.minimal.base",
    "%% join.mode.test-operator=all_of",
    "%% join.sources.test-operator=demo-analyst,demo-intake",
    "start[开始] -->|START| intake[Role:demo-intake]",
    "intake[Role:demo-intake] -->|READY| analyst[Role:demo-analyst]",
    "intake[Role:demo-intake] -->|READY| reviewer[Role:test-operator]",
    "analyst[Role:demo-analyst] -->|READY| reviewer[Role:test-operator]",
    "reviewer[Role:test-operator] -->|READY| end[结束]",
    ""
  ].join("\n"), "utf8");
}

async function dragStudioPort(page, sourceRoleId: string, targetRoleId: string): Promise<void> {
  const sourcePort = page.locator(
    `#studio-graph-root [data-cell-id="${sourceRoleId}"] [data-studio-port="out"]`
  ).first();
  const targetPort = page.locator(
    `#studio-graph-root [data-cell-id="${targetRoleId}"] [data-studio-port="in"]`
  ).first();
  await expect(sourcePort).toBeVisible();
  await expect(targetPort).toBeVisible();
  await sourcePort.scrollIntoViewIfNeeded();
  await targetPort.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  const sourceBox = await sourcePort.boundingBox();
  const targetBox = await targetPort.boundingBox();
  expect(sourceBox).toBeTruthy();
  expect(targetBox).toBeTruthy();
  if (!sourceBox || !targetBox) return;
  await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 8 });
  await page.mouse.up();
}

async function dragStudioConnectPort(page, sourceRoleId: string, targetRoleId: string, rootSelector = "#studio-graph-root"): Promise<void> {
  const sourcePort = page.locator(`${rootSelector} [data-cell-id="${sourceRoleId}"] [data-studio-connect-port]`).first();
  const targetPort = page.locator(`${rootSelector} [data-cell-id="${targetRoleId}"] [data-studio-connect-port]`).first();
  await expect(sourcePort).toHaveCount(1);
  await expect(targetPort).toHaveCount(1);
  await sourcePort.scrollIntoViewIfNeeded();
  await targetPort.scrollIntoViewIfNeeded();
  const sourceBox = await sourcePort.boundingBox();
  const targetBox = await targetPort.boundingBox();
  expect(sourceBox).toBeTruthy();
  expect(targetBox).toBeTruthy();
  if (!sourceBox || !targetBox) return;
  await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 8 });
  await expect.poll(async () => page.locator(`${rootSelector} [data-cell-id="${targetRoleId}"] [data-studio-connect-port]`).evaluateAll((ports) =>
    ports.map((port) => getComputedStyle(port).opacity)
  )).toEqual(["1", "1", "1", "1"]);
  await page.mouse.up();
}

async function waitForStudioCell(page, cellId: string): Promise<void> {
  await expect(page.locator(`#studio-graph-root [data-cell-id="${cellId}"]`).first()).toBeVisible({ timeout: 10000 });
}

async function expectStudioCellPulse(page, cellId: string): Promise<void> {
  await expect.poll(async () => page.evaluate((targetCellId) => {
    const cell = document.querySelector(`[data-cell-id="${targetCellId}"]`);
    return cell?.classList.contains("is-selection-focus-pulse") ?? false;
  }, cellId), { timeout: 3000 }).toBe(true);
}

async function resolveLifecycleTabName(page, names: string[]): Promise<string> {
  for (const name of names) {
    if (await page.getByRole("tab", { name }).count()) {
      return name;
    }
  }
  throw new Error(`No lifecycle tab found for: ${names.join(", ")}`);
}

async function expectDockedSelectionAligned(page): Promise<void> {
  await expect.poll(async () => page.evaluate(() => {
    const root = document.getElementById("studio-graph-root");
    const dialog = document.querySelector(".studio-selection-overlay .studio-selection-dialog");
    if (!root || !dialog) {
      return false;
    }
    const rootBox = root.getBoundingClientRect();
    const dialogBox = dialog.getBoundingClientRect();
    const topDelta = Math.abs(Math.round(rootBox.top - dialogBox.top));
    const bottomDelta = Math.abs(Math.round(rootBox.bottom - dialogBox.bottom));
    return topDelta <= 8 && bottomDelta <= 8 && dialogBox.left >= rootBox.right - 1;
  })).toBe(true);
}

test("Studio Bridge renders and edits through the real graph workspace", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-x6-"));
  await seedProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  test.info().annotations.push({ type: "server", description: started.url });
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    const releaseTabName = await resolveLifecycleTabName(page, ["Validate & Release", "Release"]);
    const runTabName = await resolveLifecycleTabName(page, ["Operate", "Run"]);
    await expect(page.locator("#console-panel-project")).toBeVisible();
    await expect(page.locator("#console-panel-project > article > header").getByRole("heading", { name: "Project Overview" })).toBeVisible();
    await expect(page.locator("#console-panel-project").getByRole("heading", { name: "Project Overview" })).toHaveCount(1);
    await expect(page.locator("body")).not.toHaveClass(/show-run-sidebar/);
    await expect(page.locator("#sidebar")).toBeHidden();
    await expect(page.locator("#sidebar-toggle")).toBeHidden();
    await page.evaluate(() => {
      const client = (window as any).OGSVisualizerClient;
      const original = client.mountStudioX6Bridge;
      (window as any).__studioMountCalls = 0;
      client.mountStudioX6Bridge = function patchedMountStudioX6Bridge(root: HTMLElement, options: unknown) {
        (window as any).__studioMountCalls += 1;
        return original.call(this, root, options);
      };
    });
    await page.getByRole("tab", { name: designTabName }).click();
    await expect(page.locator("#workbench-status")).toContainText("validation ok");
    const globalStatusBar = page.locator("footer.status-bar.global-status");
    const workbenchViewSlot = globalStatusBar.locator("#global-status-context");
    const viewToggle = workbenchViewSlot.locator("[data-workbench-view-toggle]");
    await expect(globalStatusBar).toBeVisible();
    await expect(workbenchViewSlot).toBeVisible();
    await expect(viewToggle).toBeVisible();
    await setWorkbenchView(page, "source");
    await setWorkbenchView(page, "bridge");
    await setWorkbenchView(page, "bridge");

    await expect(page.locator("body")).not.toHaveClass(/show-run-sidebar/);
    await expect(page.locator("#sidebar")).toBeHidden();
    await expect(page.locator("#sidebar-toggle")).toBeHidden();
    await expect.poll(async () => page.evaluate(() => {
      const app = document.querySelector(".app");
      const sidebar = document.getElementById("sidebar");
      const content = document.querySelector(".shell.content");
      if (!app || !sidebar || !content) return null;
      return {
        appColumnCount: getComputedStyle(app).gridTemplateColumns.split(" ").filter(Boolean).length,
        sidebarDisplay: getComputedStyle(sidebar).display,
        contentLeft: Math.round(content.getBoundingClientRect().left)
      };
    })).toEqual({
      appColumnCount: 1,
      sidebarDisplay: "none",
      contentLeft: 0
    });
    await expect(page.locator("#studio-graph-root")).toBeVisible();
    await expect(page.locator("[data-studio-graph-layout]")).toHaveValue("flow");
    await waitForStudioCell(page, "demo-analyst");
    await expect.poll(async () => page.evaluate(() => {
      const left = document.querySelector('#studio-graph-root [data-cell-id="__system_start__"]')?.getBoundingClientRect();
      const role = document.querySelector('#studio-graph-root [data-cell-id="demo-analyst"]')?.getBoundingClientRect();
      const right = document.querySelector('#studio-graph-root [data-cell-id="__system_end__"]')?.getBoundingClientRect();
      return Boolean(left && role && right && left.right < role.left && role.right < right.left);
    })).toBe(true);
    await expect.poll(async () => page.evaluate(() => {
      const root = document.getElementById("studio-graph-root");
      const paths = Array.from(root?.querySelectorAll<SVGPathElement>('path[marker-end]') ?? []);
      const pointDistance = (point: DOMPoint, box: DOMRect) => {
        const distances = [];
        if (point.y >= box.top && point.y <= box.bottom) distances.push(Math.abs(point.x - box.left), Math.abs(point.x - box.right));
        if (point.x >= box.left && point.x <= box.right) distances.push(Math.abs(point.y - box.top), Math.abs(point.y - box.bottom));
        return Math.min(...distances, Number.POSITIVE_INFINITY);
      };
      const endpointDistance = (id: string) => {
        const box = root?.querySelector<HTMLElement>(`[data-cell-id="${id}"]`)?.getBoundingClientRect();
        if (!box) return Number.POSITIVE_INFINITY;
        return Math.min(...paths.flatMap((path) => {
          const matrix = path.getScreenCTM();
          if (!matrix) return [];
          return [0, path.getTotalLength()].map((distance) => {
            const point = path.getPointAtLength(distance);
            return pointDistance(new DOMPoint(point.x, point.y).matrixTransform(matrix), box);
          });
        }));
      };
      return {
        // X6 scales the semantic clearance with the fitted graph viewport.
        start: endpointDistance("__system_start__") <= 5,
        end: endpointDistance("__system_end__") <= 5
      };
    })).toEqual({ start: true, end: true });
    await page.locator('[data-studio-side-tab="structure"]').click();
    await expect(page.locator(".studio-system-settings")).toBeVisible();
    await expect(page.locator(".studio-contract-editor")).toBeVisible();
    const settingsSummary = page.locator(".studio-system-settings > summary");
    const contractsSummary = page.locator(".studio-contract-editor > summary");
    await expect(settingsSummary).toHaveCSS("font-size", "13px");
    await expect(settingsSummary).toHaveCSS("font-weight", "600");
    await expect(contractsSummary).toHaveCSS("font-size", "13px");
    await expect(contractsSummary).toHaveCSS("font-weight", "600");
    await expect(page.locator(".studio-system-settings .field input").first()).toHaveCSS("min-height", "32px");
    await expect(page.locator(".studio-system-settings .field select").first()).toHaveCSS("min-height", "32px");
    await expect(page.locator(".studio-system-settings .form-grid").first()).toHaveCSS("gap", "6px");
    await expect(page.locator(".studio-system-settings .field > span").first()).toHaveCSS("font-size", "11px");
    await expect(page.locator("[data-system-settings-save]")).toHaveCSS("min-height", "32px");
    const optionColors = await page.locator(".studio-system-settings select option").first().evaluate((option) => {
      const style = getComputedStyle(option);
      return { color: style.color, backgroundColor: style.backgroundColor };
    });
    expect(optionColors).toEqual({ color: "rgb(36, 59, 50)", backgroundColor: "rgb(255, 255, 255)" });
    await page.locator(".studio-system-settings summary").click();
    await page.locator("[data-system-setting='systemVersion']").fill("2.0.0");
    await page.locator("[data-system-settings-save]").click();
    const authoringDraftPath = path.resolve(workdir, ".ogs/studio/system.authoring.json");
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      system: { systemVersion: "2.0.0" }
    });
    const browseFilter = page.locator('[data-studio-bridge-filter="1"]');
    await browseFilter.fill("demo");
    await page.locator('[data-studio-role-id="demo-analyst"]').click();
    const selectedRoleNode = page.locator('#studio-graph-root [data-cell-id="demo-analyst"]');
    await expect(selectedRoleNode).toHaveClass(/is-selection-active/);
    await expect.poll(() => selectedRoleNode.locator(".studio-node-body").evaluate((body) => ({
      stroke: getComputedStyle(body).stroke,
      strokeWidth: getComputedStyle(body).strokeWidth
    }))).toEqual({ stroke: "rgb(21, 128, 61)", strokeWidth: "4.5px" });
    await page.evaluate(() => { document.documentElement.dataset.visualizerTheme = "dark"; });
    await expect.poll(() => selectedRoleNode.locator(".studio-node-body").evaluate((body) => ({
      stroke: getComputedStyle(body).stroke,
      fill: getComputedStyle(body).fill,
      strokeWidth: getComputedStyle(body).strokeWidth
    }))).toEqual({ stroke: "rgb(74, 222, 128)", fill: "rgb(18, 59, 39)", strokeWidth: "4.5px" });
    await page.evaluate(() => { document.documentElement.dataset.visualizerTheme = "light"; });
    await expect(page.locator('[data-studio-selection-panel="structure"]')).toBeVisible();
    const roleEditor = page.locator('[data-studio-selection-inline-editor] [data-role-config-editor="demo-analyst"]');
    await expect(roleEditor).toBeVisible();
    await expect(page.locator("[data-flow-config-field='targetContextMap']")).toHaveCount(0);
    const contextRows = roleEditor.locator("[data-context-map-row]");
    await roleEditor.locator("[data-context-map-add]").click();
    await expect(contextRows).toHaveCount(1);
    await roleEditor.locator("[data-context-map-target]").last().fill("request");
    await roleEditor.locator("[data-context-map-selector]").last().selectOption("global.task");
    await expect(roleEditor.locator("[data-context-map-optional]").last()).toBeDisabled();
    await expect(roleEditor.locator("[data-context-map-optional]").last()).toHaveCSS("width", "16px");
    await expect(roleEditor.locator("[data-context-map-optional]").last()).toHaveCSS("height", "16px");
    await expect(roleEditor.locator("[data-context-map-optional]").last()).toHaveCSS("accent-color", "rgb(56, 189, 248)");
    await roleEditor.locator("[data-context-map-add]").click();
    await expect(contextRows).toHaveCount(2);
    await roleEditor.locator("[data-context-map-target]").last().fill("reviewNote");
    await roleEditor.locator("[data-context-map-selector]").last().selectOption("global.human_review.current.comment");
    await expect(roleEditor.locator("[data-context-map-optional]").last()).toBeEnabled();
    await roleEditor.locator("[data-context-map-optional]").last().check();
    await expect(page.locator("[data-role-config-save='demo-analyst']")).toHaveAttribute("data-bound-role-config-save", "true");
    await page.locator("[data-role-config-save='demo-analyst']").click();
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "demo-analyst": { contextMap: {
        request: "global.task",
        reviewNote: "global.human_review.current.comment?"
      } } }
    });
    await expect(page.locator('[data-studio-selection-inline-editor] [data-studio-open-system-settings]')).toBeVisible();
    await expect(page.locator('[data-studio-side-tab="structure"]')).toHaveAttribute("aria-pressed", "true");
    await expectStudioCellPulse(page, "demo-analyst");
    await page.locator("[data-studio-selection-back]").click();
    await expect(page.locator('[data-studio-selection-panel="structure"]')).toBeVisible();
    await expect(page.locator('[data-studio-bridge-filter="1"]')).toHaveValue("demo");
    const firstFilteredFlow = page.locator('[data-studio-flow-key]').first();
    await firstFilteredFlow.click();
    await expect(page.locator('[data-studio-selection-panel="structure"]')).toBeVisible();
    await expect(page.locator('[data-studio-selection-inline-editor] .studio-system-settings')).toHaveCount(0);
    await expect(page.locator('[data-studio-selection-inline-editor] [data-studio-open-system-settings]')).toBeVisible();
    await expect(page.locator('[data-studio-selection-inline-editor] [data-flow-config-editor]')).toBeVisible();
    await page.locator('[data-studio-selection-inline-editor] [data-studio-open-system-settings]').click();
    await expect(page.locator(".studio-system-settings")).toBeVisible();
    await expect(page.locator(".studio-contract-editor")).toBeVisible();
    await expect(page.locator('[data-studio-side-tab="structure"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-studio-bridge-filter="1"]')).toHaveValue("demo");
    await page.locator('[data-studio-bridge-filter="1"]').fill("");
    const graphViewport = page.locator("#studio-graph-root .x6-graph-svg-viewport");
    const viewportBeforeWheel = await graphViewport.getAttribute("transform");
    const graphBox = await page.locator("#studio-graph-root [data-studio-graph-canvas]").boundingBox();
    expect(graphBox).toBeTruthy();
    if (graphBox) {
      await page.mouse.move(graphBox.x + graphBox.width / 2, graphBox.y + graphBox.height / 2);
      await page.mouse.wheel(0, -320);
      await expect.poll(() => graphViewport.getAttribute("transform")).not.toBe(viewportBeforeWheel);
    }
    await expectDockedSelectionAligned(page);
    await expect(page.getByText(/\bX6\b/)).toHaveCount(0);
    await expect(page.locator('#studio-graph-root .studio-graph-toolbar')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="reset-view"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="fullscreen"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="add-role"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="add-edge"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="chat-generate"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="validate"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="save"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-minimap]')).toBeVisible();
    await expect(page.locator("#studio-bridge-generate")).toHaveCount(0);
    await expect(page.locator("[data-studio-bridge-fullscreen]")).toHaveCount(0);
    await expect(page.locator("#studio-bridge-save")).toHaveCount(0);
    await expect(page.locator("#build-generate-mermaid")).toHaveCount(0);
    await expect(page.locator("#build-validate")).toHaveCount(0);
    await expect(page.locator("#build-save")).toHaveCount(0);
    await expect(page.locator("#build-dry-run")).toHaveCount(0);
    const debugPanel = page.locator('[data-studio-selection-panel="debug"]');
    await expect(page.locator('[data-studio-side-tab="debug"]')).toBeVisible();
    await page.locator('[data-studio-side-tab="debug"]').click();
    await expect(debugPanel).toBeVisible();
    await expect(debugPanel.locator("#workbench-run-input")).toBeVisible();
    await expect(debugPanel.locator("#workbench-run-runtime-path")).toBeHidden();
    await debugPanel.locator("details").first().locator("summary").click();
    await expect(debugPanel.locator("#workbench-run-runtime-path")).toBeVisible();
    await expect(debugPanel.locator("#workbench-run-user-profile-path")).toBeVisible();
    await expect(debugPanel.locator("#workbench-run-laws-path")).toBeVisible();
    await expect(debugPanel).toContainText(/Start a dry run|启动试运行/);
    await expectDockedSelectionAligned(page);
    await setWorkbenchView(page, "source");
    await expect(page.locator("#workbench-editor")).toBeVisible();
    await expect(page.locator("#workbench-editor")).toContainText("demo-analyst");
    await setWorkbenchView(page, "bridge");
    await waitForStudioCell(page, "demo-analyst");
    await page.locator('#studio-graph-root [data-studio-graph-action="fullscreen"]').click();
    await expect(page.locator("[data-studio-canvas-shell]")).toHaveClass(/is-fullscreen/);
    await waitForStudioCell(page, "demo-analyst");
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-studio-canvas-shell]")).not.toHaveClass(/is-fullscreen/);
    await expect(page.getByRole("tab", { name: designTabName })).toBeVisible();
    await expect(page.getByRole("tab", { name: releaseTabName })).toBeVisible();
    await expect(page.locator("#console-panel-build")).toBeVisible();
    await expect(page.locator("#build-project-summary")).toHaveCount(0);
    await expect(page.locator("#console-panel-build").getByRole("heading", { name: "Project Overview" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Project Readiness" })).toHaveCount(0);
    await expect(page.locator("#action-form-section")).toBeHidden();
    await page.getByRole("tab", { name: releaseTabName }).click();
    await expect(page.locator("#release-gate")).toContainText("Release gate");
    await expect(page.locator("#release-gate")).toContainText("Quality signals");
    await expect(page.locator("#release-gate")).toContainText("Evidence and export scope");
    await page.getByRole("tab", { name: designTabName }).click();
    await expect(page.locator("#studio-graph-root")).toBeVisible();
    await expect(page.locator("[data-studio-selection-dialog]")).toContainText(/Configuration|配置/);
    await expect(page.locator('[data-studio-side-tab="structure"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-studio-bridge-filter]")).toBeVisible();
    await expect(page.locator("[data-studio-bridge-list-mode]")).toBeVisible();
    const roleListSection = page.locator("[data-studio-role-list-section]");
    const flowListSection = page.locator("[data-studio-flow-list-section]");
    await expect(roleListSection).not.toHaveAttribute("open", "");
    await expect(flowListSection).not.toHaveAttribute("open", "");
    const roleSummary = roleListSection.locator("summary");
    await expect(roleSummary).toBeVisible();
    await roleSummary.click();
    await expect(roleListSection).toHaveAttribute("open", "");
    await expect(roleListSection.locator("[data-studio-role-id]").first()).toBeVisible();
    await flowListSection.locator("summary").click();
    await expect(flowListSection).toHaveAttribute("open", "");
    await expect(flowListSection.locator("[data-studio-flow-key]").first()).toBeVisible();
    await expect(page.locator("[data-studio-selection-panel=\"structure\"]")).toContainText(/Roles · participants|角色 · 参与者/);
    await expect(page.locator("[data-studio-selection-panel=\"structure\"]")).toContainText(/Flows · handoffs|流转 · 任务交接/);
    const retrievalControlBoxes = await Promise.all([
      page.locator("[data-studio-bridge-filter]").boundingBox(),
      page.locator("[data-studio-bridge-list-mode]").boundingBox()
    ]);
    expect(retrievalControlBoxes[1].y).toBeGreaterThanOrEqual(retrievalControlBoxes[0].y + retrievalControlBoxes[0].height);
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="validate"]')).toBeVisible();
    await expect(page.locator(".toolbar-group").filter({ hasText: "validation ok" }).first()).toBeVisible();

    const addRoleButton = page.locator('#studio-graph-root [data-studio-graph-action="add-role"]');
    await expect(addRoleButton).toBeEnabled();
    await addRoleButton.click();
    await page.locator('#studio-graph-root [data-cell-id="__studio_pending_role__"]').click();
    const addRoleForm = page.locator('form[data-studio-command-form="add-role"]');
    await expect(addRoleForm).toBeVisible();
    await addRoleForm.locator('input[name="mode"][value="custom"]').check();
    await addRoleForm.locator('input[name="roleId"]').fill("new-role");
    await addRoleForm.locator('input[name="title"]').fill("需求分析");
    const modelSelect = addRoleForm.locator('select[name="modelRef"]');
    if (await modelSelect.count()) {
      const modelValues = await modelSelect.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value).filter(Boolean));
      if (modelValues[0]) await modelSelect.selectOption(modelValues[0]);
    }
    await addRoleForm.locator('button[type="submit"]').click();
    await expect(page.locator("#studio-graph-root")).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-cell-id="new-role"]').first()).toBeVisible();
    await expect(page.locator("#studio-graph-root")).toContainText("需求分析");
    const addEdgeButton = page.locator('#studio-graph-root [data-studio-graph-action="add-edge"]');
    await addEdgeButton.click();
    await expect(addEdgeButton).toHaveAttribute("aria-pressed", "true");
    const sourcePorts = page.locator('#studio-graph-root [data-cell-id="new-role"] [data-studio-connect-port]');
    await expect(sourcePorts).toHaveCount(4);
    await expect(page.locator('#studio-graph-root [data-cell-id="new-role"]')).toHaveClass(/is-relationship-source/);
    const edgeCountBeforeConnect = await page.locator("#studio-graph-root .x6-edge").count();
    await dragStudioConnectPort(page, "new-role", "demo-analyst");
    await expect.poll(() => page.locator("#studio-graph-root .x6-edge").count()).toBe(edgeCountBeforeConnect + 1);
    const newFlowEditor = page.locator(".studio-flow-config-editor");
    await expect(newFlowEditor).toBeVisible();
    await expect(newFlowEditor.locator('[data-flow-config-field="eventType"]')).toHaveValue("READY");
    await expect(newFlowEditor.locator('[data-flow-config-field="label"]')).toBeVisible();
    await expect(newFlowEditor.locator("[data-flow-config-delete]")).toBeVisible();
    await expect(addEdgeButton).toHaveAttribute("aria-pressed", "false");
    await newFlowEditor.locator("[data-flow-config-delete]").click();
    await expect.poll(() => page.locator("#studio-graph-root .x6-edge").count()).toBe(edgeCountBeforeConnect);

    let appliedProposalAuthoring: any = null;
    let appliedProposalCanvas: any = null;
    await page.route("**/api/v1/ogs/workspace/studio/bridge", async (route) => {
      if (!appliedProposalAuthoring || route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      const body = await response.json();
      body.authoring = appliedProposalAuthoring;
      body.canvas = appliedProposalCanvas || body.canvas;
      await route.fulfill({ response, json: body });
    });
    await page.route("**/api/v2/ogs/workspace/studio/chat", async (route) => {
      const request = route.request();
      if (request.method() !== "POST") {
        await route.fallback();
        return;
      }
      const body = request.postDataJSON();
      const nextAuthoring = cloneJson(body.authoring);
      appliedProposalAuthoring = nextAuthoring;
      appliedProposalCanvas = {
        version: 1,
        nodes: [
          { id: "demo-analyst", roleId: "demo-analyst", x: 120, y: 120, width: 180, height: 84 },
          { id: "qa-reviewer", roleId: "qa-reviewer", x: 380, y: 120, width: 180, height: 84 }
        ],
        edges: [{
          id: "2:demo-analyst:REVIEW:qa-reviewer",
          source: "demo-analyst",
          target: "qa-reviewer",
          label: "进入复核",
          eventType: "REVIEW",
          runtimeOnlyErrorFlow: false,
          participatesInJoin: false
        }]
      };
      delete nextAuthoring.roles?.["new-role"];
      delete nextAuthoring.layout?.nodes?.["new-role"];
      nextAuthoring.flows = Object.fromEntries(Object.entries(nextAuthoring.flows || {})
        .filter(([, flow]: [string, any]) => flow.fromRoleId !== "new-role" && flow.toRoleId !== "new-role"));
      nextAuthoring.roles = {
        ...(nextAuthoring.roles || {}),
        "qa-reviewer": {
          roleId: "qa-reviewer",
          title: "QA Reviewer",
          bindingKind: "model",
          backend: "codex",
          modelId: "gpt-6-luna",
          modelRef: "codex/gpt-6-luna"
        }
      };
      nextAuthoring.flows = {
        ...(nextAuthoring.flows || {}),
        "2:demo-analyst:REVIEW:qa-reviewer": {
          flowId: "2:demo-analyst:REVIEW:qa-reviewer",
          fromRoleId: "demo-analyst",
          toRoleId: "qa-reviewer",
          eventType: "REVIEW",
          label: "进入复核"
        }
      };
      nextAuthoring.layout = {
        ...(nextAuthoring.layout || {}),
        nodes: {
          ...(nextAuthoring.layout?.nodes || {}),
          "qa-reviewer": { x: 380, y: 120, width: 180, height: 84 }
        }
      };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          mode: "draft",
          sessionId: "studio-chat-browser",
          summary: "Generated review draft.",
          questions: [],
          assumptions: [],
          warnings: [],
          proposalId: "proposal-browser",
          validationStatus: "passed",
          diagnostics: [],
          userView: {
            goal: "Add a QA reviewer",
            roles: [{ title: "QA Reviewer" }],
            flows: [{ from: "Researcher", to: "QA Reviewer", description: "review findings" }],
            changes: ["Added QA reviewer"],
            riskLabel: "low"
          },
          actions: [{ id: "apply-proposal", enabled: true }],
          context: {
            selectedRoleId: body.selectedRoleId,
            selectedFlowKey: body.selectedFlowKey,
            referencedRoles: ["qa-reviewer"],
            unresolvedItems: []
          }
        })
      });
    });

    await page.route("**/api/v1/ogs/workspace/design/proposal/apply", async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "applied",
          proposalId: "proposal-browser",
          validationStatus: "passed",
          userView: {
            goal: "Add a QA reviewer",
            roles: [{ title: "QA Reviewer" }],
            flows: [{ from: "Researcher", to: "QA Reviewer", description: "review findings" }],
            changes: ["Added QA reviewer"],
            riskLabel: "low"
          }
        })
      });
    });

    await page.locator('#studio-graph-root [data-studio-graph-action="chat-generate"]').click();
    await expect(page.locator(".studio-chat-panel.is-open")).toBeVisible();
    await page.locator("#studio-chat-input").fill("Add a QA reviewer after the analyst.");
    await page.locator("#studio-chat-send").click();
    await expect(page.locator(".studio-chat-preview")).toContainText("qa-reviewer");
    await expect(page.locator("#studio-chat-apply")).toBeEnabled();
    await page.locator("#studio-chat-apply").click();
    await expect(page.locator('#studio-graph-root [data-cell-id="qa-reviewer"]')).toBeVisible();
    await expect(page.locator("#studio-graph-root")).toContainText("进入复核");
    await expect.poll(async () => page.evaluate(() => {
      const root = document.getElementById("studio-graph-root");
      return Array.from(root?.querySelectorAll("[data-cell-id]") || []).map((element) =>
        element.getAttribute("data-cell-id")
      );
    })).toContain("2:demo-analyst:REVIEW:qa-reviewer");
    await page.locator('#studio-graph-root [data-studio-graph-action="undo"]').click();
    await expect(page.locator('#studio-graph-root [data-cell-id="qa-reviewer"]')).toHaveCount(0);
    await page.locator('#studio-graph-root [data-studio-graph-action="redo"]').click();
    await expect(page.locator('#studio-graph-root [data-cell-id="qa-reviewer"]')).toBeVisible();
    await page.locator('#studio-graph-root [data-studio-graph-action="undo"]').click();
    await expect(page.locator('#studio-graph-root [data-cell-id="qa-reviewer"]')).toHaveCount(0);

    await page.unroute("**/api/v2/ogs/workspace/studio/chat");
    await page.route("**/api/v2/ogs/workspace/studio/chat", async (route) => {
      const request = route.request();
      if (request.method() !== "POST") {
        await route.fallback();
        return;
      }
      await new Promise(() => undefined);
    });
    await page.locator('#studio-graph-root [data-studio-graph-action="chat-generate"]').click();
    await expect(page.locator(".studio-chat-panel.is-open")).toBeVisible();
    await page.locator("#studio-chat-input").fill("增加一个审核角色");
    await page.locator("#studio-chat-send").click();
    await expect(page.locator(".studio-chat-panel.is-open")).toContainText(/Generating authoring draft|正在生成/);
    await expect(page.locator("#studio-chat-close")).toBeEnabled();
    await page.locator("#studio-chat-close").click();
    await expect(page.locator(".studio-chat-panel.is-open")).toHaveCount(0);
    await page.unroute("**/api/v2/ogs/workspace/studio/chat");

    const roleNodeForDrag = page.locator('#studio-graph-root [data-cell-id="demo-analyst"]').first();
    const box = await roleNodeForDrag.boundingBox();
    expect(box).toBeTruthy();
    const dragStart = box ? { x: box.x, y: box.y } : null;
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 45, box.y + box.height / 2 + 20);
      await page.mouse.up();
    }

    await page.locator('#studio-graph-root [data-studio-graph-action="fit"]').click();
    await waitForStudioCell(page, "demo-analyst");
    await page.locator('#studio-graph-root [data-studio-graph-action="reset-view"]').click();
    await waitForStudioCell(page, "demo-analyst");

    const workbenchBody = page.locator("#workbench-body");
    await setWorkbenchView(page, "bridge");
    await page.locator('[data-studio-side-tab="debug"]').click();
    await expect(debugPanel.locator("#workbench-run-input")).toBeVisible();
    await expect(debugPanel.locator("#workbench-run-runtime-path")).toBeHidden();
    await debugPanel.locator("details").first().locator("summary").click();
    await expect(debugPanel.locator("#workbench-run-runtime-path")).toBeVisible();
    await expect(debugPanel.locator("#workbench-run-user-profile-path")).toBeVisible();
    await expect(debugPanel.locator("#workbench-run-laws-path")).toBeVisible();
    await debugPanel.locator("#workbench-run-input").fill("browser smoke");
    await debugPanel.locator("#workbench-run-runtime-path").fill(".ogs/runtime.json");
    await debugPanel.locator("#workbench-run-user-profile-path").fill(".ogs/user-profile.json");
    await debugPanel.locator("#workbench-run-laws-path").fill(".ogs/laws.json");
    await debugPanel.locator("#workbench-start-run").click();
    await expect(debugPanel).toBeVisible();
    await expect(debugPanel.locator("#workbench-run-input")).toBeVisible();
    await expect(debugPanel.locator("#workbench-start-run")).toBeVisible();
    await expect(page.locator("#console-panel-build")).toBeVisible();
    await expect(page.locator("#action-form-section")).toBeHidden();
    await expect(page.locator("#studio-graph-root")).toBeVisible();
    await expect(page.getByRole("tab", { name: designTabName })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: runTabName })).toHaveAttribute("aria-selected", "false");
    await expect(page.locator('[data-studio-side-tab="debug"]')).toHaveAttribute("aria-pressed", "true");
    await expect(debugPanel).toContainText(/Structured trace|结构化轨迹/);
    await debugPanel.locator("#studio-logs-load-raw").click();
    await expect(debugPanel).toContainText(/Raw engine and role streams/);
    await expectDockedSelectionAligned(page);
    await page.getByRole("tab", { name: runTabName }).click();
    await expect(page.locator("body")).toHaveClass(/show-run-sidebar/);
    await expect(page.locator("#sidebar")).toBeVisible();
    await expect(page.locator("#sidebar-toggle")).toBeHidden();
    await expect(page.locator("#operate-tabs")).not.toContainText("Graph");
    await expect(page.locator("#run-graph-disclosure")).toBeVisible();
    await page.locator("#run-graph-disclosure > summary").click();
    await expect(page.locator("#console-panel-ops")).toBeHidden();
    await expect(page.locator("#console-panel-debug")).toBeVisible();
    await expect(page.locator("#run-graph-root")).toBeVisible();
    await expect(page.locator("#run-graph-root [data-studio-graph-layout]")).toHaveValue("compact");
    await expect(page.locator(".run-graph-notes")).not.toHaveAttribute("open", "");
    await expect(page.locator("#state .state-group[data-state-group=execution] > details")).toHaveAttribute("open", "");
    await expect(page.locator("#state .run-role-matrix")).toBeHidden();
    await expect.poll(() => page.evaluate(() => {
      const shell = document.querySelector(".operate-graph-shell")?.getBoundingClientRect();
      const graph = document.querySelector(".operate-graph-main")?.getBoundingClientRect();
      const state = document.querySelector(".operate-graph-sidebar")?.getBoundingClientRect();
      return Boolean(shell && graph && state && graph.width >= shell.width - 2 && state.width >= shell.width - 2 && state.top >= graph.bottom - 1);
    })).toBe(true);
    await expect(page.locator("#run-flow .flow-step")).toBeVisible();
    const flowRoleColors = await page.evaluate(() => {
      const step = document.querySelector<HTMLElement>("#run-flow .flow-step");
      const theme = document.documentElement.dataset.visualizerTheme;
      return {
        theme,
        active: step ? getComputedStyle(step).getPropertyValue("--role-accent").trim() : "",
        light: step?.style.getPropertyValue("--flow-role-accent-light").trim() || "",
        dark: step?.style.getPropertyValue("--flow-role-accent-dark").trim() || ""
      };
    });
    expect(flowRoleColors.light).toMatch(/^hsl\(/);
    expect(flowRoleColors.dark).toMatch(/^hsl\(/);
    expect(flowRoleColors.active).toBe(flowRoleColors.theme === "dark" ? flowRoleColors.dark : flowRoleColors.light);
    await page.locator("[data-visualizer-theme-toggle]").click();
    const switchedFlowColors = await page.evaluate(() => {
      const step = document.querySelector<HTMLElement>("#run-flow .flow-step");
      const theme = document.documentElement.dataset.visualizerTheme;
      return {
        theme,
        active: step ? getComputedStyle(step).getPropertyValue("--role-accent").trim() : "",
        expected: step?.style.getPropertyValue(theme === "dark" ? "--flow-role-accent-dark" : "--flow-role-accent-light").trim() || ""
      };
    });
    expect(switchedFlowColors.theme).not.toBe(flowRoleColors.theme);
    expect(switchedFlowColors.active).toBe(switchedFlowColors.expected);
    await page.locator('#run-flow [data-flow-role-focus="demo-analyst"]').click();
    await expect(page.locator('#run-flow [data-flow-role="demo-analyst"]')).toHaveClass(/is-role-focus/);
    await page.locator('#run-graph-root [data-cell-id="demo-analyst"]').click();
    await expect(page.locator('#run-flow [data-flow-role="demo-analyst"]')).toHaveClass(/is-role-focus/);
    await expect(page.locator("#console-panel-logs")).toBeHidden();
    await expect(page.locator("#console-panel-artifacts")).toBeHidden();
    await page.getByRole("tab", { name: designTabName }).click();
    await expect(page.locator("#console-panel-build")).toBeVisible();
    await expect(page.locator("#studio-graph-root")).toBeVisible();
    const layoutSelect = page.locator("#studio-graph-root [data-studio-graph-layout]");
    await layoutSelect.selectOption("stacked");
    await expect.poll(async () => page.evaluate(() => {
      const role = document.querySelector('#studio-graph-root [data-cell-id="demo-analyst"]')?.getBoundingClientRect();
      const right = document.querySelector('#studio-graph-root [data-cell-id="__system_end__"]')?.getBoundingClientRect();
      return Boolean(role && right && role.top < right.top);
    })).toBe(true);
    await page.getByRole("tab", { name: runTabName }).click();
    await page.getByRole("tab", { name: designTabName }).click();
    await expect(layoutSelect).toHaveValue("stacked");
    await expect.poll(async () => page.evaluate(() => {
      const role = document.querySelector('#studio-graph-root [data-cell-id="demo-analyst"]')?.getBoundingClientRect();
      const right = document.querySelector('#studio-graph-root [data-cell-id="__system_end__"]')?.getBoundingClientRect();
      const input = document.querySelector('#studio-graph-root [data-cell-id="__system_start__"]')?.getBoundingClientRect();
      return Boolean(input && role && right && input.top < role.top && role.top < right.top);
    })).toBe(true);
    await expect(page.locator("[data-workbench-view-toggle]").last()).toHaveAttribute("data-workbench-view", "bridge");
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="add-role"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="undo"]')).toBeVisible();
    await expectDockedSelectionAligned(page);

    const graphWidthBeforeCollapse = (await page.locator("#studio-graph-root").boundingBox())?.width ?? 0;
    const collapseButton = page.locator('[data-studio-selection-toggle]');
    await expect(collapseButton).toBeVisible();
    await collapseButton.click();
    await expect(page.locator(".studio-selection-overlay")).toHaveClass(/is-collapsed/);
    await expect(page.locator("[data-studio-canvas-shell]")).toHaveClass(/has-collapsed-selection/);
    await expect(collapseButton).toBeVisible();
    const graphWidthAfterCollapse = (await page.locator("#studio-graph-root").boundingBox())?.width ?? 0;
    expect(graphWidthAfterCollapse).toBeGreaterThan(graphWidthBeforeCollapse + 200);
    await expect(page.locator("#studio-graph-root")).toBeVisible();
    await collapseButton.click();
    await expect(page.locator(".studio-selection-overlay")).not.toHaveClass(/is-collapsed/);
    await expect(page.locator("[data-studio-canvas-shell]")).not.toHaveClass(/has-collapsed-selection/);
  } finally {
    await page.close();
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("workdir controls fit mobile, show the project directory name, and saved node positions survive reload", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-layout-refresh-"));
  await seedCyclicProject(workdir);
  await writeFile(path.resolve(workdir, ".ogs", "project.json"), JSON.stringify({
    projectId: "viz.studio.graph",
    projectName: "Layout Refresh Test",
    createdAt: "2026-04-30T00:00:00.000Z"
  }, null, 2), "utf8");
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(started.url).origin });
    await page.goto(started.url);
    await expect(page.locator("#project-name")).toHaveText(path.basename(workdir));
    await expect(page.locator("#project-name")).toHaveCSS("font-size", "16px");
    await expect(page.locator("#project-name")).toHaveCSS("font-weight", "700");
    await expect(page.getByRole("heading", { level: 2, name: "Layout Refresh Test" })).toBeVisible();
    await expect(page.locator(".project-home-directory code")).toHaveText(workdir);
    await expect(page.locator(".top-nav #workdir")).toBeHidden();
    await expect(page.locator("#copy-workdir")).toBeVisible();
    await expect(page.locator("#open-workdir")).toBeVisible();
    await expect.poll(async () => {
      const controlBounds = await page.locator("#open-workdir").boundingBox();
      return controlBounds ? controlBounds.x + controlBounds.width <= 390 : false;
    }).toBe(true);
    await page.locator("#copy-workdir").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(workdir);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("tab", { name: "Design" }).click();
    await waitForStudioCell(page, "demo-analyst");
    const node = page.locator('#studio-graph-root [data-cell-id="demo-analyst"]').first();
    const before = await node.boundingBox();
    const beforeModelPosition = await node.getAttribute("transform");
    expect(before).toBeTruthy();
    expect(beforeModelPosition).toBeTruthy();
    await page.evaluate(() => {
      const cell = document.querySelector('#studio-graph-root [data-cell-id="demo-analyst"]');
      (window as typeof window & { __studioDragCell?: Element | null }).__studioDragCell = cell;
    });
    await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2);
    await page.mouse.down();
    for (let step = 1; step <= 6; step += 1) {
      await page.mouse.move(
        before!.x + before!.width / 2 + 12 * step,
        before!.y + before!.height / 2 + Math.round(34 * step / 6)
      );
      await expect.poll(() => page.evaluate(() =>
        Boolean((window as typeof window & { __studioDragCell?: Element | null }).__studioDragCell?.isConnected)
      )).toBe(true);
    }
    await page.mouse.up();
    await page.waitForTimeout(700);
    const moved = await node.boundingBox();
    const movedModelPosition = await node.getAttribute("transform");
    expect(moved).toBeTruthy();
    expect(Math.abs(moved!.x - before!.x) + Math.abs(moved!.y - before!.y)).toBeGreaterThan(40);
    expect(movedModelPosition).not.toBe(beforeModelPosition);

    await page.reload();
    await page.getByRole("tab", { name: "Design" }).click();
    await waitForStudioCell(page, "demo-analyst");
    await expect(node).toHaveAttribute("transform", movedModelPosition!);
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("Studio graph controls expose localized names in English and Simplified Chinese", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-locale-"));
  await seedProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient));
    await expect.poll(async () => page.locator("#console-tabs [role=tab]").count()).toBeGreaterThan(0);
    const openGraph = async () => {
      await page.locator("#console-tab-design").click();
      await setWorkbenchView(page, "bridge");
      await expect(page.locator("#studio-graph-root")).toBeVisible();
      await waitForStudioCell(page, "demo-analyst");
    };

    await openGraph();
    const layout = page.locator("#studio-graph-root [data-studio-graph-layout]");
    const minimap = page.locator("#studio-graph-root [data-studio-graph-minimap]");
    const technicalDetails = page.locator('#studio-graph-root [data-studio-graph-action="technical-details"]');
    await expect(layout).toHaveAttribute("aria-label", "Switch layout");
    await expect(minimap).toHaveAttribute("aria-label", "Graph minimap");
    await expect(technicalDetails).toHaveAttribute("title", "Technical details \u00b7 on");
    await expect(layout).toHaveCSS("border-radius", "6px");
    await expect(page.locator("#locale-select")).toHaveCSS("border-radius", "6px");
    await expect(page.locator("[data-studio-bridge-list-mode]")).toHaveCSS("border-radius", "6px");
    const layoutOptionColors = await layout.locator("option").first().evaluate((option) => {
      const style = getComputedStyle(option);
      return { color: style.color, backgroundColor: style.backgroundColor };
    });
    expect(layoutOptionColors).toEqual({ color: "rgb(36, 59, 50)", backgroundColor: "rgb(255, 255, 255)" });

    const mainStage = page.locator(".main-stage");
    const statusBar = page.locator("footer.status-bar");
    const stageBoundsBeforeToast = await mainStage.evaluate((element) => {
      const { top, height } = element.getBoundingClientRect();
      return { top, height };
    });
    const statusBoundsBeforeToast = await statusBar.evaluate((element) => {
      const { top, height } = element.getBoundingClientRect();
      return { top, height };
    });
    await page.locator('#studio-graph-root [data-studio-graph-action="layout"]').click();
    await expect(page.locator("#flash")).toBeVisible();
    await expect(page.locator("#flash")).toContainText("Layout switched to Compact.");
    await expect(page.locator("#flash")).toHaveCSS("position", "fixed");
    await expect.poll(() => mainStage.evaluate((element) => {
      const { top, height } = element.getBoundingClientRect();
      return { top, height };
    })).toEqual(stageBoundsBeforeToast);
    await expect.poll(() => statusBar.evaluate((element) => {
      const { top, height } = element.getBoundingClientRect();
      return { top, height };
    })).toEqual(statusBoundsBeforeToast);

    await page.locator("#locale-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await openGraph();
    const localizedLayout = page.locator("#studio-graph-root [data-studio-graph-layout]");
    await expect(localizedLayout).toHaveAttribute("aria-label", "切换布局");
    await expect(page.locator("#studio-graph-root [data-studio-graph-minimap]")).toHaveAttribute("aria-label", "图谱缩略图");
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="technical-details"]')).toHaveAttribute("title", "\u6280\u672f\u8be6\u60c5 \u00b7 \u5df2\u5f00\u542f");
    await localizedLayout.selectOption("compact");
    await page.locator('#studio-graph-root [data-studio-graph-action="layout"]').click();
    await expect(page.locator("#flash")).toContainText("已切换为纵向布局。");
  } finally {
    await page.close();
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("long Studio flow descriptions stay clear of role nodes in both layouts", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-long-flow-"));
  await seedProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient));
    await expect.poll(async () => page.locator("#console-tabs [role=tab]").count()).toBeGreaterThan(0);
    await page.locator("#console-tab-design").click();
    await setWorkbenchView(page, "bridge");
    const graph = page.locator("#studio-graph-root");
    await expect(graph).toBeVisible();
    await waitForStudioCell(page, "demo-analyst");
    const edge = graph.locator('[data-cell-id$=":demo-analyst:READY:end"]');
    await expect(edge).toBeVisible();
    await edge.locator('path[stroke="transparent"]').first().click({ force: true });
    const flowEditor = page.locator(".studio-flow-config-editor");
    await expect(flowEditor).toBeVisible();
    await flowEditor.locator('[data-flow-config-field="label"]').fill("PROPOSAL_READY_WITH_REVIEW_AND_COMPLIANCE_VALIDATION");
    await flowEditor.locator("[data-flow-config-save]").click();
    await expect(graph.locator(".x6-edge-label text").filter({ hasText: "PROPOSAL_READY" })).toBeVisible();
    const layout = graph.locator("[data-studio-graph-layout]");
    const assertFlowLabelsAvoidRoles = async () => {
      const summary = graph.locator(".x6-edge-label text").filter({ hasText: "PROPOSAL_READY" }).last();
      await expect(summary).toBeVisible();
      await expect.poll(() => summary.getAttribute("text"))
        .toContain("PROPOSAL_READY_WITH_REVIEW_AND_COMPLIANCE_VALIDATION");
      await expect.poll(async () => {
        const bounds = await summary.boundingBox();
        return Boolean(bounds && bounds.width > 0 && bounds.height > 0);
      }).toBe(true);
      const labelWidth = await summary.evaluate((label) => label.getBoundingClientRect().width);
      // SVG text measurement includes the fitted viewport scale and label stroke.
      expect(labelWidth).toBeLessThanOrEqual(140);
      const measureDistanceFromFlow = () => summary.evaluate((label) => {
        // X6 renders labels in a separate SVG layer after layout updates. Use
        // the stable business edge id instead of relying on label DOM nesting.
        const path = document.querySelector<SVGPathElement>(
          '[data-cell-id$=":demo-analyst:READY:end"] path[marker-end]'
        );
        const matrix = path?.getScreenCTM();
        if (!path || !matrix) return { distance: Number.POSITIVE_INFINITY };
        const bounds = label.getBoundingClientRect();
        const center = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
        const length = path.getTotalLength();
        let minimum = Number.POSITIVE_INFINITY;
        for (let distance = 0; distance <= length; distance += 4) {
          const pointOnPath = path.getPointAtLength(Math.min(distance, length));
          const point = new DOMPoint(pointOnPath.x, pointOnPath.y).matrixTransform(matrix);
          minimum = Math.min(minimum, Math.hypot(point.x - center.x, point.y - center.y));
        }
        return { distance: minimum, center, transform: label.getAttribute("transform"), path: path.getAttribute("d") };
      });
      await expect.poll(async () => (await measureDistanceFromFlow()).distance).toBeLessThanOrEqual(40);
      await expect.poll(() => graph.evaluate((root) => {
        const labels = Array.from(root.querySelectorAll<SVGGElement>(".x6-edge-label"))
          .filter((label) => label.textContent?.trim());
        const roles = Array.from(root.querySelectorAll<SVGGElement>(".x6-node[data-cell-id]"))
          .filter((node) => !["__system_start__", "__system_end__"].includes(node.getAttribute("data-cell-id") ?? "") &&
            !node.getAttribute("data-cell-id")?.startsWith("__ogs-scc-"));
        const nodeOverlaps = labels.flatMap((label) => {
          const labelBounds = label.getBoundingClientRect();
          return roles.filter((role) => {
            const roleBounds = role.getBoundingClientRect();
            return labelBounds.left < roleBounds.right && roleBounds.left < labelBounds.right &&
              labelBounds.top < roleBounds.bottom && roleBounds.top < labelBounds.bottom;
            }).map((role) => ({
              label: label.textContent?.trim(),
              role: role.getAttribute("data-cell-id"),
              labelBounds: { x: labelBounds.x, y: labelBounds.y, width: labelBounds.width, height: labelBounds.height },
              roleBounds: (() => {
                const bounds = role.getBoundingClientRect();
                return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
              })()
            }));
        });
        const labelOverlaps = labels.flatMap((label, index) => {
          const bounds = label.getBoundingClientRect();
          return labels.slice(index + 1).filter((other) => {
            const otherBounds = other.getBoundingClientRect();
            return bounds.left < otherBounds.right && otherBounds.left < bounds.right &&
              bounds.top < otherBounds.bottom && otherBounds.top < bounds.bottom;
          }).map((other) => [label.textContent?.trim(), other.textContent?.trim()]);
        });
        return { nodeOverlaps, labelOverlaps };
      })).toEqual({ nodeOverlaps: [], labelOverlaps: [] });
    };
    await assertFlowLabelsAvoidRoles();
    await layout.selectOption("flow");
    await assertFlowLabelsAvoidRoles();
    await layout.selectOption("stacked");
    await assertFlowLabelsAvoidRoles();
  } finally {
    await page.close();
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("Run opens global operations with fixed run-view tabs", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-run-empty-state-"));
  await seedProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.goto(started.url);
    await page.getByRole("tab", { name: await resolveLifecycleTabName(page, ["Operate", "Run"]) }).click();
    await expect(page.locator("#operate-tab-operations")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#console-panel-ops")).toBeVisible();
    await expect(page.locator("#ops-summary")).not.toContainText(/Loading/i);
    await expect(page.locator("#operate-tabs")).toHaveCSS("position", "sticky");
    await expect(page.locator("#console-panel-debug")).not.toHaveCSS("min-height", "100vh");
  } finally {
    await page.close();
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("Run, review, and resume are operable through the visual workflow", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-run-review-visual-"));
  await seedReviewProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.goto(started.url);
    await page.getByRole("tab", { name: await resolveLifecycleTabName(page, ["Build", "Design"]) }).click();
    const debugPanel = page.locator('[data-studio-selection-panel="debug"]');
    await page.locator('[data-studio-side-tab="debug"]').click();
    await debugPanel.locator("#workbench-run-input").fill("visual lifecycle smoke");
    await debugPanel.locator("#workbench-start-run").click();

    await page.waitForFunction(async () => {
      const response = await fetch("/api/v2/ogs/runs");
      const payload = await response.json();
      return payload.runs?.[0]?.runId || false;
    }, undefined, { timeout: 30000 });
    await expect(debugPanel.locator(".studio-debug-launch-panel .event-top span").last()).not.toHaveText(/idle/i);

    await page.getByRole("tab", { name: await resolveLifecycleTabName(page, ["Operate", "Run"]) }).click();
    await expect(page.locator("#stats")).toContainText(/waiting review|等待评审/i);
    const pendingBanner = page.locator("#review-pending-banner");
    await expect(pendingBanner).toBeVisible();
    await pendingBanner.locator("#banner-jump-review").click();
    await expect(page.locator("#operate-tab-operations")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#operate-tabpanel-reviews")).toBeVisible();
    const reviewQueue = page.locator("#reviews");
    await expect(reviewQueue.locator("[data-review-id]")).toHaveCount(1);
    await reviewQueue.locator("[data-review-id]").click();
    await page.locator('#review-actions [data-review-action="approve"]').click();

    const comment = page.locator("#action-review-comment");
    await expect(comment).toBeVisible();
    await expect(page.locator("#action-review-auto-resume")).toBeChecked();
    await expect(comment).toHaveAttribute("maxlength", "2000");
    await comment.fill("The simulated output passed the review gate.");
    await page.locator("#action-form-submit").click();
    await expect(comment).toHaveCount(0);
    await expect(page.locator("#action-review-back")).toBeVisible();
    await page.locator("#action-review-back").click();
    await expect(comment).toBeVisible();
    await page.locator("#action-form-submit").click();
    await expect(page.locator("#action-review-back")).toBeVisible();
    await expect(page.locator("#action-form")).toContainText("The simulated output passed the review gate.");
    await page.locator("#action-form-submit").click();
    await expect(page.locator("#action-form-section")).toBeHidden();

    await expect(page.locator("#run-list [data-run-id]").first()).toContainText(/done|完成/i, { timeout: 30000 });
    await expect(page.locator("#stats")).toContainText(/done|完成/i);
  } finally {
    await page.close();
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("Studio conditional route form saves, reloads, and explains its Semantic IR condition", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-condition-uat-"));
  await seedConditionalProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    await page.getByRole("tab", { name: designTabName }).click();
    await expect(page.locator("#studio-graph-root")).toBeVisible();
    const edge = page.locator('#studio-graph-root [data-cell-id$=":demo-analyst:READY:end"]');
    await expect(edge).toBeVisible();
    await edge.locator('path[stroke="transparent"]').first().click({ force: true });
    const editor = page.locator(".studio-flow-config-editor");
    await expect(editor).toBeVisible();
    await editor.locator('[data-flow-config-field="conditionJson"]').fill('{"op":"unknown","args":[]}');
    await expect(editor.locator(".studio-flow-config-diagnostics")).toContainText("op is not allowed");
    await expect(editor.locator("[data-flow-config-save]")).toBeDisabled();
    await editor.locator("[data-flow-config-revert]").click();
    await editor.locator('[data-flow-config-field="conditionJson"]').fill(JSON.stringify({
      op: "equals",
      args: [
        { kind: "path", root: "state", path: ["approved"] },
        { kind: "literal", value: true }
      ]
    }, null, 2));
    await editor.locator('[data-flow-config-field="priority"]').fill("7");
    await editor.locator('[data-flow-config-save]').click();
    const semanticsPath = path.resolve(workdir, ".ogs/semantics.yaml");
    await expect.poll(async () => readFile(semanticsPath, "utf8").catch(() => "")).toContain("priority: 7");
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    await page.getByRole("tab", { name: designTabName }).click();
    const backToBrowse = page.getByRole("button", { name: "Back to browse" });
    await expect(edge).toBeVisible();
    if (await backToBrowse.isVisible()) await backToBrowse.click();
    await edge.locator('path[stroke="transparent"]').first().click({ force: true });
    const reloadedEditor = page.locator(".studio-flow-config-editor");
    await expect(reloadedEditor).toBeVisible();
    await expect(reloadedEditor.locator('[data-flow-config-field="conditionJson"]')).toContainText('"approved"');
    await expect(reloadedEditor.locator('[data-flow-config-field="priority"]')).toHaveValue("7");
    await expect(page.locator('#studio-graph-root [data-cell-id$=":demo-analyst:READY:end"]')).toContainText("when:equals");

    await reloadedEditor.locator('[data-flow-config-field="conditionJson"]').fill("");
    await reloadedEditor.locator('[data-flow-config-save]').click();
    await expect.poll(async () => readFile(semanticsPath, "utf8").catch(() => "")).toMatch(/routes:\s*\[\s*\]/);
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    await page.getByRole("tab", { name: designTabName }).click();
    await expect(edge).toBeVisible();
    if (await backToBrowse.isVisible()) await backToBrowse.click();
    await edge.locator('path[stroke="transparent"]').first().click({ force: true });
    await expect(page.locator(".studio-flow-config-editor [data-flow-config-field=\"conditionJson\"]")).toBeEmpty();
    await expect(page.locator('#studio-graph-root [data-cell-id$=":demo-analyst:READY:end"]')).not.toContainText("when:");
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("Design shows the latest dry-run trace and keeps it separate from Run selection", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-design-debug-trace-"));
  await seedProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.goto(started.url);
    await page.getByRole("tab", { name: await resolveLifecycleTabName(page, ["Build", "Design"]) }).click();
    const debugPanel = page.locator('[data-studio-selection-panel="debug"]');
    await page.locator('[data-studio-side-tab="debug"]').click();
    await debugPanel.locator("#workbench-run-input").fill("design trace UAT");
    await debugPanel.locator("#workbench-start-run").click();

    await expect.poll(async () => page.evaluate(async () => {
      const response = await fetch("/api/v2/ogs/runs");
      const payload = await response.json();
      return payload.runs?.find((run) => run.isSimulation === true)?.runId || "";
    }), { timeout: 30000 }).not.toBe("");
    const runId = await page.evaluate(async () => {
      const response = await fetch("/api/v2/ogs/runs");
      const payload = await response.json();
      return payload.runs.find((run) => run.isSimulation === true).runId;
    });

    await expect(debugPanel).toContainText(runId, { timeout: 15000 });
    await expect(debugPanel.locator("[data-studio-debug-summary]")).toBeVisible();
    await expect(debugPanel.locator(".studio-debug-trace-list")).toBeVisible();
    await expect.poll(async () => debugPanel.locator(".studio-debug-trace-list").evaluate((element) =>
      element.scrollWidth <= element.clientWidth + 1
    )).toBe(true);
    await debugPanel.locator("#studio-logs-load-raw").click();
    await expect(debugPanel).toContainText(/Raw engine and role streams/);

    await page.getByRole("tab", { name: await resolveLifecycleTabName(page, ["Operate", "Run"]) }).click();
    await expect(page.locator("#sidebar")).toBeVisible();
    const runListItem = page.locator(`#sidebar [data-run-id="${runId}"]`);
    await expect(runListItem).toBeVisible();
    await runListItem.click();
    await expect(page.locator("#run-flow .flow-step")).toBeVisible();
    await expect(page.locator("#operate-tab-overview")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#run-flow")).toContainText("design trace UAT");
    await expect(page.locator("#run-flow .flow-step").first()).toHaveCSS("border-left-color", /\d+, \d+, \d+/);
    await expect(page.locator("body")).toHaveClass(/has-selected-run/);
    for (const width of [1280, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => {
        const flow = document.getElementById("run-flow");
        const firstStep = flow?.querySelector(".flow-step");
        const sections = firstStep ? [...firstStep.querySelectorAll(".flow-step-io > section")] : [];
        const boxes = sections.map((section) => section.getBoundingClientRect());
        const overlap = boxes.some((box, index) => boxes.slice(index + 1).some((other) =>
          box.right > other.left && box.left < other.right && box.bottom > other.top && box.top < other.bottom
        ));
        return Boolean(flow && firstStep && flow.scrollWidth <= flow.clientWidth + 1 && !overlap);
      })).toBe(true);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator("#run-graph-disclosure")).not.toHaveAttribute("open", "");
    await page.locator("#run-graph-disclosure > summary").click();
    await expect(page.locator("#run-graph-root")).toBeVisible();
    await page.locator("#operate-tab-operations").click();
    await expect(page.locator("#ops-summary .ops-attention-group")).toBeVisible();
    await expect(page.locator("#ops-summary details[open]")).toHaveCount(0);
    await expect(page.locator("#failure-summary")).toBeVisible();
    await expect(page.locator("#resume-readiness")).toBeVisible();
    await expect(page.locator("#reviews")).toBeVisible();
    await expect(page.locator("#failure-detail-disclosure")).not.toHaveAttribute("open", "");
    await expect(page.locator("#failure-next-checks-disclosure")).not.toHaveAttribute("open", "");
    await expect.poll(() => page.evaluate(() => {
      const summary = document.getElementById("console-panel-ops")?.getBoundingClientRect();
      const debug = document.getElementById("console-panel-debug")?.getBoundingClientRect();
      const evidence = document.querySelector(".operate-evidence-disclosure")?.getBoundingClientRect();
      return Boolean(debug && summary && evidence && summary.bottom <= debug.top + 1 && evidence.top >= debug.bottom - 1);
    })).toBe(true);
    await expect(page.locator(".operate-evidence-disclosure")).not.toHaveAttribute("open", "");
    await expect(page.locator("#console-panel-logs")).toBeHidden();
    await expect(page.locator("#console-panel-artifacts")).toBeHidden();
    await page.locator(".operate-evidence-disclosure > summary").click();
    await expect(page.locator("#console-panel-logs")).toBeVisible();
    await expect(page.locator("#console-panel-artifacts")).toBeVisible();
    for (const width of [1280, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.locator("#ops-summary .ops-summary-layout").evaluate((element) =>
        element.scrollWidth <= element.clientWidth + 1
      )).toBe(true);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("tab", { name: await resolveLifecycleTabName(page, ["Build", "Design"]) }).click();
    await page.locator('[data-studio-side-tab="debug"]').click();
    await expect(debugPanel).toContainText(runId);
    await expect(debugPanel.locator(".studio-debug-trace-list")).toBeVisible();
  } finally {
    await page.close();
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("empty workspace creates a project visually before graph editing", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-empty-visual-"));
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  test.info().annotations.push({ type: "server", description: started.url });
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    await expect(page.locator("#console-panel-project")).toBeVisible();
    await expect(page.locator("#console-panel-project > article > header").getByRole("heading", { name: "Project Overview" })).toBeVisible();
    await expect(page.locator("#project-open-form")).toHaveCount(0);
    await expect(page.locator("#project-create-form")).toBeVisible();
    await expect(page.locator('#project-create-form input[name="workdir"]')).toHaveCount(0);
    await expect(page.locator("#project-wizard")).toContainText(/Current directory|workdir/i);
    await expect(page.locator("#project-wizard")).toContainText(/Initialize current directory|Start a new OGSystem project here/i);

    await page.getByRole("tab", { name: designTabName }).click();
    await expect(page.locator("#build-dry-run")).toHaveCount(0);
    await expect(page.locator("#studio-graph-root")).toHaveCount(0);
    await expect(page.locator("#workbench-body")).toContainText(/create or load|initialize the current directory|not initialized/i);

    await page.getByRole("tab", { name: "Project" }).click();
    await expect(page.locator("#project-create-form")).toBeVisible();
    await page.locator('#project-create-form input[name="projectName"]').fill("Empty Visual");
    await page.locator('#project-create-form select[name="templateId"]').selectOption("empty");
    await page.locator('#project-create-form button[type="submit"]').click();

    await expect(page.getByRole("tab", { name: designTabName })).toBeEnabled({ timeout: 15000 });
    await page.getByRole("tab", { name: designTabName }).click();
    await waitForStudioCell(page, "demo-analyst");
    await expect(page.locator("#workbench-body")).toContainText("Chat to MMD");
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="save"]')).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-studio-graph-action="validate"]')).toBeVisible();
    await expect(page.locator('[data-studio-side-tab="structure"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-studio-bridge-filter]")).toBeVisible();
    await expect(page.locator("[data-studio-role-id]")).toHaveCount(1);
    await expect(page.getByText(/\bX6\b/)).toHaveCount(0);
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("SCC container drag moves every member node with the container", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-scc-drag-"));
  await seedCyclicProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    await page.locator("#console-tab-design").click();
    await setWorkbenchView(page, "bridge");
    await waitForStudioCell(page, "demo-analyst");
    await waitForStudioCell(page, "demo-intake");

    const group = page.locator('#studio-graph-root [data-cell-id^="__ogs-scc-"]').first();
    await expect(group).toBeVisible();
    await expect(page.locator('#studio-graph-root [data-cell-id="__system_start__"]')).toHaveCount(1);
    await expect(page.locator('#studio-graph-root [data-cell-id="__system_end__"]')).toHaveCount(1);
    await expect.poll(async () => page.evaluate(() => {
      const groupElement = document.querySelector<HTMLElement>('#studio-graph-root [data-cell-id^="__ogs-scc-"]');
      const group = groupElement?.getBoundingClientRect();
      const input = document.querySelector<HTMLElement>('#studio-graph-root [data-cell-id="__system_start__"]')?.getBoundingClientRect();
      const output = document.querySelector<HTMLElement>('#studio-graph-root [data-cell-id="__system_end__"]')?.getBoundingClientRect();
      const members = ["demo-analyst", "demo-intake"].map((id) =>
        document.querySelector<HTMLElement>(`#studio-graph-root [data-cell-id="${id}"]`)?.getBoundingClientRect()
      );
      if (!group || !input || !output || members.some((member) => !member)) return null;
      const overlaps = (left: DOMRect, right: DOMRect) => left.left < right.right && right.left < left.right &&
        left.top < right.bottom && right.top < left.bottom;
      return {
        boundaryOverlaps: [input, output].filter((node) => overlaps(group, node)).length,
        memberContainment: members.every((member) => member!.left >= group.left && member!.right <= group.right &&
          member!.top >= group.top && member!.bottom <= group.bottom),
        borderVisible: Boolean(groupElement?.querySelector("rect") && getComputedStyle(groupElement.querySelector("rect")!).stroke !== "none")
      };
    })).toEqual({ boundaryOverlaps: 0, memberContainment: true, borderVisible: true });
    await expect.poll(async () => page.locator("#studio-graph-root .x6-edge-label text").allTextContents())
      .toEqual(expect.arrayContaining(["2.1", "2.2"]));
    await expect.poll(async () => page.evaluate(() => {
      const badges = Array.from(document.querySelectorAll<SVGGElement>("#studio-graph-root .x6-edge-label"))
        .filter((label) => Boolean(label.querySelector(".studio-edge-topology-label")))
        .map((label) => label.getBoundingClientRect());
      const nodes = Array.from(document.querySelectorAll<SVGGElement>("#studio-graph-root .x6-node[data-cell-id]"))
        .filter((node) => !node.getAttribute("data-cell-id")?.startsWith("__ogs-scc-"))
        .map((node) => node.getBoundingClientRect());
      return badges.filter((badge) => nodes.some((node) =>
        badge.left < node.right && node.left < badge.right && badge.top < node.bottom && node.top < badge.bottom
      )).length;
    })).toBe(0);
    await expect.poll(async () => page.evaluate(() => {
      const group = document.querySelector<HTMLElement>('#studio-graph-root [data-cell-id^="__ogs-scc-"]')?.getBoundingClientRect();
      if (!group) return -1;
      const labels = Array.from(document.querySelectorAll<SVGGElement>("#studio-graph-root .x6-edge.is-loop-back .x6-edge-label"))
        .filter((label) => label.textContent?.trim() && !label.querySelector(".studio-edge-topology-label"));
      return labels.filter((label) => {
        const bounds = label.getBoundingClientRect();
        return bounds.left < group.left || bounds.right > group.right || bounds.top < group.top || bounds.bottom > group.bottom;
      }).map((label) => {
        const bounds = label.getBoundingClientRect();
        return {
          text: label.textContent?.trim(),
          left: Math.round(bounds.left - group.left),
          right: Math.round(group.right - bounds.right),
          top: Math.round(bounds.top - group.top),
          bottom: Math.round(group.bottom - bounds.bottom)
        };
      });
    })).toEqual([]);
    await expect(page.locator('#studio-graph-root .x6-edge.is-loop-back')).toHaveCount(2);
    await expect.poll(async () => page.evaluate(() => Array.from(
      document.querySelectorAll<SVGGElement>('#studio-graph-root .x6-edge.is-loop-back')
    ).map((edge) => {
      const path = edge.querySelector<SVGPathElement>('path[marker-end]');
      const connection = edge.querySelector<SVGPathElement>('path[marker-end]')
        || edge.querySelector<SVGPathElement>('.connection');
      const style = connection ? getComputedStyle(connection) : null;
      return {
        hasTargetMarker: Boolean(path?.getAttribute("marker-end")),
        dashed: Boolean(style && style.strokeDasharray !== "none"),
        strokeWidth: Number.parseFloat(style?.strokeWidth || "0")
      };
    }))).toEqual([
      { hasTargetMarker: true, dashed: true, strokeWidth: 2.2 },
      { hasTargetMarker: true, dashed: true, strokeWidth: 2.2 }
    ]);

    const before = await page.evaluate(() => {
      const cellBox = (id: string) => {
        const cell = document.querySelector<HTMLElement>(id === "__ogs-scc-"
          ? '#studio-graph-root [data-cell-id^="__ogs-scc-"]'
          : `#studio-graph-root [data-cell-id="${id}"]`);
        const transform = cell?.getAttribute("transform") || "";
        const match = transform.match(/translate\(([-\d.]+)[ ,]([-\d.]+)\)/);
        return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
      };
      return {
        group: cellBox("__ogs-scc-"),
        analyst: cellBox("demo-analyst"),
        intake: cellBox("demo-intake")
      };
    });
    expect(before.group).toBeTruthy();
    expect(before.analyst).toBeTruthy();
    expect(before.intake).toBeTruthy();
    if (!before.group || !before.analyst || !before.intake) return;

    const groupBounds = await group.boundingBox();
    expect(groupBounds).toBeTruthy();
    if (!groupBounds) return;
    const dragStart = { x: groupBounds.x + groupBounds.width - 8, y: groupBounds.y + 8 };
    await page.mouse.move(dragStart.x, dragStart.y);
    await page.mouse.down();
    await page.mouse.move(dragStart.x, dragStart.y + 72, { steps: 8 });
    await page.mouse.up();
    const dragResult = await page.evaluate((initial) => {
      const cellBox = (id: string) => {
        const cell = document.querySelector<HTMLElement>(id === "__ogs-scc-"
          ? '#studio-graph-root [data-cell-id^="__ogs-scc-"]'
          : `#studio-graph-root [data-cell-id="${id}"]`);
        const transform = cell?.getAttribute("transform") || "";
        const match = transform.match(/translate\(([-\d.]+)[ ,]([-\d.]+)\)/);
        return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
      };
      const after = {
        group: cellBox("__ogs-scc-"),
        analyst: cellBox("demo-analyst"),
        intake: cellBox("demo-intake")
      };
      if (!after.group || !after.analyst || !after.intake) return false;
      const groupDelta = { x: after.group.x - initial.group.x, y: after.group.y - initial.group.y };
      const analystDelta = { x: after.analyst.x - initial.analyst.x, y: after.analyst.y - initial.analyst.y };
      const intakeDelta = { x: after.intake.x - initial.intake.x, y: after.intake.y - initial.intake.y };
      const groupBounds = document.querySelector<HTMLElement>('#studio-graph-root [data-cell-id^="__ogs-scc-"]')?.getBoundingClientRect();
      const memberBounds = ["demo-analyst", "demo-intake"].map((id) =>
        document.querySelector<HTMLElement>(`#studio-graph-root [data-cell-id="${id}"]`)?.getBoundingClientRect()
      );
      const boundaryBounds = ["__system_start__", "__system_end__"].map((id) =>
        document.querySelector<HTMLElement>(`#studio-graph-root [data-cell-id="${id}"]`)?.getBoundingClientRect()
      );
      const overlaps = (left: DOMRect, right: DOMRect) => left.left < right.right && right.left < left.right &&
        left.top < right.bottom && right.top < left.bottom;
      const contained = Boolean(groupBounds && memberBounds.every((bounds) => bounds &&
        bounds.left >= groupBounds.left && bounds.right <= groupBounds.right &&
        bounds.top >= groupBounds.top && bounds.bottom <= groupBounds.bottom));
      const clearOfBoundaries = Boolean(groupBounds && boundaryBounds.every((bounds) => bounds && !overlaps(groupBounds, bounds)));
      return {
        passed: analystDelta.y > 45
        && Math.abs(analystDelta.x - intakeDelta.x) <= 3
        && Math.abs(analystDelta.y - intakeDelta.y) <= 3
        && contained && clearOfBoundaries,
        groupDelta,
        analystDelta,
        intakeDelta,
        contained,
        clearOfBoundaries
      };
    }, before);
    expect(dragResult.passed, JSON.stringify(dragResult)).toBe(true);
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("Studio graph island exposes minimap, focus pulse, and quick open when mounted directly", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-k-direct-"));
  await seedProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  const quickOpenShortcut = process.platform === "darwin" ? "Meta+P" : "Control+P";
  test.info().annotations.push({ type: "server", description: started.url });
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    await page.evaluate(() => {
      const root = document.createElement("div");
      root.id = "studio-graph-direct-root";
      root.style.width = "960px";
      root.style.height = "560px";
      root.style.margin = "24px";
      document.body.appendChild(root);
      const mount = (window as any).OGSVisualizerClient.mountStudioX6Bridge;
      const authoring = {
        project: {
          workdir: "/tmp/direct",
          systemPath: "system.mmd"
        },
        system: {
          systemId: "viz.direct.k",
          systemVersion: "1.0.0",
          entryRoleIds: ["demo-analyst"],
          lawGlobal: "law.minimal.base"
        },
        roles: {
          "demo-analyst": {
            roleId: "demo-analyst",
            title: "Demo Analyst",
            bindingKind: "model",
            modelRef: "openai/gpt-5-nano"
          },
          "qa-reviewer": {
            roleId: "qa-reviewer",
            title: "QA Reviewer",
            bindingKind: "model",
            modelRef: "openai/gpt-5-nano"
          }
        },
        flows: {
          "flow.demo-qa": {
            flowId: "flow.demo-qa",
            fromRoleId: "demo-analyst",
            toRoleId: "qa-reviewer",
            eventType: "READY",
            label: "handoff"
          }
        },
        layout: {
          nodes: {
            "demo-analyst": { x: 120, y: 140, width: 190, height: 90 },
            "qa-reviewer": { x: 420, y: 140, width: 190, height: 90 }
          },
          viewport: { x: 0, y: 0, zoom: 1 }
        }
      };
      const canvas = {
        nodes: [
          { id: "demo-analyst", roleId: "demo-analyst", x: 120, y: 140, width: 190, height: 90, label: "Demo Analyst", bindingKind: "model", badges: [] },
          { id: "qa-reviewer", roleId: "qa-reviewer", x: 420, y: 140, width: 190, height: 90, label: "QA Reviewer", bindingKind: "model", badges: [] }
        ],
        edges: [
          { id: "flow.demo-qa", source: "demo-analyst", target: "qa-reviewer", eventType: "READY", label: "handoff" }
        ],
        viewport: { x: 0, y: 0, zoom: 1 }
      };
      (window as any).__studioDirectOptions = { authoring, canvas };
      mount(root, {
        authoring,
        canvas,
        selectedRoleId: "demo-analyst",
        validation: { ok: true, diagnostics: [] },
        labels: {
          autoLayout: "Switch layout",
          minimap: "Graph minimap",
          quickOpen: "Quick open"
        },
        defaultAutoLayout: false
      });
    });
    await expect(page.locator("#studio-graph-direct-root .studio-graph-toolbar")).toBeVisible();
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-layout]')).toHaveAttribute("aria-label", "Switch layout");
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-minimap]')).toHaveAttribute("aria-label", "Graph minimap");
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-action="technical-details"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#studio-graph-direct-root [data-cell-id=\"demo-analyst\"]")).toBeVisible();
    await expect(page.locator('#studio-graph-direct-root [data-cell-id="demo-analyst"] .studio-role-marker-badge[visibility="visible"]')).toBeAttached();
    await expect(page.locator('#studio-graph-direct-root [data-cell-id="demo-analyst"] .studio-role-marker-text')).toHaveText("DA");
    await expect(page.locator("#studio-graph-direct-root [data-studio-graph-minimap]")).toBeVisible();
    await expect(page.locator("#studio-graph-direct-root [data-minimap-role-id=\"demo-analyst\"]")).toBeVisible();
    const directGraph = page.locator("#studio-graph-direct-root");
    await expect.poll(async () => directGraph.evaluate((root) => {
      const edgePath = root.querySelector('[data-cell-id="flow.demo-qa"] path[marker-end]');
      return {
        businessEdge: Boolean(root.querySelector('[data-cell-id="flow.demo-qa"]')),
        hasTargetMarker: Boolean(edgePath?.getAttribute("marker-end"))
      };
    })).toEqual({
      businessEdge: true,
      hasTargetMarker: true
    });
    await expect.poll(() => directGraph.locator(".x6-edge-label rect").count()).toBeGreaterThan(0);

    await page.evaluate(() => {
      const root = document.getElementById("studio-graph-direct-root");
      const mount = (window as any).OGSVisualizerClient.mountStudioX6Bridge;
      const { authoring, canvas } = (window as any).__studioDirectOptions;
      mount(root, {
        authoring,
        canvas,
        selectedRoleId: "qa-reviewer",
        editSelectionRequest: 1,
        validation: { ok: true, diagnostics: [] },
        labels: {
          autoLayout: "Switch layout",
          minimap: "Graph minimap",
          quickOpen: "Quick open"
        },
        defaultAutoLayout: false
      });
    });
    await expectStudioCellPulse(page, "qa-reviewer");

    await page.locator("#studio-graph-direct-root").click();
    await page.keyboard.press(quickOpenShortcut);
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-quick-open]')).toBeVisible();
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-quick-open-input]')).toHaveAttribute("aria-label", "Quick open");
    await page.locator('#studio-graph-direct-root [data-studio-graph-quick-open-input]').fill("Demo Analyst");
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-quick-open-item] strong').first()).toHaveText("Demo Analyst");
    await page.locator('#studio-graph-direct-root [data-studio-graph-quick-open-input]').fill("handoff");
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-quick-open-item] strong')).toContainText("Demo Analyst → QA Reviewer · handoff");
    await page.locator('#studio-graph-direct-root [data-studio-graph-quick-open-input]').fill("demo-analyst");
    await page.keyboard.press("Enter");
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-quick-open]')).toBeHidden();
    await expectStudioCellPulse(page, "demo-analyst");
    await page.evaluate(() => {
      const root = document.getElementById("studio-graph-direct-root");
      const mount = (window as any).OGSVisualizerClient.mountStudioX6Bridge;
      const { authoring, canvas } = (window as any).__studioDirectOptions;
      mount(root, { authoring, canvas, mode: "product-edit", defaultAutoLayout: false });
    });
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-action="quick-open"]')).toBeHidden();
    await page.locator("#studio-graph-direct-root").click();
    await page.keyboard.press(quickOpenShortcut);
    await expect(page.locator('#studio-graph-direct-root [data-studio-graph-quick-open]')).toBeHidden();
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("fan-out projection uses nearby ports without replacing business edges", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-bundle-"));
  await seedProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  test.info().annotations.push({ type: "server", description: started.url });
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    await page.evaluate(() => {
      const root = document.createElement("div");
      root.id = "studio-graph-bundle-root";
      root.style.width = "960px";
      root.style.height = "560px";
      document.body.appendChild(root);
      const roles = ["source", "left", "right"];
      const authoring = {
        project: { workdir: "/tmp/bundle", systemPath: "system.mmd" },
        system: { systemId: "viz.bundle", systemVersion: "1.0.0", entryRoleIds: ["source"], lawGlobal: "law.minimal.base" },
        roles: Object.fromEntries(roles.map((roleId) => [roleId, {
          roleId,
          title: roleId,
          bindingKind: "model",
          modelRef: "openai/gpt-5-nano"
        }])),
        flows: {
          "flow.source.left": { flowId: "flow.source.left", fromRoleId: "source", toRoleId: "left", eventType: "READY", label: "left" },
          "flow.source.right": { flowId: "flow.source.right", fromRoleId: "source", toRoleId: "right", eventType: "READY", label: "right" }
        },
        layout: {
          nodes: {
            source: { x: 120, y: 210, width: 190, height: 90 },
            left: { x: 460, y: 120, width: 190, height: 90 },
            right: { x: 460, y: 330, width: 190, height: 90 }
          },
          viewport: { x: 0, y: 0, zoom: 1 }
        }
      };
      const canvas = {
        nodes: roles.map((roleId) => ({ id: roleId, roleId, x: authoring.layout.nodes[roleId].x, y: authoring.layout.nodes[roleId].y, width: 190, height: 90, label: roleId, bindingKind: "model", badges: [] })),
        edges: [
          { id: "flow.source.left", source: "source", target: "left", eventType: "READY", label: "left" },
          { id: "flow.source.right", source: "source", target: "right", eventType: "READY", label: "right" }
        ],
        viewport: { x: 0, y: 0, zoom: 1 }
      };
      const options: any = {
        authoring,
        canvas,
        validation: { ok: true, diagnostics: [] },
        defaultAutoLayout: false,
        onApplyCommand: (result: any) => {
          options.authoring = result.authoring;
          options.canvas = result.canvas;
          (window as any).OGSVisualizerClient.mountStudioX6Bridge(root, options);
        }
      };
      (window as any).OGSVisualizerClient.mountStudioX6Bridge(root, options);
    });
    const root = page.locator("#studio-graph-bundle-root");
    await expect(root.locator('[data-cell-id="flow.source.left"]')).toBeVisible();
    await expect(root.locator('[data-cell-id="flow.source.right"]')).toBeVisible();
    await expect(root.locator('[data-cell-id^="__ogs-layout-bundle:"]')).toHaveCount(0);
    await expect(root.locator('[data-cell-id^="__ogs-layout-junction:"]')).toHaveCount(0);
    await expect(root.locator('[data-cell-id="source"] [data-studio-port="out"]')).toHaveCount(2);
    await expect(root.locator('[data-cell-id="source"] [data-studio-port-body="out"]')).toHaveCount(2);
    await expect(root.locator('[data-cell-id="source"] [data-studio-port-body="out"]').first()).toHaveAttribute("r", "3.5");
    await expect(root.locator('[data-cell-id="source"] [data-studio-port-hit="out"]')).toHaveCount(2);
    await expect(root.locator('[data-cell-id="source"] [data-studio-port-hit="out"]').first()).toHaveAttribute("r", "7");
    await expect(root.locator('[data-cell-id="left"] [data-studio-port-body="in"]').first()).toHaveAttribute("fill", "transparent");
    await expect(root.locator('[data-cell-id="left"] [data-studio-port-hit="in"]').first()).toHaveAttribute("r", "7");
    await expect.poll(async () => root.evaluate((element) => {
      return ["flow.source.left", "flow.source.right"].map((edgeId) => {
        const path = element.querySelector<SVGPathElement>(`[data-cell-id="${edgeId}"] path[marker-end]`);
        const targetId = edgeId === "flow.source.left" ? "left" : "right";
        const sourcePorts = element.querySelectorAll<SVGElement>('[data-cell-id="source"] [data-studio-port-body="out"]');
        const targetPorts = element.querySelectorAll<SVGElement>(`[data-cell-id="${targetId}"] [data-studio-port-body="in"]`);
        if (!path || sourcePorts.length === 0 || targetPorts.length === 0) {
          return { edgeId, hasTargetMarker: false, hasVisibleTerminalSegment: false, sourcePortAttached: false, targetPortAttached: false };
        }
        const length = path.getTotalLength();
        const matrix = path.getScreenCTM();
        if (!matrix) return { edgeId, hasTargetMarker: false, hasVisibleTerminalSegment: false, sourcePortAttached: false, targetPortAttached: false };
        const toScreen = (distance: number) => {
          const point = path.getPointAtLength(distance);
          return new DOMPoint(point.x, point.y).matrixTransform(matrix);
        };
        const start = toScreen(0);
        const end = toScreen(length);
        const afterStart = toScreen(Math.min(4, length));
        const beforeTarget = toScreen(Math.max(0, length - 4));
        const beforeEnd = toScreen(Math.max(0, length - 10));
        const distanceToPortRim = (ports: NodeListOf<SVGElement>, point: DOMPoint) => Math.min(...Array.from(ports, (port) => {
          const bounds = port.getBoundingClientRect();
          const radius = Math.min(bounds.width, bounds.height) / 2;
          const centerX = bounds.left + bounds.width / 2;
          const centerY = bounds.top + bounds.height / 2;
          return Math.abs(Math.hypot(point.x - centerX, point.y - centerY) - radius);
        }));
        const outwardDot = (ports: NodeListOf<SVGElement>, endpoint: DOMPoint, next: DOMPoint) => {
          const centers = Array.from(ports, (port) => {
            const bounds = port.getBoundingClientRect();
            return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
          });
          const center = centers.sort((left, right) =>
            Math.hypot(endpoint.x - left.x, endpoint.y - left.y) - Math.hypot(endpoint.x - right.x, endpoint.y - right.y)
          )[0];
          if (!center) return -1;
          const radialX = endpoint.x - center.x;
          const radialY = endpoint.y - center.y;
          const tangentX = next.x - endpoint.x;
          const tangentY = next.y - endpoint.y;
          const lengths = Math.hypot(radialX, radialY) * Math.hypot(tangentX, tangentY);
          return lengths ? (radialX * tangentX + radialY * tangentY) / lengths : -1;
        };
        return {
          edgeId,
          hasTargetMarker: Boolean(path.getAttribute("marker-end")),
          hasVisibleTerminalSegment: Math.hypot(end.x - beforeEnd.x, end.y - beforeEnd.y) >= 8,
          sourcePortAttached: distanceToPortRim(sourcePorts, start) <= 2,
          targetPortAttached: distanceToPortRim(targetPorts, end) <= 2,
          sourceLeavesPortNormally: outwardDot(sourcePorts, start, afterStart) > 0.95,
          targetEntersPortNormally: outwardDot(targetPorts, end, beforeTarget) > 0.95
        };
      });
    })).toEqual([
      { edgeId: "flow.source.left", hasTargetMarker: true, hasVisibleTerminalSegment: true, sourcePortAttached: true, targetPortAttached: true, sourceLeavesPortNormally: true, targetEntersPortNormally: true },
      { edgeId: "flow.source.right", hasTargetMarker: true, hasVisibleTerminalSegment: true, sourcePortAttached: true, targetPortAttached: true, sourceLeavesPortNormally: true, targetEntersPortNormally: true }
    ]);
    await expect.poll(async () => root.evaluate((element) =>
      Array.from(element.querySelectorAll("[data-cell-id]")).filter((cell) => {
        const id = cell.getAttribute("data-cell-id") || "";
        return id === "flow.source.left" || id === "flow.source.right";
      }).length
    )).toBe(2);
    await root.locator('[data-cell-id="source"]').click();
    const addEdgeButton = root.locator('[data-studio-graph-action="add-edge"]');
    await addEdgeButton.click();
    await expect(root.locator('[data-cell-id="source"]')).toHaveClass(/is-relationship-source/);
    await expect(root.locator('[data-cell-id="source"] [data-studio-connect-port]')).toHaveCount(4);
    await root.locator('[data-cell-id="right"]').hover();
    await expect(root.locator('[data-cell-id="right"]')).toHaveClass(/is-connection-target/);
    await dragStudioConnectPort(page, "source", "right", "#studio-graph-bundle-root");
    await expect(root.locator('form[data-studio-command-form="add-edge"]')).toHaveCount(0);
    await expect.poll(async () => root.locator(".x6-edge").count()).toBe(3);
    await expect.poll(() => root.evaluate((element) => ({
      connecting: element.classList.contains("is-relationship-connecting"),
      pressed: element.querySelector('[data-studio-graph-action="add-edge"]')?.getAttribute("aria-pressed")
    }))).toEqual({ connecting: false, pressed: "false" });
    await expect(root.locator('[data-studio-graph-action="validate"]')).toBeEnabled();
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("cyclic flow and stacked layouts align every dynamic edge terminal with its visible port normal", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-port-normal-uat-"));
  await seedCyclicProject(workdir);
  const started = await startBrowserCompatibleVisualizationServer(workdir);
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(started.url);
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    await page.getByRole("tab", { name: designTabName }).click();
    await expect(page.locator("#studio-graph-root")).toBeVisible();

    const auditPorts = () => page.locator("#studio-graph-root").evaluate((root) => {
      const readPortCircle = (roleId: string, portSelector: string) =>
        Array.from(root.querySelectorAll<SVGElement>(`[data-cell-id="${roleId}"] ${portSelector}`)).map((port) => {
          const bounds = port.getBoundingClientRect();
          return {
            x: bounds.left + bounds.width / 2,
            y: bounds.top + bounds.height / 2,
            r: Math.min(bounds.width, bounds.height) / 2
          };
        });
      const checkTerminal = (
        ports: Array<{ x: number; y: number; r: number }>,
        endpoint: DOMPoint,
        next: DOMPoint
      ) => {
        const nearest = ports.slice().sort((left, right) =>
          Math.hypot(endpoint.x - left.x, endpoint.y - left.y) - Math.hypot(endpoint.x - right.x, endpoint.y - right.y)
        )[0];
        if (!nearest) return { rimError: 999, dot: -1 };
        const radialX = endpoint.x - nearest.x;
        const radialY = endpoint.y - nearest.y;
        const radialLen = Math.hypot(radialX, radialY);
        const tangentX = next.x - endpoint.x;
        const tangentY = next.y - endpoint.y;
        const tangentLen = Math.hypot(tangentX, tangentY);
        return {
          rimError: Math.abs(radialLen - nearest.r),
          dot: radialLen > 0 && tangentLen > 0 ? (radialX * tangentX + radialY * tangentY) / (radialLen * tangentLen) : -1
        };
      };

      const roleEdges = Array.from(root.querySelectorAll<SVGGElement>(".x6-edge[data-cell-id]")).flatMap((edgeEl) => {
        const edgeId = edgeEl.getAttribute("data-cell-id") || "";
        const path = edgeEl.querySelector<SVGPathElement>("path[marker-end]");
        if (!path || edgeId.startsWith("__ogs-")) return [];
        const parts = edgeId.split(":");
        const sourceId = parts[1];
        const targetId = parts[3];
        if (!sourceId || !targetId || sourceId === "start" || targetId === "end") return [];
        const sourcePorts = readPortCircle(sourceId, '[data-studio-port-body="out"]');
        const targetPorts = readPortCircle(targetId, '[data-studio-port-body="in"]');
        const length = path.getTotalLength();
        const matrix = path.getScreenCTM();
        if (!matrix || length <= 4 || !sourcePorts.length || !targetPorts.length) return [];
        const toScreen = (distance: number) => {
          const point = path.getPointAtLength(distance);
          return new DOMPoint(point.x, point.y).matrixTransform(matrix);
        };
        const start = toScreen(0);
        const afterStart = toScreen(Math.min(4, length));
        const end = toScreen(length);
        const beforeEnd = toScreen(Math.max(0, length - 4));
        const src = checkTerminal(sourcePorts, start, afterStart);
        const tgt = checkTerminal(targetPorts, end, beforeEnd);
        return [{
          edgeId,
          src,
          tgt,
          // X6 retracts the path end by ~strokeWidth (up to ~2.2px on loop edges)
          // so the block arrowhead tip lands flush on the visible port rim.
          sourceAligned: src.rimError <= 1.5 && src.dot > 0.99,
          targetAligned: tgt.rimError <= 3 && tgt.dot > 0.99
        }];
      });
      return roleEdges;
    });

    const layoutSelect = page.locator("#studio-graph-root [data-studio-graph-layout]");
    for (const mode of ["flow", "stacked"] as const) {
      await layoutSelect.selectOption(mode);
      await expect(layoutSelect).toHaveValue(mode);
      await expect.poll(async () => auditPorts()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ sourceAligned: true, targetAligned: true })
        ])
      );
      const audited = await auditPorts();
      expect(audited.length, `${mode}: ${JSON.stringify(audited)}`).toBeGreaterThanOrEqual(2);
      for (const item of audited) {
        expect(item.sourceAligned, `${mode} ${item.edgeId} src=${JSON.stringify(item.src)}`).toBe(true);
        expect(item.targetAligned, `${mode} ${item.edgeId} tgt=${JSON.stringify(item.tgt)}`).toBe(true);
      }
    }
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("contract workspace supports keyboard editing and validation on a narrow viewport", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-contract-uat-"));
  await seedContractProject(workdir);
  const started = await startBrowserCompatibleVisualizationServer(workdir);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(started.url);
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    await page.getByRole("tab", { name: designTabName }).click();
    await setWorkbenchView(page, "bridge");
    await expect(page.locator('[data-studio-side-tab="structure"]')).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Show right panel" }).click();
    const systemSettings = page.locator(".studio-system-settings");
    await expect(systemSettings).toBeVisible();
    await systemSettings.locator("summary").focus();
    await page.keyboard.press("Enter");
    const contractEditor = page.locator(".studio-contract-editor");
    await expect(contractEditor).toBeVisible();
    await expect(contractEditor).toContainText("0 / 1 eligible flows covered");
    await expect(contractEditor.locator("tbody tr").first()).toContainText("missing");
    await contractEditor.locator("summary").first().focus();
    await page.keyboard.press("Enter");
    await expect(contractEditor.locator("[data-contract-row]")).toHaveCount(1);
    const schemaDisclosure = contractEditor.locator("details").filter({ has: page.locator("[data-contract-file-content]") });
    await schemaDisclosure.locator("summary").focus();
    await page.keyboard.press("Enter");
    const schemaEditor = contractEditor.locator("[data-contract-file-editor]");
    const schemaInput = schemaEditor.locator("[data-contract-file-content]");
    await schemaInput.focus();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
    await page.keyboard.type("{");
    await schemaEditor.locator("[data-contract-file-save]").focus();
    await page.keyboard.press("Enter");
    await expect(schemaEditor.locator("[data-contract-save-error]")).not.toBeEmpty();
    await expect(schemaInput).toHaveValue("{");
    const validSchema = JSON.stringify({
      type: "object",
      properties: { request: { type: "string" }, priority: { type: "integer" } },
      required: ["request"],
      additionalProperties: false
    }, null, 2);
    await schemaInput.fill(validSchema);
    await schemaEditor.locator("[data-contract-file-save]").focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => readFile(path.resolve(workdir, ".ogs/contracts/analyst-input.schema.json"), "utf8")
      .then((content) => content.trim()).catch(() => ""))
      .toBe(validSchema);
    await expect.poll(() => schemaInput.inputValue().then((content) => content.trim())).toBe(validSchema);
    if (await contractEditor.getAttribute("open") === null) {
      await contractEditor.locator("summary").first().press("Enter");
    }
    await expect(contractEditor).toHaveAttribute("open", "");
    const contractId = contractEditor.locator('[data-contract-property="id"]');
    await contractId.fill("analyst.input.v2");
    await contractEditor.locator("[data-contract-manifest-save]").focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => readFile(path.resolve(workdir, ".ogs/contracts/handoff.contracts.json"), "utf8")
      .then(JSON.parse).then((manifest) => manifest.contracts[0].id).catch(() => ""))
      .toBe("analyst.input.v2");
    await expect(contractId).toHaveValue("analyst.input.v2");
    await expect(contractEditor).toContainText("0 / 1 eligible flows covered");
    if (await contractEditor.getAttribute("open") === null) {
      await contractEditor.locator("summary").first().press("Enter");
    }
    const contractRows = contractEditor.locator("[data-contract-row]");
    const contractCountBeforeAdd = await contractRows.count();
    const addContractButton = contractEditor.locator("[data-contract-add]");
    await expect(addContractButton).toHaveAttribute("data-bound-contract-add", "true");
    await addContractButton.click();
    await expect(contractRows).toHaveCount(contractCountBeforeAdd + 1);
    const flowContract = contractEditor.locator("[data-contract-row]").last();
    await flowContract.locator('[data-contract-property="id"]').fill("analyst-to-intake.v1");
    await flowContract.locator('[data-contract-property="fromRoleId"]').fill("demo-analyst");
    await flowContract.locator('[data-contract-property="eventType"]').fill("READY");
    await flowContract.locator('[data-contract-property="toRoleId"]').fill("demo-intake");
    await flowContract.locator('[data-contract-property="schema"]').fill("analyst-input.schema.json");
    await contractEditor.locator("[data-contract-manifest-save]").focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => readFile(path.resolve(workdir, ".ogs/contracts/handoff.contracts.json"), "utf8")
      .then(JSON.parse).then((manifest) => manifest.contracts.map((entry: { id: string }) => entry.id)).catch(() => []))
      .toEqual(["analyst.input.v2", "analyst-to-intake.v1"]);
    await expect(contractEditor).toContainText("1 / 1 eligible flows covered");
    if (await contractEditor.getAttribute("open") === null) {
      await contractEditor.locator("summary").first().focus();
      await page.keyboard.press("Enter");
    }
    const roleTargetButton = contractEditor.locator('[data-studio-contract-target-kind="role"][data-studio-contract-target-id="demo-analyst"]');
    await expect(roleTargetButton).toBeVisible();
    await roleTargetButton.press("Enter");
    await expect(page.locator("#studio-graph-root")).toHaveAttribute("data-selected-role-id", "demo-analyst");
    const openSystemSettings = page.locator("[data-studio-open-system-settings]");
    await openSystemSettings.focus();
    await page.keyboard.press("Enter");
    const reopenedContractEditor = page.locator(".studio-contract-editor");
    await expect(reopenedContractEditor).toBeAttached({ timeout: 10000 });
    if (await reopenedContractEditor.getAttribute("open") === null) {
      await reopenedContractEditor.locator("summary").first().focus();
      await page.keyboard.press("Enter");
    }
    const flowTargetButton = reopenedContractEditor.locator('[data-studio-contract-target-kind="flow"]').first();
    const targetFlowKey = await flowTargetButton.getAttribute("data-studio-contract-target-id");
    expect(targetFlowKey).toBeTruthy();
    await expect(flowTargetButton).toBeVisible();
    await flowTargetButton.press("Enter");
    await expect(page.locator("#studio-graph-root")).toHaveAttribute("data-selected-flow-key", targetFlowKey!);
    const workspaceWidth = await page.locator("#studio-graph-root").evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth
    }));
    expect(workspaceWidth.scroll).toBeLessThanOrEqual(workspaceWidth.client + 1);
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("mapping UAT covers nested direct and Join sources plus quorum source gating", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-mapping-uat-"));
  await seedComplexMappingProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.goto(started.url);
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    await page.getByRole("tab", { name: designTabName }).click();
    await setWorkbenchView(page, "bridge");
    await expect(page.locator('[data-studio-side-tab="structure"]')).toHaveAttribute("aria-pressed", "true");
    const authoringDraftPath = path.resolve(workdir, ".ogs/studio/system.authoring.json");
    const rolesSection = page.locator("[data-studio-role-list-section]");
    if (await rolesSection.getAttribute("open") === null) await rolesSection.locator("summary").click();
    await page.locator('[data-studio-role-id="demo-analyst"]').click();
    const analystEditor = page.locator('[data-role-config-editor="demo-analyst"]');
    await expect(analystEditor).toBeVisible();
    await analystEditor.locator("[data-context-map-add]").click();
    await analystEditor.locator("[data-context-map-target]").last().fill("issueId");
    await analystEditor.locator("[data-context-map-selector]").last().selectOption("direct.data");
    await analystEditor.locator("[data-context-map-path]").last().fill("issue.id");
    await expect(analystEditor.locator("[data-context-map-path]").last()).toHaveValue("issue.id");
    await analystEditor.locator("[data-context-map-path]").last().press("Tab");
    await expect(analystEditor.locator("[data-context-map-preview]")).toContainText("direct.data.issue.id");
    await expect(analystEditor.locator("[data-context-map-path]").last()).toHaveAttribute("data-bound-context-map-path-edit", "true");
    await expect(analystEditor.locator("[data-context-map-path]").last()).toHaveAttribute("aria-invalid", "false");
    await expect(analystEditor.locator("[data-context-map-optional]").last()).toBeEnabled();
    await analystEditor.locator("[data-role-config-save='demo-analyst']").click();
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "demo-analyst": { contextMap: { issueId: "direct.data.issue.id" } } }
    });
    await analystEditor.locator("[data-context-map-optional]").last().check();
    await analystEditor.locator("[data-role-config-save='demo-analyst']").click();
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "demo-analyst": { contextMap: { issueId: "direct.data.issue.id?" } } }
    });
    const analystPath = analystEditor.locator("[data-context-map-path]").last();
    await analystPath.fill("issue..id");
    await expect(analystPath).toHaveAttribute("aria-invalid", "true");
    await analystEditor.locator("[data-role-config-save='demo-analyst']").click();
    await expect(analystEditor).toContainText("The composed Selector direct.data.issue..id? is invalid.");
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "demo-analyst": { contextMap: { issueId: "direct.data.issue.id?" } } }
    });
    await analystPath.fill(".issue.id.");
    await expect(analystPath).toHaveAttribute("aria-invalid", "true");
    await analystEditor.locator("[data-role-config-save='demo-analyst']").click();
    await expect(analystEditor).toContainText("The composed Selector direct.data..issue.id.? is invalid.");
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "demo-analyst": { contextMap: { issueId: "direct.data.issue.id?" } } }
    });
    await analystEditor.locator("[data-context-map-selector]").last().selectOption("direct.content");
    await analystPath.fill("issue.id");
    await expect(analystPath).toHaveAttribute("aria-invalid", "true");
    await analystEditor.locator("[data-role-config-save='demo-analyst']").click();
    await expect(analystEditor).toContainText("The composed Selector direct.content.issue.id is invalid.");
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "demo-analyst": { contextMap: { issueId: "direct.data.issue.id?" } } }
    });
    await analystEditor.locator("[data-context-map-selector]").last().selectOption("direct.data");
    await analystPath.fill("issue.id");
    await analystEditor.locator("[data-role-config-save='demo-analyst']").click();
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "demo-analyst": { contextMap: { issueId: "direct.data.issue.id?" } } }
    });
    await page.locator('[data-studio-selection-back]').click();
    if (await rolesSection.getAttribute("open") === null) await rolesSection.locator("summary").click();
    await page.locator('[data-studio-role-id="test-operator"]').click();
    const reviewerEditor = page.locator('[data-role-config-editor="test-operator"]');
    await expect(reviewerEditor).toBeVisible();
    await expect(reviewerEditor.locator('[data-role-setting="joinMode"]')).toHaveValue("all_of");
    await reviewerEditor.locator("[data-context-map-add]").click();
    await reviewerEditor.locator("[data-context-map-target]").last().fill("reviewSummary");
    const joinSelector = reviewerEditor.locator("[data-context-map-selector]").last();
    await expect(joinSelector.locator('option[value="source(demo-analyst).data"]')).toHaveCount(1);
    await expect(joinSelector.locator('option[value="source(demo-intake).data"]')).toHaveCount(1);
    await expect(joinSelector.locator('option[value="direct.data"]')).toHaveCount(0);
    await joinSelector.selectOption("source(demo-intake).data");
    await expect(joinSelector).toHaveValue("source(demo-intake).data");
    await reviewerEditor.locator("[data-context-map-path]").last().fill("result.summary");
    expect(pageErrors).toEqual([]);
    await expect(reviewerEditor.locator("[data-context-map-path]").last()).toHaveAttribute("aria-invalid", "false");
    await expect(reviewerEditor.locator("[data-context-map-preview]")).toContainText("source(demo-intake).data.result.summary");
    await expect(reviewerEditor.locator("[data-context-map-optional]").last()).toBeEnabled();
    await reviewerEditor.locator("[data-context-map-optional]").last().check();
    await reviewerEditor.locator("[data-role-config-save='test-operator']").click();
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "test-operator": { contextMap: { reviewSummary: "source(demo-intake).data.result.summary?" } } }
    });
    const savedAuthoring = JSON.parse(await readFile(authoringDraftPath, "utf8"));
    const generateResponse = await page.request.post(new URL("/api/v2/ogs/workspace/studio/authoring/generate-mmd", started.url).toString(), {
      data: { authoring: savedAuthoring }
    });
    expect(generateResponse.status()).toBe(200);
    const generated = await generateResponse.json();
    expect(generated.validation?.ok).toBe(true);
    const generatedContextMapLines = generated.systemSource.split(/\r?\n/).filter((line: string) => line.startsWith("%% context.map."));
    const expectedContextMapLines = Object.entries(savedAuthoring.roles).flatMap(([roleId, role]: [string, { contextMap?: Record<string, string> }]) =>
      Object.entries(role.contextMap || {}).map(([field, selector]) => `%% context.map.${roleId}.${field}=${selector}`)
    ).sort();
    expect(generatedContextMapLines.sort()).toEqual(expectedContextMapLines);
    const importResponse = await page.request.post(new URL("/api/v2/ogs/workspace/studio/authoring/import-mmd", started.url).toString(), {
      data: { systemSource: generated.systemSource, systemPath: "system.mmd" }
    });
    expect(importResponse.status()).toBe(200);
    const imported = await importResponse.json();
    expect(Object.fromEntries(Object.entries(imported.authoring.roles).map(([roleId, role]: [string, { contextMap?: Record<string, string> }]) => [roleId, role.contextMap || {}]))).toEqual(
      Object.fromEntries(Object.entries(savedAuthoring.roles).map(([roleId, role]: [string, { contextMap?: Record<string, string> }]) => [roleId, role.contextMap || {}]))
    );
    await reviewerEditor.locator('[data-role-setting="joinMode"]').selectOption("quorum_of");
    await reviewerEditor.locator('[data-role-setting="joinMin"]').fill("1");
    await expect(reviewerEditor.locator("[data-context-map-selector]").last().locator('option[value="source(demo-intake).data"]')).toHaveAttribute("disabled", "");
    await expect(reviewerEditor.locator("[data-context-map-selector]").last().locator('option[value="source(demo-analyst).data"]')).toHaveCount(0);
    await expect(reviewerEditor.locator("[data-context-map-optional]").last()).toBeDisabled();
    await reviewerEditor.locator('[data-role-setting="joinMin"]').fill("2");
    await expect(reviewerEditor.locator("[data-context-map-selector]").last().locator('option[value="source(demo-intake).data"]')).toBeEnabled();
    await reviewerEditor.locator("[data-role-config-save='test-operator']").click();
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      roles: { "test-operator": { joinMode: "quorum_of", joinMin: 2 } }
    });
    await page.reload();
    await page.getByRole("tab", { name: designTabName }).click();
    await setWorkbenchView(page, "bridge");
    if (await rolesSection.getAttribute("open") === null) await rolesSection.locator("summary").click();
    await page.locator('[data-studio-role-id="test-operator"]').click();
    const reloadedReviewerEditor = page.locator('[data-role-config-editor="test-operator"]');
    await expect(reloadedReviewerEditor.locator('[data-role-setting="joinMode"]')).toHaveValue("quorum_of");
    await expect(reloadedReviewerEditor.locator('[data-role-setting="joinMin"]')).toHaveValue("2");
    expect(pageErrors).toEqual([]);
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("Start and End configure dispatch, aggregation, and each connected flow in the visual graph", async ({ page }) => {
  test.setTimeout(60000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-boundary-config-"));
  await seedProject(workdir);
  await writeFile(path.resolve(workdir, "system.mmd"), [
    "flowchart TD",
    "%% system.id=viz.build.layout",
    "%% system.version=1.0.0",
    "%% law.global=law.minimal.base",
    "start[开始] -->|START| analyst[Role:demo-analyst]",
    "start[开始] -->|START| intake[Role:demo-intake]",
    "start[开始] -->|START| operator[Role:test-operator]",
    "analyst[Role:demo-analyst] -->|READY| end[结束]",
    "intake[Role:demo-intake] -->|READY| end[结束]",
    "operator[Role:test-operator] -->|READY| end[结束]",
    ""
  ].join("\n"), "utf8");
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  const authoringDraftPath = path.resolve(workdir, ".ogs/studio/system.authoring.json");
  try {
    await page.goto(started.url);
    await page.waitForFunction(() => Boolean((window as any).OGSVisualizerClient?.mountStudioX6Bridge));
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    await page.getByRole("tab", { name: designTabName }).click();
    await setWorkbenchView(page, "bridge");
    await waitForStudioCell(page, "__system_start__");
    await waitForStudioCell(page, "__system_end__");

    await page.locator('#studio-graph-root [data-cell-id="__system_start__"]').click();
    const startEditor = page.locator('[data-boundary-config-editor="start"]');
    await expect(startEditor).toBeVisible();
    await expect(startEditor.locator('[data-boundary-setting="startMode"]')).toBeEnabled();
    await expect(startEditor.locator('[data-boundary-setting="startCount"]')).toHaveAttribute("max", "3");
    await startEditor.locator('[data-boundary-setting="startMode"]').selectOption("random_n");
    await startEditor.locator('[data-boundary-setting="startCount"]').fill("2");
    await startEditor.locator('[data-boundary-settings-save="start"]').click();
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      system: { startDispatch: { mode: "random_n", count: 2 } }
    });

    await page.locator('#studio-graph-root [data-cell-id="__system_end__"]').click();
    const endEditor = page.locator('[data-boundary-config-editor="end"]');
    await expect(endEditor).toBeVisible();
    await expect(endEditor.locator('[data-boundary-setting="endMin"]')).toHaveAttribute("max", "3");
    await endEditor.locator('[data-boundary-setting="endMode"]').selectOption("quorum_of");
    await expect(endEditor.locator('[data-boundary-setting="endMode"]')).toHaveValue("quorum_of");
    await endEditor.locator('[data-boundary-setting="endMin"]').fill("2");
    await expect(endEditor.locator('[data-boundary-setting="endMin"]')).toHaveValue("2");
    await endEditor.locator('[data-boundary-settings-save="end"]').click();
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then(JSON.parse).catch(() => null)).toMatchObject({
      system: { endJoin: { mode: "quorum_of", min: 2 } }
    });

    await page.locator("[data-studio-bridge-list-mode]").selectOption("flows");
    const flowList = page.locator("[data-studio-flow-list-section]");
    const openFlowEditor = async (flowKey: string) => {
      if (!(await flowList.evaluate((element: HTMLDetailsElement) => element.open))) {
        await flowList.locator("summary").click();
      }
      await expect(flowList).toHaveJSProperty("open", true);
      const item = page.locator(`[data-studio-flow-key="${flowKey}"]`);
      await expect(item).toBeVisible();
      await expect(item).toBeEnabled();
      await item.click();
    };
    const startFlows = [
      ["start:START:demo-analyst", "任务分发至分析师"],
      ["start:START:demo-intake", "任务分发至接待员"],
      ["start:START:test-operator", "任务分发至审核员"]
    ];
    for (const [flowKey, label] of startFlows) {
      await openFlowEditor(flowKey);
      const startFlowEditor = page.locator(`[data-flow-config-editor="${flowKey}"]`);
      await expect(startFlowEditor).toBeVisible();
      await expect(startFlowEditor.locator('[data-flow-config-field="eventType"]')).toHaveValue("START");
      await startFlowEditor.locator('[data-flow-config-field="label"]').fill(label);
      await startFlowEditor.locator('[data-flow-config-save]').click();
    }
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then((source) => Object.values(JSON.parse(source).flows)
      .filter((flow: any) => flow.fromRoleId === "__system_start__")
      .map((flow: any) => flow.label)).catch(() => null)).toEqual(startFlows.map(([, label]) => label));

    if (await flowList.getAttribute("open") === null) await flowList.locator("summary").click();
    const endFlows = [
      ["demo-analyst:READY:end", "分析结果送达"],
      ["demo-intake:READY:end", "接待结果送达"],
      ["test-operator:READY:end", "审核结果送达"]
    ];
    for (const [flowKey, label] of endFlows) {
      await openFlowEditor(flowKey);
      const endFlowEditor = page.locator(".studio-flow-config-editor");
      await expect(endFlowEditor).toBeVisible();
      await endFlowEditor.locator('[data-flow-config-field="label"]').fill(label);
      await endFlowEditor.locator('[data-flow-config-save]').click();
    }
    await expect.poll(async () => readFile(authoringDraftPath, "utf8").then((source) => Object.values(JSON.parse(source).flows)
      .filter((flow: any) => flow.toRoleId === "__system_end__")
      .map((flow: any) => flow.label)).catch(() => null)).toEqual(endFlows.map(([, label]) => label));

    await page.reload();
    await page.getByRole("tab", { name: designTabName }).click();
    await setWorkbenchView(page, "bridge");
    await page.locator('#studio-graph-root [data-cell-id="__system_start__"]').click();
    await expect(page.locator('[data-boundary-config-editor="start"] [data-boundary-setting="startMode"]')).toHaveValue("random_n");
    await expect(page.locator('[data-boundary-config-editor="start"] [data-boundary-setting="startCount"]')).toHaveValue("2");
    await page.locator('#studio-graph-root [data-cell-id="__system_end__"]').click();
    await expect(page.locator('[data-boundary-config-editor="end"] [data-boundary-setting="endMode"]')).toHaveValue("quorum_of");
    await expect(page.locator('[data-boundary-config-editor="end"] [data-boundary-setting="endMin"]')).toHaveValue("2");
    expect(pageErrors).toEqual([]);
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("studio graph stays readable and its toolbar remains reachable on mobile", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-mobile-uat-"));
  await seedProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(started.url);
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    await page.getByRole("tab", { name: designTabName }).click();
    await setWorkbenchView(page, "bridge");

    const graph = page.locator("#studio-graph-root");
    const layoutSelect = graph.locator("[data-studio-graph-layout]");
    await expect(layoutSelect).toHaveValue("stacked");
    await waitForStudioCell(page, "demo-analyst");
    const roleNode = graph.locator('[data-cell-id="demo-analyst"]');
    const roleName = roleNode.locator("text").filter({ hasText: "Demo Analyst" }).first();
    await expect(roleName).toBeVisible();
    const roleMarker = roleNode.locator("rect").nth(1);
    const roleMarkerText = roleNode.locator("text").first();
    await expect(roleMarker).toBeVisible();
    await expect(roleMarkerText).toBeVisible();
    const flowLabel = graph.locator(".x6-edge-label").filter({ hasText: "READY" }).first();
    await expect.poll(async () => Boolean(await flowLabel.boundingBox())).toBe(true);
    const markerBounds = await roleMarker.boundingBox();
    const markerTextBounds = await roleMarkerText.boundingBox();
    const flowLabelBounds = await flowLabel.boundingBox();
    expect(markerBounds).toBeTruthy();
    expect(markerTextBounds).toBeTruthy();
    expect(flowLabelBounds).toBeTruthy();
    if (markerBounds && markerTextBounds) {
      expect(markerTextBounds.x).toBeGreaterThanOrEqual(markerBounds.x);
      expect(markerTextBounds.x + markerTextBounds.width).toBeLessThanOrEqual(markerBounds.x + markerBounds.width);
      expect(markerTextBounds.y).toBeGreaterThanOrEqual(markerBounds.y);
      expect(markerTextBounds.y + markerTextBounds.height).toBeLessThanOrEqual(markerBounds.y + markerBounds.height);
    }
    if (markerBounds && flowLabelBounds) {
      const markerFlowOverlap = markerBounds.x < flowLabelBounds.x + flowLabelBounds.width
        && markerBounds.x + markerBounds.width > flowLabelBounds.x
        && markerBounds.y < flowLabelBounds.y + flowLabelBounds.height
        && markerBounds.y + markerBounds.height > flowLabelBounds.y;
      expect(markerFlowOverlap, JSON.stringify({ markerBounds, flowLabelBounds })).toBe(false);
    }
    await expect(roleNode.locator("text").filter({ hasText: "entry" })).toHaveCount(0);
    await expect(roleNode.locator("title")).toContainText("entry");
    const roleNameBounds = await roleName.boundingBox();
    expect(roleNameBounds).toBeTruthy();
    expect(flowLabelBounds).toBeTruthy();
    if (roleNameBounds && flowLabelBounds) {
      const overlaps = roleNameBounds.x < flowLabelBounds.x + flowLabelBounds.width
        && roleNameBounds.x + roleNameBounds.width > flowLabelBounds.x
        && roleNameBounds.y < flowLabelBounds.y + flowLabelBounds.height
        && roleNameBounds.y + roleNameBounds.height > flowLabelBounds.y;
      const flowAudit = await flowLabel.evaluate((text) => {
        const label = text.closest(".x6-edge-label");
        const edge = text.closest("[data-cell-id]");
        const id = edge?.getAttribute("data-cell-id");
        const edgeCell = id ? document.querySelector<SVGGElement>(`#studio-graph-root [data-cell-id="${CSS.escape(id)}"]`) : null;
        const source = edgeCell?.getAttribute("data-cell-id");
        return {
          labelText: text.textContent,
          labelBounds: label?.getBoundingClientRect().toJSON(),
          bodyBounds: label?.querySelector("rect")?.getBoundingClientRect().toJSON(),
          edgeCellBounds: edgeCell?.getBoundingClientRect().toJSON(),
          edgeCellId: source
        };
      });
      expect(overlaps, JSON.stringify({ roleNameBounds, flowLabelBounds, flowAudit })).toBe(false);
    }
    const roleBounds = await graph.locator('[data-cell-id="demo-analyst"]').boundingBox();
    expect(roleBounds?.width ?? 0).toBeGreaterThanOrEqual(90);
    expect(roleBounds?.height ?? 0).toBeGreaterThanOrEqual(30);

    const toolbar = graph.locator(".studio-graph-toolbar");
    const toolbarMain = toolbar.locator(".studio-graph-toolbar-main");
    await expect(toolbar).toBeVisible();
    const toolbarBounds = await toolbarMain.boundingBox();
    expect(toolbarBounds).toBeTruthy();
    const toolbarAudit = await toolbarMain.evaluate((main) => {
      const bounds = main.getBoundingClientRect();
      const controls = Array.from(main.querySelectorAll<HTMLElement>("button:not([hidden]), select"));
      return {
        scrollWidth: main.scrollWidth,
        clientWidth: main.clientWidth,
        visibleControlCount: controls.filter((control) => {
          const controlBounds = control.getBoundingClientRect();
          return controlBounds.width > 0 && controlBounds.right > bounds.left && controlBounds.left < bounds.right;
        }).length
      };
    });
    expect(toolbarAudit.scrollWidth).toBeGreaterThan(toolbarAudit.clientWidth);
    expect(toolbarAudit.visibleControlCount).toBeGreaterThan(0);
    await expect(graph.locator('[data-studio-graph-action="add-role"]')).toBeVisible();
    await graph.locator('[data-studio-graph-action="add-role"]').click();
    await graph.locator('[data-cell-id="__studio_pending_role__"]').click();
    await expect(page.locator(".studio-selection-overlay")).toBeVisible();
    await page.locator('[data-studio-selection-toggle]').click();
    await expect(page.locator(".studio-selection-overlay")).toBeHidden();
    const mobilePanelToggle = page.locator('[data-studio-selection-toggle]');
    await expect(mobilePanelToggle).toBeVisible();
    await mobilePanelToggle.click();
    await expect(page.locator(".studio-selection-overlay")).toBeVisible();
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("visualizer theme switches the complete graph workspace and persists across reloads", async ({ page }) => {
  const workdir = await mkdtemp(path.join(os.tmpdir(), "ogsystem-studio-theme-"));
  await seedCyclicProject(workdir);
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(started.url);
    await expect(page.locator("#console-panel-project")).toBeVisible();
    const responsiveThemeToggle = page.locator("[data-visualizer-theme-toggle]");
    await expect(responsiveThemeToggle).toBeVisible();
    await expect(responsiveThemeToggle.locator("..")).toHaveClass(/top-nav-utilities/);
    await expect.poll(async () => {
      const bounds = await responsiveThemeToggle.boundingBox();
      return Boolean(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 391);
    }).toBe(true);
    const mobileHomeWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(mobileHomeWidth).toBeLessThanOrEqual(391);
    const mobileHomeAudit = await page.evaluate(() => {
      const panel = document.querySelector("#console-panel-project");
      const heading = panel?.querySelector("h3");
      const panelBounds = panel?.getBoundingClientRect();
      const headingBounds = heading?.getBoundingClientRect();
      const mainBounds = document.querySelector(".main-stage")?.getBoundingClientRect();
      return {
        panelTop: panelBounds?.top ?? 0,
        headingTop: headingBounds?.top ?? 0,
        headingVisible: Boolean(headingBounds && headingBounds.top >= 0 && headingBounds.bottom <= window.innerHeight),
        mainTop: mainBounds?.top ?? 0,
        horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
      };
    });
    expect(mobileHomeAudit.headingVisible).toBe(true);
    expect(mobileHomeAudit.headingTop).toBeGreaterThanOrEqual(mobileHomeAudit.mainTop - 1);
    expect(mobileHomeAudit.horizontalOverflow).toBe(false);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(started.url);
    await expect(page.locator("#console-panel-project")).toBeVisible();
    await expect(page.locator("[data-visualizer-theme-toggle]")).toBeVisible();
    await expect(page.locator("[data-visualizer-theme-toggle]").locator("..")).toHaveClass(/top-nav-utilities/);
    const homeAudit = await page.evaluate(() => ({
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      navBottom: document.querySelector(".top-nav")?.getBoundingClientRect().bottom ?? 0,
      mainTop: document.querySelector(".main-stage")?.getBoundingClientRect().top ?? 0,
      projectContentVisible: Boolean(document.querySelector("#project-wizard")?.getBoundingClientRect().height),
      projectHeadingTop: document.querySelector("#console-panel-project h3")?.getBoundingClientRect().top ?? 0,
      projectCardHeight: document.querySelector("#console-panel-project > .card")?.getBoundingClientRect().height ?? 0,
      viewportHeight: window.innerHeight
    }));
    expect(homeAudit.documentWidth).toBeLessThanOrEqual(homeAudit.viewportWidth + 1);
    expect(homeAudit.projectContentVisible).toBe(true);
    expect(homeAudit.mainTop).toBeGreaterThanOrEqual(homeAudit.navBottom - 1);
    expect(homeAudit.projectHeadingTop).toBeGreaterThanOrEqual(homeAudit.mainTop - 1);
    expect(homeAudit.projectCardHeight).toBeLessThan(homeAudit.viewportHeight * 0.8);
    await page.screenshot({ path: path.join(os.tmpdir(), "ogs-vis-home-light.png"), fullPage: true });
    const designTabName = await resolveLifecycleTabName(page, ["Build", "Design"]);
    await page.getByRole("tab", { name: designTabName }).click();
    await setWorkbenchView(page, "bridge");
    await waitForStudioCell(page, "demo-analyst");
    await expect.poll(() => page.locator("[data-studio-canvas-shell]").evaluate((element) => getComputedStyle(element).getPropertyValue("--studio-inspector-width").trim())).toBe("340px");

    const themeToggle = page.locator("[data-visualizer-theme-toggle]");
    await expect(themeToggle).toHaveAttribute("aria-pressed", "false");
    await expect(themeToggle).toHaveAttribute("aria-label", /Switch to dark mode|切换到深色模式/);
    await expect(page.locator("html")).toHaveAttribute("data-visualizer-theme", "light");
    const auditRoleColors = () => page.locator("#studio-graph-root").evaluate((root) => {
      const luminance = (value: string) => {
        const channels = value.match(/[0-9.]+/g)?.slice(0, 3).map(Number) ?? [];
        const linear = channels.map((channel) => {
          const normalized = channel / 255;
          return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
        });
        return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
      };
      const contrast = (foreground: string, background: string) => {
        const first = luminance(foreground);
        const second = luminance(background);
        return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
      };
      const roles = Array.from(root.querySelectorAll<SVGGElement>(".x6-node[data-cell-id]"))
        .flatMap((node) => {
          const badge = node.querySelector<SVGRectElement>(".studio-role-marker-badge");
          const label = node.querySelector<SVGTextElement>(".studio-role-marker-text");
          const body = node.querySelector<SVGRectElement>("rect");
          if (!badge || badge.getAttribute("visibility") === "hidden" || !label || !body) return [];
          const foreground = getComputedStyle(label).fill;
          const badgeBackground = getComputedStyle(badge).fill;
          return [{
            badgeBackground,
            bodyBackground: getComputedStyle(body).fill,
            contrast: contrast(foreground, badgeBackground)
          }];
        });
      const toggle = document.querySelector<HTMLElement>("[data-visualizer-theme-toggle]");
      const toggleStyle = toggle ? getComputedStyle(toggle) : null;
      return {
        roles,
        toggleContrast: toggleStyle ? contrast(toggleStyle.color, toggleStyle.backgroundColor) : 0
      };
    });
    const lightColorAudit = await auditRoleColors();
    expect(lightColorAudit.roles.length).toBeGreaterThanOrEqual(2);
    expect(new Set(lightColorAudit.roles.map((role) => role.badgeBackground)).size).toBe(lightColorAudit.roles.length);
    expect(new Set(lightColorAudit.roles.map((role) => role.bodyBackground)).size).toBe(lightColorAudit.roles.length);
    expect(lightColorAudit.roles.every((role) => role.contrast >= 4.5)).toBe(true);
    expect(lightColorAudit.toggleContrast).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({ path: path.join(os.tmpdir(), "ogs-vis-theme-light.png"), fullPage: true });
    const initialRoleBounds = await page.locator('#studio-graph-root [data-cell-id="demo-analyst"]').boundingBox();
    const toolbar = page.locator("#studio-graph-root .studio-graph-toolbar-main");
    const toolbarAudit = await toolbar.evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }));
    expect(toolbarAudit.scrollWidth).toBeLessThanOrEqual(toolbarAudit.clientWidth + 1);

    await themeToggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-visualizer-theme", "dark");
    await expect(themeToggle).toHaveAttribute("aria-pressed", "true");
    await expect(themeToggle).toHaveAttribute("aria-label", /Switch to light mode|切换到浅色模式/);
    await expect.poll(() => page.locator("#refresh").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(23, 35, 55)");
    const darkColorAudit = await auditRoleColors();
    expect(new Set(darkColorAudit.roles.map((role) => role.badgeBackground)).size).toBe(darkColorAudit.roles.length);
    expect(new Set(darkColorAudit.roles.map((role) => role.bodyBackground)).size).toBe(darkColorAudit.roles.length);
    expect(darkColorAudit.roles.every((role) => role.contrast >= 4.5)).toBe(true);
    expect(darkColorAudit.toggleContrast).toBeGreaterThanOrEqual(4.5);
    const darkControlBackground = await page.locator("#refresh").evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(darkControlBackground).toBe("rgb(23, 35, 55)");
    await expect.poll(() => page.evaluate(() => window.localStorage.getItem("ogs.visualizer.theme"))).toBe("dark");
    await page.screenshot({ path: path.join(os.tmpdir(), "ogs-vis-theme-dark.png"), fullPage: true });
    const darkRoleText = await page.locator('#studio-graph-root [data-cell-id="demo-analyst"] text').filter({ hasText: "Demo Analyst" }).first().getAttribute("fill");
    expect(darkRoleText).toBe("#e5eefb");
    const darkRoleBounds = await page.locator('#studio-graph-root [data-cell-id="demo-analyst"]').boundingBox();
    expect(darkRoleBounds?.width).toBeCloseTo(initialRoleBounds?.width ?? 0, 2);
    expect(darkRoleBounds?.height).toBeCloseTo(initialRoleBounds?.height ?? 0, 2);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-visualizer-theme", "dark");
    await expect(page.locator("[data-visualizer-theme-toggle]")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#studio-graph-root")).toBeVisible();
  } finally {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
  }
});

test("deployed visualizer UAT keeps flow layout, browse return, and wheel zoom working", async ({ page }) => {
  const baseUrl = process.env.OGS_VISUALIZER_BASE_URL;
  test.skip(!baseUrl, "Set OGS_VISUALIZER_BASE_URL to run against an installed release.");
  const pageErrors: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) {
      pageErrors.push(`HTTP ${response.status()} ${response.url()}`);
    }
  });
  page.on("requestfailed", (request) => {
    const errorText = request.failure()?.errorText ?? "unknown";
    if (errorText !== "net::ERR_ABORTED" || !request.url().includes("/stream?")) {
      pageErrors.push(`Request failed ${request.url()}: ${errorText}`);
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      const location = message.location();
      pageErrors.push(`${message.text()} (${location.url || "unknown source"}:${location.lineNumber})`);
    }
  });

  await page.goto(baseUrl!);
  await expect(page.locator("#console-panel-project")).toBeVisible();
  await page.locator('[data-console-tab="run"]').click();
  await expect(page.locator("#operate-tab-operations")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#console-panel-ops")).toBeVisible();
  await expect(page.locator("#operate-tabs")).toHaveCSS("position", "sticky");
  const recentRun = page.locator("#sidebar [data-run-id]").first();
  if (await recentRun.count()) {
    await recentRun.click();
    await expect(page.locator("#operate-tab-overview")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#run-flow .flow-step").first()).toBeVisible();
    await expect(page.locator("#run-flow .flow-step").first()).toHaveCSS("border-left-color", /\d+, \d+, \d+/);
    const loopStep = page.locator("#run-flow .flow-step.is-loop-step").first();
    if (await loopStep.count()) await expect(loopStep).toHaveCSS("margin-left", "14px");
  }
  const designTab = page.locator('[data-console-tab="design"]');
  if (await designTab.getAttribute("aria-selected") !== "true") {
    await designTab.click();
  }
  await expect(page.locator("#studio-graph-root")).toBeVisible();
  await expect(page.locator("#studio-graph-root [data-studio-graph-layout]")).toHaveValue("flow");
  const readPortAttachmentAudit = () => page.locator("#studio-graph-root").evaluate((root) => {
    const ports = Array.from(root.querySelectorAll<SVGElement>("[data-studio-port-body]"));
    const rimDistance = (point: DOMPoint) => Math.min(...ports.map((port) => {
      const bounds = port.getBoundingClientRect();
      const radius = Math.min(bounds.width, bounds.height) / 2;
      return Math.abs(Math.hypot(point.x - (bounds.left + bounds.width / 2), point.y - (bounds.top + bounds.height / 2)) - radius);
    }));
    const matchedEdges = Array.from(root.querySelectorAll<SVGPathElement>("[data-cell-id] path[marker-end]"))
      .flatMap((path) => {
        const matrix = path.getScreenCTM();
        if (!matrix || path.getTotalLength() <= 0) return [];
        const pointAt = (distance: number) => {
          const point = path.getPointAtLength(distance);
          return new DOMPoint(point.x, point.y).matrixTransform(matrix);
        };
        const start = pointAt(0);
        const end = pointAt(path.getTotalLength());
        const sourceDistance = rimDistance(start);
        const targetDistance = rimDistance(end);
        return sourceDistance < 24 && targetDistance < 24 ? [{ sourceDistance, targetDistance }] : [];
      });
    return {
      roleToRoleEdgeCount: matchedEdges.length,
      unattachedTerminalCount: matchedEdges.filter((edge) => edge.sourceDistance > 2 || edge.targetDistance > 3).length
    };
  });
  await expect.poll(async () => (await readPortAttachmentAudit()).roleToRoleEdgeCount).toBeGreaterThan(0);
  expect((await readPortAttachmentAudit()).unattachedTerminalCount).toBe(0);

  await page.locator('[data-studio-side-tab="structure"]').click();
  const rolesSection = page.locator("[data-studio-role-list-section]");
  if (await rolesSection.getAttribute("open") === null) {
    await rolesSection.locator("summary").click();
  }
  const roleId = await rolesSection.locator("[data-studio-role-id]").first().getAttribute("data-studio-role-id");
  expect(roleId).toBeTruthy();
  await rolesSection.locator("[data-studio-role-id]").first().click();
  await expect(page.locator('[data-studio-selection-panel="structure"]')).toBeVisible();
  await expect(page.locator('[data-studio-selection-inline-editor] [data-role-config-editor]')).toBeVisible();
  await page.locator("[data-studio-selection-back]").click();
  await expect(page.locator('[data-studio-selection-panel="structure"]')).toBeVisible();

  const graphViewport = page.locator("#studio-graph-root .x6-graph-svg-viewport");
  const beforeWheel = await graphViewport.getAttribute("transform");
  const graphBox = await page.locator("#studio-graph-root [data-studio-graph-canvas]").boundingBox();
  expect(graphBox).toBeTruthy();
  if (graphBox) {
    await page.mouse.move(graphBox.x + graphBox.width / 2, graphBox.y + graphBox.height / 2);
    await page.mouse.wheel(0, -280);
    await expect.poll(() => graphViewport.getAttribute("transform")).not.toBe(beforeWheel);
  }
  await page.locator('[data-console-tab="release"]').click();
  await expect(page.locator("#release-gate")).toContainText(/release candidate ready/i);
  await expect(page.locator("#release-gate")).toContainText(/No blocking readiness issues\./i);
  expect(pageErrors).toEqual([]);
});

test("deployed example workspace exposes a persistent single-button theme toggle", async ({ page }) => {
  const baseUrls = (process.env.OGS_VISUALIZER_BASE_URLS || process.env.OGS_VISUALIZER_BASE_URL || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  test.skip(!baseUrls.length, "Set OGS_VISUALIZER_BASE_URLS to run against example workspaces.");

  for (const baseUrl of baseUrls) {
    await page.goto(baseUrl);
    await expect(page.locator("#console-panel-project")).toBeVisible();

    const toggle = page.locator("[data-visualizer-theme-toggle]");
    await expect(toggle).toBeVisible();
    await expect(page.locator("[data-visualizer-theme-choice]")).toHaveCount(0);
    const initialTheme = await page.locator("html").getAttribute("data-visualizer-theme");
    expect(initialTheme === "light" || initialTheme === "dark").toBe(true);
    await expect(toggle).toHaveAttribute("aria-pressed", initialTheme === "dark" ? "true" : "false");
    await page.locator('[data-console-tab="design"]').click();
    await expect(page.locator("#console-panel-build")).toBeVisible();
    const workbenchText = await page.locator("#workbench-body").innerText();
    if (/not initialized as an OGSystem project|尚未初始化为 OGSystem 项目/i.test(workbenchText)) {
      expect(workbenchText).toMatch(/Open Project and initialize|打开“项目”并初始化当前目录/i);
    }

    await toggle.click();
    const nextTheme = initialTheme === "dark" ? "light" : "dark";
    await expect(page.locator("html")).toHaveAttribute("data-visualizer-theme", nextTheme);
    await expect(toggle).toHaveAttribute("aria-pressed", nextTheme === "dark" ? "true" : "false");
    await expect(toggle).toHaveAttribute("aria-label", nextTheme === "dark"
      ? /Switch to light mode|切换到浅色模式/
      : /Switch to dark mode|切换到深色模式/);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-visualizer-theme", nextTheme);
    await expect(page.locator("[data-visualizer-theme-toggle]")).toHaveAttribute("aria-pressed", nextTheme === "dark" ? "true" : "false");
  }
});
