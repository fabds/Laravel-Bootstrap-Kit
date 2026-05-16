# Laravel Kit

Laravel Kit is a small developer tool for creating a Laravel project with a curated set of packages, presets and config files. It has two entry points:

- a **CLI** for repeatable project initialization
- a local **GUI** for composing a project visually before running commands

The CLI and GUI use the same catalog and planner, so every preset produces the same command plan in both places.

## Quick start

```bash
# Install dependencies once
npm install

# Open the visual planner in your browser (auto-opens)
npm run gui

# Or build a plan from the terminal (dry run)
npm run cli -- plan --project=acme-api --preset=quality,api

# Create the project for real
npm run cli -- new acme-api --preset=quality,api --execute
```

Once published you can also call it without a clone:

```bash
npx laravel-kit gui
npx laravel-kit new acme-api --preset=quality,api --execute
```

The GUI runs at `http://localhost:4321`. The `gui` command opens the browser automatically; pass `--no-open` to keep it manual.

## GUI walkthrough

The GUI is organized in four sections, mirrored in the sidebar:

1. **Progetto** — project name, destination directory, Laravel version, database, starter kit, test framework and Docker flags.
2. **Presets** — curated bundles. Each preset card lists the packages it will include, so you know what each one brings.
3. **Pacchetti** — search, filter and toggle individual packages. Packages locked by a preset are highlighted and explained on hover.
4. **Piano** — the generated plan, grouped by phase (creation, configuration files, packages, Docker, finalize). A meta bar shows the totals at a glance.

Helpful actions:

- **Genera piano** rebuilds the plan after a change.
- **Esegui in locale** runs the plan; output is streamed live and you can resume from the failed step.
- **Copia comandi** copies the full plan to your clipboard for review or CI.
- **Ripristina configurazione** (sidebar) resets every choice to the recommended defaults.

## CLI

```bash
laravel-kit new <name> [options]       # Print or execute the plan
laravel-kit plan [options]             # Print the plan only
laravel-kit gui [--port=4321]          # Open the local GUI
laravel-kit list [presets|packages|versions]
laravel-kit catalog                    # Full catalog as JSON
```

Useful options:

```text
--interactive, -i       Step-by-step wizard in the terminal
--execute, -y           Actually run the plan (default is dry run)
--dir=./apps            Parent directory for the project
--version=13            Laravel version (13 or 12)
--creator=auto          auto | docker | installer | composer
--database=sqlite       sqlite | mysql | pgsql | mariadb
--starter=none          none | react | vue | livewire
--tests=pest            pest or phpunit
--preset=quality,api    Comma-separated preset list
--packages=telescope    Extra package ids
--no-git                Skip git initialization
--npm                   Run npm install after Composer
--migrate               Run php artisan migrate at the end
--docker                Generate Dockerfile and docker-compose.yml
--docker-mode=dev       dev or production
--docker-port=8080      Host HTTP port for nginx
--start-at=12           Resume execution from step 12
--no-open               (with gui) do not open the browser
```

Without `--execute`, `new` prints a dry-run plan. The plan always ends with a short summary (packages, steps, warnings) so you can sanity-check before running it.

`--creator=auto` first tries the global Laravel installer and falls back to `composer create-project` if Docker is disabled. When Docker generation is enabled, auto mode switches to Docker-first creation so the local PHP and Composer versions do not matter.

Creator options:

- `auto`: local fallback without Docker, Docker-first with Docker enabled
- `docker`: create the project with `docker run composer:2`, then run Composer and Artisan through `docker compose`
- `installer`: use the global Laravel installer
- `composer`: use local `composer create-project`

## Presets

| ID | Includes |
| --- | --- |
| `quality` | Pint, Larastan, Rector, CI, `.env.testing` |
| `dev` | Sail, Telescope, Boost, IDE Helper |
| `api` | Sanctum, Query Builder, Laravel Data, Scramble |
| `queues` | Horizon |
| `observability` | Pulse, Spatie Health |
| `saas` | Cashier, Permission, Socialite, Activitylog, Settings |
| `admin` | Filament |
| `content` | Media Library, Backup, Sluggable, Sitemap |

Run `laravel-kit list presets` for the latest list, or `laravel-kit list packages` for every package and its description.

## Docker

Use `--docker` (CLI) or enable **Dockerfile e Compose** (GUI) to add:

- `Dockerfile` with development and production targets
- `docker-compose.yml` with PHP-FPM, Nginx and Mailpit
- database service for MySQL, MariaDB or PostgreSQL
- SQLite support without a database container
- Redis and Horizon worker profile when queue tooling is selected
- optional Vite profile when a starter kit or `npm install` is selected
- PHP, Opcache, Nginx, `.env.docker` and `.dockerignore` files
- Composer scripts: `docker:up`, `docker:down`, `docker:shell`, `docker:test`
- final startup step with `docker compose up -d --build`
- application preparation commands before startup: copy `.env.docker` to `.env`, create the SQLite file when needed, generate `APP_KEY`, clear caches, and run migrations

> **Note** Docker bootstrap uses `php artisan migrate:fresh --force` because Laravel Kit is initializing a new project and must recover cleanly from partial migration failures. Do not use the generated resume/migration bootstrap against a database that contains data you want to keep.

With Docker enabled, package installation and Artisan post-install commands run inside the generated app container:

```bash
docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/app -w /app \
  composer:2 create-project laravel/laravel:^13.0 acme-api --no-interaction
docker compose run --rm app composer require --dev laravel/pint ...
docker compose run --rm app php artisan ...
```

Generated projects can start with:

```bash
composer docker:up
```

When the plan is executed from the GUI, Laravel Kit also starts the Docker services at the end. Core services include `app`, `nginx`, the database (when selected) and Mailpit. Frontend and worker profiles are started automatically when the selected stack needs them.

> **Tip** Do not keep an empty `APP_KEY=` line in `.env.docker`: Docker environment variables override `.env`. Laravel Kit omits it and generates the real key in `.env` during preparation.

Worker and frontend profiles are opt-in:

```bash
docker compose --profile workers up -d
docker compose --profile frontend up -d
```

## Resuming a failed run

If a step fails:

- **CLI**: rerun with `--start-at=N` where `N` is the step number printed in the failure message.
- **GUI**: a **Riprendi** button appears on the failed step; click it to resume.

```bash
npm run cli -- new acme-api --docker --execute --start-at=24
```

## Troubleshooting

- **`laravel` command not found**: the CLI auto-falls back to `composer create-project`. If you want the installer path, install it with `composer global require laravel/installer` and ensure `~/.composer/vendor/bin` (or `~/.config/composer/vendor/bin`) is in `PATH`.
- **PHP 8.4 required**: Laravel 13 needs PHP 8.4+. Either upgrade PHP or pass `--version=12`, or enable Docker so the local PHP version stops mattering.
- **Composer fallback ignored my database/starter**: Composer `create-project` cannot apply installer flags. Run starter-kit installation manually after the project is created, and double-check `DB_CONNECTION` in `.env`.
- **Docker `app` container exits**: check that `.env.docker` has `APP_KEY=` removed (Laravel Kit does this by default) and that `APP_KEY` was generated in `.env` during preparation.
- **Browser does not open**: the GUI listens on `127.0.0.1` only; open `http://localhost:<port>` manually or pass `--port=`. Use `--no-open` to suppress auto-open.

## Notes

Laravel 13 is the default and the generated Docker runtime uses PHP 8.4. Laravel 12 is available through Composer create-project for projects that still target PHP 8.2.

The GUI can run the generated plan locally. Use that only after reading the steps, because it will execute Composer, Artisan, Git and optional npm commands on your machine.
