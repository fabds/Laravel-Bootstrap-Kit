import test from "node:test";
import assert from "node:assert/strict";
import { buildPlan } from "../src/planner.js";

test("builds a default quality plan", () => {
  const plan = buildPlan({ projectName: "acme-api" });

  assert.equal(plan.config.projectName, "acme-api");
  assert.equal(plan.steps[0].command, "if command -v laravel >/dev/null 2>&1; then laravel new acme-api --database=sqlite --pest --no-interaction; else composer create-project laravel/laravel:^13.0 acme-api --no-interaction; fi");
  assert.ok(plan.steps.some((step) => step.command === "git init"));
  assert.ok(plan.steps.some((step) => step.command?.includes("pestphp/pest")));
  assert.ok(plan.selectedPackages.some((pkg) => pkg.id === "larastan"));
  assert.ok(plan.steps.some((step) => step.kind === "file" && step.path === "phpstan.neon"));
  assert.ok(plan.steps.some((step) => step.kind === "json-merge"));
});

test("uses composer directly when selected", () => {
  const plan = buildPlan({
    projectName: "composer-app",
    projectCreator: "composer"
  });

  assert.equal(plan.steps[0].command, "composer create-project laravel/laravel:^13.0 composer-app --no-interaction");
  assert.ok(plan.steps.some((step) => step.command?.includes("pestphp/pest")));
});

test("uses docker runtime when docker is enabled in auto mode", () => {
  const plan = buildPlan({
    projectName: "docker-first",
    generateDocker: true,
    presets: ["quality"]
  });

  const createStep = plan.steps.find((step) => step.title === "Create Laravel project in Docker");
  const dockerfileIndex = plan.steps.findIndex((step) => step.kind === "file" && step.path === "Dockerfile");
  const composerIndex = plan.steps.findIndex((step) => step.command?.includes("composer require --dev laravel/pint"));

  assert.ok(createStep.command.startsWith("docker run --rm"));
  assert.ok(createStep.command.includes("composer:2 create-project laravel/laravel:^13.0 docker-first"));
  assert.ok(dockerfileIndex > 0);
  assert.ok(composerIndex > dockerfileIndex);
  assert.ok(plan.steps.some((step) => step.command?.startsWith("docker compose run --rm app composer require --dev laravel/pint")));
  assert.ok(plan.steps.some((step) => step.command?.includes("pest:install command not available; skipping Pest scaffolding.")));
  assert.ok(plan.steps.some((step) => step.title === "Prepare Laravel environment" && step.command.includes("php artisan key:generate")));
  assert.ok(!plan.steps.find((step) => step.title === "Prepare Laravel environment").command.includes("optimize:clear"));
  assert.ok(plan.steps.some((step) => step.title === "Run database migrations" && step.command === "docker compose run --rm app php artisan migrate:fresh --force"));
  assert.ok(plan.steps.some((step) => step.title === "Clear Laravel caches" && step.command === "docker compose run --rm app php artisan optimize:clear --env=CACHE_STORE=array"));
  assert.equal(plan.steps.at(-1).title, "Start Docker services");
  assert.equal(plan.steps.at(-1).command, "docker compose up -d --build");
  assert.ok(!plan.warnings.some((warning) => warning.includes("PHP 8.4")));
});

test("starts docker profiles when frontend and workers are selected", () => {
  const plan = buildPlan({
    projectName: "profiled-app",
    starterKit: "react",
    presets: ["quality", "queues"],
    generateDocker: true
  });

  const startStep = plan.steps.at(-1);

  assert.equal(startStep.title, "Start Docker services");
  assert.equal(startStep.command, "docker compose --profile frontend --profile workers up -d --build");
});

test("keeps local runtime when docker files are disabled", () => {
  const plan = buildPlan({
    projectName: "local-auto",
    generateDocker: false
  });

  assert.ok(plan.steps[0].command.startsWith("if command -v laravel"));
  assert.ok(plan.steps.some((step) => step.command === "composer require --dev laravel/pint larastan/larastan rector/rector driftingly/rector-laravel --with-all-dependencies --no-interaction"));
  assert.ok(plan.steps.some((step) => step.title === "Prepare Laravel environment" && step.command.includes("php artisan key:generate")));
});

test("adds api packages and warns about redis only when needed", () => {
  const plan = buildPlan({
    projectName: "acme",
    presets: ["quality", "api", "queues"],
    packages: []
  });

  assert.ok(plan.steps.some((step) => step.command?.includes("spatie/laravel-query-builder")));
  assert.ok(plan.warnings.some((warning) => warning.includes("Redis")));
});

test("rejects unsafe project names", () => {
  assert.throws(() => buildPlan({ projectName: "bad name" }), /Project name/);
});

test("adds docker files for a postgres queue project", () => {
  const plan = buildPlan({
    projectName: "docker-api",
    database: "pgsql",
    presets: ["quality", "queues"],
    generateDocker: true,
    dockerPort: 8090
  });

  const compose = plan.steps.find((step) => step.kind === "file" && step.path === "docker-compose.yml");
  const env = plan.steps.find((step) => step.kind === "file" && step.path === ".env.docker");

  assert.ok(plan.steps.some((step) => step.path === "Dockerfile"));
  assert.ok(compose.content.includes("postgres:16-alpine"));
  assert.ok(compose.content.includes("${APP_PORT:-8090}:80"));
  assert.ok(compose.content.includes("redis:7-alpine"));
  assert.ok(compose.content.includes("php artisan horizon"));
  assert.ok(env.content.includes("DB_CONNECTION=pgsql"));
  assert.ok(!env.content.includes("APP_KEY="));
  assert.ok(plan.steps.some((step) => step.kind === "json-merge" && step.merge.scripts["docker:up"]));
  assert.equal(plan.steps.at(-1).command, "docker compose --profile workers up -d --build");
});

test("omits database service for sqlite docker projects", () => {
  const plan = buildPlan({
    projectName: "sqlite-app",
    database: "sqlite",
    generateDocker: true
  });

  const compose = plan.steps.find((step) => step.kind === "file" && step.path === "docker-compose.yml");
  const env = plan.steps.find((step) => step.kind === "file" && step.path === ".env.docker");

  assert.ok(!compose.content.includes("  db:"));
  assert.ok(env.content.includes("DB_DATABASE=/var/www/html/database/database.sqlite"));
  assert.ok(!env.content.includes("APP_KEY="));
  assert.ok(plan.warnings.some((warning) => warning.includes("SQLite")));
});

test("production docker mode avoids bind mounts for app image", () => {
  const plan = buildPlan({
    projectName: "prod-app",
    database: "mysql",
    generateDocker: true,
    dockerMode: "production"
  });

  const compose = plan.steps.find((step) => step.kind === "file" && step.path === "docker-compose.yml");
  const dockerfile = plan.steps.find((step) => step.kind === "file" && step.path === "Dockerfile");
  const env = plan.steps.find((step) => step.kind === "file" && step.path === ".env.docker");

  assert.ok(compose.content.includes("target: ${DOCKER_TARGET:-production}"));
  assert.ok(compose.content.includes("target: nginx"));
  assert.ok(!compose.content.includes("target: ${DOCKER_TARGET:-development}"));
  assert.ok(!compose.content.includes("- .:/var/www/html"));
  assert.ok(dockerfile.content.includes("FROM node:22-alpine AS assets"));
  assert.ok(dockerfile.content.includes("FROM nginx:1.27-alpine AS nginx"));
  assert.ok(env.content.includes("APP_ENV=production"));
  assert.ok(env.content.includes("APP_DEBUG=false"));
  assert.ok(!env.content.includes("APP_KEY="));
});
