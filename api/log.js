// Records one usage event for the admin dashboard (app opened, a song opened, or a script picked).
// Runs on Vercel, which adds the visitor's country, region and city from the connection.
// The IP address itself is never stored.

const SUPABASE_URL = "https://impsslvlluihsfharioo.supabase.co";
// The public (anon) key, the same one the app uses; it can only call log_app_event here.
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImltcHNzbHZsbHVpaHNmaGFyaW9vIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NzMyODUsImV4cCI6MjA4ODE0OTI4NX0.WFTJHpy2qC8CIl7oEW2NhT6A3JIKC6-T07F4S6ngGRQ";

const text = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const header = (req, name, max) => {
  const v = req.headers[name];
  if (!v) return null;
  try {
    return text(decodeURIComponent(Array.isArray(v) ? v[0] : v), max);
  } catch {
    return null;
  }
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).end();
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || !["open", "song", "script"].includes(body.kind)) {
    res.status(400).end();
    return;
  }

  // Robots that run the page anyway are not counted (the app skips the ones it can tell).
  const agent = String(req.headers["user-agent"] || "");
  if (/bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit/i.test(agent)) {
    res.status(204).end();
    return;
  }

  const row = {
    p_kind: body.kind,
    p_mode: text(body.mode, 20),
    p_device: text(body.device, 20),
    p_os: text(body.os, 20),
    p_browser: text(body.browser, 20),
    p_script: text(body.script, 20),
    p_song: text(body.song, 80),
    p_visitor: text(body.visitor, 40),
    p_country: header(req, "x-vercel-ip-country", 4),
    p_region: header(req, "x-vercel-ip-country-region", 40),
    p_city: header(req, "x-vercel-ip-city", 60),
  };

  try {
    await fetch(`${SUPABASE_URL}/rest/v1/rpc/log_app_event`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify(row),
    });
  } catch {
    // Usage numbers are nice to have; never let them get in the way.
  }
  res.status(204).end();
}
