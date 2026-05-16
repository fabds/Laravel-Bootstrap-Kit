import { createInterface } from "node:readline/promises";
import { spawn } from "node:child_process";
import { platform, stdin as input, stdout as output } from "node:process";
import { catalogPayload } from "./http.js";
import { databases, dockerModes, groupLabels, packages, presets, projectCreators, starterKits, testFrameworks, laravelVersions, listPackageGroups } from "./catalog.js";
import { buildPlan, createDefaultConfig } from "./planner.js";
import { formatPlan, runPlan } from "./runner.js";
import { startGuiServer } from "./gui-server.js";
import { color, symbol } from "./style.js";

export async function runCli(argv) {
  const [, , command = "help", ...rest] = argv;
  const args = parseArgs(rest);

  if (command === "help" || args.help) {
    printHelp();
    return;
  }

  if (command === "catalog") {
    console.log(JSON.stringify(catalogPayload(), null, 2));
    return;
  }

  if (command === "list") {
    printCatalog(rest[0] ?? "all");
    return;
  }

  if (command === "gui") {
    const port = Number(args.port ?? 4321);
    const shouldOpen = args.open !== false && !args.no_open;
    const server = await startGuiServer({ port });
    const url = `http://localhost:${server.port}`;
    console.log(`${color("✔", "green")} ${color("Laravel Kit GUI", "bold")} ${color(`→ ${url}`, "cyan")}`);
    console.log(color("Press Ctrl+C to stop.", "muted"));
    if (shouldOpen) {
      openBrowser(url).catch(() => {
        console.log(color(`Open ${url} in your browser if it did not start automatically.`, "muted"));
      });
    }
    return;
  }

  if (command === "plan" || command === "new") {
    const config = args.interactive ? await promptConfig(args) : configFromArgs(args);
    if (command === "new" && rest[0] && !rest[0].startsWith("--")) {
      config.projectName = rest[0];
    }
    const plan = buildPlan(config);

    console.log(formatPlan(plan));
    console.log("");
    console.log(planSummary(plan));

    if (command === "new" && args.execute) {
      console.log(`\n${color("▶", "cyan")} Running plan...\n`);
      await runPlan(plan, {
        startAt: args.start_at ?? args.resume_from,
        onLog(event) {
          if (event.data) process.stdout.write(event.data);
        }
      });
      console.log(`\n${color(`${symbol.check} Done.`, "green")}`);
    } else {
      console.log(`\n${color("Dry run only.", "yellow")} Add ${color("--execute", "bold")} to create the project, or run ${color("laravel-kit gui", "bold")} to use the GUI.`);
    }
    return;
  }

  throw new Error(`Unknown command: ${command}\nRun ${color("laravel-kit help", "bold")} to see available commands.`);
}

function openBrowser(url) {
  const opener = platform === "darwin" ? "open" : platform === "win32" ? "start" : "xdg-open";
  const args = platform === "win32" ? ["", url] : [url];
  return new Promise((resolvePromise, reject) => {
    const child = spawn(opener, args, { detached: true, stdio: "ignore", shell: platform === "win32" });
    child.on("error", reject);
    child.on("spawn", () => {
      child.unref();
      resolvePromise();
    });
  });
}

function planSummary(plan) {
  const commandSteps = plan.steps.filter((step) => step.kind === "command").length;
  const fileSteps = plan.steps.filter((step) => step.kind === "file").length;
  const mergeSteps = plan.steps.filter((step) => step.kind === "json-merge").length;
  const lines = [
    color("Summary", "bold"),
    `  ${symbol.bullet} Packages: ${color(plan.selectedPackages.length, "cyan")}`,
    `  ${symbol.bullet} Steps: ${color(plan.steps.length, "cyan")} (${commandSteps} command, ${fileSteps} file, ${mergeSteps} merge)`,
    `  ${symbol.bullet} Warnings: ${color(plan.warnings.length, plan.warnings.length > 0 ? "yellow" : "green")}`
  ];
  return lines.join("\n");
}

function printCatalog(target) {
  const show = target === "all" || target === "presets" || target === "preset";
  const showPackages = target === "all" || target === "packages" || target === "package";
  const showVersions = target === "all" || target === "versions";

  if (showVersions) {
    console.log(color("Laravel versions", "bold"));
    for (const version of laravelVersions) {
      console.log(`  ${color(version.id, "cyan")}  ${version.label} (PHP ${version.php})`);
    }
    console.log("");
  }

  if (show) {
    console.log(color("Presets", "bold"));
    for (const preset of presets) {
      const recommended = preset.recommended ? color(" recommended", "green") : "";
      console.log(`  ${color(preset.id, "cyan")}${recommended}  ${preset.name}`);
      console.log(`    ${color(preset.description, "muted")}`);
      console.log(`    ${color(`includes: ${preset.packageIds.join(", ")}`, "muted")}`);
    }
    console.log("");
  }

  if (showPackages) {
    console.log(color("Packages", "bold"));
    for (const group of listPackageGroups()) {
      if (group.packages.length === 0) continue;
      console.log(`  ${color(group.label, "bold")}`);
      for (const pkg of group.packages) {
        console.log(`    ${color(pkg.id, "cyan")}  ${pkg.name}`);
        console.log(`      ${color(pkg.description, "muted")}`);
      }
    }
  }

  if (!show && !showPackages && !showVersions) {
    console.log(`Unknown list target: ${target}. Try ${color("presets", "cyan")}, ${color("packages", "cyan")} or ${color("versions", "cyan")}.`);
  }
}

async function promptConfig(args) {
  const defaults = { ...createDefaultConfig(), ...configFromArgs(args) };
  const rl = createInterface({ input, output });

  try {
    const projectName = await ask(rl, "Project name", defaults.projectName);
    const laravelVersion = await chooseOne(rl, "Laravel version", laravelVersions, defaults.laravelVersion);
    const projectCreator = await chooseOne(rl, "Project creator", projectCreators, defaults.projectCreator);
    const database = await chooseOne(rl, "Database", databases, defaults.database);
    const starterKit = await chooseOne(rl, "Starter kit", starterKits, defaults.starterKit);
    const testFramework = await chooseOne(rl, "Testing", testFrameworks, defaults.testFramework);
    const selectedPresets = await chooseMany(rl, "Presets", presets, defaults.presets);
    const selectedPackages = await chooseMany(rl, "Extra packages", packages, defaults.packages);
    const initializeGit = await yesNo(rl, "Initialize git", defaults.initializeGit);
    const installNpm = await yesNo(rl, "Run npm install", defaults.installNpm);
    const migrate = await yesNo(rl, "Run migrations", defaults.migrate);
    const generateDocker = await yesNo(rl, "Generate Docker files", defaults.generateDocker);
    const dockerMode = generateDocker ? await chooseOne(rl, "Docker mode", dockerModes, defaults.dockerMode) : defaults.dockerMode;
    const dockerPort = generateDocker ? await ask(rl, "Docker HTTP port", defaults.dockerPort) : defaults.dockerPort;

    return {
      ...defaults,
      projectName,
      laravelVersion,
      projectCreator,
      database,
      starterKit,
      testFramework,
      presets: selectedPresets,
      packages: selectedPackages,
      initializeGit,
      installNpm,
      migrate,
      generateDocker,
      dockerMode,
      dockerPort
    };
  } finally {
    rl.close();
  }
}

function configFromArgs(args) {
  return {
    projectName: args.project ?? args.name ?? createDefaultConfig().projectName,
    targetDirectory: args.dir ?? ".",
    laravelVersion: String(args.laravel ?? args.version ?? "13"),
    projectCreator: args.creator ?? args.project_creator ?? args.projectcreator ?? "auto",
    database: args.database ?? "sqlite",
    starterKit: args.starter ?? "none",
    testFramework: args.tests ?? "pest",
    presets: args.preset ?? args.presets ?? ["quality"],
    packages: args.package ?? args.packages ?? [],
    initializeGit: args.git !== false,
    installNpm: Boolean(args.npm),
    migrate: Boolean(args.migrate),
    generateDocker: Boolean(args.docker),
    dockerMode: args.docker_mode ?? args.dockermode ?? "dev",
    dockerPort: args.docker_port ?? args.dockerport ?? 8080
  };
}

function parseArgs(values) {
  const parsed = {};
  const positionals = [];

  for (const value of values) {
    if (!value.startsWith("--")) {
      positionals.push(value);
      continue;
    }

    const [rawKey, rawValue] = value.slice(2).split("=");
    const key = rawKey.replaceAll("-", "");
    const normalizedKey = rawKey.replaceAll("-", "_");
    const finalKey = aliases[normalizedKey] ?? aliases[key] ?? normalizedKey;
    const nextValue = rawValue === undefined ? true : rawValue;

    if (rawKey.startsWith("no-")) {
      parsed[rawKey.slice(3).replaceAll("-", "_")] = false;
      continue;
    }

    if (finalKey in parsed) {
      parsed[finalKey] = Array.isArray(parsed[finalKey]) ? [...parsed[finalKey], nextValue] : [parsed[finalKey], nextValue];
    } else {
      parsed[finalKey] = nextValue;
    }
  }

  if (positionals.length > 0) parsed.project = positionals[0];
  return parsed;
}

const aliases = {
  h: "help",
  i: "interactive",
  y: "execute",
  p: "preset",
  package: "packages"
};

async function ask(rl, label, defaultValue) {
  const answer = await rl.question(`${label} (${defaultValue}): `);
  return answer.trim() || defaultValue;
}

async function chooseOne(rl, label, choices, defaultValue) {
  console.log(`\n${label}`);
  choices.forEach((choice, index) => {
    const marker = choice.id === defaultValue ? "*" : " ";
    console.log(`${index + 1}. [${marker}] ${choice.label}`);
  });
  const answer = await rl.question(`Choose 1-${choices.length} (${defaultValue}): `);
  const index = Number(answer.trim()) - 1;
  return choices[index]?.id ?? defaultValue;
}

async function chooseMany(rl, label, choices, defaultValues = []) {
  const defaults = Array.isArray(defaultValues) ? defaultValues : String(defaultValues).split(",");
  console.log(`\n${label}`);
  choices.forEach((choice, index) => {
    const marker = defaults.includes(choice.id) ? "*" : " ";
    console.log(`${index + 1}. [${marker}] ${choice.name ?? choice.label} (${choice.id})`);
  });
  const answer = await rl.question("Choose comma-separated numbers, ids, or press enter for defaults: ");
  if (!answer.trim()) return defaults.filter(Boolean);

  return answer
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const index = Number(item) - 1;
      return choices[index]?.id ?? item;
    });
}

async function yesNo(rl, label, defaultValue) {
  const hint = defaultValue ? "Y/n" : "y/N";
  const answer = await rl.question(`${label} (${hint}): `);
  if (!answer.trim()) return defaultValue;
  return ["y", "yes", "s", "si", "sì"].includes(answer.trim().toLowerCase());
}

function printHelp() {
  const bold = (text) => color(text, "bold");
  const cyan = (text) => color(text, "cyan");
  const muted = (text) => color(text, "muted");

  console.log(`${bold("Laravel Kit")} ${muted("— bootstrap a Laravel project with a curated stack")}

${bold("Usage")}
  ${cyan("laravel-kit")} <command> [options]

${bold("Commands")}
  ${cyan("new")} <name> [options]    Print or execute an initialization plan
  ${cyan("plan")} [options]          Print an initialization plan (dry run)
  ${cyan("gui")} [--port=4321]       Open the local GUI in your browser
  ${cyan("list")} [target]           List presets, packages or versions
  ${cyan("catalog")}                 Print the full catalog as JSON
  ${cyan("help")}                    Show this message

${bold("Common options")}
  --interactive, -i              Ask questions step-by-step in the terminal
  --execute, -y                  Actually run the plan (default is dry run)
  --dir=./apps                   Parent directory where the project is created
  --version=13                   Laravel version: 13 (default) or 12
  --creator=auto                 auto | docker | installer | composer
  --database=sqlite              sqlite | mysql | pgsql | mariadb
  --starter=none                 none | react | vue | livewire
  --tests=pest                   pest (default) or phpunit
  --preset=quality,api           Presets to include (comma-separated)
  --packages=telescope,filament  Extra package ids (comma-separated)
  --no-git                       Skip git initialization
  --npm                          Run npm install after Composer
  --migrate                      Run php artisan migrate at the end
  --start-at=12                  Resume execution from a 1-based step number

${bold("Docker options")}
  --docker                       Generate Dockerfile and docker-compose.yml
  --docker-mode=dev              dev or production
  --docker-port=8080             Host HTTP port for nginx

${bold("GUI options")}
  --port=4321                    Port for the local GUI server
  --no-open                      Do not open the browser automatically

${bold("Examples")}
  ${muted("# Print a dry-run plan and review the steps")}
  laravel-kit plan --project=acme-api --preset=quality,api

  ${muted("# Same plan with Docker support")}
  laravel-kit plan --project=acme-api --preset=quality,api --docker

  ${muted("# Create the project for real")}
  laravel-kit new acme-saas --preset=quality,dev,saas --docker --execute

  ${muted("# Step-by-step wizard")}
  laravel-kit new acme-api --interactive

  ${muted("# Browse presets and packages in the GUI")}
  laravel-kit gui

  ${muted("# Inspect the catalog from the terminal")}
  laravel-kit list presets
  laravel-kit list packages
`);
}
