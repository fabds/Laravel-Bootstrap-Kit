import { databases, dockerModes, getPackage, getPhpVersionForLaravel, getPreset, laravelVersions, packages, projectCreators, starterKits, testFrameworks } from "./catalog.js";
import { buildDockerFiles } from "./docker.js";

const fileTemplates = {
  "pint.json": `{
  "preset": "laravel",
  "rules": {
    "declare_strict_types": true,
    "no_unused_imports": true,
    "ordered_imports": {
      "sort_algorithm": "alpha"
    }
  }
}
`,
  "phpstan.neon": `includes:
  - vendor/larastan/larastan/extension.neon

parameters:
  paths:
    - app
    - routes
    - tests
  level: 6
`,
  "rector.php": `<?php

declare(strict_types=1);

use Rector\\Config\\RectorConfig;
use RectorLaravel\\Set\\LaravelSetList;

return RectorConfig::configure()
    ->withPaths([
        __DIR__ . '/app',
        __DIR__ . '/config',
        __DIR__ . '/database',
        __DIR__ . '/routes',
        __DIR__ . '/tests',
    ])
    ->withPreparedSets(
        deadCode: true,
        codeQuality: true,
        typeDeclarations: true,
        earlyReturn: true,
    )
    ->withSets([
        LaravelSetList::LARAVEL_CODE_QUALITY,
    ]);
`,
  ".env.testing": `APP_ENV=testing
APP_KEY=base64:6k0UQ0Qb9mUK0gKzQAzIpgx48bGgkG2lq7v1bXV9jk8=
APP_DEBUG=true

DB_CONNECTION=sqlite
DB_DATABASE=:memory:

CACHE_STORE=array
MAIL_MAILER=array
QUEUE_CONNECTION=sync
SESSION_DRIVER=array
`,
  ".github/workflows/ci.yml": (config) => `name: CI

on:
  push:
    branches: [main]
  pull_request:

jobs:
  laravel:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup PHP
        uses: shivammathur/setup-php@v2
        with:
          php-version: "${getPhpVersionForLaravel(config.laravelVersion)}"
          coverage: none

      - name: Install dependencies
        run: composer install --prefer-dist --no-progress --no-interaction

      - name: Prepare application
        run: |
          cp .env.example .env
          php artisan key:generate

      - name: Test
        run: php artisan test

      - name: Style
        run: vendor/bin/pint --test

      - name: Static analysis
        run: vendor/bin/phpstan analyse --memory-limit=1G
`
};

export function createDefaultConfig() {
  return {
    projectName: "my-laravel-app",
    targetDirectory: ".",
    laravelVersion: "13",
    projectCreator: "auto",
    database: "sqlite",
    starterKit: "none",
    testFramework: "pest",
    presets: ["quality"],
    packages: [],
    initializeGit: true,
    installNpm: false,
    migrate: false,
    generateDocker: false,
    dockerMode: "dev",
    dockerPort: 8080
  };
}

export function buildPlan(input = {}) {
  const config = normalizeConfig(input);
  const selectedPackages = resolveSelectedPackages(config);
  const projectPath = joinPath(config.targetDirectory, config.projectName);
  const steps = [];
  const warnings = [];
  const dockerRuntime = usesDockerRuntime(config);

  const version = laravelVersions.find((item) => item.id === config.laravelVersion) ?? laravelVersions[0];
  const starter = starterKits.find((item) => item.id === config.starterKit) ?? starterKits[0];
  const framework = testFrameworks.find((item) => item.id === config.testFramework) ?? testFrameworks[0];

  steps.push({
    kind: "command",
    title: dockerRuntime ? "Create Laravel project in Docker" : "Create Laravel project",
    command: buildCreateProjectCommand(config, version, starter, framework),
    cwd: config.targetDirectory
  });

  if (config.initializeGit) {
    steps.push({
      kind: "command",
      title: "Initialize git repository",
      command: "git init",
      cwd: projectPath
    });
  }

  const devPackages = composerPackages(selectedPackages, true);
  const prodPackages = composerPackages(selectedPackages, false);

  if (config.generateDocker) {
    for (const dockerFile of buildDockerFiles(config, selectedPackages)) {
      steps.push({
        kind: "file",
        title: `Create ${dockerFile.path}`,
        path: dockerFile.path,
        target: joinPath(projectPath, dockerFile.path),
        content: dockerFile.content,
        cwd: projectPath
      });
    }
  }

  if (devPackages.length > 0) {
    steps.push({
      kind: "command",
      title: "Install development packages",
      command: runtimeCommand(config, `composer require --dev ${devPackages.map(quote).join(" ")} --with-all-dependencies --no-interaction`),
      cwd: projectPath
    });
  }

  if (prodPackages.length > 0) {
    steps.push({
      kind: "command",
      title: "Install production packages",
      command: runtimeCommand(config, `composer require ${prodPackages.map(quote).join(" ")} --with-all-dependencies --no-interaction`),
      cwd: projectPath
    });
  }

  if (shouldInstallPestAfterCreate(config, version)) {
    steps.push({
      kind: "command",
      title: "Install Pest packages when needed",
      command: runtimeShellCommand(config, "if [ ! -x vendor/bin/pest ]; then composer require --dev pestphp/pest pestphp/pest-plugin-laravel --with-all-dependencies --no-interaction; fi"),
      cwd: projectPath
    });
    steps.push({
      kind: "command",
      title: "Install Pest scaffolding when needed",
      command: runtimeShellCommand(config, "if php artisan list --raw | awk '{print $1}' | grep -qx 'pest:install'; then php artisan pest:install --no-interaction; else echo 'pest:install command not available; skipping Pest scaffolding.'; fi"),
      cwd: projectPath
    });
  }

  for (const pkg of selectedPackages) {
    for (const command of pkg.postInstall ?? []) {
      steps.push({
        kind: "command",
        title: `${pkg.name}: post-install`,
        command: runtimeCommand(config, command),
        cwd: projectPath
      });
    }
  }

  const configFiles = collectConfigFiles(selectedPackages);
  for (const filePath of configFiles) {
    steps.push({
      kind: "file",
      title: `Create ${filePath}`,
      path: filePath,
      target: joinPath(projectPath, filePath),
        content: fileTemplateContent(filePath, config),
      cwd: projectPath
    });
  }

  const scripts = collectComposerScripts(selectedPackages, config);
  if (Object.keys(scripts).length > 0) {
    steps.push({
      kind: "json-merge",
      title: "Add Composer scripts",
      path: "composer.json",
      target: joinPath(projectPath, "composer.json"),
      merge: { scripts },
      cwd: projectPath
    });
  }

  if (config.installNpm) {
    steps.push({
      kind: "command",
      title: "Install frontend dependencies",
      command: dockerRuntime ? "docker compose run --rm vite npm install" : "npm install",
      cwd: projectPath
    });
  }

  if (config.generateDocker) {
    steps.push({
      kind: "command",
      title: "Prepare Laravel environment",
      command: runtimeShellCommand(config, "cp .env.docker .env && if [ \"$DB_CONNECTION\" = \"sqlite\" ]; then mkdir -p database && touch \"${DB_DATABASE:-database/database.sqlite}\"; fi && php artisan key:generate --force --no-interaction"),
      cwd: projectPath
    });
  } else {
    steps.push({
      kind: "command",
      title: "Prepare Laravel environment",
      command: "if [ ! -f .env ] && [ -f .env.example ]; then cp .env.example .env; fi && php artisan key:generate --force --no-interaction",
      cwd: projectPath
    });
  }

  if (config.migrate) {
    steps.push({
      kind: "command",
      title: "Run database migrations",
      command: runtimeCommand(config, databaseBootstrapCommand(config)),
      cwd: projectPath
    });
  }

  if (config.generateDocker) {
    if (!config.migrate) {
      steps.push({
        kind: "command",
        title: "Run database migrations",
        command: runtimeCommand(config, databaseBootstrapCommand(config)),
        cwd: projectPath
      });
    }
    steps.push({
      kind: "command",
      title: "Clear Laravel caches",
      command: runtimeCommand(config, "php artisan optimize:clear --env=CACHE_STORE=array"),
      cwd: projectPath
    });
    steps.push({
      kind: "command",
      title: "Start Docker services",
      command: dockerStartCommand(config, selectedPackages),
      cwd: projectPath
    });
  }

  if (selectedPackages.some((pkg) => pkg.requires?.includes("redis")) && !selectedPackages.some((pkg) => pkg.id === "sail")) {
    if (config.generateDocker) {
      warnings.push("Docker Compose will include Redis because Horizon or queue tooling needs it.");
    } else {
      warnings.push("Horizon requires Redis. Add Sail, enable Docker, or make sure Redis is available in your local and production environments.");
    }
  }

  if (selectedPackages.some((pkg) => pkg.id === "pulse") && config.database === "sqlite") {
    warnings.push("Pulse is better with MySQL, PostgreSQL or MariaDB for team and production workloads.");
  }

  if (version.id === "13" && !dockerRuntime) {
    warnings.push("Laravel 13 requires PHP 8.4 or newer.");
  }

  if (version.id !== "13" && starter.id !== "none") {
    warnings.push("Starter kit flags are only applied through the Laravel installer path. For Laravel 12, install the selected starter kit after create-project.");
  }

  if (config.projectCreator === "composer" && starter.id !== "none") {
    warnings.push("Composer create-project cannot apply starter kit flags. Use the Laravel installer creator for React, Vue or Livewire starter kits.");
  }

  if (config.projectCreator === "auto" && starter.id !== "none") {
    warnings.push("Auto mode applies starter kits only when the Laravel installer is available. If it falls back to Composer, install the starter kit afterward.");
  }

  if (dockerRuntime && starter.id !== "none") {
    warnings.push("Docker-first creation uses Composer and cannot apply Laravel installer starter kit flags. Install the selected starter kit after creation.");
  }

  if ((config.projectCreator === "composer" || config.projectCreator === "auto" || dockerRuntime) && config.database !== "sqlite") {
    warnings.push("Composer fallback may not apply the selected database to .env. Check DB_CONNECTION after project creation.");
  }

  if (config.generateDocker && selectedPackages.some((pkg) => pkg.id === "sail")) {
    warnings.push("Sail and the generated Docker stack overlap. Keep both only if you want to compare local environments.");
  }

  if (config.generateDocker && config.database === "sqlite") {
    warnings.push("Docker Compose will use SQLite inside the bind-mounted project directory.");
  }

  if (dockerRuntime) {
    warnings.push("Docker-first mode avoids local PHP and Composer, but requires Docker to be installed and running.");
  }

  return {
    config,
    projectPath,
    selectedPackages: selectedPackages.map(({ id, name, group, description, dev }) => ({ id, name, group, description, dev: Boolean(dev) })),
    steps,
    warnings
  };
}

export function normalizeConfig(input = {}) {
  const defaults = createDefaultConfig();
  const config = { ...defaults, ...input };

  config.projectName = sanitizeProjectName(config.projectName || defaults.projectName);
  config.targetDirectory = normalizeDirectory(config.targetDirectory || defaults.targetDirectory);
  config.laravelVersion = pickKnown(config.laravelVersion, laravelVersions, defaults.laravelVersion);
  config.projectCreator = pickKnown(config.projectCreator, projectCreators, defaults.projectCreator);
  config.database = pickKnown(config.database, databases, defaults.database);
  config.starterKit = pickKnown(config.starterKit, starterKits, defaults.starterKit);
  config.testFramework = pickKnown(config.testFramework, testFrameworks, defaults.testFramework);
  config.dockerMode = pickKnown(config.dockerMode, dockerModes, defaults.dockerMode);
  config.presets = normalizeList(config.presets);
  config.packages = normalizeList(config.packages);
  config.initializeGit = Boolean(config.initializeGit);
  config.installNpm = Boolean(config.installNpm);
  config.migrate = Boolean(config.migrate);
  config.generateDocker = Boolean(config.generateDocker);
  config.dockerPort = normalizePort(config.dockerPort, defaults.dockerPort);

  return config;
}

export function resolveSelectedPackages(config) {
  const ids = new Set();

  for (const presetId of config.presets) {
    const preset = getPreset(presetId);
    if (!preset) continue;
    for (const packageId of preset.packageIds) ids.add(packageId);
  }

  for (const packageId of config.packages) ids.add(packageId);

  if (config.testFramework === "pest") {
    ids.add("env-testing");
  }

  return [...ids].map(getPackage).filter(Boolean);
}

export function getFileTemplate(filePath) {
  return fileTemplateContent(filePath, createDefaultConfig());
}

function fileTemplateContent(filePath, config) {
  const template = fileTemplates[filePath];
  if (typeof template === "function") return template(config);
  return template ?? "";
}

function buildCreateProjectCommand(config, version, starter, framework) {
  if (usesDockerRuntime(config)) {
    return dockerCreateProjectCommand(config, version);
  }

  if (version.id !== "13" || config.projectCreator === "composer") {
    return composerCreateProjectCommand(config, version);
  }

  const installerCommand = laravelInstallerCommand(config, starter, framework);

  if (config.projectCreator === "installer") {
    return installerCommand;
  }

  return `if command -v laravel >/dev/null 2>&1; then ${installerCommand}; else ${composerCreateProjectCommand(config, version)}; fi`;
}

function laravelInstallerCommand(config, starter, framework) {
  const args = ["new", quote(config.projectName), `--database=${config.database}`];
  if (framework.flag) args.push(framework.flag);
  if (starter.flag) args.push(starter.flag);
  args.push("--no-interaction");
  return `laravel ${args.join(" ")}`;
}

function composerCreateProjectCommand(config, version) {
  return `composer create-project laravel/laravel:^${version.id}.0 ${quote(config.projectName)} --no-interaction`;
}

function dockerCreateProjectCommand(config, version) {
  return `docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/app -w /app composer:2 create-project laravel/laravel:^${version.id}.0 ${quote(config.projectName)} --no-interaction`;
}

function shouldInstallPestAfterCreate(config, version) {
  if (config.testFramework !== "pest") return false;
  return version.id !== "13" || config.projectCreator !== "installer" || usesDockerRuntime(config);
}

function usesDockerRuntime(config) {
  return config.generateDocker && (config.projectCreator === "docker" || config.projectCreator === "auto");
}

function runtimeCommand(config, command) {
  if (!usesDockerRuntime(config)) return command;
  return `docker compose run --rm app ${command}`;
}

function runtimeShellCommand(config, command) {
  if (!usesDockerRuntime(config)) return command;
  return `docker compose run --rm app sh -lc ${quote(command)}`;
}

function databaseBootstrapCommand(config) {
  if (config.generateDocker) return "php artisan migrate:fresh --force";
  return "php artisan migrate --force";
}

function dockerStartCommand(config, selectedPackages) {
  const profiles = [];
  const usesFrontend = config.starterKit !== "none" || config.installNpm;
  const usesWorkers = selectedPackages.some((pkg) => pkg.id === "horizon");

  if (usesFrontend) profiles.push("--profile frontend");
  if (usesWorkers) profiles.push("--profile workers");

  return `docker compose ${profiles.join(" ")} up -d --build`.replaceAll(/\s+/g, " ").trim();
}

function collectConfigFiles(selectedPackages) {
  const files = new Set();
  for (const pkg of selectedPackages) {
    for (const filePath of pkg.configFiles ?? []) {
      if (fileTemplates[filePath] !== undefined) files.add(filePath);
    }
  }
  return [...files].sort();
}

function collectComposerScripts(selectedPackages, config) {
  const scripts = {
    test: "php artisan test"
  };

  for (const pkg of selectedPackages) {
    Object.assign(scripts, pkg.scripts ?? {});
  }

  if (config.generateDocker) {
    Object.assign(scripts, {
      "docker:up": "docker compose up -d --build",
      "docker:down": "docker compose down",
      "docker:shell": "docker compose exec app bash",
      "docker:test": "docker compose exec app php artisan test"
    });
  }

  return scripts;
}

function composerPackages(selectedPackages, dev) {
  return selectedPackages
    .filter((pkg) => Boolean(pkg.dev) === dev && pkg.composer)
    .flatMap((pkg) => Array.isArray(pkg.composer) ? pkg.composer : [pkg.composer]);
}

function normalizeList(value) {
  if (Array.isArray(value)) {
    return [...new Set(value.map(String).map((item) => item.trim()).filter(Boolean))];
  }
  if (typeof value === "string") {
    return [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))];
  }
  return [];
}

function pickKnown(value, collection, fallback) {
  const candidate = String(value ?? "");
  return collection.some((item) => item.id === candidate) ? candidate : fallback;
}

function sanitizeProjectName(value) {
  const name = String(value).trim();
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
    throw new Error("Project name can only contain letters, numbers, dots, underscores and dashes.");
  }
  return name;
}

function normalizeDirectory(value) {
  const directory = String(value).trim();
  if (!directory) return ".";
  if (directory.includes("\0")) throw new Error("Target directory contains an invalid character.");
  return directory;
}

function normalizePort(value, fallback) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return fallback;
  return port;
}

function quote(value) {
  const text = String(value);
  if (/^[a-zA-Z0-9._/@:+-]+$/.test(text)) return text;
  return `'${text.replaceAll("'", "'\\''")}'`;
}

function joinPath(...parts) {
  const joined = parts
    .filter(Boolean)
    .join("/")
    .replaceAll(/\/+/g, "/");
  return joined === "" ? "." : joined;
}
