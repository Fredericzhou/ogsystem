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
import { createRuntimeTeamConfirmation } from "../infrastructure/runtime-team-confirmation.mjs";

const appRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

async function startServer(projectsRoot) {
  const server = spawn(process.execPath, ["server.mjs"], {
    cwd: appRoot,
    env: { ...process.env, PORT: "0", OGS_SITE_PROJECTS_DIR: projectsRoot, OGS_PLATFORM_CONFIG_DIR: projectsRoot, OGS_DEMO_BACKEND: "codex" },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  server.stdout.on("data", (chunk) => { output += chunk.toString(); });
  server.stderr.on("data", (chunk) => { output += chunk.toString(); });
  const startedAt = Date.now();
  let url;
  while (!url && Date.now() - startedAt < 30000) {
    url = output.match(/(?:ready at|is ready at) (http:\/\/127\.0\.0\.1:\d+)/)?.[1] || output.match(/(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (!url) await new Promise((resolveWait) => setTimeout(resolveWait, 25));
  }
  assert.ok(url, `Team Site did not start: ${output}`);
  return { server, url };
}

test("project creation stays one step from a selected team and recovers without one", async () => {
  const projectsRoot = await mkdtemp(join(tmpdir(), "ogs-site-project-creation-ux-"));
  const seeded = await seedReleasedClassicTeam(projectsRoot);
  const previousRoot = process.env.OGS_SITE_PROJECTS_DIR;
  process.env.OGS_SITE_PROJECTS_DIR = projectsRoot;
  try {
    const repository = await import(`../infrastructure/file-project-store.mjs?project-creation-ux=${Date.now()}-${Math.random()}`);
    const current = await repository.getProject(seeded.projectId);
    const digests = await createRuntimeTeamConfirmation().computeDigests(current);
    await repository.saveProjectMetadata(seeded.projectId, {
      ...current,
      ...digests,
      teamVersionStatus: "trained",
      trainedAt: new Date().toISOString()
    });
  } finally {
    if (previousRoot === undefined) delete process.env.OGS_SITE_PROJECTS_DIR;
    else process.env.OGS_SITE_PROJECTS_DIR = previousRoot;
  }
  const { server, url } = await startServer(projectsRoot);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const teamResponse = await page.request.post(`${url}/api/v2/cases/software-team/use`, { data: { locale: "zh-CN" } });
    const team = await teamResponse.json();
    assert.equal(teamResponse.ok(), true, `trained team setup failed: ${JSON.stringify(team)}`);
    const teamVersionId = team.projectId;

    for (const [width, height] of [[320, 667], [375, 812], [430, 932]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${url}/projects/new?team=${encodeURIComponent(teamVersionId)}`, { waitUntil: "networkidle" });
      await page.locator("#collaboration-project-form").waitFor();
      const name = page.locator('#collaboration-project-form input[name="name"]');
      assert.ok(await name.inputValue(), `a selected team should provide a useful project name default at ${width}px`);
      assert.equal(await page.locator('#project-team-options input[type="checkbox"]:checked').count(), 1);
      assert.equal(await page.locator("#project-team-change").count(), 1);
      assert.equal(await page.locator(".team-picker-search").getAttribute("hidden"), "", "team search stays hidden until the user asks to change team");

      const mobileMetrics = await page.locator("#collaboration-project-form").evaluate((form) => ({
        clientWidth: form.clientWidth,
        scrollWidth: form.scrollWidth,
        submitVisible: Boolean(form.querySelector('button[type="submit"]')?.getBoundingClientRect().width)
      }));
      assert.ok(mobileMetrics.submitVisible, `mobile primary action should remain visible at ${width}px`);
      assert.ok(mobileMetrics.scrollWidth <= mobileMetrics.clientWidth + 1, `project form overflowed at ${width}px: ${JSON.stringify(mobileMetrics)}`);
    }

    await page.locator('#collaboration-project-form button[type="submit"]').click();
    await page.waitForURL(/\/projects\/[a-z0-9-]+$/);
    assert.match(await page.locator("#project-workspace-view h1").first().innerText(), /project|项目/i);

    const recovery = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await recovery.goto(`${url}/projects/new`, { waitUntil: "networkidle" });
    await recovery.locator("#collaboration-project-form").waitFor();
    await recovery.locator('#collaboration-project-form input[name="name"]').fill("Recovery UX Project");
    await recovery.locator('#collaboration-project-form button[type="submit"]').click();
    await recovery.locator("#collaboration-project-status").waitFor();
    assert.match(await recovery.locator("#collaboration-project-status").innerText(), /trained team|练成团队/i);
    assert.match(recovery.url(), /\/projects\/new$/);

    await recovery.locator(`#project-team-options input[value="${teamVersionId}"]`).check();
    await recovery.locator('#collaboration-project-form button[type="submit"]').click();
    await recovery.waitForURL(/\/projects\/[a-z0-9-]+$/);
    assert.match(await recovery.locator("#project-workspace-view h1").first().innerText(), /Recovery UX Project/);
    assert.deepEqual(pageErrors, [], "project creation should not emit browser errors");
  } finally {
    await browser?.close();
    server.kill();
    await once(server, "exit").catch(() => undefined);
    await rm(projectsRoot, { recursive: true, force: true });
  }
});
