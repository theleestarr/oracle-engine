import type { OraclePoint, OracleState, OracleWindow } from "./oracleTypes";
import { drawOracleRing } from "./ringCanvas";
import { listDivergenceClusters } from "./ringDivergence";
import { listOracleStackRows } from "./ringStack";
import { focusPointForAngle, hitTestDivergence } from "./ringHitTest";
import {
  canvasPointFromScreen,
  defaultRingView,
  resetRingView,
  zoomToRingPoint,
  zoomTowardPoint,
  type RingView,
} from "./ringView";
import { bindThemeToggle, initTheme } from "./theme";

const WINDOWS: OracleWindow[] = ["realtime", "1h", "24h", "7d", "30d"];

const EMPTY_STATE: OracleState = {
  slot_count: 1024,
  render_vectors: 4096,
  sector_size: 170,
  window: "realtime",
  headline: "CONNECTING…",
  stability: null,
  confidence: 0,
  alert_threshold: 0.15,
  points: [],
  sectors: [],
};

const canvas = document.getElementById("ring") as HTMLCanvasElement;
const controls = document.getElementById("controls") as HTMLDivElement;
const hostFilter = document.getElementById("host-filter") as HTMLSelectElement;
const zoomResetBtn = document.getElementById("zoom-reset") as HTMLButtonElement;
const divergenceList = document.getElementById(
  "divergence-list"
) as HTMLUListElement;
const stackList = document.getElementById("stack-list") as HTMLUListElement;
const status = document.getElementById("status") as HTMLParagraphElement;

let currentWindow: OracleWindow = "realtime";
let currentHost = "all";
let rawState: OracleState = EMPTY_STATE;
let state: OracleState = EMPTY_STATE;
let ringView: RingView = defaultRingView(canvas.width, canvas.height);
let renderTime = 0;
let focusedPoint: OraclePoint | null = null;
let backendOnline = false;

function filterState(source: OracleState, hostId: string): OracleState {
  if (hostId === "all") return source;
  const sector = source.sectors?.find((s) => s.host_id === hostId);
  if (!sector) {
    return { ...source, points: source.points.filter((p) => p.host_id === hostId) };
  }
  return {
    ...source,
    points: source.points.filter(
      (p) =>
        p.host_id === hostId ||
        (p.slot >= sector.slot_start && p.slot <= sector.slot_end)
    ),
  };
}

async function fetchState(window: OracleWindow): Promise<OracleState> {
  const resp = await fetch(`/oracle/state?window=${window}`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

function renderLoop(time: number): void {
  renderTime = time;
  drawOracleRing(canvas, state, time, ringView);
  requestAnimationFrame(renderLoop);
}

function setStatus(text: string): void {
  status.textContent = text;
}

function applyHostFilter(): void {
  state = filterState(rawState, currentHost);
  rebuildDivergenceList();
  rebuildStackList();
}

function rebuildStackList(): void {
  stackList.innerHTML = "";
  const rows = listOracleStackRows(rawState);

  if (!rows.length) {
    const empty = document.createElement("li");
    empty.className = "stack-empty";
    empty.textContent = backendOnline
      ? "Stack metrics not loaded — check hub sync"
      : "Waiting for live backend…";
    stackList.appendChild(empty);
    return;
  }

  for (const row of rows) {
    const item = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.slot = String(row.point.slot);
    btn.innerHTML = `
      <span class="stack-status stack-${row.status}" aria-hidden="true"></span>
      <span class="stack-name">${row.point.label}</span>
      <span class="stack-detail">${row.detail}</span>
      <span class="stack-slot">slot ${row.point.slot}</span>
    `;
    btn.title = `${row.point.metric_id ?? row.point.label} · ${row.detail}`;
    btn.addEventListener("click", () => zoomToPoint(row.point));
    item.appendChild(btn);
    stackList.appendChild(item);
  }
}

function zoomToPoint(point: OraclePoint, targetScale = 3.2): void {
  const focus = focusPointForAngle(point.angle_deg, state, canvas, renderTime);
  ringView = zoomToRingPoint(focus.x, focus.y, targetScale);
  focusedPoint = point;
  setStatus(`Zoom ${ringView.scale.toFixed(1)}× · ${point.label}`);
  highlightDivergenceSelection(point.slot);
}

function resetZoom(): void {
  ringView = resetRingView(canvas.width, canvas.height);
  focusedPoint = null;
  highlightDivergenceSelection(null);
  if (backendOnline) {
    setStatus(
      `Live · ${state.points.length} active points · ${rawState.slot_count} slots`
    );
  }
}

function highlightDivergenceSelection(slot: number | null): void {
  divergenceList.querySelectorAll("button").forEach((btn) => {
    const itemSlot = Number(btn.getAttribute("data-slot"));
    btn.classList.toggle("active", slot != null && itemSlot === slot);
  });
}

function rebuildDivergenceList(): void {
  const clusters = listDivergenceClusters(state);
  divergenceList.innerHTML = "";

  if (!clusters.length) {
    const empty = document.createElement("li");
    empty.className = "divergence-empty";
    empty.textContent = backendOnline
      ? "No divergence above threshold"
      : "Waiting for live backend…";
    divergenceList.appendChild(empty);
    return;
  }

  for (const cluster of clusters) {
    const item = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.slot = String(cluster.point.slot);
    btn.textContent = cluster.label;
    btn.title = `Zoom to slot ${cluster.point.slot} · severity ${(cluster.severity * 100).toFixed(0)}%`;
    btn.addEventListener("click", () => zoomToPoint(cluster.point));
    item.appendChild(btn);
    divergenceList.appendChild(item);
  }

  if (focusedPoint) {
    const stillVisible = clusters.some((c) => c.point.slot === focusedPoint!.slot);
    if (!stillVisible) {
      focusedPoint = null;
    } else {
      highlightDivergenceSelection(focusedPoint.slot);
    }
  }
}

function buildHostFilterOptions(source: OracleState): void {
  const previous = currentHost;
  hostFilter.innerHTML = "";

  const allOpt = document.createElement("option");
  allOpt.value = "all";
  allOpt.textContent = "All hosts";
  hostFilter.appendChild(allOpt);

  for (const sector of source.sectors ?? []) {
    if (!sector.enabled) continue;
    const opt = document.createElement("option");
    opt.value = sector.host_id;
    opt.textContent = sector.label;
    hostFilter.appendChild(opt);
  }

  if ([...hostFilter.options].some((o) => o.value === previous)) {
    hostFilter.value = previous;
  } else {
    hostFilter.value = "all";
    currentHost = "all";
  }
}

async function loadWindow(window: OracleWindow): Promise<void> {
  currentWindow = window;
  document.querySelectorAll(".controls button").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-window") === window);
  });

  try {
    rawState = await fetchState(window);
    backendOnline = true;
    buildHostFilterOptions(rawState);
    applyHostFilter();
    setStatus(
      `Live · ${state.points.length} active points · ${rawState.slot_count} slots · updated ${rawState.updated_at ?? "now"}`
    );
  } catch {
    backendOnline = false;
    rawState = { ...EMPTY_STATE, window };
    state = rawState;
    buildHostFilterOptions(rawState);
    rebuildDivergenceList();
    rebuildStackList();
    setStatus("Backend offline — no mock data, retrying…");
  }
}

function setupZoomInteractions(): void {
  zoomResetBtn.addEventListener("click", resetZoom);

  canvas.addEventListener("dblclick", resetZoom);

  canvas.addEventListener("click", (event) => {
    const hit = hitTestDivergence(
      canvas,
      event.clientX,
      event.clientY,
      state,
      ringView,
      renderTime
    );
    if (hit) {
      zoomToPoint(hit);
    }
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const { x, y } = canvasPointFromScreen(
        canvas,
        event.clientX,
        event.clientY,
        ringView
      );
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
      ringView = zoomTowardPoint(ringView, x, y, factor);
      if (ringView.scale <= 1.01) {
        resetZoom();
      }
    },
    { passive: false }
  );

  canvas.addEventListener("mousemove", (event) => {
    const hit = hitTestDivergence(
      canvas,
      event.clientX,
      event.clientY,
      state,
      ringView,
      renderTime
    );
    canvas.style.cursor = hit ? "zoom-in" : ringView.scale > 1 ? "grab" : "default";
  });
}

function buildControls(): void {
  for (const window of WINDOWS) {
    const btn = document.createElement("button");
    btn.textContent = window;
    btn.dataset.window = window;
    btn.addEventListener("click", () => void loadWindow(window));
    controls.appendChild(btn);
  }

  hostFilter.addEventListener("change", () => {
    currentHost = hostFilter.value;
    applyHostFilter();
    setStatus(
      `Live · ${state.points.length} active points · filter ${hostFilter.selectedOptions[0]?.textContent ?? currentHost}`
    );
  });
}

buildControls();
setupZoomInteractions();
initTheme();
bindThemeToggle(document.getElementById("theme-toggle") as HTMLButtonElement);
void loadWindow(currentWindow);
setInterval(() => void loadWindow(currentWindow), 3000);
requestAnimationFrame(renderLoop);
