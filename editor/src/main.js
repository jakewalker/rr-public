import { api } from "./api.js";
import { renderLogin } from "./views/login.js";
import { renderDashboard } from "./views/dashboard.js";
import { renderSiteSettings } from "./views/site-settings.js";
import { renderRaces } from "./views/races.js";
import { renderImport } from "./views/import.js";
import { renderGoals } from "./views/goals.js";
import { renderAccount } from "./views/account.js";

let cachedMe = null;

async function getMe() {
    if (cachedMe !== null) return cachedMe;
    try {
        cachedMe = await api.me();
        return cachedMe;
    } catch (err) {
        if (err.status === 401) return null;
        throw err;
    }
}

function invalidateMe() { cachedMe = null; }

const routes = [
    { pattern: /^\/login\/?$/, view: renderLogin, public: true },
    { pattern: /^\/\?$|^\/$/, view: renderDashboard, public: false },
    { pattern: /^\/account\/?$/, view: renderAccount, public: false },
    { pattern: /^\/sites\/([^/]+)\/?$/, view: renderSiteSettings, public: false, captures: ["siteId"] },
    { pattern: /^\/sites\/([^/]+)\/races\/?$/, view: renderRaces, public: false, captures: ["siteId"] },
    { pattern: /^\/sites\/([^/]+)\/races\/import\/?$/, view: renderImport, public: false, captures: ["siteId"] },
    { pattern: /^\/sites\/([^/]+)\/goals\/?$/, view: renderGoals, public: false, captures: ["siteId"] },
];

async function dispatch() {
    const path = window.location.pathname;
    const root = document.getElementById("root");
    const nav = document.getElementById("nav");

    for (const route of routes) {
        const match = route.pattern.exec(path);
        if (!match) continue;
        const params = {};
        if (route.captures) route.captures.forEach((name, i) => { params[name] = match[i + 1]; });

        if (route.public) {
            nav.hidden = true;
            await route.view(root, { params, api, refresh: dispatch });
            return;
        }
        const me = await getMe();
        if (!me) {
            navigate("/login", { replace: true });
            return;
        }
        nav.hidden = false;
        await route.view(root, { params, api, me, refresh: dispatch, signOut });
        return;
    }
    // Unknown path → go home
    navigate("/", { replace: true });
}

export function navigate(path, opts = {}) {
    if (opts.replace) {
        window.history.replaceState(null, "", path);
    } else {
        window.history.pushState(null, "", path);
    }
    dispatch();
}

async function signOut() {
    try { await api.logout(); } catch { /* ignore */ }
    invalidateMe();
    navigate("/login", { replace: true });
}

// Intercept same-origin link clicks tagged with [data-link] or any in-app link.
document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    const href = a.getAttribute("href");
    if (!href) return;
    if (a.target === "_blank" || a.hasAttribute("download")) return;
    if (a.host && a.host !== window.location.host) return;
    if (!href.startsWith("/")) return;
    e.preventDefault();
    navigate(href);
});

window.addEventListener("popstate", () => dispatch());
window.addEventListener("rr:unauthenticated", () => {
    invalidateMe();
    if (window.location.pathname !== "/login") navigate("/login", { replace: true });
});
window.addEventListener("rr:signed-in", () => { invalidateMe(); });

dispatch();
