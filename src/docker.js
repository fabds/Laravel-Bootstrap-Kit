import { getPhpVersionForLaravel } from "./catalog.js";

const databasePorts = {
  mysql: "3306",
  mariadb: "3306",
  pgsql: "5432"
};

const databaseImages = {
  mysql: "mysql:8.4",
  mariadb: "mariadb:11.4",
  pgsql: "postgres:16-alpine"
};

export function buildDockerFiles(config, selectedPackages) {
  const usesRedis = selectedPackages.some((pkg) => pkg.requires?.includes("redis") || pkg.id === "horizon");
  const usesFrontend = config.starterKit !== "none" || config.installNpm;
  const usesDatabaseService = config.database !== "sqlite";
  const compose = buildComposeFile({ config, usesRedis, usesFrontend, usesDatabaseService });

  return [
    {
      path: "Dockerfile",
      content: buildDockerfile(config)
    },
    {
      path: "docker-compose.yml",
      content: compose
    },
    {
      path: ".env.docker",
      content: buildDockerEnv(config, usesRedis)
    },
    {
      path: ".dockerignore",
      content: dockerIgnore()
    },
    {
      path: "docker/nginx/default.conf",
      content: nginxConfig()
    },
    {
      path: "docker/php/php.ini",
      content: phpIni()
    },
    {
      path: "docker/php/opcache.ini",
      content: opcacheIni()
    },
    {
      path: "docker/php/entrypoint.sh",
      content: entrypoint()
    }
  ];
}

function buildDockerfile(config) {
  const phpVersion = getPhpVersionForLaravel(config.laravelVersion);
  const target = config.dockerMode === "production" ? "production" : "development";

  return `# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS assets

WORKDIR /app

COPY package*.json vite.config.* ./
COPY resources resources
COPY public public

RUN npm install \\
    && npm run build

FROM php:${phpVersion}-fpm-bookworm AS base

ARG UID=1000
ARG GID=1000

WORKDIR /var/www/html

RUN apt-get update \\
    && apt-get install -y --no-install-recommends \\
        ca-certificates \\
        curl \\
        git \\
        libfreetype6-dev \\
        libicu-dev \\
        libjpeg62-turbo-dev \\
        libpng-dev \\
        libpq-dev \\
        libzip-dev \\
        unzip \\
    && docker-php-ext-configure gd --with-freetype --with-jpeg \\
    && docker-php-ext-install -j$(nproc) \\
        bcmath \\
        exif \\
        gd \\
        intl \\
        opcache \\
        pcntl \\
        pdo_mysql \\
        pdo_pgsql \\
        zip \\
    && pecl install redis \\
    && docker-php-ext-enable redis \\
    && apt-get clean \\
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY docker/php/php.ini /usr/local/etc/php/conf.d/99-laravel.ini
COPY docker/php/opcache.ini /usr/local/etc/php/conf.d/10-opcache.ini
COPY docker/php/entrypoint.sh /usr/local/bin/laravel-entrypoint

RUN groupadd -g "$GID" laravel \\
    && useradd -m -u "$UID" -g laravel laravel \\
    && chmod +x /usr/local/bin/laravel-entrypoint

FROM base AS development

ENV PHP_OPCACHE_VALIDATE_TIMESTAMPS=1

RUN apt-get update \\
    && apt-get install -y --no-install-recommends \\
        default-mysql-client \\
        nodejs \\
        npm \\
        postgresql-client \\
    && apt-get clean \\
    && rm -rf /var/lib/apt/lists/*

USER laravel
ENTRYPOINT ["laravel-entrypoint"]
CMD ["php-fpm"]

FROM base AS production

ENV APP_ENV=production
ENV PHP_OPCACHE_VALIDATE_TIMESTAMPS=0

COPY --chown=laravel:laravel . .
COPY --from=assets --chown=laravel:laravel /app/public/build public/build

USER laravel

RUN composer install \\
    --no-dev \\
    --prefer-dist \\
    --no-interaction \\
    --no-progress \\
    --optimize-autoloader \\
    && php artisan config:cache \\
    && php artisan route:cache \\
    && php artisan view:cache

ENTRYPOINT ["laravel-entrypoint"]
CMD ["php-fpm"]

FROM nginx:1.27-alpine AS nginx

COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=production /var/www/html/public /var/www/html/public

# docker compose builds the ${target} target by default.
`;
}

function buildComposeFile({ config, usesRedis, usesFrontend, usesDatabaseService }) {
  const productionMode = config.dockerMode === "production";
  const targetDefault = productionMode ? "production" : "development";
  const lines = [
    `name: \${COMPOSE_PROJECT_NAME:-${config.projectName}}`,
    "",
    "services:",
    "  app:",
    "    build:",
    "      context: .",
    "      dockerfile: Dockerfile",
    `      target: \${DOCKER_TARGET:-${targetDefault}}`,
    "      args:",
    "        UID: ${UID:-1000}",
    "        GID: ${GID:-1000}",
    "    env_file:",
    "      - .env.docker"
  ];

  if (!productionMode) {
    lines.push(
      "    volumes:",
      "      - .:/var/www/html",
      "      - composer-cache:/tmp/composer-cache"
    );
  }

  lines.push(
    "    depends_on:"
  );

  if (usesDatabaseService) {
    lines.push("      db:", "        condition: service_healthy");
  }
  if (usesRedis) {
    lines.push("      redis:", "        condition: service_healthy");
  }
  if (!usesDatabaseService && !usesRedis) {
    lines.push("      mailpit:", "        condition: service_started");
  }
  lines.push("    networks:", "      - laravel");

  lines.push("", "  nginx:");
  if (productionMode) {
    lines.push(
      "    build:",
      "      context: .",
      "      dockerfile: Dockerfile",
      "      target: nginx"
    );
  } else {
    lines.push(
      "    image: nginx:1.27-alpine",
      "    volumes:",
      "      - .:/var/www/html:ro",
      "      - ./docker/nginx/default.conf:/etc/nginx/conf.d/default.conf:ro"
    );
  }
  lines.push(
    "    ports:",
    `      - "\${APP_PORT:-${config.dockerPort}}:80"`,
    "    depends_on:",
    "      - app",
    "    networks:",
    "      - laravel"
  );

  if (usesDatabaseService) {
    lines.push("", buildDatabaseService(config.database));
  }

  if (usesRedis) {
    lines.push(
      "",
      "  redis:",
      "    image: redis:7-alpine",
      "    command: redis-server --appendonly yes",
      "    volumes:",
      "      - redis-data:/data",
      "    healthcheck:",
      "      test: [\"CMD\", \"redis-cli\", \"ping\"]",
      "      interval: 5s",
      "      timeout: 3s",
      "      retries: 20",
      "    networks:",
      "      - laravel",
      "",
      "  queue:",
      "    build:",
      "      context: .",
      "      dockerfile: Dockerfile",
      `      target: \${DOCKER_TARGET:-${targetDefault}}`,
      "    command: php artisan horizon",
      "    env_file:",
      "      - .env.docker",
      ...(!productionMode ? ["    volumes:", "      - .:/var/www/html"] : []),
      "    depends_on:",
      "      app:",
      "        condition: service_started",
      "      redis:",
      "        condition: service_healthy",
      "    profiles:",
      "      - workers",
      "    networks:",
      "      - laravel"
    );
  }

  if (usesFrontend && !productionMode) {
    lines.push(
      "",
      "  vite:",
      "    image: node:22-alpine",
      "    working_dir: /var/www/html",
      "    command: sh -lc \"npm install && npm run dev -- --host 0.0.0.0\"",
      "    ports:",
      "      - \"${VITE_PORT:-5173}:5173\"",
      "    volumes:",
      "      - .:/var/www/html",
      "      - node-modules:/var/www/html/node_modules",
      "    profiles:",
      "      - frontend",
      "    networks:",
      "      - laravel"
    );
  }

  lines.push(
    "",
    "  scheduler:",
    "    build:",
    "      context: .",
    "      dockerfile: Dockerfile",
    `      target: \${DOCKER_TARGET:-${targetDefault}}`,
    "    command: php artisan schedule:work",
    "    env_file:",
    "      - .env.docker",
    ...(!productionMode ? ["    volumes:", "      - .:/var/www/html"] : []),
    "    depends_on:",
    "      - app",
    "    profiles:",
    "      - workers",
    "    networks:",
    "      - laravel",
    "",
    "  mailpit:",
    "    image: axllent/mailpit:latest",
    "    ports:",
    "      - \"${MAILPIT_PORT:-8025}:8025\"",
    "    networks:",
    "      - laravel",
    "",
    "networks:",
    "  laravel:",
    "    driver: bridge",
    "",
    "volumes:",
    "  composer-cache:",
    "  node-modules:"
  );

  if (usesDatabaseService) {
    lines.push("  db-data:");
  }
  if (usesRedis) {
    lines.push("  redis-data:");
  }

  return `${lines.join("\n")}\n`;
}

function buildDatabaseService(database) {
  const image = databaseImages[database];
  const port = databasePorts[database];

  if (database === "pgsql") {
    return [
      "  db:",
      `    image: ${image}`,
      "    environment:",
      "      POSTGRES_DB: ${DB_DATABASE:-laravel}",
      "      POSTGRES_USER: ${DB_USERNAME:-laravel}",
      "      POSTGRES_PASSWORD: ${DB_PASSWORD:-secret}",
      "    ports:",
      `      - "\${DB_FORWARD_PORT:-${port}}:${port}"`,
      "    volumes:",
      "      - db-data:/var/lib/postgresql/data",
      "    healthcheck:",
      "      test: [\"CMD-SHELL\", \"pg_isready -U $${POSTGRES_USER:-laravel} -d $${POSTGRES_DB:-laravel}\"]",
      "      interval: 5s",
      "      timeout: 5s",
      "      retries: 20",
      "    networks:",
      "      - laravel"
    ].join("\n");
  }

  return [
    "  db:",
    `    image: ${image}`,
    "    environment:",
    "      MYSQL_DATABASE: ${DB_DATABASE:-laravel}",
    "      MYSQL_USER: ${DB_USERNAME:-laravel}",
    "      MYSQL_PASSWORD: ${DB_PASSWORD:-secret}",
    "      MYSQL_ROOT_PASSWORD: ${DB_ROOT_PASSWORD:-root}",
    "    ports:",
    `      - "\${DB_FORWARD_PORT:-${port}}:${port}"`,
    "    volumes:",
    "      - db-data:/var/lib/mysql",
    "    healthcheck:",
    "      test: [\"CMD\", \"mysqladmin\", \"ping\", \"-h\", \"127.0.0.1\", \"-u\", \"root\", \"-p$${MYSQL_ROOT_PASSWORD:-root}\"]",
    "      interval: 5s",
    "      timeout: 5s",
    "      retries: 20",
    "    networks:",
    "      - laravel"
  ].join("\n");
}

function buildDockerEnv(config, usesRedis) {
  const db = dockerDatabaseEnv(config.database);
  const cacheStore = usesRedis ? "redis" : "database";
  const queueConnection = usesRedis ? "redis" : "database";
  const appEnv = config.dockerMode === "production" ? "production" : "local";
  const appDebug = config.dockerMode === "production" ? "false" : "true";
  const logLevel = config.dockerMode === "production" ? "info" : "debug";

  return `APP_NAME=${config.projectName}
APP_ENV=${appEnv}
APP_DEBUG=${appDebug}
APP_URL=http://localhost:${config.dockerPort}

LOG_CHANNEL=stack
LOG_LEVEL=${logLevel}

${db}

CACHE_STORE=${cacheStore}
QUEUE_CONNECTION=${queueConnection}
SESSION_DRIVER=database

REDIS_HOST=redis
REDIS_PASSWORD=null
REDIS_PORT=6379

MAIL_MAILER=smtp
MAIL_HOST=mailpit
MAIL_PORT=1025
MAIL_USERNAME=null
MAIL_PASSWORD=null
MAIL_ENCRYPTION=null
MAIL_FROM_ADDRESS=hello@example.test
MAIL_FROM_NAME="\${APP_NAME}"
`;
}

function dockerDatabaseEnv(database) {
  if (database === "sqlite") {
    return `DB_CONNECTION=sqlite
DB_DATABASE=/var/www/html/database/database.sqlite`;
  }

  if (database === "pgsql") {
    return `DB_CONNECTION=pgsql
DB_HOST=db
DB_PORT=5432
DB_DATABASE=laravel
DB_USERNAME=laravel
DB_PASSWORD=secret`;
  }

  return `DB_CONNECTION=mysql
DB_HOST=db
DB_PORT=3306
DB_DATABASE=laravel
DB_USERNAME=laravel
DB_PASSWORD=secret`;
}

function dockerIgnore() {
  return `.git
.github
.idea
.vscode
node_modules
vendor
storage/framework/cache/*
storage/framework/sessions/*
storage/framework/views/*
storage/logs/*
.env
.env.*
!.env.docker
`;
}

function nginxConfig() {
  return `server {
    listen 80;
    server_name _;
    root /var/www/html/public;
    index index.php;

    client_max_body_size 64m;

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \\.php$ {
        fastcgi_pass app:9000;
        fastcgi_index index.php;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
        include fastcgi_params;
    }

    location ~ /\\. {
        deny all;
    }
}
`;
}

function phpIni() {
  return `memory_limit=512M
upload_max_filesize=64M
post_max_size=64M
max_execution_time=120
realpath_cache_size=4096K
realpath_cache_ttl=600
expose_php=0
`;
}

function opcacheIni() {
  return `opcache.enable=1
opcache.enable_cli=1
opcache.memory_consumption=192
opcache.interned_strings_buffer=16
opcache.max_accelerated_files=20000
opcache.validate_timestamps=\${PHP_OPCACHE_VALIDATE_TIMESTAMPS}
opcache.revalidate_freq=2
`;
}

function entrypoint() {
  return `#!/usr/bin/env sh
set -e

if [ ! -f .env ] && [ -f .env.docker ]; then
    cp .env.docker .env
fi

if [ -f artisan ] && [ -z "$APP_KEY" ]; then
    php artisan key:generate --no-interaction --force >/dev/null 2>&1 || true
fi

if [ "$DB_CONNECTION" = "sqlite" ]; then
    mkdir -p database
    touch "\${DB_DATABASE:-database/database.sqlite}"
fi

exec "$@"
`;
}
