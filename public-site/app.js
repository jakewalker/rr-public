// Public tenant site. Fetches /api/public/site (resolved server-side by Host header)
// and renders the same dashboard the static version did, plus settings from the API.

const KM_PER_MILE = 1.60934;

let siteData = null;
let allRaces = [];
let goals = [];
let currentUnit = "mi";
let currentFilter = "all";

const fmtTime = (s) => {
    if (s === null || s === undefined) return "";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = Math.round(s % 60);
    return `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
};

function normalizeRaces(apiRaces) {
    return apiRaces.map((r) => {
        const distanceKm = r.distance_km;
        const distanceMi = Math.round((distanceKm / KM_PER_MILE) * 10) / 10;
        const timeSec = r.time_sec;
        const time = timeSec ? fmtTime(timeSec) : "";
        return {
            ...r,
            distanceKm,
            distanceMi,
            timeSec,
            time,
            paceKm: timeSec ? fmtTime(timeSec / distanceKm) : "",
            paceMi: timeSec ? fmtTime(timeSec / distanceMi) : "",
            raceWebsite: r.race_website || "",
            resultsWebsite: r.results_website || "",
            stravaActivity: r.strava_activity || "",
            excludeFromPB: r.exclude_from_pb,
        };
    });
}

function computePersonalBests(races) {
    const pbByDistance = {};
    races.forEach((r) => {
        if (!r.time || r.excludeFromPB) return;
        const current = pbByDistance[r.distanceKm];
        if (
            !current ||
            r.timeSec < current.timeSec ||
            (r.timeSec === current.timeSec && r.date < current.date)
        ) {
            pbByDistance[r.distanceKm] = r;
        }
    });
    races.forEach((r) => { r.personalBest = pbByDistance[r.distanceKm] === r; });
}

const formatDate = (dateStr) =>
    new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
        year: "numeric", month: "short", day: "numeric",
    });

const formatDateShort = (dateStr) =>
    new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
        year: "numeric", month: "short",
    });

const isMarathon = (r) => Math.abs(r.distanceKm - 42.2) < 0.1;
const isHalf = (r) => Math.abs(r.distanceKm - 21.1) < 0.1;

const getDisplayDist = (r) => {
    if (isMarathon(r)) return "Marathon";
    if (isHalf(r)) return "Half Mar";
    return currentUnit === "km" ? `${r.distanceKm}k` : `${r.distanceMi}mi`;
};

const getDistanceLabel = (r) => {
    if (isMarathon(r)) return "Marathon";
    if (isHalf(r)) return "Half Marathon";
    return currentUnit === "km" ? `${r.distanceKm}K` : `${r.distanceMi} Mile`;
};

const getPace = (r) => (currentUnit === "km" ? r.paceKm : r.paceMi);

function getSortValue(distStr) {
    if (distStr === "Marathon") return 42.2;
    if (distStr === "Half Marathon") return 21.1;
    if (distStr === "Half Mar") return 21.1;
    if (distStr === "10K") return 10;
    if (distStr === "5K") return 5;
    if (distStr === "1 Mile") return 1.6;
    if (distStr.endsWith("K")) return parseFloat(distStr);
    if (distStr.endsWith("k")) return parseFloat(distStr);
    if (distStr.endsWith("mi")) return parseFloat(distStr) * 1.609;
    return parseFloat(distStr) || 0;
}

function getDistanceCategory(r) {
    if (isMarathon(r)) return "Marathon";
    if (isHalf(r)) return "Half Marathon";
    if (Math.abs(r.distanceKm - 10) < 0.5) return "10K";
    if (Math.abs(r.distanceKm - 5) < 0.5) return "5K";
    if (Math.abs(r.distanceKm - 1.6) < 0.2) return "1 Mile";
    return currentUnit === "km" ? `${r.distanceKm}K` : `${r.distanceMi} mi`;
}

function renderPersonalBests() {
    const container = document.getElementById("pb-grid");
    const pbs = allRaces.filter((r) => r.personalBest && r.time).sort((a, b) => a.distanceKm - b.distanceKm);
    if (pbs.length === 0) {
        container.innerHTML = `<div class="empty-state" style="grid-column: 1/-1;">No personal bests recorded yet.</div>`;
        return;
    }
    container.innerHTML = pbs.map((r) => {
        const nameHtml = r.raceWebsite
            ? `<a href="${r.raceWebsite}" target="_blank" rel="noopener">${escapeHtml(r.name)}</a>`
            : escapeHtml(r.name);
        return `
            <div class="pb-card">
                <div class="pb-distance">${getDistanceLabel(r)}</div>
                <div class="pb-time">${r.time}</div>
                <div class="pb-pace">${getPace(r)} /${currentUnit}</div>
                <div class="pb-meta">
                    <div class="pb-race-name">${nameHtml}</div>
                    <div class="pb-date">${formatDateShort(r.date)}</div>
                </div>
            </div>
        `;
    }).join("");
}

function renderGoals() {
    const card = document.getElementById("goals-card");
    const container = document.getElementById("goals-list");
    if (!goals || goals.length === 0) {
        card.hidden = true;
        return;
    }
    card.hidden = false;
    const labelFor = (s) => s === "done" ? "Done!" : s === "in-progress" ? "In Progress" : "TBD";
    container.innerHTML = goals.map((g) => `
        <li class="list-item">
            <span class="list-title">${escapeHtml(g.text)}</span>
            <span class="status-badge ${g.status}">${labelFor(g.status)}</span>
        </li>
    `).join("");
}

function renderUpcoming() {
    const container = document.getElementById("upcoming-list");
    const today = new Date().setHours(0, 0, 0, 0);
    const upcoming = allRaces
        .filter((r) => new Date(r.date + "T00:00:00") >= today && !r.time)
        .sort((a, b) => new Date(a.date) - new Date(b.date));
    if (upcoming.length === 0) {
        container.innerHTML = `<li class="empty-state" style="padding: 1rem 0; text-align: left;">No upcoming races scheduled.</li>`;
        return;
    }
    container.innerHTML = upcoming.map((r) => {
        const raceDate = new Date(r.date + "T00:00:00");
        const diffDays = Math.ceil(Math.abs(raceDate - today) / (1000 * 60 * 60 * 24));
        return `
        <li class="list-item">
            <div class="list-main">
                <span class="list-title">
                    ${r.raceWebsite ? `<a href="${r.raceWebsite}" class="race-link-primary" target="_blank" rel="noopener">${escapeHtml(r.name)}</a>` : escapeHtml(r.name)}
                </span>
                <span class="list-sub">${formatDate(r.date)} &bull; ${getDisplayDist(r)}</span>
            </div>
            <span class="status-badge countdown">${diffDays} Days</span>
        </li>`;
    }).join("");
}

function renderTable() {
    const tbody = document.getElementById("race-table-body");
    const completed = allRaces.filter((r) => r.time).sort((a, b) => new Date(b.date) - new Date(a.date));
    const filtered = currentFilter === "all" ? completed : completed.filter((r) => getDisplayDist(r) === currentFilter);
    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No races found for this filter.</td></tr>`;
        return;
    }
    tbody.innerHTML = filtered.map((r) => {
        const nameHtml = r.raceWebsite
            ? `<a href="${r.raceWebsite}" class="race-link-primary" target="_blank" rel="noopener">${escapeHtml(r.name)}</a>`
            : escapeHtml(r.name);
        let linksHtml = "";
        if (r.stravaActivity) linksHtml += `<a href="${r.stravaActivity}" class="icon-link" target="_blank" rel="noopener">Strava</a>`;
        if (r.resultsWebsite) linksHtml += `<a href="${r.resultsWebsite}" class="icon-link" target="_blank" rel="noopener">Results</a>`;
        const pbClass = r.personalBest ? " is-pb" : "";
        return `<tr class="${pbClass.trim()}">
            <td class="col-date mono" data-label="Date">${formatDate(r.date)}</td>
            <td class="col-name">${nameHtml}</td>
            <td class="col-dist mono" data-label="Distance">${getDisplayDist(r)}</td>
            <td class="col-time mono" data-label="Time">${r.time || "-"}</td>
            <td class="col-pace mono" data-label="Pace">${getPace(r) || "-"} /${currentUnit}</td>
            <td class="col-link">${linksHtml}</td>
        </tr>`;
    }).join("");
}

function createFilters() {
    const container = document.getElementById("filter-container");
    const completed = allRaces.filter((r) => r.time);
    const dists = [...new Set(completed.map((r) => getDisplayDist(r)))];
    dists.sort((a, b) => getSortValue(a) - getSortValue(b));
    let html = `<button class="filter-chip ${currentFilter === "all" ? "active" : ""}" data-filter="all">All</button>`;
    dists.forEach((d) => {
        html += `<button class="filter-chip ${currentFilter === d ? "active" : ""}" data-filter="${escapeAttr(d)}">${d}</button>`;
    });
    container.innerHTML = html;
    container.querySelectorAll(".filter-chip").forEach((btn) => {
        btn.addEventListener("click", () => {
            currentFilter = btn.dataset.filter;
            createFilters();
            renderTable();
        });
    });
}

function renderStatistics() {
    const byYearContainer = document.getElementById("stats-by-year");
    const completed = allRaces.filter((r) => r.time);
    if (completed.length === 0) {
        byYearContainer.innerHTML = '<div class="empty-state">No completed races yet.</div>';
        return;
    }
    const allCategories = completed.map((r) => getDistanceCategory(r));
    const uniqueCategories = [...new Set(allCategories)];
    uniqueCategories.sort((a, b) => getSortValue(a) - getSortValue(b));
    const years = [...new Set(completed.map((r) => new Date(r.date).getFullYear()))].sort((a, b) => b - a);
    const totalsByDistance = {};
    uniqueCategories.forEach((cat) => (totalsByDistance[cat] = 0));
    completed.forEach((r) => { totalsByDistance[getDistanceCategory(r)]++; });
    const countsByYearAndDistance = {};
    years.forEach((year) => {
        countsByYearAndDistance[year] = {};
        uniqueCategories.forEach((cat) => (countsByYearAndDistance[year][cat] = 0));
    });
    completed.forEach((r) => {
        const year = new Date(r.date).getFullYear();
        countsByYearAndDistance[year][getDistanceCategory(r)]++;
    });
    let tableHtml = '<table class="stats-table"><thead><tr><th>Distance</th>';
    years.forEach((year) => { tableHtml += `<th>${year}</th>`; });
    tableHtml += "<th>Total</th></tr></thead><tbody>";
    uniqueCategories.forEach((cat) => {
        tableHtml += `<tr><td>${cat}</td>`;
        years.forEach((year) => {
            const count = countsByYearAndDistance[year][cat];
            tableHtml += `<td class="mono"><span class="stat-number${count > 0 ? " highlight" : ""}">${count || "-"}</span></td>`;
        });
        tableHtml += `<td class="mono"><span class="stat-number highlight">${totalsByDistance[cat]}</span></td></tr>`;
    });
    tableHtml += '<tr class="total-row"><td>Total</td>';
    years.forEach((year) => {
        const yearTotal = Object.values(countsByYearAndDistance[year]).reduce((a, b) => a + b, 0);
        tableHtml += `<td class="mono"><span class="stat-number highlight">${yearTotal}</span></td>`;
    });
    tableHtml += `<td class="mono"><span class="stat-number highlight">${completed.length}</span></td></tr></tbody></table>`;
    byYearContainer.innerHTML = tableHtml;
}

function applyTheme(site) {
    if (site.accent_color) {
        // Drive the existing CSS variables. The original CSS had several
        // accent-related variables; the most visible is --accent.
        const root = document.documentElement;
        root.style.setProperty("--accent", site.accent_color);
        root.style.setProperty("--accent-hover", site.accent_color);
    }
    document.getElementById("site-display-name").textContent = site.display_name || site.subdomain;
    document.getElementById("site-subtitle").textContent = site.subtitle || "Race Results & Personal Bests";
    document.title = `${site.display_name || site.subdomain} | Race Results`;
}

function renderAll() {
    renderPersonalBests();
    renderStatistics();
    renderGoals();
    renderUpcoming();
    createFilters();
    renderTable();
}

function bindUnitToggle() {
    document.querySelectorAll(".toggle-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.unit === currentUnit);
        btn.addEventListener("click", () => {
            document.querySelectorAll(".toggle-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            currentUnit = btn.dataset.unit;
            renderAll();
        });
    });
}

function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
}
function escapeAttr(s) {
    return escapeHtml(s);
}

async function load() {
    const loading = document.getElementById("loading-state");
    const app = document.getElementById("app-container");
    const errorEl = document.getElementById("error-state");
    try {
        const res = await fetch("/api/public/site", { headers: { accept: "application/json" } });
        if (res.status === 404) {
            window.location.replace("/404.html");
            return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        siteData = data.site;
        currentUnit = siteData.default_units || "mi";
        allRaces = normalizeRaces(data.races || []);
        computePersonalBests(allRaces);
        goals = data.goals || [];
        applyTheme(siteData);
        bindUnitToggle();
        renderAll();
        loading.hidden = true;
        app.hidden = false;
    } catch (err) {
        console.error(err);
        loading.hidden = true;
        errorEl.hidden = false;
    }
}

load();
