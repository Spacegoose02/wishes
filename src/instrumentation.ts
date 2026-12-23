// Background jobs, swept hourly: yearly lists rolling forward, week-before event reminders,
// nudges about old claims never marked bought, clearing unused photos, nightly backups,
// periodic price checks for deal alerts (off when PRICE_CHECK_HOURS=0), and copying store photos.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const hours = Number(process.env.PRICE_CHECK_HOURS ?? 24);
  const { refreshPrices } = await import("./lib/prices");
  const { rollYearlyLists } = await import("./lib/lists");
  const { sendEventReminders, sendClaimNudges } = await import("./lib/reminders");
  const { nightlyBackup } = await import("./lib/backup");
  const { cacheStorePhotos } = await import("./lib/photos");
  const { sweepUploads } = await import("./lib/uploadsweep");
  const job = (name: string, fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      console.error(`${name} failed`, e);
    }
  };
  const { run } = await import("./lib/db");
  const tick = () => {
    job("expired sessions", () => run("DELETE FROM sessions WHERE expires_at <= unixepoch()"));
    job("yearly list roll", rollYearlyLists);
    job("event reminders", sendEventReminders);
    job("claim nudges", sendClaimNudges);
    // Unused photos go before the backup, so it doesn't carry them.
    job("unused photos", () => {
      if (new Date().getHours() === 3) sweepUploads();
    });
    job("nightly backup", () => nightlyBackup());
    if (hours) refreshPrices().catch((e) => console.error("price refresh failed", e));
  };
  setTimeout(tick, 60_000);
  setInterval(tick, 60 * 60_000); // each item is re-checked every PRICE_CHECK_HOURS
  // New wishes' store photos are copied onto the server within a few minutes.
  const photos = () => cacheStorePhotos().catch((e) => console.error("photo copy failed", e));
  setTimeout(photos, 90_000);
  setInterval(photos, 5 * 60_000);
}
