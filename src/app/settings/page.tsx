import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { familyProfiles, myProfiles } from "@/lib/access";
import type { Profile } from "@/lib/types";
import { logout } from "../actions/auth";
import { deleteProfile, resetCalendarLink, revokeApiKey, rollAvatar, saveAccount, saveAlerts, saveProfile, sendTestAlert } from "../actions/account";
import { listApiTokens } from "@/lib/apitokens";
import { SCOPE_LABELS, type Scope } from "@/lib/scopes";
import { ApiKeyMaker } from "@/components/settings/ApiKeyMaker";
import { mailEnabled } from "@/lib/mail";
import { pushDeviceCount, vapidPublicKey } from "@/lib/push";
import { PushToggle } from "@/components/PushToggle";
import { AndroidAppServer } from "@/components/AndroidAppServer";
import { BookmarkletLink } from "@/components/BookmarkletLink";
import { extensionAvailable } from "@/lib/extension";
import { CopyButton } from "@/components/CopyButton";
import { siteOrigin } from "@/lib/origin";
import { AvatarPicker, parseCollection } from "@/components/AvatarPicker";
import { Avatar, avatarLabel, avatarTier, TIER_LABEL } from "@/components/Avatar";
import { ThemePicker } from "@/components/ThemePicker";
import { ProfileDetailsFields } from "@/components/ProfileDetailsFields";
import { SecurityPanel } from "@/components/settings/SecurityPanel";
import { AdminPanel } from "@/components/settings/AdminPanel";
import { Flash, type SP } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { BADGES, parseBadges } from "@/lib/rewards";
import { When } from "@/components/When";

export const metadata = { title: "Settings" };

const TABS = [
  { id: "me", label: "👤 Me & look" },
  { id: "profiles", label: "🧒 Kids & profiles" },
  { id: "alerts", label: "🔔 Alerts" },
  { id: "security", label: "🔐 Sign-in & 2FA" },
  { id: "admin", label: "🛠️ Server", admin: true },
] as const;

function RollCard({ rolled, profileId, golden = 0 }: { rolled?: string; profileId?: number; golden?: number }) {
  return (
    <div className="roll-card">
      {rolled && (
        <div className={`rolled tier-${avatarTier(rolled)}`}>
          <Avatar id={rolled} size={84} />
          <div>
            <strong>{avatarTier(rolled) === "legendary" ? "🚀 LEGENDARY! " : "You got "}{avatarLabel(rolled)}</strong>
            <div className={`tier tier-${avatarTier(rolled)}`}>{TIER_LABEL[avatarTier(rolled)]}</div>
          </div>
        </div>
      )}
      <div className="row gap-6">
        <form action={rollAvatar}>
          {profileId ? <input type="hidden" name="profile_id" value={profileId} /> : null}
          <SubmitButton className="btn secondary">🎲 Roll a random critter</SubmitButton>
        </form>
        {golden > 0 && (
          <form action={rollAvatar}>
            {profileId ? <input type="hidden" name="profile_id" value={profileId} /> : null}
            <input type="hidden" name="golden" value="1" />
            <SubmitButton className="btn">✨ Golden roll ({golden} left)</SubmitButton>
          </form>
        )}
      </div>
      <p className="tiny muted m0">Common, Rare and Epic geese and raccoons. Space Goose is Legendary (2% chance). Every roll joins your collection.</p>
    </div>
  );
}

function ProfileCard({ p, open, rolled, collection, canDelete, note, golden }: { p: Profile; open: boolean; rolled?: string; collection: string[]; canDelete?: boolean; note?: string; golden?: number }) {
  return (
    <details id={`profile-${p.id}`} className="card" open={open}>
      <summary>
        <span className="row gap-8" style={{ display: "inline-flex" }}>
          <Avatar id={p.avatar} size={28} />{p.name}{note && <span className="tiny muted">{note}</span>}<span className="small muted">✏️ Edit</span>
        </span>
      </summary>
      {canDelete && <RollCard rolled={p.avatar === rolled ? rolled : undefined} profileId={p.id} golden={golden} />}
      <form action={saveProfile} className="stack mt-12">
        <input type="hidden" name="profile_id" value={p.id} />
        <div className="form-grid">
          <label>Name<input name="name" defaultValue={p.name} required /></label>
          <label>Birthday<input name="birthday" type="date" defaultValue={p.birthday ?? ""} /></label>
        </div>
        <ProfileDetailsFields p={p} />
        <AvatarPicker value={p.avatar} collection={collection} />
        <SubmitButton className="btn">Save profile</SubmitButton>
      </form>
      {canDelete && (
        <form action={deleteProfile} className="mt-10">
          <input type="hidden" name="profile_id" value={p.id} />
          <SubmitButton className="btn small danger" confirm="Remove profile and all its lists?">Remove profile and its lists</SubmitButton>
        </form>
      )}
    </details>
  );
}

export default async function SettingsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab && (!("admin" in t) || user.is_admin))?.id ?? "me";
  const rolled = typeof sp.rolled === "string" ? sp.rolled : undefined;
  const profiles = myProfiles(user.id);
  const primary = profiles.find((p) => p.is_primary);
  const others = profiles.filter((p) => !p.is_primary);
  const familyKids = familyProfiles(user.id, false).filter((p) => !p.is_primary && !p.linked_user_id);
  const editId = Number(sp.edit) || 0;
  const collection = parseCollection(user.unlocked_avatars);
  const badges = parseBadges(user.badges);

  return (
    <div className="narrow-860">
      <div className="section-head">
        <h1 className="m0">Settings</h1>
        <form action={logout}><SubmitButton className="btn small ghost">Sign out</SubmitButton></form>
      </div>
      <nav className="tabs">
        {TABS.filter((t) => !("admin" in t) || user.is_admin).map((t) => (
          <Link key={t.id} href={`/settings?tab=${t.id}`} className={tab === t.id ? "active" : ""}>{t.label}</Link>
        ))}
        <Link href="/families">🏡 Families</Link>
        <Link href="/purchases">🛍️ My shopping</Link>
      </nav>
      <Flash searchParams={searchParams} />

      {tab === "me" && (
        <>
          <AndroidAppServer />
          <section className="card stack">
            <h2>Your critter</h2>
            <div className="row">
              <Avatar id={user.avatar} size={72} />
              <div><strong>{avatarLabel(user.avatar)}</strong><div className={`tier tier-${avatarTier(user.avatar)}`}>{TIER_LABEL[avatarTier(user.avatar)]}</div></div>
            </div>
            <RollCard rolled={rolled} golden={user.bonus_rolls} />
            <div>
              <p className="small fw-700 mb-6">Badges</p>
              <div className="row chips gap-6">
                {Object.entries(BADGES).map(([id, b]) => {
                  const got = badges.includes(id as keyof typeof BADGES);
                  return <span key={id} className={`pill${got ? " accent" : ""}`} title={got ? "Earned" : "Not yet"}>{got ? b.icon : "🔒"} {b.label}</span>;
                })}
              </div>
              <p className="tiny muted m0 mt-6">Each badge earns a golden roll: Rare or better, guaranteed.</p>
            </div>
          </section>
          <section id="bookmark" className="card stack">
            <h2 className="m0">🔖 Add to Wishes button</h2>
            <p className="small muted m0">
              Some stores, like Kohl&apos;s, won&apos;t let Wishes look up their links. This button sidesteps that: it sends the
              product page you already have open straight to Wishes, so the name, price and picture fill in.
            </p>
            <div><BookmarkletLink /></div>
            <ol className="small m0">
              <li>Drag the button up to your browser&apos;s bookmarks bar. (No bar? Press Ctrl+Shift+B, or ⌘+Shift+B on a Mac.)</li>
              <li>On any store&apos;s product page, click it. Wishes opens in a new tab with the wish ready to add.</li>
            </ol>
            <p className="tiny muted m0">On a phone, use your browser&apos;s Share button and pick Wishes instead.</p>
          </section>
          {extensionAvailable() && (
            <section id="extension" className="card stack">
              <h2 className="m0">🧩 Browser extension</h2>
              <p className="small muted m0">
                A Wishes button for Chrome, Edge, Brave and Firefox. Click it on any product page to add it with the name,
                price and picture filled in. It also tells you when a page is already on someone&apos;s list, and adds
                any link you right-click.
              </p>
              <div><a className="btn small" href="/api/browser-extension" download>Download the extension</a></div>
              <details>
                <summary className="small fw-700 pointer">Chrome, Edge or Brave</summary>
                <ol className="small m0 mt-6">
                  <li>Unzip the download somewhere you&apos;ll keep it, like Documents.</li>
                  <li>Open <code>chrome://extensions</code> (Edge: <code>edge://extensions</code>) and turn on <strong>Developer mode</strong>.</li>
                  <li>Click <strong>Load unpacked</strong> and pick the unzipped folder.</li>
                  <li>A setup page opens with this Wishes&apos; address filled in. Press <strong>Save</strong> and allow access.</li>
                  <li>Pin the Wishes button from the puzzle-piece menu.</li>
                </ol>
              </details>
              <details>
                <summary className="small fw-700 pointer">Firefox</summary>
                <ol className="small m0 mt-6">
                  <li>Open <code>about:debugging#/runtime/this-firefox</code> and click <strong>Load Temporary Add-on</strong>.</li>
                  <li>Pick the downloaded .zip. Then press <strong>Save</strong> on the setup page and allow access.</li>
                </ol>
                <p className="tiny muted m0 mt-6">Firefox forgets temporary add-ons when it restarts. To keep it, an admin can have the zip signed for free at addons.mozilla.org (choose &quot;On your own&quot;).</p>
              </details>
            </section>
          )}
          <section id="iphone" className="card stack">
            <h2 className="m0">📱 Add to Wishes on iPhone and iPad</h2>
            <p className="small muted m0">
              iPhones don&apos;t let web apps sit in the Share menu, so make a tiny Shortcut that does it. It takes about a
              minute, once per phone. After that, tap Share in Safari, Amazon or any store app, pick <strong>Add to Wishes</strong>,
              and Wishes opens with the link ready to add.
            </p>
            <ol className="small m0 stack gap-4">
              <li>Open the <strong>Shortcuts</strong> app and tap <strong>+</strong> to make a new shortcut. Name it <strong>Add to Wishes</strong>.</li>
              <li>Tap the <strong>ⓘ</strong> (or the name at the top, then <strong>Details</strong>) and turn on <strong>Show in Share Sheet</strong>. Set it to receive <strong>URLs</strong> and <strong>Safari web pages</strong>.</li>
              <li>Add the action <strong>URL Encode</strong>. It fills in <em>Shortcut Input</em> by itself.</li>
              <li>Add the action <strong>Text</strong>, paste the address below, then tap at the very end and insert the <em>URL Encoded Text</em> variable.</li>
              <li>Add the action <strong>Open URLs</strong>. Tap <strong>Done</strong>.</li>
            </ol>
            <div className="row nowrap">
              <input readOnly value={`${await siteOrigin()}/share?url=`} aria-label="Address for the Text action" />
              <CopyButton text={`${await siteOrigin()}/share?url=`} />
            </div>
            <p className="tiny muted m0">
              The first time, Safari may ask you to sign in to Wishes. If you put Wishes on your Home Screen, links still open in
              Safari; that&apos;s fine, your lists are the same.
            </p>
          </section>
          <section id="calendar" className="card stack">
            <h2 className="m0">📅 Calendar feed</h2>
            <p className="small muted m0">Birthdays and list dates you can see, in your phone&apos;s calendar. Keep the link to yourself.</p>
            {user.calendar_token ? (
              <>
                <div className="row nowrap">
                  <input readOnly value={`${await siteOrigin()}/calendar/${user.calendar_token}.ics`} aria-label="Calendar link" />
                  <CopyButton text={`/calendar/${user.calendar_token}.ics`} />
                </div>
                <form action={resetCalendarLink}><input type="hidden" name="reset" value="1" /><SubmitButton className="btn small ghost" confirm="The old link stops working. Sure?">New link</SubmitButton></form>
              </>
            ) : (
              <form action={resetCalendarLink}><SubmitButton className="btn small secondary">Turn on calendar feed</SubmitButton></form>
            )}
          </section>
          <section id="export" className="card stack">
            <h2 className="m0">📦 Download your lists</h2>
            <p className="small muted m0">Every list you manage, with all its wishes. Open the spreadsheet in Excel, Numbers or Google Sheets, or import it into another list here.</p>
            <div className="row gap-6">
              <a className="btn small secondary" href="/export?format=csv" download>Spreadsheet (CSV)</a>
              <a className="btn small ghost" href="/export?format=json" download>JSON</a>
            </div>
          </section>
          <form action={saveAccount} className="card stack">
            <h2>You</h2>
            <div className="form-grid">
              <label>Name<input name="name" defaultValue={user.name} required /></label>
              <label>Birthday<input name="birthday" type="date" defaultValue={primary?.birthday ?? ""} /></label>
            </div>
            <p className="small muted m0">{user.email}</p>
            <ProfileDetailsFields p={primary} />
            <div><p className="small fw-600 mb-6">Avatar ({collection.length} rolled)</p><AvatarPicker value={user.avatar} collection={collection} /></div>
            <div><p className="small fw-600 mb-6">Theme</p><ThemePicker value={user.theme} /></div>
            <SubmitButton className="btn">Save</SubmitButton>
          </form>
        </>
      )}

      {tab === "profiles" && (
        <>
          <section className="card stack">
            <h2>Profiles you manage</h2>
            <p className="small muted m0">Kids (or pets, or grandparents!) who don&apos;t need their own login. Their lists show up for your families, and you see who&apos;s buying what so you can coordinate.</p>
            {others.map((p) => (
              <ProfileCard key={p.id} p={p} open={editId === p.id || (rolled !== undefined && p.avatar === rolled)} rolled={rolled} collection={collection} canDelete golden={user.bonus_rolls} note={p.linked_user_id ? "secret lists, hidden from them" : undefined} />
            ))}
            <details className="card" open={others.length === 0}>
              <summary>Add a profile</summary>
              <form action={saveProfile} className="stack">
                <div className="form-grid">
                  <label>Name<input name="name" required placeholder="Maya" /></label>
                  <label>Birthday (helps with gift ideas)<input name="birthday" type="date" /></label>
                </div>
                <ProfileDetailsFields />
                <AvatarPicker value="goose" collection={collection} />
                <SubmitButton className="btn">Add profile</SubmitButton>
              </form>
            </details>
          </section>
          {familyKids.length > 0 && (
            <section className="card stack">
              <h2>Kids in your families</h2>
              <p className="small muted m0">Anyone in the family can fix a kid&apos;s name, birthday or critter.</p>
              {familyKids.map((p) => (
                <ProfileCard key={p.id} p={p} open={editId === p.id} collection={collection} note={`managed by ${p.owner_name}`} />
              ))}
            </section>
          )}
        </>
      )}

      {tab === "alerts" && (
        <>
          <form action={saveAlerts} className="card stack">
            <h2 className="m0">🔔 How you hear about things</h2>
            <p className="small muted m0">Everything always shows up on the <Link href="/notifications">Alerts</Link> page. You can also get each alert by email or as a notification on your phone or computer.</p>
            <label className="inline">
              <input type="checkbox" name="alert_email" defaultChecked={!!user.alert_email} disabled={!mailEnabled()} /> Email me alerts at {user.email}
            </label>
            {!mailEnabled() && <p className="tiny muted m0">Email isn&apos;t set up on this server yet{user.is_admin ? <>. Set it up in <Link href="/settings?tab=admin#email">Server</Link>.</> : ", so ask whoever runs Wishes."}</p>}
            {!mailEnabled() && user.alert_email ? <input type="hidden" name="alert_email" value="1" /> : null}
            <label className="inline"><input type="checkbox" name="alert_push" defaultChecked={!!user.alert_push} /> Send alerts to devices I turned on below</label>
            <label className="inline"><input type="checkbox" name="alert_new_wishes" defaultChecked={!!user.alert_new_wishes} /> Tell me when family members add new wishes</label>
            <SubmitButton className="btn">Save</SubmitButton>
          </form>
          <section className="card stack">
            <h2 className="m0">📱 This device</h2>
            <p className="small muted m0">Turn alerts on separately on each phone, tablet or computer. {pushDeviceCount(user.id) > 0 && `On for ${pushDeviceCount(user.id)} device${pushDeviceCount(user.id) === 1 ? "" : "s"} so far.`}</p>
            <PushToggle publicKey={await vapidPublicKey()} />
            <form action={sendTestAlert}><SubmitButton className="btn small secondary">Send me a test alert</SubmitButton></form>
          </section>
        </>
      )}

      {tab === "security" && (
        <>
          <SecurityPanel user={user} />
          <section id="api-keys" className="card stack">
            <h2 className="m0">🔌 Connected apps</h2>
            <p className="small muted m0">
              An API key lets another app, like Den Duty or an AI assistant such as Claude, work with Wishes for you. Pick
              what each key can do: add wishes to your kids&apos; lists (they wait for your OK, just like kid mode), read the
              lists you can see, or also claim and mark things bought. A key never sees more than you do, so your own
              surprises stay safe. Keep keys to yourself, and revoke one if it ever leaks.
            </p>
            {listApiTokens(user.id).map((t) => (
              <div key={t.id} className="row gap-8">
                <div className="grow">
                  <strong>{t.name}</strong>
                  <div className="tiny muted">{t.scopes.split(",").map((sc) => SCOPE_LABELS[sc as Scope] ?? sc).join(" · ")}</div>
                  <div className="tiny muted">Made <When at={t.created_at} /> · {t.last_used_at ? <>last used <When at={t.last_used_at} time /></> : "not used yet"}</div>
                </div>
                <form action={revokeApiKey}>
                  <input type="hidden" name="token_id" value={t.id} />
                  <SubmitButton className="btn small danger" confirm="Apps using this key stop working. Sure?">Revoke</SubmitButton>
                </form>
              </div>
            ))}
            <ApiKeyMaker />
            <p className="tiny muted m0">
              How apps use it: <code>docs/api.md</code> in the Wishes code, or the machine-readable spec at{" "}
              <a href="/api/v1/openapi.json">/api/v1/openapi.json</a>. To connect Claude, see <code>mcp/README.md</code>.
            </p>
          </section>
        </>
      )}
      {tab === "admin" && user.is_admin ? (
        <AdminPanel
          me={user}
          reset={typeof sp.reset_token === "string" && sp.reset_token ? { userId: Number(sp.reset_user), link: `${await siteOrigin()}/reset/${sp.reset_token}` } : undefined}
        />
      ) : null}
    </div>
  );
}
