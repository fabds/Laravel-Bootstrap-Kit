import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export async function runPlan(plan, options = {}) {
  const logs = [];
  const onLog = typeof options.onLog === "function" ? options.onLog : () => {};
  const baseDirectory = resolve(options.baseDirectory ?? process.cwd());
  const total = plan.steps.length;
  const startIndex = normalizeStartAt(options.startAt, total);

  onLog({ type: "start", total, startAt: startIndex + 1, percent: percent(startIndex, total) });

  for (const [index, step] of plan.steps.entries()) {
    if (index < startIndex) continue;

    const stepNumber = index + 1;
    onLog({ type: "step", index: stepNumber, total, percent: percent(index, total), step });
    logs.push(`\n# ${step.title}`);

    try {
      if (step.kind === "command") {
        const cwd = resolve(baseDirectory, step.cwd ?? ".");
        logs.push(`$ (${cwd}) ${step.command}`);
        const result = await runCommand(step.command, cwd, onLog);
        logs.push(result.output.trimEnd());
        if (result.code !== 0) {
          const message = `Step failed with exit code ${result.code}: ${step.title}`;
          logs.push(message);
          throw new Error(message);
        }
        onLog({ type: "progress", index: stepNumber, total, percent: percent(stepNumber, total), step });
        continue;
      }

      if (step.kind === "file") {
        const target = resolve(baseDirectory, step.target);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, step.content, "utf8");
        const line = `Wrote ${target}`;
        logs.push(line);
        onLog({ type: "log", data: `${line}\n` });
        onLog({ type: "progress", index: stepNumber, total, percent: percent(stepNumber, total), step });
        continue;
      }

      if (step.kind === "json-merge") {
        const target = resolve(baseDirectory, step.target);
        const existing = JSON.parse(await readFile(target, "utf8"));
        const next = mergeJson(existing, step.merge);
        await writeFile(target, `${JSON.stringify(next, null, 2)}\n`, "utf8");
        const line = `Updated ${target}`;
        logs.push(line);
        onLog({ type: "log", data: `${line}\n` });
        onLog({ type: "progress", index: stepNumber, total, percent: percent(stepNumber, total), step });
        continue;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      onLog({ type: "error", index: stepNumber, total, percent: percent(index, total), step, error: message });
      throw error;
    }
  }

  onLog({ type: "done", total, startAt: startIndex + 1, percent: 100 });
  return logs.join("\n");
}

export function formatPlan(plan) {
  const lines = [
    `Project: ${plan.config.projectName}`,
    `Path: ${plan.projectPath}`,
    "",
    "Packages:",
    ...plan.selectedPackages.map((pkg) => `- ${pkg.name}`),
    "",
    "Steps:"
  ];

  for (const [index, step] of plan.steps.entries()) {
    lines.push(`${index + 1}. ${step.title}`);
    if (step.kind === "command") lines.push(`   (${step.cwd}) ${step.command}`);
    if (step.kind === "file") lines.push(`   write ${step.path}`);
    if (step.kind === "json-merge") lines.push(`   update ${step.path}`);
  }

  if (plan.warnings.length > 0) {
    lines.push("", "Warnings:", ...plan.warnings.map((warning) => `- ${warning}`));
  }

  return lines.join("\n");
}

function runCommand(command, cwd, onLog) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      env: process.env
    });

    let output = "";

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      output += text;
      onLog({ type: "stdout", data: text });
    });

    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      output += text;
      onLog({ type: "stderr", data: text });
    });

    child.on("close", (code) => {
      resolvePromise({ code, output });
    });
  });
}

function mergeJson(target, patch) {
  if (Array.isArray(target) || Array.isArray(patch)) return patch;
  if (!isPlainObject(target) || !isPlainObject(patch)) return patch;

  const next = { ...target };
  for (const [key, value] of Object.entries(patch)) {
    next[key] = key in next ? mergeJson(next[key], value) : value;
  }
  return next;
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}

function percent(index, total) {
  if (total === 0) return 100;
  return Math.max(0, Math.min(100, Math.round((index / total) * 100)));
}

function normalizeStartAt(value, total) {
  const requested = Number(value ?? 1);
  if (!Number.isFinite(requested)) return 0;
  const oneBased = Math.trunc(requested);
  return Math.max(0, Math.min(total, oneBased - 1));
}
