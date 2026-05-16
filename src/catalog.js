export const laravelVersions = [
  {
    id: "13",
    label: "Laravel 13",
    php: ">=8.4",
    preferred: true,
    create: "laravel-installer"
  },
  {
    id: "12",
    label: "Laravel 12 LTS-friendly",
    php: ">=8.2",
    create: "composer"
  }
];

export function getPhpVersionForLaravel(laravelVersion) {
  return String(laravelVersion) === "13" ? "8.4" : "8.2";
}

export const databases = [
  { id: "sqlite", label: "SQLite", note: "Local-first, zero setup" },
  { id: "mysql", label: "MySQL", note: "Common production default" },
  { id: "pgsql", label: "PostgreSQL", note: "Great for SaaS and analytics" },
  { id: "mariadb", label: "MariaDB", note: "MySQL-compatible" }
];

export const starterKits = [
  { id: "none", label: "None", flag: null },
  { id: "react", label: "React", flag: "--react" },
  { id: "vue", label: "Vue", flag: "--vue" },
  { id: "livewire", label: "Livewire", flag: "--livewire" }
];

export const testFrameworks = [
  { id: "pest", label: "Pest", flag: "--pest" },
  { id: "phpunit", label: "PHPUnit", flag: "--phpunit" }
];

export const projectCreators = [
  { id: "auto", label: "Auto" },
  { id: "docker", label: "Docker first" },
  { id: "installer", label: "Laravel installer" },
  { id: "composer", label: "Composer create-project" }
];

export const dockerModes = [
  { id: "dev", label: "Development" },
  { id: "production", label: "Production-ready" }
];

export const packages = [
  {
    id: "pint",
    name: "Laravel Pint",
    group: "quality",
    composer: "laravel/pint",
    dev: true,
    description: "Opinionated PHP code style fixer for Laravel projects.",
    scripts: {
      format: "vendor/bin/pint",
      "format:test": "vendor/bin/pint --test"
    },
    configFiles: ["pint.json"]
  },
  {
    id: "larastan",
    name: "Larastan",
    group: "quality",
    composer: "larastan/larastan",
    dev: true,
    description: "PHPStan rules and Laravel-aware static analysis.",
    scripts: {
      analyse: "vendor/bin/phpstan analyse --memory-limit=1G"
    },
    configFiles: ["phpstan.neon"]
  },
  {
    id: "rector",
    name: "Rector + Laravel rules",
    group: "quality",
    composer: ["rector/rector", "driftingly/rector-laravel"],
    dev: true,
    description: "Automated refactors and Laravel-specific upgrade rules.",
    scripts: {
      refactor: "vendor/bin/rector process",
      "refactor:test": "vendor/bin/rector process --dry-run"
    },
    configFiles: ["rector.php"]
  },
  {
    id: "ci",
    name: "GitHub Actions CI",
    group: "quality",
    description: "Adds a baseline workflow for tests, style and analysis.",
    configFiles: [".github/workflows/ci.yml"]
  },
  {
    id: "env-testing",
    name: "Testing environment",
    group: "quality",
    description: "Adds a dedicated .env.testing using SQLite in-memory by default.",
    configFiles: [".env.testing"]
  },
  {
    id: "sail",
    name: "Laravel Sail",
    group: "dev",
    composer: "laravel/sail",
    dev: true,
    description: "Docker-based local environment for Laravel.",
    postInstall: ["php artisan sail:install --with=mysql,redis,mailpit --devcontainer --no-interaction"]
  },
  {
    id: "telescope",
    name: "Laravel Telescope",
    group: "dev",
    composer: "laravel/telescope",
    dev: true,
    description: "Request, query, queue and exception insight in local/dev.",
    postInstall: ["php artisan telescope:install --no-interaction"]
  },
  {
    id: "boost",
    name: "Laravel Boost",
    group: "dev",
    composer: "laravel/boost",
    dev: true,
    description: "AI-assisted Laravel development helper tooling.",
    postInstall: ["php artisan boost:install --no-interaction"]
  },
  {
    id: "ide-helper",
    name: "Laravel IDE Helper",
    group: "dev",
    composer: "barryvdh/laravel-ide-helper",
    dev: true,
    description: "Improves IDE completion for facades, models and containers.",
    postInstall: ["php artisan ide-helper:generate --no-interaction", "php artisan ide-helper:models --nowrite --no-interaction"]
  },
  {
    id: "debugbar",
    name: "Laravel Debugbar",
    group: "dev",
    composer: "barryvdh/laravel-debugbar",
    dev: true,
    description: "Local debug toolbar for request lifecycle inspection."
  },
  {
    id: "sanctum",
    name: "Laravel Sanctum",
    group: "api",
    composer: "laravel/sanctum",
    description: "SPA authentication and API token support.",
    postInstall: ["php artisan install:api --no-interaction"]
  },
  {
    id: "query-builder",
    name: "Spatie Query Builder",
    group: "api",
    composer: "spatie/laravel-query-builder",
    description: "Declarative filtering, sorting and includes for APIs."
  },
  {
    id: "data",
    name: "Spatie Laravel Data",
    group: "api",
    composer: "spatie/laravel-data",
    description: "Typed DTOs, validation and resource transformation."
  },
  {
    id: "scramble",
    name: "Scramble",
    group: "api",
    composer: "dedoc/scramble",
    dev: true,
    description: "Generates OpenAPI documentation from Laravel routes."
  },
  {
    id: "horizon",
    name: "Laravel Horizon",
    group: "queues",
    composer: "laravel/horizon",
    description: "Redis queue dashboard and worker management.",
    requires: ["redis"],
    postInstall: ["php artisan horizon:install --no-interaction"]
  },
  {
    id: "pulse",
    name: "Laravel Pulse",
    group: "observability",
    composer: "laravel/pulse",
    description: "Application performance and usage insights.",
    postInstall: ["php artisan pulse:install --no-interaction"]
  },
  {
    id: "health",
    name: "Spatie Health",
    group: "observability",
    composer: "spatie/laravel-health",
    description: "Health checks for queues, caches, databases and services.",
    postInstall: ["php artisan vendor:publish --tag=health-config --force --no-interaction"]
  },
  {
    id: "permission",
    name: "Spatie Permission",
    group: "saas",
    composer: "spatie/laravel-permission",
    description: "Roles and permissions with guard-aware authorization.",
    postInstall: ["php artisan vendor:publish --provider=\"Spatie\\Permission\\PermissionServiceProvider\" --force --no-interaction"]
  },
  {
    id: "activitylog",
    name: "Spatie Activitylog",
    group: "saas",
    composer: "spatie/laravel-activitylog",
    description: "Auditable activity logs for users and domain actions."
  },
  {
    id: "cashier",
    name: "Laravel Cashier Stripe",
    group: "saas",
    composer: "laravel/cashier",
    description: "Stripe billing, subscriptions and invoices."
  },
  {
    id: "socialite",
    name: "Laravel Socialite",
    group: "saas",
    composer: "laravel/socialite",
    description: "OAuth login integrations."
  },
  {
    id: "settings",
    name: "Spatie Laravel Settings",
    group: "saas",
    composer: "spatie/laravel-settings",
    description: "Typed application settings stored in the database."
  },
  {
    id: "filament",
    name: "Filament",
    group: "admin",
    composer: "filament/filament",
    description: "Admin panels, resources, forms and tables.",
    postInstall: ["php artisan filament:install --panels --no-interaction"]
  },
  {
    id: "media-library",
    name: "Spatie Media Library",
    group: "content",
    composer: "spatie/laravel-medialibrary",
    description: "File uploads, conversions and media collections."
  },
  {
    id: "backup",
    name: "Spatie Backup",
    group: "content",
    composer: "spatie/laravel-backup",
    description: "Database and filesystem backups.",
    postInstall: ["php artisan vendor:publish --provider=\"Spatie\\Backup\\BackupServiceProvider\" --force --no-interaction"]
  },
  {
    id: "sluggable",
    name: "Spatie Sluggable",
    group: "content",
    composer: "spatie/laravel-sluggable",
    description: "Generates stable slugs for Eloquent models."
  },
  {
    id: "sitemap",
    name: "Spatie Sitemap",
    group: "content",
    composer: "spatie/laravel-sitemap",
    description: "Generates sitemaps for public-facing apps."
  }
];

export const presets = [
  {
    id: "quality",
    name: "Quality baseline",
    description: "Style, tests, static analysis, refactors and CI.",
    packageIds: ["pint", "larastan", "rector", "ci", "env-testing"],
    recommended: true
  },
  {
    id: "dev",
    name: "Local developer kit",
    description: "Sail, Telescope, Boost and IDE helpers.",
    packageIds: ["sail", "telescope", "boost", "ide-helper"]
  },
  {
    id: "api",
    name: "API backend",
    description: "Sanctum, query tooling, DTOs and API documentation.",
    packageIds: ["sanctum", "query-builder", "data", "scramble"]
  },
  {
    id: "queues",
    name: "Queues",
    description: "Redis queue dashboard and worker tooling.",
    packageIds: ["horizon"]
  },
  {
    id: "observability",
    name: "Observability",
    description: "Pulse and health checks.",
    packageIds: ["pulse", "health"]
  },
  {
    id: "saas",
    name: "SaaS starter",
    description: "Billing, roles, OAuth, activity log and settings.",
    packageIds: ["cashier", "permission", "socialite", "activitylog", "settings"]
  },
  {
    id: "admin",
    name: "Admin panel",
    description: "Filament panel installation.",
    packageIds: ["filament"]
  },
  {
    id: "content",
    name: "Content and media",
    description: "Media uploads, backups, slugs and sitemap generation.",
    packageIds: ["media-library", "backup", "sluggable", "sitemap"]
  }
];

export const groupLabels = {
  quality: "Quality",
  dev: "Development",
  api: "API",
  queues: "Queues",
  observability: "Observability",
  saas: "SaaS",
  admin: "Admin",
  content: "Content"
};

export function getPackage(id) {
  return packages.find((pkg) => pkg.id === id);
}

export function getPreset(id) {
  return presets.find((preset) => preset.id === id);
}

export function listPackageGroups() {
  return Object.entries(groupLabels).map(([id, label]) => ({
    id,
    label,
    packages: packages.filter((pkg) => pkg.group === id)
  }));
}
