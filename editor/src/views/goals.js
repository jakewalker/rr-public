import { escapeHtml, showToast } from "../api.js";
import { renderTabs } from "./site-settings.js";

export async function renderGoals(root, { params, api }) {
    const { siteId } = params;
    root.innerHTML = `<p class="page-subtitle">Loading…</p>`;
    let site, goals;
    try {
        [site, goals] = await Promise.all([api.getSite(siteId), api.listGoals(siteId)]);
    } catch (err) {
        root.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
        return;
    }
    const baseDomain = window.location.host.replace(/^app\./, "");

    function html() {
        return `
            <h1>${escapeHtml(site.site.subdomain)}.${escapeHtml(baseDomain)}</h1>
            <p class="page-subtitle"><a href="//${escapeHtml(site.site.subdomain)}.${escapeHtml(baseDomain)}" target="_blank" rel="noopener">View public site →</a></p>
            ${renderTabs(siteId, "goals")}

            <div class="card">
                <div class="card-header">
                    <h2>Goals</h2>
                    <button class="btn btn-sm btn-primary" id="add-btn">Add goal</button>
                </div>
                <div id="goals-banner"></div>
                <div id="goals-list">
                    ${goals.goals.length === 0
                        ? `<div class="empty">No goals yet. Add one above to show a Goals card on your public site.</div>`
                        : goals.goals.map((g) => goalRow(g)).join("")}
                </div>
            </div>
        `;
    }

    function rerender() {
        root.innerHTML = html();
        bind();
    }

    function bind() {
        const banner = root.querySelector("#goals-banner");

        root.querySelector("#add-btn").addEventListener("click", async () => {
            try {
                const created = await api.createGoal(siteId, { text: "New goal", status: "tbd" });
                goals = await api.listGoals(siteId);
                rerender();
                const newRow = root.querySelector(`[data-goal-id="${created.id}"]`);
                if (newRow) newRow.querySelector('input[type="text"]').focus();
            } catch (err) {
                banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
            }
        });

        // Inline edit on blur or status change
        root.querySelectorAll(".goal-row").forEach((row) => {
            const id = row.dataset.goalId;
            const textInput = row.querySelector('input[type="text"]');
            const statusSelect = row.querySelector("select");
            const delBtn = row.querySelector("[data-del]");
            const upBtn = row.querySelector("[data-up]");
            const downBtn = row.querySelector("[data-down]");

            let lastText = textInput.value;
            textInput.addEventListener("blur", async () => {
                if (textInput.value === lastText) return;
                try {
                    await api.updateGoal(siteId, id, { text: textInput.value });
                    lastText = textInput.value;
                    showToast("Saved");
                } catch (err) {
                    banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
                    textInput.value = lastText;
                }
            });
            statusSelect.addEventListener("change", async () => {
                try {
                    await api.updateGoal(siteId, id, { status: statusSelect.value });
                    showToast("Saved");
                } catch (err) {
                    banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
                }
            });
            delBtn.addEventListener("click", async () => {
                if (!window.confirm("Delete this goal?")) return;
                try {
                    await api.deleteGoal(siteId, id);
                    goals = await api.listGoals(siteId);
                    rerender();
                } catch (err) {
                    banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
                }
            });
            upBtn?.addEventListener("click", () => move(id, -1));
            downBtn?.addEventListener("click", () => move(id, 1));
        });

        async function move(id, delta) {
            const idx = goals.goals.findIndex((g) => g.id === id);
            const swap = goals.goals[idx + delta];
            if (!swap) return;
            const meEl = goals.goals[idx];
            try {
                await Promise.all([
                    api.updateGoal(siteId, meEl.id, { position: swap.position }),
                    api.updateGoal(siteId, swap.id, { position: meEl.position }),
                ]);
                goals = await api.listGoals(siteId);
                rerender();
            } catch (err) {
                banner.innerHTML = `<div class="banner banner-error">${escapeHtml(err.message)}</div>`;
            }
        }
    }

    rerender();
}

function goalRow(g) {
    return `
        <div class="goal-row" data-goal-id="${escapeHtml(g.id)}">
            <div class="goal-handles">
                <button class="handle-btn" data-up title="Move up">↑</button>
                <button class="handle-btn" data-down title="Move down">↓</button>
            </div>
            <div class="goal-text"><input type="text" maxlength="200" value="${escapeHtml(g.text)}"></div>
            <select>
                <option value="tbd" ${g.status === "tbd" ? "selected" : ""}>TBD</option>
                <option value="in-progress" ${g.status === "in-progress" ? "selected" : ""}>In Progress</option>
                <option value="done" ${g.status === "done" ? "selected" : ""}>Done</option>
            </select>
            <button class="btn btn-sm btn-danger" data-del>Delete</button>
        </div>
    `;
}
