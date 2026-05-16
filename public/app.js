const state = {
  catalog: null,
  plan: null,
  manualPackages: new Set(),
  running: false,
  failedStepIndex: null
};

const defaults = {
  projectName: "my-laravel-app",
  targetDirectory: ".",
  dockerPort: "8080",
  initializeGit: true,
  installNpm: false,
  migrate: false,
  generateDocker: false
};

const fields = {
  projectName: document.querySelector("#projectName"),
  targetDirectory: document.querySelector("#targetDirectory"),
  laravelVersion: document.querySelector("#laravelVersion"),
  projectCreator: document.querySelector("#projectCreator"),
  database: document.querySelector("#database"),
  starterKit: document.querySelector("#starterKit"),
  testFramework: document.querySelector("#testFramework"),
  dockerMode: document.querySelector("#dockerMode"),
  dockerPort: document.querySelector("#dockerPort"),
  initializeGit: document.querySelector("#initializeGit"),
  installNpm: document.querySelector("#installNpm"),
  migrate: document.querySelector("#migrate"),
  generateDocker: document.querySelector("#generateDocker"),
  presetList: document.querySelector("#presetList"),
  packageGroups: document.querySelector("#packageGroups"),
  packagesEmpty: document.querySelector("#packagesEmpty"),
  packageSearch: document.querySelector("#packageSearch"),
  warnings: document.querySelector("#warnings"),
  planGroups: document.querySelector("#planGroups"),
  log: document.querySelector("#log"),
  runButton: document.querySelector("#runPlan"),
  resumeButton: document.querySelector("#resumePlan"),
  runProgress: document.querySelector("#runProgress"),
  progressLabel: document.querySelector("#progressLabel"),
  progressPercent: document.querySelector("#progressPercent"),
  progressBar: document.querySelector("#progressBar"),
  summaryPackages: document.querySelector("#summaryPackages"),
  summarySteps: document.querySelector("#summarySteps"),
  summaryWarnings: document.querySelector("#summaryWarnings"),
  metaPackages: document.querySelector("#metaPackages"),
  metaSteps: document.querySelector("#metaSteps"),
  metaWarnings: document.querySelector("#metaWarnings"),
  metaWarningsChip: document.querySelector("#metaWarningsChip")
};

await init();

async function init() {
  state.catalog = await fetchJson("/api/catalog");
  fillSelect(fields.laravelVersion, state.catalog.laravelVersions);
  fillSelect(fields.projectCreator, state.catalog.projectCreators);
  fillSelect(fields.database, state.catalog.databases);
  fillSelect(fields.starterKit, state.catalog.starterKits);
  fillSelect(fields.testFramework, state.catalog.testFrameworks);
  fillSelect(fields.dockerMode, state.catalog.dockerModes);
  renderPresets();
  renderPackages();
  bindEvents();
  syncDockerVisibility();
  await generatePlan();
}

function bindEvents() {
  document.querySelector("#refreshPlan").addEventListener("click", generatePlan);
  document.querySelector("#clearPresets").addEventListener("click", () => {
    document.querySelectorAll("[data-preset]").forEach((input) => {
      input.checked = false;
    });
    renderPackages();
    generatePlan();
  });
  document.querySelector("#selectAllPackages").addEventListener("click", () => {
    document.querySelectorAll("[data-package]:not(:disabled)").forEach((input) => {
      input.checked = true;
      state.manualPackages.add(input.dataset.package);
    });
    generatePlan();
  });
  document.querySelector("#clearPackages").addEventListener("click", () => {
    state.manualPackages.clear();
    renderPackages();
    generatePlan();
  });
  document.querySelector("#resetDefaults").addEventListener("click", resetToDefaults);
  document.querySelector("#copyPlan").addEventListener("click", copyPlan);
  document.querySelector("#runPlan").addEventListener("click", () => runPlan(1));
  fields.resumeButton.addEventListener("click", () => runPlan(state.failedStepIndex ?? 1));
  fields.packageSearch.addEventListener("input", renderPackages);
  fields.generateDocker.addEventListener("change", () => {
    if (fields.generateDocker.checked && fields.projectCreator.value === "auto") {
      fields.projectCreator.value = "docker";
    }
    if (!fields.generateDocker.checked && fields.projectCreator.value === "docker") {
      fields.projectCreator.value = "auto";
    }
    syncDockerVisibility();
    generatePlan();
  });

  document.querySelectorAll("#project input, #project select").forEach((element) => {
    element.addEventListener("change", generatePlan);
  });

  fields.projectName.addEventListener("input", debounce(generatePlan, 250));
  fields.targetDirectory.addEventListener("input", debounce(generatePlan, 250));
}

function fillSelect(select, values) {
  select.innerHTML = values.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.label)}</option>`).join("");
}

function syncDockerVisibility() {
  document.querySelectorAll(".docker-only").forEach((element) => {
    element.classList.toggle("hidden", !fields.generateDocker.checked);
  });
}

function resetToDefaults() {
  if (!window.confirm("Ripristinare la configurazione iniziale? Le scelte attuali andranno perse.")) return;
  fields.projectName.value = defaults.projectName;
  fields.targetDirectory.value = defaults.targetDirectory;
  fields.dockerPort.value = defaults.dockerPort;
  fields.initializeGit.checked = defaults.initializeGit;
  fields.installNpm.checked = defaults.installNpm;
  fields.migrate.checked = defaults.migrate;
  fields.generateDocker.checked = defaults.generateDocker;
  if (state.catalog?.laravelVersions?.[0]) fields.laravelVersion.value = state.catalog.laravelVersions[0].id;
  if (state.catalog?.projectCreators?.[0]) fields.projectCreator.value = state.catalog.projectCreators[0].id;
  if (state.catalog?.databases?.[0]) fields.database.value = state.catalog.databases[0].id;
  if (state.catalog?.starterKits?.[0]) fields.starterKit.value = state.catalog.starterKits[0].id;
  if (state.catalog?.testFrameworks?.[0]) fields.testFramework.value = state.catalog.testFrameworks[0].id;
  if (state.catalog?.dockerModes?.[0]) fields.dockerMode.value = state.catalog.dockerModes[0].id;
  state.manualPackages.clear();
  document.querySelectorAll("[data-preset]").forEach((input) => {
    const preset = state.catalog.presets.find((item) => item.id === input.dataset.preset);
    input.checked = Boolean(preset?.recommended);
  });
  renderPackages();
  syncDockerVisibility();
  generatePlan();
}

function renderPresets() {
  const packagesById = new Map(state.catalog.packages.map((pkg) => [pkg.id, pkg]));
  fields.presetList.innerHTML = state.catalog.presets.map((preset) => {
    const chips = preset.packageIds.map((id) => {
      const pkg = packagesById.get(id);
      const label = escapeHtml(pkg?.name ?? id);
      return `<span class="chip" title="${escapeHtml(pkg?.description ?? id)}">${label}</span>`;
    }).join("");
    const recommended = preset.recommended ? '<em class="badge">Consigliato</em>' : "";
    return `
      <article class="option">
        <label>
          <input data-preset="${escapeHtml(preset.id)}" type="checkbox" ${preset.recommended ? "checked" : ""}>
          <span>
            <strong>${escapeHtml(preset.name)} ${recommended}</strong>
            <p>${escapeHtml(preset.description)}</p>
            <div class="chips">${chips}</div>
          </span>
        </label>
      </article>
    `;
  }).join("");

  fields.presetList.querySelectorAll("input").forEach((input) => {
    input.addEventListener("change", () => {
      renderPackages();
      generatePlan();
    });
  });
}

function renderPackages() {
  const query = fields.packageSearch.value.trim().toLowerCase();
  const presetPackages = getPresetPackageIds();
  const selectedPackages = getSelectedPackageIds();
  let visibleCount = 0;

  fields.packageGroups.innerHTML = state.catalog.groups.map((group) => {
    const packages = group.packages.filter((pkg) => {
      if (!query) return true;
      return [pkg.name, pkg.id, pkg.description, pkg.group].some((value) => String(value).toLowerCase().includes(query));
    });

    if (packages.length === 0) return "";
    visibleCount += packages.length;

    return `
      <div class="package-group">
        <h3>${escapeHtml(group.label)} <span class="count">${packages.length}</span></h3>
        <div class="package-list">
          ${packages.map((pkg) => {
            const isPreset = presetPackages.has(pkg.id);
            const isSelected = selectedPackages.has(pkg.id);
            const lockedTitle = isPreset ? ' title="Gestito da un preset attivo: deseleziona il preset per rimuoverlo"' : "";
            return `
              <article class="package ${isPreset ? "preset-linked" : ""}"${lockedTitle}>
                <label>
                  <input data-package="${escapeHtml(pkg.id)}" type="checkbox" ${isSelected ? "checked" : ""} ${isPreset ? "disabled" : ""}>
                  <span>
                    <strong>${escapeHtml(pkg.name)}${isPreset ? '<em class="package-source">Preset</em>' : ""}</strong>
                    <p>${escapeHtml(pkg.description)}</p>
                  </span>
                </label>
              </article>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }).join("");

  fields.packagesEmpty.hidden = visibleCount > 0;

  fields.packageGroups.querySelectorAll("input").forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) {
        state.manualPackages.add(input.dataset.package);
      } else {
        state.manualPackages.delete(input.dataset.package);
      }
      generatePlan();
    });
  });
}

async function generatePlan() {
  try {
    resetResume();
    state.plan = await fetchJson("/api/plan", {
      method: "POST",
      body: JSON.stringify(readConfig())
    });
    renderPlan();
  } catch (error) {
    fields.planGroups.innerHTML = "";
    fields.warnings.innerHTML = `<div class="warning">${escapeHtml(error.message)}</div>`;
    updateSummary(0, 0, 1);
  }
}

function renderPlan() {
  fields.warnings.innerHTML = state.plan.warnings.map((warning) => `<div class="warning">${escapeHtml(warning)}</div>`).join("");
  fields.planGroups.innerHTML = renderPlanGroups(state.plan.steps);
  updateSummary(state.plan.selectedPackages.length, state.plan.steps.length, state.plan.warnings.length);
}

function renderPlanGroups(steps) {
  const groups = groupSteps(steps);
  return groups.map((group) => `
    <details class="plan-group" ${group.openByDefault ? "open" : ""}>
      <summary>
        <span class="plan-group-title">${escapeHtml(group.title)}</span>
        <span class="plan-group-count">${group.steps.length} step</span>
      </summary>
      <ol class="steps" start="${group.steps[0].number}">
        ${group.steps.map((step) => `
          <li class="step" value="${step.number}">
            <strong>${escapeHtml(step.title)}</strong>
            ${renderStepBody(step)}
          </li>
        `).join("")}
      </ol>
    </details>
  `).join("");
}

function groupSteps(steps) {
  const indexed = steps.map((step, index) => ({ ...step, number: index + 1 }));
  const buckets = {
    project: { title: "Creazione progetto", steps: [], openByDefault: true },
    files: { title: "File di configurazione", steps: [], openByDefault: false },
    packages: { title: "Installazione pacchetti", steps: [], openByDefault: true },
    docker: { title: "Docker", steps: [], openByDefault: false },
    finalize: { title: "Finalizzazione", steps: [], openByDefault: false }
  };

  for (const step of indexed) {
    const bucket = classifyStep(step);
    buckets[bucket].steps.push(step);
  }

  return Object.values(buckets).filter((bucket) => bucket.steps.length > 0);
}

function classifyStep(step) {
  const title = String(step.title ?? "").toLowerCase();
  const path = String(step.path ?? "").toLowerCase();
  if (title.includes("create laravel project")) return "project";
  if (title.includes("git")) return "project";
  if (title.includes("docker") || path.startsWith("docker") || path.startsWith(".env.docker")) return "docker";
  if (step.kind === "file" || step.kind === "json-merge") return "files";
  if (title.includes("composer") || title.includes("pest") || title.includes("post-install") || title.includes("package")) return "packages";
  return "finalize";
}

function renderStepBody(step) {
  if (step.kind === "command") {
    return `<code>cd ${escapeHtml(step.cwd)}\n${escapeHtml(step.command)}</code>`;
  }
  if (step.kind === "file") {
    return `<code>write ${escapeHtml(step.path)}</code>`;
  }
  return `<code>update ${escapeHtml(step.path)}</code>`;
}

function updateSummary(packageCount, stepCount, warningCount) {
  fields.summaryPackages.textContent = String(packageCount);
  fields.summarySteps.textContent = String(stepCount);
  fields.summaryWarnings.textContent = String(warningCount);
  fields.metaPackages.textContent = `${packageCount} pacchett${packageCount === 1 ? "o" : "i"}`;
  fields.metaSteps.textContent = `${stepCount} step`;
  fields.metaWarnings.textContent = `${warningCount} avvis${warningCount === 1 ? "o" : "i"}`;
  fields.metaWarningsChip.hidden = warningCount === 0;
}

async function copyPlan() {
  if (!state.plan) await generatePlan();
  const commands = state.plan.steps.map((step) => {
    if (step.kind === "command") return `cd ${step.cwd}\n${step.command}`;
    if (step.kind === "file") return `# write ${step.path}`;
    return `# update ${step.path}`;
  }).join("\n\n");

  try {
    await navigator.clipboard.writeText(commands);
    flashButton("#copyPlan", "Copiato!");
  } catch {
    flashButton("#copyPlan", "Errore di copia");
  }
}

function flashButton(selector, label) {
  const element = document.querySelector(selector);
  if (!element) return;
  const original = element.textContent;
  element.textContent = label;
  element.classList.add("flash");
  setTimeout(() => {
    element.textContent = original;
    element.classList.remove("flash");
  }, 1400);
}

async function runPlan(startAt = 1) {
  if (!state.plan) await generatePlan();
  const resume = Number(startAt) > 1;
  const confirmed = window.confirm(resume
    ? `Riprendere l'esecuzione dallo step ${startAt}?`
    : "Questa azione eseguirà comandi sulla tua macchina e creerà file. Continuare?");
  if (!confirmed) return;

  state.running = true;
  if (!resume) resetResume();
  fields.runButton.disabled = true;
  fields.resumeButton.disabled = true;
  fields.runProgress.hidden = false;
  fields.log.classList.add("visible");
  fields.log.textContent = resume ? `Ripresa del piano dallo step ${startAt}...\n` : "Esecuzione del piano...\n";
  setProgress(state.plan ? Math.round(((startAt - 1) / state.plan.steps.length) * 100) : 0, resume ? `Ripresa dallo step ${startAt}` : "Avvio");
  focusConsole();

  try {
    const response = await fetch("/api/run-stream", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({ config: readConfig(), confirm: true, startAt })
    });

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error ?? "Esecuzione fallita");
    }

    await readEventStream(response, handleRunEvent);
  } catch (error) {
    appendLog(`\n${error.message}\n`);
    setProgress(fields.progressBar.dataset.percent ?? 0, "Errore");
  } finally {
    state.running = false;
    fields.runButton.disabled = false;
    fields.resumeButton.disabled = state.failedStepIndex === null;
  }
}

function readConfig() {
  return {
    projectName: fields.projectName.value,
    targetDirectory: fields.targetDirectory.value,
    laravelVersion: fields.laravelVersion.value,
    projectCreator: fields.projectCreator.value,
    database: fields.database.value,
    starterKit: fields.starterKit.value,
    testFramework: fields.testFramework.value,
    dockerMode: fields.dockerMode.value,
    dockerPort: fields.dockerPort.value,
    presets: [...document.querySelectorAll("[data-preset]:checked")].map((input) => input.dataset.preset),
    packages: [...state.manualPackages],
    initializeGit: fields.initializeGit.checked,
    installNpm: fields.installNpm.checked,
    migrate: fields.migrate.checked,
    generateDocker: fields.generateDocker.checked
  };
}

function getSelectedPresetIds() {
  return [...document.querySelectorAll("[data-preset]:checked")].map((input) => input.dataset.preset);
}

function getPresetPackageIds() {
  const ids = new Set();
  for (const presetId of getSelectedPresetIds()) {
    const preset = state.catalog.presets.find((item) => item.id === presetId);
    for (const packageId of preset?.packageIds ?? []) {
      ids.add(packageId);
    }
  }
  return ids;
}

function getSelectedPackageIds() {
  return new Set([...getPresetPackageIds(), ...state.manualPackages]);
}

async function readEventStream(response, onEvent) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.trim()) continue;
      onEvent(JSON.parse(line));
    }
  }

  if (buffer.trim()) {
    onEvent(JSON.parse(buffer));
  }
}

function handleRunEvent(event) {
  if (event.type === "start") {
    const completedBeforeStart = Math.max(0, (event.startAt ?? 1) - 1);
    setProgress(event.percent ?? 0, `${completedBeforeStart} di ${event.total} step`);
    return;
  }

  if (event.type === "step") {
    const step = event.step;
    setProgress(event.percent, `${event.index} di ${event.total}: ${step.title}`);
    appendLog(`\n# ${event.index}/${event.total} ${step.title}\n`);
    if (step.kind === "command") {
      appendLog(`$ (${step.cwd}) ${step.command}\n`);
    }
    return;
  }

  if (event.type === "stdout" || event.type === "stderr" || event.type === "log") {
    appendLog(event.data);
    return;
  }

  if (event.type === "progress") {
    setProgress(event.percent, `${event.index} di ${event.total}: completato`);
    return;
  }

  if (event.type === "done") {
    resetResume();
    setProgress(100, "Completato");
    appendLog("\nCompletato.\n");
    return;
  }

  if (event.type === "error" || event.type === "fatal") {
    if (event.index) setResumeStep(event.index);
    setProgress(event.percent ?? fields.progressBar.dataset.percent ?? 0, "Errore");
    appendLog(`\n${event.error}\n`);
  }
}

function setResumeStep(index) {
  state.failedStepIndex = index;
  fields.resumeButton.hidden = false;
  fields.resumeButton.disabled = state.running;
  fields.resumeButton.textContent = `Riprendi da step ${index}`;
}

function resetResume() {
  state.failedStepIndex = null;
  fields.resumeButton.hidden = true;
  fields.resumeButton.disabled = true;
  fields.resumeButton.textContent = "Riprendi";
}

function appendLog(text) {
  fields.log.textContent += text ?? "";
  fields.log.scrollTop = fields.log.scrollHeight;
}

function setProgress(value, label) {
  const numeric = Math.max(0, Math.min(100, Number(value) || 0));
  fields.progressBar.style.width = `${numeric}%`;
  fields.progressBar.dataset.percent = String(numeric);
  fields.progressPercent.textContent = `${numeric}%`;
  fields.progressLabel.textContent = label;
}

function focusConsole() {
  window.location.hash = "plan";
  requestAnimationFrame(() => {
    fields.runProgress.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  });
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "content-type": "application/json"
    },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Request failed");
  return data;
}

function debounce(fn, wait) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), wait);
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
