import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer as createHttpServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "@playwright/test";

import { seedReleasedClassicTeam } from "./classic-team-fixtures.mjs";
import { createRuntimeTeamConfirmation } from "../infrastructure/runtime-team-confirmation.mjs";

const appRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

async function startServer(projectsRoot, extraEnv = {}) {
  const server = spawn(process.execPath, ["server.mjs"], {
    cwd: appRoot,
    env: { ...process.env, PORT: "0", OGS_SITE_PROJECTS_DIR: projectsRoot, OGS_PLATFORM_CONFIG_DIR: projectsRoot, OGS_DEMO_BACKEND: "codex", ...extraEnv },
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

test("Team Coach keeps one conversation, renders business choices, and applies inside the same panel", async () => {
  const projectsRoot = await mkdtemp(join(tmpdir(), "ogs-site-team-coach-ux-"));
  const { server, url } = await startServer(projectsRoot);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const teamResponse = await page.request.post(`${url}/api/v2/team-factory`, { data: { overview: "建立一个客户调研团队", locale: "zh-CN" } });
    const team = await teamResponse.json();
    assert.equal(teamResponse.ok(), true, `goal-only team setup failed: ${JSON.stringify(team)}`);
    assert.equal(team.name, "建立一个客户调研团队");
    const requests = [];
    await page.route(`**/api/v2/team-versions/${team.projectId}/chat`, async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          mode: "patch",
          sessionId: "team-coach-session-1",
          summary: "已整理客户调研流程。",
          questions: [],
          riskLevel: "low",
          proposalId: "proposal-1",
          validationStatus: "passed",
          userView: {
            goal: "把访谈整理成经过审核的洞察报告",
            intentOptions: [{ recommended: "需要报告审核", alternatives: ["快速草稿"], impact: "增加最终审核步骤" }],
            roles: [{ title: "客户研究员" }, { title: "报告审核员", reviewRequired: true }],
            flows: [{ from: "客户研究员", to: "报告审核员", description: "提交研究结果" }],
            outputs: ["客户洞察报告"],
            permissionsSummary: ["读取项目材料"],
            reviewPoints: ["最终报告需要人工审核"],
            changes: [{ type: "added", summary: "新增报告审核员" }],
            riskLabel: "low"
          },
          actions: [{ id: "apply-proposal", enabled: true }]
        })
      });
    });
    await page.route(`**/api/v2/team-versions/${team.projectId}/chat/apply`, async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "applied" }) });
    });
    await page.goto(`${url}/studio/teams/${encodeURIComponent(team.projectId)}/design`, { waitUntil: "networkidle" });
    await page.locator('[data-studio-graph-action="chat-generate"]').click();
    await page.locator("#team-assistant-input").fill("增加一个报告审核角色");
    await page.locator("#team-assistant-send").click();
    await page.locator("#team-assistant-apply").waitFor();
    assert.match(await page.locator("#team-assistant-preview").innerText(), /本轮变更/);
    assert.match(await page.locator("#team-assistant-preview").innerText(), /客户洞察报告/);
    assert.equal(await page.locator(".assistant-intent-option").count(), 1);
    assert.equal(await page.locator(".assistant-alternative-option").count(), 1);
    await page.locator("#team-assistant-input").fill("再增加一个事实核查角色");
    await page.locator("#team-assistant-send").click();
    await page.locator("#team-assistant-apply").waitFor();
    assert.equal(requests.length, 2);
    assert.equal(requests[0].sessionId, undefined);
    assert.equal(requests[1].sessionId, "team-coach-session-1");
    await page.locator("#team-assistant-apply").click();
    await page.getByText("已应用到团队草案。", { exact: true }).waitFor();
  } finally {
    await browser?.close();
    server.kill();
    await once(server, "exit").catch(() => undefined);
    await rm(projectsRoot, { recursive: true, force: true });
  }
});

test("Team Coach application crosses the Team Site to Visualizer bridge and promotes the working session", async () => {
  const projectsRoot = await mkdtemp(join(tmpdir(), "ogs-site-team-coach-bridge-"));
  const visualizerCalls = [];
  const visualizerServer = createHttpServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    let body = "";
    for await (const chunk of request) body += chunk;
    visualizerCalls.push({ method: request.method, pathname: url.pathname, body: body ? JSON.parse(body) : undefined });
    response.setHeader("content-type", "application/json");
    if (url.pathname.endsWith("/studio/chat")) {
      response.end(JSON.stringify({
        mode: "patch",
        sessionId: "bridge-session-1",
        summary: "已准备客户调研团队方案。",
        questions: [],
        riskLevel: "low",
        proposalId: "bridge-proposal-1",
        validationStatus: "passed",
        userView: {
          goal: "整理访谈并输出审核后的洞察报告",
          intentOptions: [],
          roles: [{ title: "客户研究员" }],
          flows: [],
          outputs: ["客户洞察报告"],
          permissionsSummary: ["读取项目材料"],
          reviewPoints: ["最终报告需要人工审核"],
          changes: [{ type: "added", summary: "新增客户研究员" }],
          riskLabel: "low"
        },
        actions: [{ id: "apply-proposal", enabled: true }]
      }));
      return;
    }
    if (url.pathname.endsWith("/proposal/apply")) {
      response.end(JSON.stringify({ status: "applied", proposalId: "bridge-proposal-1" }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not found" }));
  });
  await new Promise((resolveListen) => visualizerServer.listen(0, "127.0.0.1", resolveListen));
  const visualizerPort = visualizerServer.address().port;
  const { server, url } = await startServer(projectsRoot, { OGS_VIS_URL: `http://127.0.0.1:${visualizerPort}` });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const teamResponse = await page.request.post(`${url}/api/v2/team-factory`, { data: { overview: "建立一个客户调研团队", locale: "zh-CN" } });
    const team = await teamResponse.json();
    assert.equal(teamResponse.ok(), true, `goal-only team setup failed: ${JSON.stringify(team)}`);
    await page.goto(`${url}/studio/teams/${encodeURIComponent(team.projectId)}/design?teamCoach=1`, { waitUntil: "networkidle" });
    await page.locator("#team-assistant-input").fill("增加一个报告审核角色");
    await page.locator("#team-assistant-send").click();
    await page.locator("#team-assistant-apply").waitFor();
    await page.locator("#team-assistant-apply").click();
    await page.getByText("已应用到团队草案。", { exact: true }).waitFor();
    const metadataResponse = await page.request.get(`${url}/api/v2/team-versions/${team.projectId}`);
    const metadata = await metadataResponse.json();
    assert.equal(metadata.source, "team-factory");
    assert.equal(metadata.teamAuthoringState, "ready");
    assert.equal(metadata.overview, "整理访谈并输出审核后的洞察报告");
    assert.ok(visualizerCalls.some((item) => item.pathname.endsWith("/studio/chat")));
    assert.ok(visualizerCalls.some((item) => item.pathname.endsWith("/proposal/apply")));
  } finally {
    await browser?.close();
    server.kill();
    await once(server, "exit").catch(() => undefined);
    await new Promise((resolveClose) => visualizerServer.close(resolveClose));
    await rm(projectsRoot, { recursive: true, force: true });
  }
});
