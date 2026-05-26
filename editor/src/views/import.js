import { escapeHtml, showToast } from "../api.js";
import { renderTabs } from "./site-settings.js";

const sampleJSON = `[
  {
    "name": "Cambridge Spring Classic 5K",
    "date": "2025-03-30",
    "distanceKm": 5,
    "time": "0:26:56",
    "raceWebsite": "https://...",
    "resultsWebsite": "https://...",
    "stravaActivity": "https://..."
  }
]`;

const sampleCSV = `name,date,distance_km,time,race_website,results_website,strava_activity,exclude_from_pb
Cambridge Spring Classic 5K,2025-03-30,5,0:26:56,https://...,https://...,https://...,false`;

export async function renderImport(root, { params, api }) {
    const { siteId } = params;
    root.innerHTML = `<p class="page-subtitle">Loading…</p>`;
    let site;
    try {
        site = await api.getSite(siteId);
    } catch (err) {
        root.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
        return;
    }
    const baseDomain = window.location.host.replace(/^app\./, "");

    root.innerHTML = `
        <h1>${escapeHtml(site.site.subdomain)}.${escapeHtml(baseDomain)}</h1>
        <p class="page-subtitle"><a href="/sites/${encodeURIComponent(siteId)}/races">← Back to races</a></p>
        ${renderTabs(siteId, "races")}

        <div class="card">
            <h2>Bulk import</h2>
            <p class="page-subtitle" style="margin-bottom: 1rem;">
                Paste JSON or CSV below. All-or-nothing: if any row is invalid, nothing is inserted.
            </p>

            <div id="import-banner"></div>

            <div class="form-row">
                <label>Format</label>
                <div style="display: flex; gap: 1.5rem;">
                    <label style="display: flex; align-items: center; gap: 0.4rem; text-transform: none; letter-spacing: 0; font-size: 0.9rem; color: var(--text-secondary); font-weight: 400;">
                        <input type="radio" name="format" value="json" checked style="width:auto;"> JSON
                    </label>
                    <label style="display: flex; align-items: center; gap: 0.4rem; text-transform: none; letter-spacing: 0; font-size: 0.9rem; color: var(--text-secondary); font-weight: 400;">
                        <input type="radio" name="format" value="csv" style="width:auto;"> CSV
                    </label>
                </div>
            </div>

            <div class="form-row">
                <label for="data">Data</label>
                <textarea id="data" placeholder="Paste here…"></textarea>
                <span class="hint">Need an example? <a href="#" id="sample-link">Insert sample</a></span>
            </div>

            <div style="display: flex; gap: 0.5rem;">
                <button class="btn btn-primary" id="import-btn">Import</button>
                <a class="btn" href="/sites/${encodeURIComponent(siteId)}/races">Cancel</a>
            </div>

            <div id="errors-container"></div>
        </div>
    `;

    const banner = root.querySelector("#import-banner");
    const dataEl = root.querySelector("#data");
    const errorsContainer = root.querySelector("#errors-container");
    const importBtn = root.querySelector("#import-btn");

    root.querySelector("#sample-link").addEventListener("click", (e) => {
        e.preventDefault();
        const format = root.querySelector('input[name="format"]:checked').value;
        dataEl.value = format === "json" ? sampleJSON : sampleCSV;
    });

    importBtn.addEventListener("click", async () => {
        banner.innerHTML = "";
        errorsContainer.innerHTML = "";
        const format = root.querySelector('input[name="format"]:checked').value;
        const data = dataEl.value;
        if (!data.trim()) {
            banner.innerHTML = `<div class="banner banner-error">Paste some data first.</div>`;
            return;
        }
        importBtn.disabled = true;
        importBtn.textContent = "Importing…";
        try {
            const result = await api.importRaces(siteId, format, data);
            banner.innerHTML = `<div class="banner banner-success">Imported ${result.inserted} race${result.inserted === 1 ? "" : "s"}.</div>`;
            dataEl.value = "";
            showToast(`Imported ${result.inserted}`);
        } catch (err) {
            banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
            const rows = err.extra?.errors;
            if (Array.isArray(rows) && rows.length > 0) {
                errorsContainer.innerHTML = `
                    <h2 style="margin-top: 1.25rem;">Errors</h2>
                    <div class="error-list">
                        ${rows.map((e) => `<div class="err"><span class="row-num">Row ${e.row}:</span> ${escapeHtml(e.message)}</div>`).join("")}
                    </div>
                `;
            }
        } finally {
            importBtn.disabled = false;
            importBtn.textContent = "Import";
        }
    });
}
