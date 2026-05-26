import { escapeHtml, formatTime, showToast } from "../api.js";
import { renderTabs } from "./site-settings.js";

const KM_PER_MILE = 1.60934;
const presets = [
    { label: "1 Mile", km: 1.609 },
    { label: "5K", km: 5 },
    { label: "10K", km: 10 },
    { label: "Half", km: 21.1 },
    { label: "Full", km: 42.2 },
];

export async function renderRaces(root, { params, api }) {
    const { siteId } = params;
    root.innerHTML = `<p class="page-subtitle">Loading…</p>`;
    let site, races;
    try {
        [site, races] = await Promise.all([api.getSite(siteId), api.listRaces(siteId)]);
    } catch (err) {
        root.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
        return;
    }

    const baseDomain = window.location.host.replace(/^app\./, "");
    const state = { editingId: null };

    function html() {
        return `
            <h1>${escapeHtml(site.site.subdomain)}.${escapeHtml(baseDomain)}</h1>
            <p class="page-subtitle"><a href="//${escapeHtml(site.site.subdomain)}.${escapeHtml(baseDomain)}" target="_blank" rel="noopener">View public site →</a></p>
            ${renderTabs(siteId, "races")}

            <div class="card">
                <div class="card-header">
                    <h2 id="form-heading">Add race</h2>
                    <div class="card-actions">
                        <a class="btn btn-sm" href="/sites/${encodeURIComponent(siteId)}/races/import">Bulk import</a>
                    </div>
                </div>
                <div id="form-banner"></div>
                ${raceFormHtml()}
            </div>

            <div class="card">
                <h2>Races (${races.races.length})</h2>
                <div id="races-list">${racesTableHtml(races.races)}</div>
            </div>
        `;
    }

    function rerender() {
        root.innerHTML = html();
        bind();
    }

    function bind() {
        const form = root.querySelector("#race-form");
        const banner = root.querySelector("#form-banner");
        const heading = root.querySelector("#form-heading");
        const submitBtn = root.querySelector("#submit-btn");
        const cancelBtn = root.querySelector("#cancel-btn");

        const kmInput = root.querySelector("#distance_km");
        const miInput = root.querySelector("#distance_mi");
        const timeInput = root.querySelector("#time");
        const paceKmEl = root.querySelector("#pace_km");
        const paceMiEl = root.querySelector("#pace_mi");

        kmInput.addEventListener("input", () => {
            const v = parseFloat(kmInput.value);
            if (Number.isFinite(v)) miInput.value = (v / KM_PER_MILE).toFixed(2);
            recomputePace();
        });
        miInput.addEventListener("input", () => {
            const v = parseFloat(miInput.value);
            if (Number.isFinite(v)) kmInput.value = (v * KM_PER_MILE).toFixed(2);
            recomputePace();
        });
        timeInput.addEventListener("input", recomputePace);

        function recomputePace() {
            const sec = parseTime(timeInput.value);
            const km = parseFloat(kmInput.value);
            const mi = parseFloat(miInput.value);
            paceKmEl.value = sec && km ? formatTime(sec / km) : "";
            paceMiEl.value = sec && mi ? formatTime(sec / mi) : "";
        }

        root.querySelectorAll(".preset-btn").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                const km = parseFloat(btn.dataset.km);
                kmInput.value = km;
                miInput.value = (km / KM_PER_MILE).toFixed(2);
                recomputePace();
            });
        });

        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            banner.innerHTML = "";
            const time = timeInput.value.trim();
            const payload = {
                name: root.querySelector("#name").value.trim(),
                date: root.querySelector("#date").value,
                distance_km: parseFloat(kmInput.value),
                time: time === "" ? null : time,
                race_website: root.querySelector("#race_website").value.trim() || null,
                results_website: root.querySelector("#results_website").value.trim() || null,
                strava_activity: root.querySelector("#strava_activity").value.trim() || null,
                exclude_from_pb: root.querySelector("#exclude_from_pb").checked,
            };
            submitBtn.disabled = true;
            submitBtn.textContent = state.editingId ? "Saving…" : "Adding…";
            try {
                if (state.editingId) {
                    await api.updateRace(siteId, state.editingId, payload);
                    showToast("Race updated");
                } else {
                    await api.createRace(siteId, payload);
                    showToast("Race added");
                }
                races = await api.listRaces(siteId);
                state.editingId = null;
                rerender();
            } catch (err) {
                banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
                submitBtn.disabled = false;
                submitBtn.textContent = state.editingId ? "Save changes" : "Add race";
            }
        });

        if (cancelBtn) {
            cancelBtn.addEventListener("click", (e) => {
                e.preventDefault();
                state.editingId = null;
                rerender();
            });
        }

        // Edit/delete buttons
        root.querySelectorAll("[data-edit]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const id = btn.dataset.edit;
                const r = races.races.find((x) => x.id === id);
                if (!r) return;
                state.editingId = id;
                rerender();
                const f = root;
                f.querySelector("#name").value = r.name;
                f.querySelector("#date").value = r.date;
                f.querySelector("#distance_km").value = r.distance_km;
                f.querySelector("#distance_mi").value = r.distance_mi.toFixed(2);
                f.querySelector("#time").value = r.time_sec != null ? formatTime(r.time_sec) : "";
                f.querySelector("#race_website").value = r.race_website || "";
                f.querySelector("#results_website").value = r.results_website || "";
                f.querySelector("#strava_activity").value = r.strava_activity || "";
                f.querySelector("#exclude_from_pb").checked = !!r.exclude_from_pb;
                recomputePace();
                window.scrollTo({ top: 0, behavior: "smooth" });
            });
        });

        root.querySelectorAll("[data-delete]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                const id = btn.dataset.delete;
                const r = races.races.find((x) => x.id === id);
                if (!r) return;
                if (!window.confirm(`Delete "${r.name}"? This cannot be undone.`)) return;
                try {
                    await api.deleteRace(siteId, id);
                    showToast("Race deleted");
                    races = await api.listRaces(siteId);
                    rerender();
                } catch (err) {
                    banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
                }
            });
        });

        // Update form heading and submit button label if editing
        if (state.editingId) {
            heading.textContent = "Edit race";
            submitBtn.textContent = "Save changes";
        }
    }

    rerender();
}

function raceFormHtml() {
    return `
        <form id="race-form">
            <div class="form-grid">
                <div class="form-row" style="grid-column: 1 / -1;">
                    <label for="name">Event name</label>
                    <input id="name" type="text" required maxlength="200" placeholder="e.g. Boston Marathon">
                </div>
                <div class="form-row">
                    <label for="date">Date</label>
                    <input id="date" type="date" required>
                </div>
                <div class="form-row">
                    <label for="time">Time (H:MM:SS, blank = upcoming)</label>
                    <input id="time" type="text" placeholder="0:25:30">
                </div>
                <div class="form-row">
                    <label for="distance_km">Distance (km)</label>
                    <input id="distance_km" type="number" step="0.01" min="0.1" required>
                    <div class="preset-row">
                        ${presets.map((p) => `<button type="button" class="preset-btn" data-km="${p.km}">${p.label}</button>`).join("")}
                    </div>
                </div>
                <div class="form-row">
                    <label for="distance_mi">Distance (mi)</label>
                    <input id="distance_mi" type="number" step="0.01" min="0.1">
                </div>
                <div class="form-row">
                    <label for="pace_km">Pace /km (auto)</label>
                    <input id="pace_km" type="text" readonly>
                </div>
                <div class="form-row">
                    <label for="pace_mi">Pace /mi (auto)</label>
                    <input id="pace_mi" type="text" readonly>
                </div>
                <div class="form-row" style="grid-column: 1 / -1;">
                    <label for="race_website">Race website</label>
                    <input id="race_website" type="url" placeholder="https://...">
                </div>
                <div class="form-row" style="grid-column: 1 / -1;">
                    <label for="results_website">Results URL</label>
                    <input id="results_website" type="url" placeholder="https://...">
                </div>
                <div class="form-row" style="grid-column: 1 / -1;">
                    <label for="strava_activity">Strava activity URL</label>
                    <input id="strava_activity" type="url" placeholder="https://strava.com/activities/...">
                </div>
                <div class="form-row" style="grid-column: 1 / -1;">
                    <label style="display: flex; align-items: center; gap: 0.5rem; text-transform: none; letter-spacing: 0; font-size: 0.9rem; color: var(--text-secondary);">
                        <input id="exclude_from_pb" type="checkbox" style="width: auto;"> Exclude from personal bests
                    </label>
                </div>
            </div>
            <div style="display: flex; gap: 0.5rem; margin-top: 0.75rem;">
                <button class="btn btn-primary" type="submit" id="submit-btn">Add race</button>
                <button class="btn" type="button" id="cancel-btn">Cancel</button>
            </div>
        </form>
    `;
}

function racesTableHtml(rows) {
    if (rows.length === 0) return `<div class="empty">No races yet. Add one above.</div>`;
    return `
        <div class="table-wrapper">
            <table>
                <thead><tr>
                    <th>Date</th><th>Event</th><th>Distance</th><th>Time</th><th></th>
                </tr></thead>
                <tbody>
                    ${rows.map((r) => `
                        <tr>
                            <td class="mono">${escapeHtml(r.date)}</td>
                            <td>${escapeHtml(r.name)}</td>
                            <td class="mono">${r.distance_km} km</td>
                            <td class="mono">${r.time_sec != null ? formatTime(r.time_sec) : "—"}</td>
                            <td><div class="row-actions">
                                <button class="btn btn-sm" data-edit="${escapeHtml(r.id)}">Edit</button>
                                <button class="btn btn-sm btn-danger" data-delete="${escapeHtml(r.id)}">Delete</button>
                            </div></td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
}

function parseTime(s) {
    if (!s) return null;
    const parts = s.split(":").map((x) => parseFloat(x));
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 1 && Number.isFinite(parts[0])) return parts[0];
    return null;
}
