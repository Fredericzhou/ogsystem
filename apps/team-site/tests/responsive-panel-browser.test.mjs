import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "@playwright/test";

import { seedReleasedClassicTeam } from "./classic-team-fixtures.mjs";

const appRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

async function startServer(projectsRoot) {
  const server = spawn(process.execPath, ["server.mjs"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: "0",
      OGS_SITE_PROJECTS_DIR: projectsRoot,
      OGS_PLATFORM_CONFIG_DIR: projectsRoot,
      OGS_DEMO_BACKEND: "codex"
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  server.stdout.on("data", (chunk) => { output += chunk.toString(); });
  server.stderr.on("data", (chunk) => { output += chunk.toString(); });
  const startedAt = Date.now();
  let url;
  // Team Site performs the first asset/runtime discovery during startup. On
  // slower desktop machines that can exceed ten seconds before readiness is
  // printed, so keep the browser test from failing before it exercises layout.
  while (!url && Date.now() - startedAt < 30000) {
    url = output.match(/(?:ready at|is ready at) (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (!url) url = output.match(/(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (!url) await new Promise((resolveWait) => setTimeout(resolveWait, 25));
  }
  assert.ok(url, `Team Site did not start: ${output}`);
  return { server, url };
}

test("Studio panels remain readable at representative device widths", async () => {
  const projectsRoot = await mkdtemp(join(tmpdir(), "ogs-site-responsive-panel-"));
  const team = await seedReleasedClassicTeam(projectsRoot);
  const { server, url } = await startServer(projectsRoot);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const teamVersionId = team.teamVersionId || team.projectId;
    await page.goto(`${url}/studio/teams/${teamVersionId}/design`, { waitUntil: "networkidle" });
    await page.locator('#project-graph-stage [data-studio-graph-action="assets"]').waitFor({ timeout: 15000 });

    const openPanel = async () => {
      const panel = page.locator("#studio-asset-drawer");
      if (!(await panel.isVisible())) {
        await page.locator('#project-graph-stage [data-studio-graph-action="assets"]').click();
      }
      await panel.waitFor({ state: "visible", timeout: 10000 });
      return panel;
    };

    const openPanelByAction = async (action, selector) => {
      const panel = page.locator(selector);
      await page.locator(`#project-graph-stage [data-studio-graph-action="${action}"]`).click();
      await panel.waitFor({ state: "visible", timeout: 10000 });
      return panel;
    };

    const assertPanelMetrics = async (panel, label, width, height) => {
      const metrics = await page.evaluate((panelSelector) => {
        const workbench = document.querySelector(".studio-design-workbench");
        const panel = document.querySelector(panelSelector);
        if (!workbench || !panel) return null;
        const workbenchBox = workbench.getBoundingClientRect();
        const panelBox = panel.getBoundingClientRect();
        return {
          panelWidth: panelBox.width,
          panelHeight: panelBox.height,
          panelLeft: panelBox.left,
          panelRight: panelBox.right,
          workbenchLeft: workbenchBox.left,
          workbenchRight: workbenchBox.right,
          scrollWidth: panel.scrollWidth,
          clientWidth: panel.clientWidth,
          visible: panelBox.width > 0 && panelBox.height > 0
        };
      }, await panel.evaluate((node) => `#${node.id}`));
      assert.ok(metrics, `missing ${label} metrics at ${width}x${height}`);
      assert.equal(metrics.visible, true, `${label} should be visible at ${width}x${height}: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.panelWidth >= Math.min(240, width - 24), `${label} collapsed at ${width}x${height}: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.panelLeft >= metrics.workbenchLeft - 1, `${label} escaped left edge at ${width}x${height}: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.panelRight <= metrics.workbenchRight + 1, `${label} escaped right edge at ${width}x${height}: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.scrollWidth <= metrics.clientWidth + 1, `${label} content overflowed at ${width}x${height}: ${JSON.stringify(metrics)}`);
    };

    const closePanel = async (panel) => {
      const closeButton = panel.locator(".close-button").first();
      if (await closeButton.count()) await closeButton.click();
      await panel.waitFor({ state: "hidden", timeout: 5000 });
    };

    const viewports = [
      [320, 667],
      [375, 812],
      [430, 932],
      [667, 375],
      [760, 900],
      [768, 1024],
      [769, 900],
      [1280, 800]
    ];

    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height });
      const panel = await openPanel();
      await assertPanelMetrics(panel, "team configuration", width, height);
      assert.equal(await panel.locator(".studio-asset-drawer-head").isVisible(), true);
      assert.equal(await panel.locator(".close-button").isVisible(), true);
      await closePanel(panel);

      const buildPanel = await openPanelByAction("chat-generate", "#team-build-panel");
      await assertPanelMetrics(buildPanel, "AI build", width, height);
      assert.equal(await buildPanel.locator(".team-build-panel-head").isVisible(), true);
      assert.equal(await buildPanel.locator(".close-button").isVisible(), true);
      await closePanel(buildPanel);

      const debugPanel = await openPanelByAction("debug-run", "#team-debug-dialog");
      await assertPanelMetrics(debugPanel, "debug", width, height);
      assert.equal(await debugPanel.locator(".team-debug-panel-head").isVisible(), true);
      assert.equal(await debugPanel.locator("[data-team-debug-close]").isVisible(), true);
      await closePanel(debugPanel);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    const desktopPanel = await openPanel();
    const dockButton = desktopPanel.locator("[data-panel-dock]");
    assert.equal(await dockButton.count(), 1, "team configuration should expose one dock toggle");
    await dockButton.click();
    await page.locator(".studio-design-workbench.is-asset-docked").waitFor({ timeout: 5000 });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(100);
    const compactDockState = await page.evaluate(() => {
      const panel = document.querySelector("#studio-asset-drawer");
      const workbench = document.querySelector(".studio-design-workbench");
      if (!panel || !workbench) return null;
      const panelBox = panel.getBoundingClientRect();
      const workbenchBox = workbench.getBoundingClientRect();
      return {
        width: panelBox.width,
        right: panelBox.right,
        workbenchRight: workbenchBox.right,
        docked: panel.classList.contains("is-right-docked")
      };
    });
    assert.ok(compactDockState, "compact dock state should be readable");
    assert.equal(compactDockState.docked, false, `desktop dock state leaked into compact mode: ${JSON.stringify(compactDockState)}`);
    assert.ok(compactDockState.width >= 240, `docked panel collapsed after compact transition: ${JSON.stringify(compactDockState)}`);
    assert.ok(compactDockState.right <= compactDockState.workbenchRight + 1, `compact panel escaped right edge: ${JSON.stringify(compactDockState)}`);
  } finally {
    await browser?.close();
    server.kill();
    await once(server, "exit").catch(() => undefined);
    await rm(projectsRoot, { recursive: true, force: true });
  }
});

