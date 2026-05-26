import { escapeHtml } from "../api.js";

export async function renderAccount(root, { me, signOut }) {
    root.innerHTML = `
        <h1>Account</h1>
        <p class="page-subtitle">Manage your sign-in.</p>

        <div class="card">
            <h2>Email</h2>
            <p class="mono" style="margin-bottom: 1rem;">${escapeHtml(me.user.email)}</p>
            <p class="page-subtitle" style="margin-bottom: 0;">All sign-ins use a magic link sent to this address. There's no password to change.</p>
        </div>

        <div class="card">
            <h2>Sign out</h2>
            <p class="page-subtitle" style="margin-bottom: 1rem;">Sign out of this browser. You'll need to request a new link to sign back in.</p>
            <button class="btn" id="signout-btn">Sign out</button>
        </div>
    `;
    root.querySelector("#signout-btn").addEventListener("click", signOut);
}
