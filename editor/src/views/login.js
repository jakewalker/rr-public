import { escapeHtml } from "../api.js";

export async function renderLogin(root, { api }) {
    root.innerHTML = `
        <div class="center-card">
            <div class="card">
                <h1 style="margin-bottom: 0.5rem;">Sign in</h1>
                <p class="page-subtitle" style="margin-bottom: 1.25rem;">We'll email you a one-time link. No password.</p>
                <div id="banner"></div>
                <form id="login-form">
                    <div class="form-row">
                        <label for="email">Email</label>
                        <input id="email" type="email" required autocomplete="email" placeholder="you@example.com">
                    </div>
                    <button class="btn btn-primary" type="submit" id="submit-btn">Email me a link</button>
                </form>
                <p style="margin-top: 1.25rem; font-size: 0.88rem; color: var(--text-muted);">
                    Don't have a site yet? <a href="//${escapeHtml(window.location.host.replace(/^app\./, ""))}">Claim a subdomain</a>.
                </p>
            </div>
        </div>
    `;
    const form = root.querySelector("#login-form");
    const banner = root.querySelector("#banner");
    const submitBtn = root.querySelector("#submit-btn");
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        banner.innerHTML = "";
        const email = root.querySelector("#email").value.trim();
        if (!email) return;
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending…";
        try {
            await api.login(email);
            banner.innerHTML = `<div class="banner banner-success">Check <strong>${escapeHtml(email)}</strong> for a sign-in link. It expires in 15 minutes.</div>`;
            form.style.display = "none";
        } catch (err) {
            banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
            submitBtn.disabled = false;
            submitBtn.textContent = "Email me a link";
        }
    });
}
