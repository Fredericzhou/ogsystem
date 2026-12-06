import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";

const files = (await readdir("tests")).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => path.join("tests", f));
const child = spawn(process.execPath, ["--test", "--test-concurrency=1", ...files], { stdio: "inherit" });
child.on("close", (code) => process.exit(code ?? 1));
