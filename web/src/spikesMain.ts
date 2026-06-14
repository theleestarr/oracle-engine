import type { OracleHeartbeat, OraclePoint, OracleState, OracleWindow } from "./oracleTypes";
import { fetchOracleHeartbeat, fetchOracleState } from "./api";
import {
  DEFAULT_SPIKE_FILTERS,
  DEFAULT_SPIKE_COLUMN_ORDER,
  DEFAULT_SPIKE_SORT,
  filterSpikes,
  deltaPctOf,
  severityOf,
  uniqueContainers,
  uniqueLayers,
  containerFromMetric,
  normalizeColumnOrder,
  reorderColumn,
  spikeColumnLabel,
  toggleSort,
  type SpikeFilters,
  type SpikeSort,
  type SpikeSortKey,
} from "./spikeList";
import {
  formatSpikeLabelText,
  shouldShowSpikeLabel,
} from "./ringMath";
import { formatMetricDisplay } from "./units";
import { bindThemeToggle, initTheme } from "./theme";
import {
  DEFAULT_HEARTBEAT_SORT,
  filterHeartbeatEntries,
  formatHeartbeatAge,
  formatHeartbeatTimestamp,
  formatHeartbeatValue,
  heartbeatSummary as summarizeHeartbeat,
  sortHeartbeatEntries,
  statusLabel,
  toggleHeartbeatSort,
  type HeartbeatSort,
  type HeartbeatSortKey,
} from "./heartbeat";

const WINDOWS: OracleWindow[] = ["realtime", "1h", "24h", "7d", "30d"];
const COLUMN_ORDER_STORAGE_KEY = "oracle-spikes-column-order";
type PageTab = "spikes" | "heartbeat";

const NUMERIC_COLUMNS = new Set<SpikeSortKey>([
  "value",
  "baseline",
  "delta_pct",
  "severity",
]);

const hostFilter = document.getElementById("filter-host") as HTMLSelectElement;
const layerFilter = document.getElementById("filter-layer") as HTMLSelectElement;
const containerFilter = document.getElementById(
  "filter-container"
) as HTMLSelectElement;
const labeledOnly = document.getElementById(
  "filter-labeled"
) as HTMLInputElement;
const alertingOnly = document.getElementById(
  "filter-alerting"
) as HTMLInputElement;
const windowControls = document.getElementById("controls") as HTMLDivElement;
const theadRow = document.querySelector(
  ".spike-table thead tr"
) as HTMLTableRowElement;
const tbody = document.getElementById("spike-rows") as HTMLTableSectionElement;
const summary = document.getElementById("summary") as HTMLParagraphElement;
const headline = document.getElementById("headline") as HTMLParagraphElement;
const status = document.getElementById("status") as HTMLParagraphElement;
const tabSpikes = document.getElementById("tab-spikes") as HTMLButtonElement;
const tabHeartbeat = document.getElementById("tab-heartbeat") as HTMLButtonElement;
const panelSpikes = document.getElementById("panel-spikes") as HTMLElement;
const panelHeartbeat = document.getElementById("panel-heartbeat") as HTMLElement;
const heartbeatHostFilter = document.getElementById(
  "heartbeat-host"
) as HTMLSelectElement;
const heartbeatStaleOnly = document.getElementById(
  "heartbeat-stale-only"
) as HTMLInputElement;
const heartbeatSummaryEl = document.getElementById(
  "heartbeat-summary"
) as HTMLParagraphElement;
const heartbeatTbody = document.getElementById(
  "heartbeat-rows"
) as HTMLTableSectionElement;
const heartbeatThead = document.querySelector(
  ".heartbeat-table thead tr"
) as HTMLTableRowElement;

let currentWindow: OracleWindow = "realtime";
let currentTab: PageTab = "spikes";
let state: OracleState | null = null;
let heartbeat: OracleHeartbeat | null = null;
let filters: SpikeFilters = { ...DEFAULT_SPIKE_FILTERS };
let sortState: SpikeSort = { ...DEFAULT_SPIKE_SORT };
let columnOrder: SpikeSortKey[] = loadColumnOrder();
let dragColumnKey: SpikeSortKey | null = null;
let heartbeatSort: HeartbeatSort = { ...DEFAULT_HEARTBEAT_SORT };

function loadColumnOrder(): SpikeSortKey[] {
  try {
    const raw = localStorage.getItem(COLUMN_ORDER_STORAGE_KEY);
    if (!raw) return [...DEFAULT_SPIKE_COLUMN_ORDER];
    return normalizeColumnOrder(JSON.parse(raw) as SpikeSortKey[]);
  } catch {
    return [...DEFAULT_SPIKE_COLUMN_ORDER];
  }
}

function saveColumnOrder(order: SpikeSortKey[]): void {
  localStorage.setItem(COLUMN_ORDER_STORAGE_KEY, JSON.stringify(order));
}

function readFilters(): SpikeFilters {
  return {
    host: hostFilter.value,
    layer: layerFilter.value,
    container: containerFilter.value,
    sort: sortState,
    labeledOnly: labeledOnly.checked,
    alertingOnly: alertingOnly.checked,
  };
}

function setSelectOptions(
  select: HTMLSelectElement,
  allLabel: string,
  values: Array<{ value: string; label: string }>
): void {
  const prev = select.value;
  select.innerHTML = "";
  const all = document.createElement("option");
  all.value = "all";
  all.textContent = allLabel;
  select.appendChild(all);
  for (const item of values) {
    const opt = document.createElement("option");
    opt.value = item.value;
    opt.textContent = item.label;
    select.appendChild(opt);
  }
  if ([...select.options].some((o) => o.value === prev)) {
    select.value = prev;
  }
}

function rebuildFilterOptions(source: OracleState): void {
  const hosts = (source.sectors ?? [])
    .filter((s) => s.enabled)
    .map((s) => ({ value: s.host_id, label: s.label }));

  setSelectOptions(hostFilter, "All hosts", hosts);
  setSelectOptions(heartbeatHostFilter, "All hosts", hosts);

  setSelectOptions(
    layerFilter,
    "All layers",
    uniqueLayers(source.points).map((l) => ({ value: l, label: l }))
  );

  setSelectOptions(
    containerFilter,
    "All containers",
    uniqueContainers(source.points).map((c) => ({ value: c, label: c }))
  );
}

function rebuildHeartbeatHostOptions(source: OracleHeartbeat): void {
  const hosts = new Map<string, string>();
  for (const entry of source.entries) {
    if (!entry.host_id) continue;
    hosts.set(entry.host_id, entry.host_label ?? entry.host_id);
  }
  setSelectOptions(
    heartbeatHostFilter,
    "All hosts",
    [...hosts.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }))
  );
}

function directionBadge(direction: string): string {
  if (direction === "outward") return "OUT";
  if (direction === "inward") return "IN";
  return "FLAT";
}

function clearHeaderDragState(): void {
  dragColumnKey = null;
  for (const th of theadRow.querySelectorAll("th")) {
    th.classList.remove("dragging", "drag-over");
  }
}

function buildSortableHeader(): void {
  theadRow.innerHTML = "";
  for (const key of columnOrder) {
    const th = document.createElement("th");
    th.className = "sortable";
    th.dataset.sort = key;
    th.setAttribute("aria-sort", "none");

    const drag = document.createElement("span");
    drag.className = "col-drag";
    drag.draggable = true;
    drag.setAttribute("role", "button");
    drag.setAttribute("aria-label", `Reorder ${spikeColumnLabel(key)} column`);
    drag.title = "Drag to reorder";
    drag.textContent = "⋮⋮";

    const label = document.createElement("span");
    label.className = "col-label";
    label.textContent = spikeColumnLabel(key);

    th.append(drag, label);

    th.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest(".col-drag")) return;
      sortState = toggleSort(sortState, key);
      updateHeaderSortIndicators();
      render();
    });

    drag.addEventListener("mousedown", (event) => event.stopPropagation());
    drag.addEventListener("click", (event) => event.stopPropagation());
    drag.addEventListener("dragstart", (event) => {
      dragColumnKey = key;
      th.classList.add("dragging");
      event.dataTransfer?.setData("text/plain", key);
      event.dataTransfer!.effectAllowed = "move";
    });
    drag.addEventListener("dragend", clearHeaderDragState);

    th.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (!dragColumnKey || dragColumnKey === key) return;
      event.dataTransfer!.dropEffect = "move";
      th.classList.add("drag-over");
    });
    th.addEventListener("dragleave", () => th.classList.remove("drag-over"));
    th.addEventListener("drop", (event) => {
      event.preventDefault();
      th.classList.remove("drag-over");
      if (!dragColumnKey || dragColumnKey === key) return;
      columnOrder = reorderColumn(columnOrder, dragColumnKey, key);
      saveColumnOrder(columnOrder);
      clearHeaderDragState();
      buildSortableHeader();
      render();
    });

    theadRow.appendChild(th);
  }
  updateHeaderSortIndicators();
}

function updateHeaderSortIndicators(): void {
  for (const th of theadRow.querySelectorAll("th.sortable")) {
    const key = th.getAttribute("data-sort") as SpikeSortKey;
    th.classList.remove("sort-asc", "sort-desc");
    if (key === sortState.key) {
      th.classList.add(sortState.direction === "asc" ? "sort-asc" : "sort-desc");
      th.setAttribute(
        "aria-sort",
        sortState.direction === "asc" ? "ascending" : "descending"
      );
    } else {
      th.setAttribute("aria-sort", "none");
    }
  }
}

function cellContent(
  key: SpikeSortKey,
  point: OraclePoint,
  labeled: boolean
): string {
  switch (key) {
    case "slot":
      return String(point.slot);
    case "angle":
      return `${point.angle_deg.toFixed(2)}°`;
    case "host":
      return point.host_label ?? point.host_id ?? "—";
    case "layer":
      return point.layer ?? "—";
    case "container":
      return containerFromMetric(point.metric_id) ?? "—";
    case "label":
      return point.label;
    case "value":
      return formatMetricDisplay(point.value, point.unit, point.metric_id);
    case "baseline":
      return formatMetricDisplay(point.baseline, point.unit, point.metric_id);
    case "delta_pct": {
      const delta = deltaPctOf(point);
      return delta == null ? "—" : `${delta.toFixed(1)}%`;
    }
    case "severity":
      return severityOf(point).toFixed(2);
    case "direction":
      return `<span class="dir dir-${point.direction}">${directionBadge(point.direction)}</span>${labeled ? ' <span class="tag">label</span>' : ""}`;
    default:
      return "—";
  }
}

function renderTable(rows: OraclePoint[]): void {
  tbody.innerHTML = "";
  const threshold = state?.alert_threshold ?? 0.15;

  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = columnOrder.length;
    td.className = "empty-row";
    td.textContent = "No spikes match the current filters.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const point of rows) {
    const tr = document.createElement("tr");
    const labeled = shouldShowSpikeLabel(point, threshold);
    if (labeled) tr.classList.add("labeled");

    for (const key of columnOrder) {
      const td = document.createElement("td");
      if (NUMERIC_COLUMNS.has(key)) td.className = "num";
      td.innerHTML = cellContent(key, point, labeled);
      tr.appendChild(td);
    }

    tr.title = formatSpikeLabelText(point, state ?? undefined);
    tbody.appendChild(tr);
  }
}

function render(): void {
  if (currentTab === "heartbeat") {
    renderHeartbeat();
    return;
  }
  if (!state) return;
  filters = readFilters();
  const rows = filterSpikes(state, filters);
  renderTable(rows);
  headline.textContent = state.headline;
  summary.textContent = `${rows.length} spike${rows.length === 1 ? "" : "s"} · sorted by ${sortState.key} ${sortState.direction} · window ${state.window}`;
  status.textContent = state.updated_at
    ? `Updated ${state.updated_at}`
    : "Live";
}

function updateHeartbeatSortIndicators(): void {
  for (const th of heartbeatThead.querySelectorAll("th.sortable")) {
    const key = th.getAttribute("data-sort") as HeartbeatSortKey;
    th.classList.remove("sort-asc", "sort-desc");
    if (key === heartbeatSort.key) {
      th.classList.add(
        heartbeatSort.direction === "asc" ? "sort-asc" : "sort-desc"
      );
      th.setAttribute(
        "aria-sort",
        heartbeatSort.direction === "asc" ? "ascending" : "descending"
      );
    } else {
      th.setAttribute("aria-sort", "none");
    }
  }
}

function renderHeartbeat(): void {
  heartbeatTbody.innerHTML = "";
  if (!heartbeat) {
    heartbeatSummaryEl.textContent = "";
    headline.textContent = "BACKEND OFFLINE";
    status.textContent = "Cannot reach Oracle engine — retrying…";
    return;
  }

  headline.textContent = "METRIC HEARTBEAT";
  let rows = filterHeartbeatEntries(heartbeat, heartbeatHostFilter.value);
  if (heartbeatStaleOnly.checked) {
    rows = rows.filter(
      (entry) => entry.status === "stale" || entry.status === "missing"
    );
  }
  rows = sortHeartbeatEntries(rows, heartbeatSort);

  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 7;
    td.className = "empty-row";
    td.textContent = "No heartbeat rows match the current filters.";
    tr.appendChild(td);
    heartbeatTbody.appendChild(tr);
  } else {
    for (const entry of rows) {
      const tr = document.createElement("tr");
      tr.classList.add(`hb-${entry.status}`);
      tr.innerHTML = `
        <td><span class="hb-status hb-${entry.status}">${statusLabel(entry.status)}</span></td>
        <td class="mono">${formatHeartbeatTimestamp(entry.last_ts)}</td>
        <td class="num">${entry.slot}</td>
        <td class="monitor-line">${entry.monitor_line}</td>
        <td class="num">${formatHeartbeatValue(entry)}</td>
        <td class="num">${formatHeartbeatAge(entry.age_seconds)}</td>
        <td class="mono">${entry.source ?? "—"}</td>
      `;
      tr.title = entry.metric_id;
      heartbeatTbody.appendChild(tr);
    }
  }

  const allRows = filterHeartbeatEntries(heartbeat, heartbeatHostFilter.value);
  heartbeatSummaryEl.textContent = `${summarizeHeartbeat(allRows)} · sorted by ${heartbeatSort.key} ${heartbeatSort.direction} · stale after ${heartbeat.stale_after_seconds}s`;
  status.textContent = `Updated ${heartbeat.updated_at}`;
}

async function loadHeartbeat(): Promise<void> {
  try {
    heartbeat = await fetchOracleHeartbeat();
    if (state) {
      rebuildFilterOptions(state);
    } else {
      rebuildHeartbeatHostOptions(heartbeat);
    }
    renderHeartbeat();
  } catch {
    heartbeat = null;
    renderHeartbeat();
  }
}

async function refreshActiveTab(): Promise<void> {
  if (currentTab === "heartbeat") {
    await loadHeartbeat();
    return;
  }
  await loadWindow(currentWindow);
}

function setActiveTab(tab: PageTab): void {
  currentTab = tab;
  tabSpikes.classList.toggle("active", tab === "spikes");
  tabHeartbeat.classList.toggle("active", tab === "heartbeat");
  tabSpikes.setAttribute("aria-selected", tab === "spikes" ? "true" : "false");
  tabHeartbeat.setAttribute(
    "aria-selected",
    tab === "heartbeat" ? "true" : "false"
  );
  panelSpikes.classList.toggle("hidden", tab !== "spikes");
  panelHeartbeat.classList.toggle("hidden", tab !== "heartbeat");
  void refreshActiveTab();
}

async function loadWindow(window: OracleWindow): Promise<void> {
  currentWindow = window;
  document.querySelectorAll(".controls button").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-window") === window);
  });

  try {
    state = await fetchOracleState(window);
    rebuildFilterOptions(state);
    if (currentTab === "spikes") {
      render();
    }
  } catch {
    state = null;
    if (currentTab === "spikes") {
      tbody.innerHTML = "";
      summary.textContent = "";
      headline.textContent = "BACKEND OFFLINE";
      status.textContent = "Cannot reach Oracle engine — retrying…";
    }
  }
}

function bindFilters(): void {
  for (const el of [hostFilter, layerFilter, containerFilter, labeledOnly, alertingOnly]) {
    el.addEventListener("change", render);
  }
  heartbeatHostFilter.addEventListener("change", renderHeartbeat);
  heartbeatStaleOnly.addEventListener("change", renderHeartbeat);
}

function bindHeartbeatSort(): void {
  for (const th of heartbeatThead.querySelectorAll("th.sortable")) {
    th.addEventListener("click", () => {
      const key = th.getAttribute("data-sort") as HeartbeatSortKey;
      heartbeatSort = toggleHeartbeatSort(heartbeatSort, key);
      updateHeartbeatSortIndicators();
      renderHeartbeat();
    });
  }
  updateHeartbeatSortIndicators();
}

function bindTabs(): void {
  tabSpikes.addEventListener("click", () => setActiveTab("spikes"));
  tabHeartbeat.addEventListener("click", () => setActiveTab("heartbeat"));
}

function buildWindowControls(): void {
  for (const window of WINDOWS) {
    const btn = document.createElement("button");
    btn.textContent = window;
    btn.dataset.window = window;
    btn.addEventListener("click", () => void loadWindow(window));
    windowControls.appendChild(btn);
  }
}

buildSortableHeader();
buildWindowControls();
bindFilters();
bindHeartbeatSort();
bindTabs();
initTheme();
bindThemeToggle(document.getElementById("theme-toggle") as HTMLButtonElement);
void loadWindow(currentWindow);
setInterval(() => void refreshActiveTab(), 3000);
