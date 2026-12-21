import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { assertNoLegacyV1ExecutionAssets } from "../../../dist/runtime/policy-contract-loader.js";
import { validateLawsConfig } from "../../../dist/runtime/config.js";

const ROLE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ROLE_FILES = ["agent.md", "prompt.md", "role.json", "output.schema.json", "source.json"];
const EDITABLE_ROLE_FILES = ROLE_FILES.filter((file) => file !== "source.json");
const CONTRACT_PATH = ".ogs/contracts/handoff.json";
const EXECUTION_BINDINGS_PATH = ".ogs/execution-bindings.json";
const LAWS_PATH = ".ogs/laws.json";
const TEAM_ACCURACY_REVIEW_PATH = ".ogs/team-accuracy-review.json";
const MAX_FILE_BYTES = 1024 * 1024;

async function assertRealDirectory(path) {
  try {
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("TEAM_ASSET_PATH_UNSAFE: linked or non-directory path rejected.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

async function assertSafePath(root, path) {
  const relative = path.slice(root.length).split(/[\\/]/).filter(Boolean);
  let current = root;
  await assertRealDirectory(root);
  for (let index = 0; index < relative.length; index += 1) {
    current = join(current, relative[index]);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || (index < relative.length - 1 && !info.isDirectory())) {
        throw new Error("TEAM_ASSET_PATH_UNSAFE: linked or non-directory path rejected.");
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
}

async function roleRootPath(root) {
  const runtimePath = resolve(root, ".ogs", "runtime.json");
  await assertSafePath(root, runtimePath);
  let runtime = {};
  try { runtime = JSON.parse(await readFile(runtimePath, "utf8")); }
  catch (error) { if (error?.code !== "ENOENT") throw error; }
  const roleRepoPath = typeof runtime.roleRepo === "string" && runtime.roleRepo.trim() ? runtime.roleRepo : "./og-roles";
  const repoRoot = resolve(root, roleRepoPath);
  const relativeRoot = relative(root, repoRoot);
  if (!relativeRoot || isAbsolute(relativeRoot) || relativeRoot === ".." || relativeRoot.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`)) {
    throw new Error("TEAM_ASSET_PATH_INVALID: role repository must stay within the TeamVersion.");
  }
  return resolve(repoRoot, "roles");
}

function roleFilePath(roleRoot, roleId, file) {
  if (!ROLE_ID.test(roleId) || !ROLE_FILES.includes(file)) throw new Error("TEAM_ASSET_PATH_INVALID: unsupported role asset.");
  return resolve(roleRoot, roleId, file);
}

function contractSchemaPath(workdir, relativePath) {
  const normalized = String(relativePath || "").replaceAll("\\", "/");
  if (!normalized || normalized.startsWith("/") || normalized.split("/").some((part) => !part || part === "." || part === ".." || !/^[a-zA-Z0-9_.-]+$/.test(part)) || !normalized.endsWith(".json")) {
    throw new Error("TEAM_ASSET_PATH_INVALID: contract schema path must be a relative JSON path.");
  }
  return resolve(workdir, ".ogs", "contracts", normalized);
}

async function readOptional(path) {
  await assertSafePath(path.split(/[\\/]/).slice(0, -1).join(path.includes("\\") ? "\\" : "/"), path);
  try { return await readFile(path, "utf8"); }
  catch (error) { if (error?.code === "ENOENT") return ""; throw error; }
}

function validateAsset(file, content) {
  if (typeof content !== "string" || Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) {
    throw new Error("TEAM_ASSET_INVALID: asset content must be text no larger than 1 MiB.");
  }
  if (file === "role.json" || file === "output.schema.json" || file === "handoff.json") {
    let parsed;
    try { parsed = JSON.parse(content); }
    catch { throw new Error(`TEAM_ASSET_INVALID_JSON: ${file} must contain valid JSON.`); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`TEAM_ASSET_INVALID_JSON: ${file} must contain a JSON object.`);
    if (file === "handoff.json" && (parsed.version !== 1 || !Array.isArray(parsed.contracts))) {
      throw new Error("TEAM_ASSET_INVALID_CONTRACTS: handoff manifest must have version 1 and a contracts array.");
    }
  }
}

async function readExecutionBindings(root, read) {
  await assertNoLegacyV1ExecutionAssets(root);
  const path = resolve(root, EXECUTION_BINDINGS_PATH);
  await assertSafePath(root, path);
  try {
    const bindings = JSON.parse(await read(path, "utf8"));
    if (!bindings || typeof bindings !== "object" || Array.isArray(bindings) || bindings.ogsContractVersion !== 2) {
      throw new Error("TEAM_HARNESS_BINDINGS_INVALID: execution-bindings.json must declare ogsContractVersion=2.");
    }
    return bindings;
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

export function createFileTeamDesignAssetStore({ write = writeFile, read = readFile, publish = rename, makeId = randomUUID } = {}) {
  return Object.freeze({
    async readTeamAccuracyReview({ workdir }) {
      const root = resolve(workdir);
      const path = resolve(root, TEAM_ACCURACY_REVIEW_PATH);
      await assertSafePath(root, path);
      try {
        const parsed = JSON.parse(await read(path, "utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("TEAM_ACCURACY_REVIEW_INVALID");
        return parsed;
      } catch (error) {
        if (error?.code === "ENOENT") return null;
        throw new Error("TEAM_ACCURACY_REVIEW_INVALID: review record is malformed or unsafe.");
      }
    },
    async saveTeamAccuracyReview({ workdir, review }) {
      const root = resolve(workdir);
      const path = resolve(root, TEAM_ACCURACY_REVIEW_PATH);
      await assertSafePath(root, path);
      await mkdir(dirname(path), { recursive: true });
      const temporary = join(dirname(path), `.ogs-team-accuracy-review-${makeId()}.tmp`);
      try {
        await write(temporary, `${JSON.stringify(review, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
        await assertSafePath(root, path);
        await publish(temporary, path);
      } finally {
        await rm(temporary, { force: true }).catch(() => undefined);
      }
      return this.readTeamAccuracyReview({ workdir: root });
    },
    async readTrainingBaselineScenarios({ workdir }) {
      const root = resolve(workdir);
      const path = resolve(root, ".ogs", "training-baselines.json");
      await assertSafePath(root, path);
      try {
        const parsed = JSON.parse(await read(path, "utf8"));
        if (!Array.isArray(parsed)) throw new Error("TEAM_TRAINING_BASELINES_INVALID");
        return parsed;
      } catch (error) {
        if (error?.code === "ENOENT") return [];
        throw new Error("TEAM_TRAINING_BASELINES_INVALID: training baseline file is malformed or unsafe.");
      }
    },
    async saveTrainingBaselineScenarios({ workdir, scenarios }) {
      const root = resolve(workdir);
      const path = resolve(root, ".ogs", "training-baselines.json");
      await assertSafePath(root, path);
      await mkdir(dirname(path), { recursive: true });
      await assertSafePath(root, path);
      const temporary = join(dirname(path), `.ogs-training-baselines-${makeId()}.tmp`);
      try {
        await write(temporary, `${JSON.stringify(scenarios, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
        await assertSafePath(root, path);
        await publish(temporary, path);
      } finally {
        await rm(temporary, { force: true }).catch(() => undefined);
      }
      return this.readTrainingBaselineScenarios({ workdir: root });
    },
    async readAssets({ workdir, roleIds = [] }) {
      const root = resolve(workdir);
      const roleRoot = await roleRootPath(root);
      const roles = {};
      for (const roleId of roleIds) {
        roles[roleId] = {};
        for (const file of ROLE_FILES) {
          const path = roleFilePath(roleRoot, roleId, file);
          await assertSafePath(root, path);
          try { roles[roleId][file] = await read(path, "utf8"); }
          catch (error) {
            if (error?.code !== "ENOENT") throw error;
            if (file !== "source.json") roles[roleId][file] = "";
          }
        }
      }
      const contractPath = resolve(root, CONTRACT_PATH);
      await assertSafePath(root, contractPath);
      let contracts = "";
      try { contracts = await read(contractPath, "utf8"); }
      catch (error) { if (error?.code !== "ENOENT") throw error; }
      let manifest;
      try { manifest = JSON.parse(contracts); } catch { manifest = null; }
      const contractSchemas = {};
      for (const entry of Array.isArray(manifest?.contracts) ? manifest.contracts : []) {
        const schemaPath = typeof entry?.schema === "string" ? entry.schema : entry?.schemaPath;
        if (typeof schemaPath !== "string") continue;
        const path = contractSchemaPath(root, schemaPath);
        await assertSafePath(root, path);
        try { contractSchemas[schemaPath] = await read(path, "utf8"); }
        catch (error) { if (error?.code !== "ENOENT") throw error; contractSchemas[schemaPath] = ""; }
      }
      const lawsPath = resolve(root, LAWS_PATH);
      await assertSafePath(root, lawsPath);
      let lawsText = "";
      let laws = { laws: [] };
      try {
        lawsText = await read(lawsPath, "utf8");
        laws = validateLawsConfig(JSON.parse(lawsText), lawsPath);
      } catch (error) {
        if (error?.code !== "ENOENT") throw new Error("TEAM_LAWS_CONFIG_INVALID: .ogs/laws.json is malformed or invalid.");
      }
      return { roles, contracts, contractSchemas, executionBindings: await readExecutionBindings(root, read), laws, lawsText };
    },
    async saveAssets({ workdir, assets = {}, roleIds = [] }) {
      const root = resolve(workdir);
      const roleRoot = await roleRootPath(root);
      const files = [];
      for (const roleId of roleIds) {
        const values = assets.roles?.[roleId] || {};
        for (const file of EDITABLE_ROLE_FILES) {
          if (values[file] === undefined) continue;
          validateAsset(file, values[file]);
          files.push({ path: roleFilePath(roleRoot, roleId, file), content: values[file] });
        }
        if (Object.hasOwn(values, "source.json")) {
          const submittedSource = values["source.json"];
          if (typeof submittedSource !== "string") throw new Error("TEAM_SOURCE_ASSET_READ_ONLY: source.json is managed by the source import workflow.");
          if (submittedSource) {
            const sourcePath = roleFilePath(roleRoot, roleId, "source.json");
            await assertSafePath(root, sourcePath);
            let currentSource = "";
            try { currentSource = await read(sourcePath, "utf8"); }
            catch (error) { if (error?.code !== "ENOENT") throw error; }
            if (submittedSource !== currentSource) throw new Error("TEAM_SOURCE_ASSET_READ_ONLY: source.json is managed by the source import workflow.");
          }
        }
      }
      if (assets.contracts !== undefined) {
        validateAsset("handoff.json", assets.contracts);
        files.push({ path: resolve(root, CONTRACT_PATH), content: assets.contracts });
      }
      for (const [relativePath, content] of Object.entries(assets.contractSchemas || {})) {
        validateAsset("output.schema.json", content);
        files.push({ path: contractSchemaPath(root, relativePath), content });
      }
      if (assets.executionConfig !== undefined) {
        throw new Error("V2_LEGACY_EXECUTION_CONFIG: profiles.json/tools.json are not accepted; configure a v2 Harness Template in .ogs/execution-bindings.json.");
      }
      if (assets.executionBindings !== undefined) {
        const bindings = assets.executionBindings;
        if (!bindings || typeof bindings !== "object" || Array.isArray(bindings) || bindings.ogsContractVersion !== 2) {
          throw new Error("TEAM_HARNESS_BINDINGS_INVALID: execution-bindings.json must declare ogsContractVersion=2.");
        }
        files.push({ path: resolve(root, EXECUTION_BINDINGS_PATH), content: `${JSON.stringify(bindings, null, 2)}\n` });
      }
      if (assets.modelSelection !== undefined) {
        throw new Error("V2_LEGACY_MODEL_SELECTION: .ogs/model-selection.json is not an active v2 asset; update Harness Templates in execution-bindings.json.");
      }
      if (assets.laws !== undefined || assets.lawsText !== undefined) {
        let laws;
        let content;
        if (assets.laws !== undefined) {
          laws = validateLawsConfig(assets.laws, resolve(root, LAWS_PATH));
          content = `${JSON.stringify(laws, null, 2)}\n`;
        } else if (assets.lawsText !== undefined) {
          if (typeof assets.lawsText !== "string" || Buffer.byteLength(assets.lawsText, "utf8") > MAX_FILE_BYTES) {
            throw new Error("TEAM_LAWS_CONFIG_INVALID: lawsText must be text no larger than 1 MiB.");
          }
          try { laws = validateLawsConfig(JSON.parse(assets.lawsText), resolve(root, LAWS_PATH)); }
          catch (error) { throw new Error(`TEAM_LAWS_CONFIG_INVALID: ${error instanceof Error ? error.message : "invalid laws configuration"}`); }
          content = `${JSON.stringify(laws, null, 2)}\n`;
        }
        files.push({ path: resolve(root, LAWS_PATH), content });
      }
      const staged = [];
      try {
        for (const file of files) {
          await assertSafePath(root, file.path);
          const parent = dirname(file.path);
          await mkdir(parent, { recursive: true });
          await assertSafePath(root, file.path);
          const temporary = join(parent, `.ogs-team-asset-${makeId()}.tmp`);
          await write(temporary, file.content, { encoding: "utf8", flag: "wx" });
          staged.push({ ...file, temporary });
        }
        for (const file of staged) {
          await assertSafePath(root, file.path);
          await publish(file.temporary, file.path);
        }
      } catch (error) {
        await Promise.all(staged.map((file) => rm(file.temporary, { force: true }).catch(() => undefined)));
        throw error;
      }
      return this.readAssets({ workdir: root, roleIds });
    },
    async saveImportedRoleAssets({ workdir, roleId, files: roleFiles = {} }) {
      if (!ROLE_ID.test(roleId)) throw new Error("TEAM_ASSET_PATH_INVALID: unsupported role asset.");
      const sourceContent = roleFiles["source.json"];
      if (typeof sourceContent !== "string") throw new Error("TEAM_SOURCE_ASSET_REQUIRED");
      validateAsset("source.json", sourceContent);
      const { ["source.json"]: _source, ...editableFiles } = roleFiles;
      await this.saveAssets({ workdir, roleIds: [roleId], assets: { roles: { [roleId]: editableFiles } } });
      const root = resolve(workdir);
      const roleRoot = await roleRootPath(root);
      const path = roleFilePath(roleRoot, roleId, "source.json");
      await assertSafePath(root, path);
      await mkdir(dirname(path), { recursive: true });
      const temporary = join(dirname(path), `.ogs-team-source-${makeId()}.tmp`);
      try {
        await write(temporary, sourceContent, { encoding: "utf8", flag: "wx" });
        await assertSafePath(root, path);
        await publish(temporary, path);
      } finally {
        await rm(temporary, { force: true }).catch(() => undefined);
      }
      return this.readAssets({ workdir: root, roleIds: [roleId] });
    }
  });
}
