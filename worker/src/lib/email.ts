import type { Env } from "../types";

// Send a transactional email via Resend. Returns true on success.
// In local dev (no RESEND_API_KEY), logs to console and pretends success
// so the magic-link flow remains testable end-to-end.
export async function sendEmail(
  env: Env,
  args: { to: string; subject: string; text: string; html?: string }
): Promise<boolean> {
  if (!env.RESEND_API_KEY) {
    console.log("[email:dev] To:", args.to, "Subject:", args.subject);
    console.log(args.text);
    return true;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [args.to],
      subject: args.subject,
      text: args.text,
      html: args.html ?? args.text.replace(/\n/g, "<br>"),
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error("Resend send failed:", res.status, body);
    return false;
  }
  return true;
}

export function signupNotificationEmail(args: {
  email: string;
  subdomain: string;
  baseDomain: string;
}): { subject: string; text: string; html: string } {
  const where = `${args.subdomain}.${args.baseDomain}`;
  const subject = `New signup: ${where}`;
  const when = new Date().toISOString();
  const text = [
    `Someone just completed signup on raceresults.site.`,
    "",
    `Subdomain: ${where}`,
    `Email:     ${args.email}`,
    `Time:      ${when}`,
    "",
    `Public site: https://${where}/`,
  ].join("\n");
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a">
      <h2 style="margin:0 0 12px;font-weight:600;letter-spacing:-0.01em">New signup</h2>
      <table style="border-collapse:collapse;font-size:14px;line-height:1.5">
        <tr><td style="color:#64748b;padding-right:12px">Subdomain</td><td><strong>${where}</strong></td></tr>
        <tr><td style="color:#64748b;padding-right:12px">Email</td><td>${args.email}</td></tr>
        <tr><td style="color:#64748b;padding-right:12px">Time</td><td>${when}</td></tr>
      </table>
      <p style="margin:20px 0 0"><a href="https://${where}/" style="color:#0f766e">Visit the new site →</a></p>
    </div>
  `;
  return { subject, text, html };
}

export function magicLinkEmail(args: {
  url: string;
  purpose: "signup" | "login";
  subdomain?: string | null;
  baseDomain: string;
}): { subject: string; text: string; html: string } {
  const action = args.purpose === "signup" ? "claim your site" : "sign in";
  const where =
    args.purpose === "signup" && args.subdomain
      ? `${args.subdomain}.${args.baseDomain}`
      : args.baseDomain;
  const subject =
    args.purpose === "signup"
      ? `Confirm your raceresults.site signup`
      : `Sign in to raceresults.site`;
  const text = [
    `Click the link below to ${action} on ${where}. The link expires in 15 minutes.`,
    "",
    args.url,
    "",
    "If you didn't request this, ignore this email.",
  ].join("\n");
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a">
      <h2 style="margin:0 0 12px;font-weight:600;letter-spacing:-0.01em">${subject}</h2>
      <p style="margin:0 0 16px;line-height:1.55">
        Click the button below to ${action} on <strong>${where}</strong>. The link expires in 15 minutes.
      </p>
      <p style="margin:24px 0">
        <a href="${args.url}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">
          ${args.purpose === "signup" ? "Confirm signup" : "Sign in"}
        </a>
      </p>
      <p style="margin:0 0 8px;color:#64748b;font-size:13px">Or paste this URL into your browser:</p>
      <p style="margin:0 0 24px;color:#475569;font-size:13px;word-break:break-all">${args.url}</p>
      <p style="margin:0;color:#94a3b8;font-size:12px">If you didn't request this, ignore this email.</p>
    </div>
  `;
  return { subject, text, html };
}
