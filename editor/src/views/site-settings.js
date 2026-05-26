import { escapeHtml, showToast } from "../api.js";

export async function renderSiteSettings(root, { params, api, refresh }) {
    const { siteId } = params;
    root.innerHTML = `<p class="page-subtitle">Loading…</p>`;
    let data;
    try {
        data = await api.getSite(siteId);
    } catch (err) {
        root.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
        return;
    }
    const s = data.site;
    const baseDomain = window.location.host.replace(/^app\./, "");
    const publicUrl = `//${s.subdomain}.${baseDomain}`;

    root.innerHTML = `
        <h1>${escapeHtml(s.subdomain)}.${escapeHtml(baseDomain)}</h1>
        <p class="page-subtitle"><a href="${publicUrl}" target="_blank" rel="noopener">View public site →</a></p>

        ${renderTabs(siteId, "settings")}

        <div class="card">
            <h2>Settings</h2>
            <div id="settings-banner"></div>
            <form id="settings-form">
                <div class="form-grid">
                    <div class="form-row">
                        <label for="display_name">Display name</label>
                        <input id="display_name" type="text" maxlength="80" value="${escapeHtml(s.display_name)}" placeholder="Your Name">
                    </div>
                    <div class="form-row">
                        <label for="subtitle">Subtitle</label>
                        <input id="subtitle" type="text" maxlength="120" value="${escapeHtml(s.subtitle)}" placeholder="Race Results & Personal Bests">
                    </div>
                    <div class="form-row">
                        <label for="accent_color">Accent color</label>
                        <input id="accent_color" type="color" value="${escapeHtml(s.accent_color)}">
                        <span class="hint mono" id="color-preview">${escapeHtml(s.accent_color)}</span>
                    </div>
                    <div class="form-row">
                        <label for="default_units">Default units</label>
                        <select id="default_units">
                            <option value="mi" ${s.default_units === "mi" ? "selected" : ""}>Miles</option>
                            <option value="km" ${s.default_units === "km" ? "selected" : ""}>Kilometers</option>
                        </select>
                    </div>
                </div>
                <div style="margin-top: 0.5rem;"><button class="btn btn-primary" type="submit">Save changes</button></div>
            </form>
        </div>

        <div class="card danger-zone">
            <h2>Danger zone</h2>
            <p class="page-subtitle" style="margin-bottom: 1rem;">Deleting a site removes all races, goals, and settings. This cannot be undone.</p>
            <button class="btn btn-danger" id="delete-btn">Delete this site</button>
        </div>
    `;

    const colorInput = root.querySelector("#accent_color");
    const colorPreview = root.querySelector("#color-preview");
    colorInput.addEventListener("input", () => { colorPreview.textContent = colorInput.value; });

    const form = root.querySelector("#settings-form");
    const banner = root.querySelector("#settings-banner");
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        banner.innerHTML = "";
        const patch = {
            display_name: root.querySelector("#display_name").value,
            subtitle: root.querySelector("#subtitle").value,
            accent_color: colorInput.value,
            default_units: root.querySelector("#default_units").value,
        };
        try {
            await api.updateSite(siteId, patch);
            showToast("Saved");
            window.dispatchEvent(new CustomEvent("rr:signed-in")); // invalidate me cache (display_name shows there)
        } catch (err) {
            banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
        }
    });

    root.querySelector("#delete-btn").addEventListener("click", async () => {
        const expected = s.subdomain;
        const typed = window.prompt(`Type "${expected}" to confirm deletion. This is permanent.`);
        if (typed !== expected) return;
        try {
            await api.deleteSite(siteId);
            showToast("Site deleted");
            window.dispatchEvent(new CustomEvent("rr:signed-in"));
            window.history.pushState(null, "", "/");
            refresh();
        } catch (err) {
            banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
        }
    });
}

export function renderTabs(siteId, active) {
    const tab = (key, label, href) =>
        `<a class="tab ${active === key ? "active" : ""}" href="${href}">${label}</a>`;
    return `<div class="tabs">
        ${tab("races", "Races", `/sites/${encodeURIComponent(siteId)}/races`)}
        ${tab("goals", "Goals", `/sites/${encodeURIComponent(siteId)}/goals`)}
        ${tab("settings", "Settings", `/sites/${encodeURIComponent(siteId)}`)}
    </div>`;
}
