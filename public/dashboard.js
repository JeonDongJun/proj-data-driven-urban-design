const statusGrid = document.querySelector("#status-grid");
const subtitle = document.querySelector("#subtitle");
const captureGrid = document.querySelector("#capture-grid");
const captureMeta = document.querySelector("#capture-meta");
const analysisReport = document.querySelector("#analysis-report");
const jobLog = document.querySelector("#job-log");
const refreshButton = document.querySelector("#refresh-button");
const actionButtons = [...document.querySelectorAll("[data-command]")];

let pollTimer = null;

refreshButton.addEventListener("click", refresh);
for (const button of actionButtons) {
  button.addEventListener("click", () => runCommand(button.dataset.command));
}

await refresh();

async function refresh() {
  const [status, capture, analysis, jobs] = await Promise.all([
    getJson("/api/status"),
    getJson("/api/latest-capture").catch(() => null),
    getJson("/api/latest-analysis").catch(() => null),
    getJson("/api/jobs")
  ]);

  renderStatus(status);
  renderCapture(capture);
  renderAnalysis(analysis);
  renderJobs(jobs);
  setButtonsDisabled(Boolean(status.activeJobId));

  if (status.activeJobId && !pollTimer) {
    pollTimer = window.setInterval(refresh, 2500);
  } else if (!status.activeJobId && pollTimer) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function runCommand(command) {
  setButtonsDisabled(true);
  const response = await fetch(`/api/run/${command}`, { method: "POST" });
  const body = await response.json();

  if (!response.ok) {
    jobLog.textContent = body.error || "Failed to start job.";
    setButtonsDisabled(false);
    return;
  }

  jobLog.textContent = `Started: ${body.label}`;
  await refresh();
}

function renderStatus(status) {
  subtitle.textContent = `${status.projectName} · ${status.site.name}`;
  statusGrid.innerHTML = [
    metric("VWorld Key", status.hasVworldKey ? "Set" : "Missing"),
    metric("OpenRouter Key", status.hasOpenRouterKey ? "Set" : "Missing"),
    metric("Road Views", status.roadViewpointCount),
    metric("Latest Capture", status.latestCapture?.imageCount ?? "None"),
    metric("Baseline", status.latestCapture?.captureBaseline ? "Yes" : "No")
  ].join("");
}

function renderCapture(capture) {
  if (!capture) {
    captureMeta.textContent = "";
    captureGrid.innerHTML = "<p>No capture yet.</p>";
    return;
  }

  captureMeta.textContent = `${capture.runName} · ${capture.images.length} views`;
  captureGrid.innerHTML = capture.images
    .map((image) => {
      const imageMarkup = image.baselineImageUrl
        ? `<div class="pair"><img src="${image.baselineImageUrl}" alt="${image.id} baseline" /><img src="${image.imageUrl}" alt="${image.id} proposal" /></div>`
        : `<img src="${image.imageUrl}" alt="${image.id}" />`;
      return `<article class="shot">${imageMarkup}<div><strong>${image.id}</strong><span>${image.viewpoint?.roadName || image.viewpoint?.highway || image.note || ""}</span></div></article>`;
    })
    .join("");
}

function renderAnalysis(analysis) {
  if (!analysis?.reportMarkdown) {
    analysisReport.textContent = "No analysis report yet.";
    return;
  }

  analysisReport.textContent = analysis.reportMarkdown;
}

function renderJobs(data) {
  const jobs = data.jobs || [];
  if (!jobs.length) {
    jobLog.textContent = "No jobs yet.";
    return;
  }

  const latest = jobs[0];
  const header = `${latest.label} · ${latest.status}${latest.exitCode !== null ? ` (${latest.exitCode})` : ""}`;
  jobLog.textContent = [header, ...latest.output].join("\n");
}

function setButtonsDisabled(disabled) {
  for (const button of actionButtons) {
    button.disabled = disabled;
  }
}

function metric(label, value) {
  return `<div class="metric"><span>${label}</span><strong>${value}</strong></div>`;
}

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response.json();
}
