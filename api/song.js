/* global process */
// Gives the live app one song's text at a time (GET /api/song?code=Ayyappa_015).
// The database holds the text back from the public key; this server asks for it with the
// private LYRICS_KEY (set in Vercel's settings, never sent to the browser). The database
// limits how many different songs one connection can open, and refuses known robots here.
import { createHash } from "node:crypto";
import { scramble } from "../src/scramble.js";

const SUPABASE_URL = "https://impsslvlluihsfharioo.supabase.co";
// The public (anon) key, the same one the app uses.
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImltcHNzbHZsbHVpaHNmaGFyaW9vIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NzMyODUsImV4cCI6MjA4ODE0OTI4NX0.WFTJHpy2qC8CIl7oEW2NhT6A3JIKC6-T07F4S6ngGRQ";

const ROBOTS = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|python|curl|wget|httpclient|scrapy|go-http|java\/|okhttp|axios|node-fetch|undici|postman|insomnia|phantomjs|puppeteer|playwright|selenium/i;

const send = (res, status, body) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(body);
};

export default async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Not allowed" });

  const key = process.env.LYRICS_KEY;
  if (!key) return send(res, 503, { error: "Songs are not available right now." });

  const agent = String(req.headers["user-agent"] || "");
  if (!agent || ROBOTS.test(agent)) return send(res, 403, { error: "Not allowed" });

  const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
  if (!/^[\w .()-]{1,80}$/.test(code)) return send(res, 400, { error: "Unknown song" });

  // The connection, as a fingerprint only: the IP address itself is never stored.
  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const client = createHash("sha256").update(`${ip}|${key}`).digest("hex").slice(0, 40);

  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/song_text`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify({ p_code: code, p_key: key, p_client: client }),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data) return send(res, 502, { error: "Songs are not available right now." });
    if (data.limited) return send(res, 429, { error: "Too many songs have been opened from this network today. Please try again later." });
    if (data.missing) return send(res, 404, { error: "This song is not available." });
    // Scrambled, so the browser's developer tools do not show the text (see src/scramble.js).
    return send(res, 200, { s: scramble(data.lyrics) });
  } catch {
    return send(res, 502, { error: "Songs are not available right now." });
  }
}
