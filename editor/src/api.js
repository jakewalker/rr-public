// Tiny fetch wrapper. Throws on non-2xx with the parsed error.
// On 401, fires a custom event so the router can redirect to /login.

export class ApiError extends Error {
    constructor(status, code, message, extra) {
        super(message);
        this.status = status;
        this.code = code;
        this.extra = extra ?? null;
    }
}

async function request(method, path, body) {
    const init = { method, headers: { accept: "application/json" }, credentials: "same-origin" };
    if (body !== undefined) {
        init.headers["content-type"] = "application/json";
        init.body = JSON.stringify(body);
    }
    const res = await fetch(path, init);
    if (res.status === 204) return null;
    let payload = null;
    const text = await res.text();
    if (text) {
        try { payload = JSON.parse(text); } catch { /* leave as text */ }
    }
    if (!res.ok) {
        if (res.status === 401) window.dispatchEvent(new CustomEvent("rr:unauthenticated"));
        const code = payload?.error?.code ?? "http_error";
        const message = payload?.error?.message ?? `HTTP ${res.status}`;
        throw new ApiError(res.status, code, message, payload);
    }
    return payload;
}

export const api = {
    me: () => request("GET", "/api/me"),
    signup: (email, subdomain) => request("POST", "/api/signup", { email, subdomain }),
    login: (email) => request("POST", "/api/login", { email }),
    logout: () => request("POST", "/api/logout"),
    createSite: (subdomain) => request("POST", "/api/sites", { subdomain }),
    getSite: (id) => request("GET", `/api/sites/${id}`),
    updateSite: (id, patch) => request("PATCH", `/api/sites/${id}`, patch),
    deleteSite: (id) => request("DELETE", `/api/sites/${id}`),
    listRaces: (id) => request("GET", `/api/sites/${id}/races`),
    createRace: (id, race) => request("POST", `/api/sites/${id}/races`, race),
    updateRace: (id, raceId, patch) => request("PATCH", `/api/sites/${id}/races/${raceId}`, patch),
    deleteRace: (id, raceId) => request("DELETE", `/api/sites/${id}/races/${raceId}`),
    importRaces: (id, format, data) => request("POST", `/api/sites/${id}/races/import`, { format, data }),
    listGoals: (id) => request("GET", `/api/sites/${id}/goals`),
    createGoal: (id, goal) => request("POST", `/api/sites/${id}/goals`, goal),
    updateGoal: (id, goalId, patch) => request("PATCH", `/api/sites/${id}/goals/${goalId}`, patch),
    deleteGoal: (id, goalId) => request("DELETE", `/api/sites/${id}/goals/${goalId}`),
};

export function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
}

export function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add("show"));
    setTimeout(() => {
        el.classList.remove("show");
        setTimeout(() => { el.hidden = true; }, 220);
    }, 1800);
}

export function formatTime(sec) {
    if (sec === null || sec === undefined) return "";
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.round(sec % 60);
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
