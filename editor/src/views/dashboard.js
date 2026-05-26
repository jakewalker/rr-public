import { escapeHtml, showToast } from "../api.js";

export async function renderDashboard(root, { api, me, refresh }) {
    const sites = me.sites || [];
    root.innerHTML = `
        <h1>Your sites</h1>
        <p class="page-subtitle">Manage races, goals, and settings for each site you own.</p>
        <div id="sites-list">
            ${sites.length === 0
                ? `<div class="empty">You don't have any sites yet.</div>`
                : sites.map((s) => siteCard(s)).join("")}
        </div>

        <div class="card" style="margin-top: 1.5rem;">
            <h2>Claim another subdomain</h2>
            <p class="page-subtitle" style="margin-bottom: 1rem;">You can run more than one site under your account.</p>
            <form id="claim-form" style="display: flex; gap: 0.6rem; align-items: end;">
                <div class="form-row" style="flex: 1; margin: 0;">
                    <label for="subdomain">Subdomain</label>
                    <input id="subdomain" type="text" pattern="[a-z0-9-]+" required placeholder="yourname" autocomplete="off">
                </div>
                <button class="btn btn-primary" type="submit" id="claim-btn">Claim</button>
            </form>
            <div id="claim-banner" style="margin-top: 0.75rem;"></div>
        </div>
    `;

    const form = root.querySelector("#claim-form");
    const banner = root.querySelector("#claim-banner");
    const btn = root.querySelector("#claim-btn");
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        banner.innerHTML = "";
        const subdomain = root.querySelector("#subdomain").value.trim().toLowerCase();
        if (!subdomain) return;
        btn.disabled = true;
        btn.textContent = "Claiming…";
        try {
            await api.createSite(subdomain);
            showToast("Site claimed");
            // Force the navigation to refresh me cache
            window.dispatchEvent(new CustomEvent("rr:signed-in"));
            refresh();
        } catch (err) {
            banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
            btn.disabled = false;
            btn.textContent = "Claim";
        }
    });
}

function siteCard(s) {
    const host = `${s.subdomain}.${window.location.host.replace(/^app\./, "")}`;
    return `
        <div class="site-card">
            <div class="site-card-main">
                <div class="subdomain">${escapeHtml(s.subdomain)}.${escapeHtml(window.location.host.replace(/^app\./, ""))}</div>
                <div class="display-name">${escapeHtml(s.display_name || "Untitled")}</div>
            </div>
            <div class="site-card-actions">
                <a class="btn btn-sm" href="//${escapeHtml(host)}" target="_blank" rel="noopener">View site</a>
                <a class="btn btn-sm btn-primary" href="/sites/${encodeURIComponent(s.id)}/races">Edit races</a>
                <a class="btn btn-sm" href="/sites/${encodeURIComponent(s.id)}">Settings</a>
            </div>
        </div>
    `;
}
