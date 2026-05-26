const form = document.getElementById("signup-form");
const banner = document.getElementById("banner");
const submitBtn = document.getElementById("submit-btn");

function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
}

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    banner.innerHTML = "";
    const subdomain = document.getElementById("subdomain").value.trim().toLowerCase();
    const email = document.getElementById("email").value.trim();
    if (!subdomain || !email) {
        banner.innerHTML = `<div class="banner banner-error">Fill in both fields.</div>`;
        return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = "Sending…";
    try {
        const res = await fetch("/api/signup", {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ email, subdomain }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
            const msg = data?.error?.message || `HTTP ${res.status}`;
            banner.innerHTML = `<div class="banner banner-error">${escapeHtml(msg)}</div>`;
            submitBtn.disabled = false;
            submitBtn.textContent = "Send confirmation link";
            return;
        }
        form.style.display = "none";
        banner.innerHTML = `
            <div class="banner banner-success">
                <strong>Check your email.</strong> We sent a confirmation link to <strong>${escapeHtml(email)}</strong>.
                Click it within 15 minutes to activate <span class="mono">${escapeHtml(subdomain)}.raceresults.site</span>.
            </div>`;
    } catch (err) {
        banner.innerHTML = `<div class="banner banner-error">Network error. Try again.</div>`;
        submitBtn.disabled = false;
        submitBtn.textContent = "Send confirmation link";
    }
});
