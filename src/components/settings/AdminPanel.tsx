import { all } from "@/lib/db";
import { aiConfig, CLAUDE_MODELS, PROVIDERS } from "@/lib/ai";
import { webSearchEnabled } from "@/lib/baxter";
import { dailyCap, monthUsage } from "@/lib/chatstore";
import { headers } from "next/headers";
import { appUrl, CALLBACK_PATH, oidcConfig, oidcSettings } from "@/lib/oidc";
import type { User } from "@/lib/types";
import { keepCount, listBackups } from "@/lib/backup";
import { backupNow, removeBackup, saveBackupSettings, adminUser, saveAiSettings, saveOidcSettings, saveMailSettings, saveRegion, saveScrapeSettings, sendTestEmail } from "@/app/actions/admin";
import { describeSmtp, mailEnabled, mailFrom, siteUrl, smtpUrl } from "@/lib/mail";
import { getSetting } from "@/lib/db";
import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/SubmitButton";
import { CopyButton } from "@/components/CopyButton";
import { ADMIN_RESET_HOURS } from "@/lib/resets";
import { CURRENCIES, LOCALES } from "@/lib/regions";
import { formatDate, formatMoney, region } from "@/lib/format";
import { When } from "@/components/When";

function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export async function AdminPanel({ me, reset }: { me: User; reset?: { userId: number; link: string } }) {
  const ai = aiConfig();
  const oidc = oidcConfig();
  const sso = oidcSettings();
  const redirectUri = `${appUrl("http://localhost:3000", await headers())}${CALLBACK_PATH}`;
  const families = all<{ id: number; name: string }>("SELECT id, name FROM families ORDER BY name COLLATE NOCASE");
  const usage = monthUsage();
  const backups = listBackups();
  const money = (usd: number) => (usd < 0.01 && usd > 0 ? "under 1¢" : `$${usd.toFixed(2)}`);
  const users = all<{ id: number; name: string; email: string; avatar: string; is_admin: number; totp_enabled: number; oidc_sub: string | null; sso_link_email: string | null }>(
    "SELECT id, name, email, avatar, is_admin, totp_enabled, oidc_sub, sso_link_email FROM users ORDER BY created_at",
  );
  return (
    <>
      <form action={saveAiSettings} className="card stack">
        <h2>✨ AI gift ideas</h2>
        <p className="small muted m0">Optional. Ideas always go to a review list first and are never added automatically.</p>
        <div className="form-grid">
          <label>Provider
            <select name="provider" defaultValue={ai.provider}>
              {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label>Model<input name="model" list="claude-models" defaultValue={ai.model} placeholder="Leave blank for the provider default" /></label>
          <datalist id="claude-models">
            {CLAUDE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </datalist>
          <label className="full">Base URL (OpenAI, Meta and local only)<input name="base_url" defaultValue={ai.baseUrl} placeholder="http://192.168.1.10:11434/v1" /></label>
          <label className="full">API key<input name="api_key" type="password" placeholder={ai.apiKey ? "•••••••• saved (leave blank to keep)" : "Not set"} autoComplete="off" /></label>
        </div>
        <label className="inline"><input type="checkbox" name="clear_key" /> Clear saved key</label>
        <p className="tiny muted m0">Defaults: Claude {PROVIDERS[1].defaultModel}, OpenAI {PROVIDERS[2].defaultModel}, Gemini {PROVIDERS[3].defaultModel}. Local works with Ollama or LM Studio&apos;s OpenAI-compatible endpoint.</p>
        <h3 className="m0 mt-12">🦝 Baxter chat</h3>
        <label className="inline">
          <input type="checkbox" name="web_search" defaultChecked={webSearchEnabled()} /> Let Baxter search the web for current products and prices (Claude only, about 1¢ per search)
        </label>
        <label>Messages per person per day (0 for no limit)
          <input name="chat_daily_cap" type="number" min={0} max={10000} defaultValue={dailyCap()} />
        </label>
        <p className="small m0">
          This month: <strong>{usage.replies}</strong> {usage.replies === 1 ? "reply" : "replies"}, about <strong>{money(usage.cost)}</strong>
          {usage.replies > 0 && <> ({Math.round(usage.cacheShare * 100)}% of input served from cache)</>}
          {usage.byModel.length > 1 && <span className="muted"> · {usage.byModel.map((m) => `${m.model}: ${m.replies} for ${money(m.cost)}`).join(" · ")}</span>}
        </p>
        <p className="tiny muted m0">Estimated from list prices, for Claude replies only. Your Anthropic console has the exact bill.</p>
        <SubmitButton className="btn">Save AI settings</SubmitButton>
      </form>

      <form action={saveScrapeSettings} className="card stack">
        <h2>🧩 Store lookups behind bot walls</h2>
        <p className="small muted m0">
          Some stores show a &quot;checking your browser&quot; page instead of the product. If you run a FlareSolverr container, Wishes can send those pages through it. A scraping service URL works as a second option.
        </p>
        <label>FlareSolverr URL<input name="flaresolverr_url" defaultValue={getSetting("flaresolverr_url") ?? process.env.FLARESOLVERR_URL ?? ""} placeholder="http://192.168.1.10:8191" /></label>
        <label>Scraping service URL (use {"{url}"} for the page)<input name="scraper_api_url" defaultValue={getSetting("scraper_api_url") ?? process.env.SCRAPER_API_URL ?? ""} placeholder="https://api.example.com/?key=KEY&url={url}" /></label>
        <SubmitButton className="btn">Save</SubmitButton>
      </form>

      <form id="region" action={saveRegion} className="card stack">
        <h2>🌍 Money and dates</h2>
        <p className="small muted m0">How prices and dates look for everyone on this server. Right now: {formatMoney(123450)} · {formatDate("2026-12-25")}.</p>
        <div className="form-grid">
          <label>Currency
            <select name="currency" defaultValue={region().currency}>
              {CURRENCIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label>Region
            <select name="locale" defaultValue={region().locale}>
              {LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
        </div>
        <p className="tiny muted m0">Prices already saved keep their numbers; only the symbol and style change. The app&apos;s words stay in English for now.</p>
        <SubmitButton className="btn">Save</SubmitButton>
      </form>

      <section id="email" className="card stack">
        <h2>✉️ Email</h2>
        <p className="small muted m0">
          Lets Wishes email alerts (price drops, reminders, thank-yous, Secret Santa) and password reset links. Any SMTP server works: your email provider, Mailgun, Postmark, or your own.
        </p>
        <p className="small m0">Status: {mailEnabled() ? <strong>on, sending through {describeSmtp(smtpUrl())}</strong> : <span className="muted">off</span>}</p>
        <form action={saveMailSettings} className="stack">
          <label>SMTP address
            <input name="smtp_url" type="password" autoComplete="off" placeholder={smtpUrl() ? "•••••••• saved (leave blank to keep)" : "smtps://user%40example.com:app-password@smtp.example.com:465"} />
          </label>
          <p className="tiny muted m0">Put the username and password in the address. Write @ in the username as %40. Use port 465 with smtps:// or 587 with smtp://.</p>
          <label className="inline"><input type="checkbox" name="clear_smtp" /> Clear saved SMTP address</label>
          <div className="form-grid">
            <label>From<input name="smtp_from" defaultValue={mailFrom()} placeholder="Wishes <wishes@example.com>" /></label>
            <label>Site address (for links in emails)<input name="site_url" defaultValue={getSetting("site_url") || process.env.APP_URL || ""} placeholder={siteUrl()} /></label>
          </div>
          <SubmitButton className="btn">Save email settings</SubmitButton>
        </form>
        {mailEnabled() && <form action={sendTestEmail}><SubmitButton className="btn small secondary" pendingLabel="Sending…">Send me a test email</SubmitButton></form>}
      </section>

      <form id="sso" action={saveOidcSettings} className="card stack">
        <h2>🔑 Single sign-on</h2>
        <p className="small muted m0">
          Let people sign in with your own login server: TinyAuth, Authelia, Authentik, Pocket ID, Keycloak, or anything else that speaks OpenID Connect.
        </p>
        <p className="small m0">Status: {oidc ? <strong>on, {oidc.showButton ? `"Sign in with ${oidc.name}" shows on the sign-in page` : "button hidden (people can still link it in Settings)"}</strong> : <span className="muted">off</span>}</p>
        <div className="stack gap-6">
          <strong className="small">Redirect URI (add this to the client in your provider)</strong>
          <div className="row nowrap"><input readOnly value={redirectUri} aria-label="Redirect URI" /><CopyButton text={redirectUri} /></div>
        </div>
        <p className="tiny muted m0">If that address looks wrong, set the site address under Email (or APP_URL) to the address people use to reach Wishes.</p>
        <div className="form-grid">
          <label>Name on the sign-in button<input name="name" defaultValue={sso.name === "Single sign-on" ? "" : sso.name} placeholder="TinyAuth" maxLength={40} /></label>
          <label>Issuer URL<input name="issuer" type="url" defaultValue={sso.issuer} placeholder="https://auth.example.com" autoComplete="off" /></label>
          <label>Client ID<input name="client_id" defaultValue={sso.clientId} autoComplete="off" spellCheck={false} /></label>
          <label>Client secret<input name="client_secret" type="password" autoComplete="new-password" placeholder={sso.clientSecret ? "Saved; leave empty to keep it" : "Not set"} /></label>
          <label className="full">Extra scopes (optional)<input name="scopes" defaultValue={sso.extraScopes} placeholder="openid, profile and email are always asked for" /></label>
        </div>
        {sso.clientSecret && <label className="inline"><input type="checkbox" name="clear_secret" /> Clear saved secret</label>}
        <label className="inline"><input type="checkbox" name="auto_create" defaultChecked={sso.autoCreate} /> Make a Wishes account for anyone who signs in with it</label>
        <p className="tiny muted m0">
          Only turn this on for a provider that only lets in people you trust, like your own TinyAuth. With Google it would let anyone with a Google account in.
          New accounts are grown-up accounts (not admins) with their own wishlist. Kids stay as profiles on a parent&apos;s account, so they don&apos;t need a login.
          When it&apos;s off, people who already have an account can still link it under Sign-in &amp; 2FA, and anyone whose email matches an account is linked to it.
        </p>
        <label>Put new accounts in this family
          <select name="family_id" defaultValue={sso.familyId ?? ""}>
            <option value="">No family (they join with an invite code)</option>
            {families.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
        <label className="inline"><input type="checkbox" name="show_button" defaultChecked={sso.showButton} /> Show on the sign-in page</label>
        <label className="inline"><input type="checkbox" name="skip_2fa" defaultChecked={sso.skip2fa} /> Skip the Wishes 2FA code for these sign-ins (your provider does its own)</label>
        <p className="tiny muted m0">Clear the issuer URL and save to turn single sign-on off. Values saved here override the OIDC_* container variables.</p>
        <SubmitButton className="btn">Save single sign-on</SubmitButton>
      </form>

      <section className="card stack">
        <h2>Other sign-in options</h2>
        <p className="small m0">Open sign-ups: <strong>{process.env.ALLOW_SIGNUP === "false" ? "closed" : "open"}</strong> (ALLOW_SIGNUP)</p>
        <p className="small m0">Password sign-in: <strong>{process.env.DISABLE_PASSWORD_LOGIN === "true" ? "off" : "on"}</strong> (DISABLE_PASSWORD_LOGIN)</p>
        <p className="small m0">Proxy header sign-in: <strong>{process.env.TRUSTED_EMAIL_HEADER ? `on (${process.env.TRUSTED_EMAIL_HEADER})` : "off"}</strong> (TRUSTED_EMAIL_HEADER)</p>
      </section>

      <section id="backups" className="card stack">
        <h2 className="m0">💾 Backups</h2>
        <p className="small muted m0">
          Each backup holds every list, wish, person and setting, plus uploaded photos, in one file. Wishes makes one
          each night and keeps the newest few in <code>backups</code> inside its data folder. Download one now and then
          to keep a copy somewhere else too.
        </p>
        <div className="row gap-6">
          <form action={backupNow}><SubmitButton className="btn small" pendingLabel="Backing up…">Back up now</SubmitButton></form>
        </div>
        {backups.length > 0 ? (
          <table className="table">
            <tbody>
              {backups.map((b) => (
                <tr key={b.name}>
                  <td>
                    <strong className="small"><When at={b.created} time /></strong>
                    <div className="tiny muted">{b.kind === "auto" ? "Nightly" : b.kind === "before-restore" ? "Saved just before a restore" : "Made by hand"} · {fileSize(b.size)}</div>
                  </td>
                  <td className="text-right">
                    <div className="row gap-6 justify-end">
                      <a className="btn small secondary" href={`/api/backup/${b.name}`} download>Download</a>
                      <form action={removeBackup}>
                        <input type="hidden" name="name" value={b.name} />
                        <SubmitButton className="btn small ghost" confirm="Tap again to delete">Delete</SubmitButton>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="small muted m0">No backups yet. The first nightly one is made within an hour of starting Wishes.</p>
        )}
        <form action={saveBackupSettings} className="row gap-8 items-end">
          <label className="inline"><input type="checkbox" name="backup_auto" defaultChecked={getSetting("backup_auto") !== "0"} /> Back up every night</label>
          <label>Nightly backups to keep<input name="backup_keep" type="number" min={1} max={60} defaultValue={keepCount()} /></label>
          <SubmitButton className="btn small secondary">Save</SubmitButton>
        </form>
        <details>
          <summary className="small fw-700 pointer">Restore a backup</summary>
          <form action="/api/backup/restore" method="post" encType="multipart/form-data" className="stack mt-10">
            <p className="small m0">
              Restoring replaces everything in Wishes with what&apos;s in the backup. What&apos;s there now is saved as a backup
              first, so you can go back. Everyone may need to sign in again.
            </p>
            <label>From this server
              <select name="name" defaultValue="">
                <option value="">Upload a file instead…</option>
                {backups.map((b) => <option key={b.name} value={b.name}><When at={b.created} time /> ({b.kind === "auto" ? "nightly" : b.kind === "before-restore" ? "before a restore" : "by hand"})</option>)}
              </select>
            </label>
            <label>Or upload a backup (.tar from Wishes, or a wishes.db)<input name="file" type="file" accept=".tar,.db,application/x-tar" /></label>
            <label>Type RESTORE to confirm<input name="confirm" autoComplete="off" required pattern="RESTORE" placeholder="RESTORE" /></label>
            <button className="btn small danger">Restore</button>
          </form>
        </details>
      </section>

      <section id="people" className="card">
        <h2>People ({users.length})</h2>
        {reset && (
          <div className="card stack mb-6" role="status">
            <p className="small m0">
              <strong>Reset link for {users.find((u) => u.id === reset.userId)?.name ?? "them"}</strong>. Send it to them privately. It works once, for {ADMIN_RESET_HOURS} hours, and won&apos;t be shown again.
            </p>
            <div className="row nowrap"><input readOnly value={reset.link} aria-label="Reset link" /><CopyButton text={reset.link} /></div>
          </div>
        )}
        <div className="table-wrap">
          <table className="table">
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="row gap-8">
                      <Avatar id={u.avatar} size={30} />
                      <span>{u.name}<div className="tiny muted">{u.email}</div></span>
                      {u.is_admin ? <span className="pill accent">admin</span> : null}
                      {u.totp_enabled ? <span className="pill good">2FA</span> : null}
                      {u.oidc_sub ? <span className="pill">{oidc?.name ?? "SSO"} linked</span> : null}
                    </span>
                    {oidc && u.id !== me.id && (
                      u.oidc_sub ? (
                        <form action={adminUser} className="row gap-6 mt-6">
                          <input type="hidden" name="user_id" value={u.id} />
                          <input type="hidden" name="action" value="sso-unlink" />
                          <SubmitButton className="btn small ghost" confirm={`Unlink ${u.name}'s ${oidc.name} login?`}>Unlink {oidc.name}</SubmitButton>
                        </form>
                      ) : (
                        <form action={adminUser} className="row nowrap gap-6 mt-6">
                          <input type="hidden" name="user_id" value={u.id} />
                          <input type="hidden" name="action" value="sso-link" />
                          <input name="sso_email" type="email" className="small" defaultValue={u.sso_link_email ?? ""} placeholder={`Their ${oidc.name} email`} aria-label={`${u.name}'s ${oidc.name} email`} />
                          <SubmitButton className="btn small ghost">{u.sso_link_email ? "Change" : `Link ${oidc.name}`}</SubmitButton>
                        </form>
                      )
                    )}
                    {oidc && !u.oidc_sub && u.sso_link_email && <div className="tiny muted">Links when {u.sso_link_email} next signs in with {oidc.name}</div>}
                  </td>
                  <td className="text-right">
                    {u.id !== me.id && (
                      <div className="row justify-end gap-6">
                        {(["toggle-admin", "reset-link", "reset-2fa", "delete"] as const).map((a) => (
                          <form key={a} action={adminUser}>
                            <input type="hidden" name="user_id" value={u.id} />
                            <input type="hidden" name="action" value={a} />
                            <SubmitButton className={`btn small ${a === "delete" ? "danger" : "ghost"}`} confirm={a === "delete" ? `Delete ${u.name}?` : a === "reset-2fa" ? "Reset their 2FA?" : undefined}>
                              {a === "toggle-admin" ? (u.is_admin ? "Remove admin" : "Make admin") : a === "reset-link" ? "Password link" : a === "reset-2fa" ? "Reset 2FA" : "Delete"}
                            </SubmitButton>
                          </form>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
