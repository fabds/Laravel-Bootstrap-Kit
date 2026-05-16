import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runPlan } from "../src/runner.js";

test("runPlan emits progress events while running", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "laravel-kit-runner-"));
  const events = [];

  try {
    const plan = {
      steps: [
        {
          kind: "file",
          title: "Create sample file",
          target: "sample.txt",
          content: "hello\n",
          cwd: "."
        }
      ]
    };

    await runPlan(plan, {
      baseDirectory: cwd,
      onLog(event) {
        events.push(event);
      }
    });

    assert.equal(await readFile(join(cwd, "sample.txt"), "utf8"), "hello\n");
    assert.equal(events[0].type, "start");
    assert.ok(events.some((event) => event.type === "step" && event.index === 1));
    assert.ok(events.some((event) => event.type === "progress" && event.percent === 100));
    assert.equal(events.at(-1).type, "done");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("runPlan can resume from a 1-based step number", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "laravel-kit-runner-"));
  const events = [];

  try {
    const plan = {
      steps: [
        {
          kind: "file",
          title: "Create skipped file",
          target: "skipped.txt",
          content: "skip\n",
          cwd: "."
        },
        {
          kind: "file",
          title: "Create resumed file",
          target: "resumed.txt",
          content: "resume\n",
          cwd: "."
        }
      ]
    };

    await runPlan(plan, {
      baseDirectory: cwd,
      startAt: 2,
      onLog(event) {
        events.push(event);
      }
    });

    await assert.rejects(() => access(join(cwd, "skipped.txt")));
    assert.equal(await readFile(join(cwd, "resumed.txt"), "utf8"), "resume\n");
    assert.equal(events[0].type, "start");
    assert.equal(events[0].startAt, 2);
    assert.ok(events.some((event) => event.type === "step" && event.index === 2));
    assert.ok(events.some((event) => event.type === "progress" && event.index === 2 && event.percent === 100));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
