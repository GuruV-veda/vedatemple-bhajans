import React, { useEffect, useState, useRef } from "react";
import { supabase } from "./supabase";
import { toEasyEnglish } from "./easyEnglish";
import { unscramble } from "./scramble";
import { Analytics } from "@vercel/analytics/react"

/* Public half of the key the admin app signs new-song notifications with. */
const VAPID_PUBLIC_KEY = "BER0sB2jTKhA5pq6Tn2Qyf8I7jiiO0ByXiZijDqkFo9_jI0DLnMkIe_MTZXMke-GNd6kZkDnlpChPoOTuL3QHis";

/* One song's text from /api/song. A dropped connection or a server hiccup is tried again
   twice before giving up; a refusal (limit reached, song missing) is not. */
const NO_CONNECTION = "Could not reach the server. Check the connection and tap Try again.";
const fetchSongText = async (code) => {
for (let attempt = 0; ; attempt++) {
let r;
try {
r = await fetch(`/api/song?code=${encodeURIComponent(code)}`);
} catch {
r = null;
}
if (r && r.status < 500) {
const d = await r.json().catch(() => ({}));
if (r.ok && d.s) return unscramble(d.s);
throw new Error(d.error || "Could not open this song. Please try again.");
}
if (attempt >= 2) throw new Error(r ? "Songs are not available right now. Please try again." : NO_CONNECTION);
await new Promise((done) => setTimeout(done, 700 * (attempt + 1)));
}
};

/* Song details the list needs. The text of a song is fetched one at a time from /api/song when it is opened. */
const SONG_COLUMNS = "id,code,slug,title,origin_language,status,created_at,audio,author,source,tags,deity_id,deities(name)";

/* Usage numbers for the admin dashboard: browser or installed app, device, system, browser.
   No name or account; "visitor" is a random id kept on this device, only to count devices.
   The location is added by /api/log from Vercel's own headers. */
const usage = (() => {
if (typeof window === "undefined") return null;
const ua = navigator.userAgent;
/* Robots (search engines, link previews, test tools) are not counted. */
if (navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|bingpreview|phantomjs|puppeteer|playwright/i.test(ua)) return null;
const ipad = /ipad/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
const os = /android/i.test(ua) ? "Android" : /iphone|ipod/i.test(ua) || ipad ? "iOS" : /windows/i.test(ua) ? "Windows"
: /cros/i.test(ua) ? "ChromeOS" : /mac os/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "Other";
const device = ipad || (/android/i.test(ua) && !/mobile/i.test(ua)) || /tablet/i.test(ua) ? "Tablet"
: /mobi|iphone|ipod|android/i.test(ua) ? "Phone" : "Desktop";
const browser = /edg\//i.test(ua) ? "Edge" : /samsungbrowser/i.test(ua) ? "Samsung" : /opr\/|opera/i.test(ua) ? "Opera"
: /firefox|fxios/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "Other";
const mode = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true ? "app" : "browser";
let visitor = null;
try {
visitor = localStorage.getItem("usageId");
if (!visitor) {
visitor = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();
localStorage.setItem("usageId", visitor);
}
} catch { /* private mode: count without a device id */ }
return { mode, device, os, browser, visitor };
})();

const logUsage = (kind, extra = {}) => {
if (!usage || /^(localhost|127\.|192\.168\.)/.test(window.location.hostname)) return;
const body = JSON.stringify({ kind, ...usage, ...extra });
try {
if (navigator.sendBeacon?.("/api/log", new Blob([body], { type: "application/json" }))) return;
} catch { /* fall back to fetch */ }
fetch("/api/log", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
};

function App() {

const containerRef = useRef(null);
const audioRef = useRef(null);

const [songs, setSongs] = useState([]);
const [deities, setDeities] = useState([]);
const [tags, setTags] = useState([]);
const [playlists, setPlaylists] = useState([]);

const [selectedSong, setSelectedSong] = useState(null);

const [searchTerm, setSearchTerm] = useState("");
const [selectedDeity, setSelectedDeity] = useState("");
const [selectedTag, setSelectedTag] = useState("");
const [selectedPlaylist, setSelectedPlaylist] = useState("");
/* How the song list is sorted: "" (usual order), "title" (A–Z) or "number". Remembered on this device. */
const [sortBy, setSortBy] = useState(() => {
try { return localStorage.getItem("sortBy") || ""; } catch { return ""; }
});
const changeSort = (value) => {
setSortBy(value);
try { localStorage.setItem("sortBy", value); } catch { /* private mode: just not remembered */ }
};

const [loading, setLoading] = useState(false);

const [viewLanguage, setViewLanguage] = useState("easy");
const [fontSize, setFontSize] = useState(24);
const [isFullscreen, setIsFullscreen] = useState(false);

const [audioSrc, setAudioSrc] = useState("");
const [linkNote, setLinkNote] = useState("");

/* Install / Open in app, shown only when the page is open in a browser, not in the installed app. */
const inApp =
typeof window !== "undefined" &&
(window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true);
const isIOS = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
const isAndroid = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);
const [installPrompt, setInstallPrompt] = useState(null);
const [isInstalled, setIsInstalled] = useState(false);
const [installHelp, setInstallHelp] = useState(false);

/* New-song notifications. iPhone and iPad allow them only in the installed app. */
const pushSupported =
typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const [alertsOn, setAlertsOn] = useState(false);
const [alertNote, setAlertNote] = useState("");

/* The page blocks copying; this lets only the Copy link button through. */
const allowCopyRef = useRef(false);
/* A shared link (?song=Ayyappa_015) is opened once, when the songs first load. */
const linkOpenedRef = useRef(false);

const langShort = {
easy: "EASY",
roman: "ROM",
tamil: "TAM",
telugu: "TEL",
kannada: "KAN",
malayalam: "MAL",
devanagari: "SANS"
};
const lyricsRef = useRef(null);

/* Song text already fetched this visit, by code, and which song is open now. */
const lyricsCache = useRef(new Map());
const openCodeRef = useRef(null);
const [lyricsNote, setLyricsNote] = useState("");

/* Load Initial Data */

useEffect(() => {
fetchSongs();
fetchDeities();
fetchPlaylists();
logUsage("open");
}, []);

/* Install prompt (Chrome, Edge, Android) and whether the app is already installed */
useEffect(() => {
if (inApp) return;
const onPrompt = (e) => {
e.preventDefault();
setInstallPrompt(e);
};
const onInstalled = () => {
setInstallPrompt(null);
setIsInstalled(true);
};
window.addEventListener("beforeinstallprompt", onPrompt);
window.addEventListener("appinstalled", onInstalled);
navigator.getInstalledRelatedApps?.()
.then((apps) => { if (apps.length) setIsInstalled(true); })
.catch(() => {});
return () => {
window.removeEventListener("beforeinstallprompt", onPrompt);
window.removeEventListener("appinstalled", onInstalled);
};
}, []);

const installApp = async () => {
if (installPrompt) {
installPrompt.prompt();
const { outcome } = await installPrompt.userChoice;
if (outcome === "accepted") setInstallPrompt(null);
} else {
setInstallHelp((v) => !v);
}
};

/* Whether this device already gets new-song notifications */
useEffect(() => {
if (!pushSupported) return;
navigator.serviceWorker.ready
.then((reg) => reg.pushManager.getSubscription())
.then((sub) => {
const on = !!sub && Notification.permission === "granted";
setAlertsOn(on);
/* Saved again each visit, in case it was not saved before or the browser renewed it. */
if (on) {
const { endpoint, keys } = sub.toJSON();
supabase.rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth }).then(() => {}, () => {});
}
})
.catch(() => {});
}, []);

const toggleAlerts = async () => {
setAlertNote("");
if (!pushSupported) {
setAlertNote(isIOS
? "To get new-song notifications on iPhone or iPad, install the app first (Share, then Add to Home Screen) and open it from the Home Screen."
: "This browser cannot show notifications.");
return;
}
try {
const reg = await navigator.serviceWorker.ready;
if (alertsOn) {
const sub = await reg.pushManager.getSubscription();
if (sub) {
await supabase.rpc("remove_push_subscription", { p_endpoint: sub.endpoint });
await sub.unsubscribe();
}
setAlertsOn(false);
setAlertNote("Notifications are off.");
return;
}
const permission = await Notification.requestPermission();
if (permission !== "granted") {
setAlertNote("Notifications are blocked. Allow them for this site in the browser's settings, then try again.");
return;
}
const sub =
(await reg.pushManager.getSubscription()) ||
(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VAPID_PUBLIC_KEY }));
const { endpoint, keys } = sub.toJSON();
const { error } = await supabase.rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
if (error) throw error;
setAlertsOn(true);
setAlertNote("You will be told when new songs are added.");
} catch (e) {
setAlertNote("Could not turn on notifications. Please try again later.");
console.error(e);
}
};

/* The link to open: the page as it is now, so an open song stays open. */
const openInAppHref = () => {
const here = window.location.href;
if (!isAndroid) return here;
/* Android hands an intent link to the installed app, falling back to the page itself. */
const url = new URL(here);
return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;S.browser_fallback_url=${encodeURIComponent(here)};end`;
};

/* Prevent Copy / Right Click */
useEffect(() => {

  const preventCopy = (e) => {
    if (allowCopyRef.current) return;
    e.preventDefault();
  };

  document.addEventListener("copy", preventCopy);
  document.addEventListener("cut", preventCopy);
  document.addEventListener("contextmenu", preventCopy);

  return () => {
    document.removeEventListener("copy", preventCopy);
    document.removeEventListener("cut", preventCopy);
    document.removeEventListener("contextmenu", preventCopy);
  };

}, []);

/# Scross Lyrics */
useEffect(() => {
  if (selectedSong && lyricsRef.current) {
    lyricsRef.current.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }
}, [selectedSong]);


/* Fetch Deities */

const fetchDeities = async () => {
const { data } = await supabase
.from("deities")
.select("id,name")
.order("name");

setDeities(data || []);
};

/* Fetch Songs */

const fetchSongs = async () => {

setLoading(true);

const { data } = await supabase
.from("songs")
.select(SONG_COLUMNS)
.eq("status", "published")
.order("title");

setSongs(data || []);

if (!linkOpenedRef.current) {
linkOpenedRef.current = true;
const code = new URLSearchParams(window.location.search).get("song");
const linked = code && (data || []).find((s) => s.code === code);
if (linked) loadSong(linked);
}

const allTags = (data || []).flatMap((s) => {
if (!s.tags) return [];
if (Array.isArray(s.tags)) return s.tags;
return s.tags.split(",").map((t) => t.trim());
});

const uniqueTags = [...new Set(allTags)];

setTags(uniqueTags);
setLoading(false);
};

/* Fetch Playlists */

const fetchPlaylists = async () => {

const { data } = await supabase
.from("playlists")
.select("*")
.order("name");

setPlaylists(data || []);
};

/* Playlist Loader */

const loadPlaylist = async (playlistId) => {

setSelectedPlaylist(playlistId);

if (!playlistId) {
fetchSongs();
return;
}

setLoading(true);

const { data } = await supabase
.from("playlist_songs")
.select(`songs!inner(${SONG_COLUMNS})`)
.eq("playlist_id", playlistId)
.eq("songs.status", "published")
.order("position");

const playlistSongs = (data || []).map((row) => row.songs);

setSongs(playlistSongs);
setLoading(false);
};

/* Select Song */

/* Easy view first when there is Roman text, else the song's first script. */
const pickLanguage = (lyrics) => {
if (lyrics?.roman) setViewLanguage("easy");
else setViewLanguage(Object.keys(lyrics || {})[0] || "roman");
};

const loadSong = (song) => {

const cached = lyricsCache.current.get(song.code);
openCodeRef.current = song.code;
setSelectedSong(cached ? { ...song, lyrics: cached } : song);
setLinkNote("");
setLyricsNote("");
if (song?.code) logUsage("song", { song: song.code });

/* Keep the address bar on this song's link. */
if (song?.code) {
const url = new URL(window.location.href);
url.searchParams.set("song", song.code);
window.history.replaceState(null, "", url);
}

pickLanguage(cached || song.lyrics);

if (!cached && song?.code) {
fetchSongText(song.code)
.then((lyrics) => {
lyricsCache.current.set(song.code, lyrics);
if (openCodeRef.current !== song.code) return;
setSelectedSong((prev) => (prev?.code === song.code ? { ...prev, lyrics } : prev));
pickLanguage(lyrics);
})
.catch((e) => {
if (openCodeRef.current === song.code) setLyricsNote(e.message);
});
}

setFontSize(24);

if (song.audio !== audioSrc) {
setAudioSrc(song.audio || "");
}
};

/* Share a song */

const songLink = (song) => {
const url = new URL(window.location.origin + "/");
url.searchParams.set("song", song.code);
return url.toString();
};

const showNote = (text) => {
setLinkNote(text);
setTimeout(() => setLinkNote(""), 2500);
};

const copyLink = async () => {
const link = songLink(selectedSong);
try {
await navigator.clipboard.writeText(link);
showNote("Link copied");
} catch {
/* Older browsers: copy through a hidden text box. */
const box = document.createElement("textarea");
box.value = link;
document.body.appendChild(box);
box.select();
allowCopyRef.current = true;
const done = document.execCommand("copy");
allowCopyRef.current = false;
box.remove();
showNote(done ? "Link copied" : link);
}
};

const canShare = typeof navigator !== "undefined" && !!navigator.share;

const shareLink = async () => {
try {
await navigator.share({ title: selectedSong.title, text: selectedSong.title, url: songLink(selectedSong) });
} catch (e) {
if (e?.name !== "AbortError") copyLink();
}
};

/* Next / Previous */

/* Next and previous follow the deity's list, so within a deity they go by number, also after a search. */
const shownList = () =>
browseList.some((s) => s.id === selectedSong.id) ? browseList : songs;

const nextSong = () => {
const list = shownList();
const index = list.findIndex((s) => s.id === selectedSong.id);
const next = list[index + 1];
if (next) loadSong(next);
};

const prevSong = () => {
const list = shownList();
const index = list.findIndex((s) => s.id === selectedSong.id);
const prev = list[index - 1];
if (prev) loadSong(prev);
};

/* Filtering */

/* A song's number within its deity, from its code: Ayyappa_015 is 15, shown as "15"; Murugan_003 as "03". */
const songNumber = (song) => {
const m = (song.code || "").match(/_(\d+)$/);
return m ? parseInt(m[1], 10) : null;
};
const shownNumber = (song) => {
const n = songNumber(song);
return n === null ? "" : String(n).padStart(2, "0");
};

/* Typing only digits finds songs by number: pick Ayyappa, type 15. */
const search = searchTerm.trim();
const byNumber = /^\d+$/.test(search);

const browseList = songs
.filter((song) =>
selectedDeity ? song.deity_id === selectedDeity : true
)
.filter((song) =>
selectedTag ? song.tags?.includes(selectedTag) : true
);

/* Sorting. Usually: within one deity, number order; a playlist keeps its own order.
   A–Z sorts by title. Song no. sorts by number, by deity first when no deity is picked. */
const deityName = (song) => deities.find((d) => d.id === song.deity_id)?.name || "";
const byTitle = (a, b) => (a.title || "").localeCompare(b.title || "", undefined, { sensitivity: "base" });
const bySongNumber = (a, b) => (songNumber(a) ?? 1e9) - (songNumber(b) ?? 1e9);

if (sortBy === "title")
browseList.sort(byTitle);
else if (sortBy === "number")
browseList.sort((a, b) => (selectedDeity ? 0 : deityName(a).localeCompare(deityName(b))) || bySongNumber(a, b) || byTitle(a, b));
else if (selectedDeity && !selectedPlaylist)
browseList.sort(bySongNumber);

const filteredSongs = browseList.filter((song) =>
byNumber
? songNumber(song) === parseInt(search, 10)
: (song.title || "").toLowerCase().includes(search.toLowerCase())
);





/* UI */

return (

<div ref={containerRef} style={styles.app}>

{/* Header */}

<div style={styles.headerBar}>

<h1 style={styles.header}>Aalayam Bhajans</h1>

{!inApp && isInstalled && (
<a href={openInAppHref()} target="_blank" rel="noopener" style={styles.appButton}>Open in app</a>
)}

{!inApp && !isInstalled && (installPrompt || isIOS) && (
<button onClick={installApp} style={styles.appButton}>Install app</button>
)}

{(pushSupported || isIOS) && (
<button onClick={toggleAlerts} style={alertsOn ? styles.alertsOnButton : styles.appButton} title={alertsOn ? "Turn off new-song notifications" : "Get a notification when new songs are added"}>
{alertsOn ? "🔔 Notifications on" : "🔔 Notify me of new songs"}
</button>
)}

</div>

{alertNote && <div style={styles.installHelp}>{alertNote}</div>}

{installHelp && (
<div style={styles.installHelp}>
To install on iPhone or iPad: tap the Share button <strong>(□↑)</strong>, then <strong>Add to Home Screen</strong>.
</div>
)}

<div style={isFullscreen ? styles.containerFullscreen : styles.container}>

{/* Sidebar */}

{!isFullscreen && (

<div style={styles.sidebar}>

<input
type="text"
placeholder="Search songs or song no..."
value={searchTerm}
onChange={(e) => setSearchTerm(e.target.value)}
style={styles.input}
/>

<div style={styles.filterBar}>

<select
value={selectedDeity}
onChange={(e) => setSelectedDeity(e.target.value)}
style={styles.select}
>

<option value="">Deity</option>

{deities.map((d) => (

<option key={d.id} value={d.id}>
{d.name}
</option>

))}

</select>

<select
value={selectedTag}
onChange={(e) => setSelectedTag(e.target.value)}
style={styles.select}
>

<option value="">Tags</option>

{tags.map((tag) => (

<option key={tag}>{tag}</option>

))}

</select>

</div>

<select
value={selectedPlaylist}
onChange={(e) => loadPlaylist(e.target.value)}
style={styles.select}
>

<option value="">Playlist</option>

{playlists.map((p) => (

<option key={p.id} value={p.id}>
{p.name}
</option>

))}

</select>

<select
value={sortBy}
onChange={(e) => changeSort(e.target.value)}
style={styles.select}
aria-label="Sort songs"
>

<option value="">Sort: {selectedPlaylist ? "playlist order" : "default"}</option>
<option value="title">Sort: A–Z</option>
<option value="number">Sort: song no.</option>

</select>

<div style={styles.songList}>

{filteredSongs.map((song) => (

<div
key={song.id}
style={styles.songItem}
onClick={() => loadSong(song)}
>

<div style={{fontWeight:"bold", color: "#120ef8" }}>
{shownNumber(song) && <span style={styles.songNumber}>{shownNumber(song)}</span>}
{song.title}
</div>

<small style={{font:"16px TimesNewRoman", color: "#ce5555", fontStyle: "italic",marginTop: "4px", display: "block" }}>
{song.deities?.name}
</small>

</div>

))}

</div>

</div>

)}

{/* Content */}

<div style={styles.content}>

{loading && <p>Loading songs...</p>}

{!loading && selectedSong && (

<>

<h2>{selectedSong.title}</h2>

<p>
<strong>Deity:</strong> {selectedSong.deities?.name}
{shownNumber(selectedSong) && <> &nbsp; <strong>No.</strong> {shownNumber(selectedSong)}</>}
</p>

{selectedSong.code && (
<div style={styles.shareBar}>
<button onClick={copyLink} style={styles.shareButton}>Copy link</button>
{canShare && <button onClick={shareLink} style={styles.shareButton}>Share</button>}
{linkNote && <span style={styles.linkNote}>{linkNote}</span>}
</div>
)}

<div style={styles.languageBar}>

<button
onClick={() => {
setIsFullscreen(!isFullscreen);
if (!isFullscreen) setFontSize(42);
}}
style={styles.langButton}
>

{isFullscreen ? "Exit Full" : "Full"}

</button>

{[
...(selectedSong.lyrics?.roman ? ["easy"] : []),
...Object.keys(selectedSong.lyrics || {})
].map((lang) => (

<button
key={lang}
onClick={() => {
setViewLanguage(lang);
if (lang !== viewLanguage) logUsage("script", { script: lang, song: selectedSong.code });
}}
style={{
...styles.langButton,
backgroundColor:
viewLanguage === lang ? "#444" : "#ea580c",
color:
viewLanguage === lang ? "#fff" : "#fff"
}}
>

{langShort[lang] || lang}

</button>

))}

<button
onClick={() =>
setFontSize((prev) => Math.max(prev - 2, 16))
}
style={styles.langButton}
>

A-

</button>

<button
onClick={() =>
setFontSize((prev) => Math.min(prev + 2, 40))
}
style={styles.langButton}
>

A+

</button>

</div>

{/* Lyrics Card */}

<div
ref={lyricsRef}
style={{
...styles.lyricsCard,
maxHeight: isFullscreen ? "80vh" : "50vh"
}}
>

<pre
style={{
fontSize: `${fontSize}px`,
whiteSpace: "pre-wrap",
lineHeight: isFullscreen ? "2.2" : "1.8"
}}
>

{lyricsNote ||
(!selectedSong.lyrics ? "Loading..." :
(viewLanguage === "easy"
? toEasyEnglish(selectedSong.lyrics?.roman)
: selectedSong.lyrics?.[viewLanguage]) ||
"Lyrics not available")}

</pre>

{lyricsNote && (
<button onClick={() => loadSong(selectedSong)} style={styles.appButton}>Try again</button>
)}

</div>

{!isFullscreen && (

<div style={styles.songNav}>

<button onClick={prevSong} style={styles.navButton}>
Previous
</button>

<button onClick={nextSong} style={styles.navButton}>
Next
</button>

</div>

)}

</>

)}

{!loading && !selectedSong && (

<p>Select a song to view details.</p>

)}

</div>

</div>

{/* Sticky Audio Player */}

{audioSrc && (

<div style={styles.audioBar}>

<div style={{ fontWeight: "bold", marginBottom: "5px" }}>
{selectedSong?.title}
</div>

<audio
ref={audioRef}
controls
src={audioSrc}
style={{ width: "100%" }}
/>

</div>

)}

<Analytics />

</div>

);
}




/* Existing _ Styles */

const styles = {

app: {
fontFamily: "Arial",
padding: "15px",
paddingBottom: "120px",
background: "linear-gradient(180deg,#fff7ed,#fde68a)",
minHeight: "100vh"
},

headerBar: {
display: "flex",
flexWrap: "wrap",
alignItems: "center",
justifyContent: "center",
gap: "12px",
marginBottom: "15px"
},

appButton: {
padding: "8px 14px",
borderRadius: "20px",
border: "none",
background: "#ea580c",
color: "#fff7ed",
fontSize: "15px",
cursor: "pointer",
textDecoration: "none",
whiteSpace: "nowrap"
},

alertsOnButton: {
padding: "8px 14px",
borderRadius: "20px",
border: "1px solid #ea580c",
background: "#fff7ed",
color: "#c2410c",
fontSize: "15px",
cursor: "pointer",
whiteSpace: "nowrap"
},

installHelp: {
background: "#fff7ed",
border: "1px solid #fdba74",
borderRadius: "10px",
padding: "10px 14px",
margin: "0 0 12px",
color: "#7c2d12"
},

header: {
textAlign: "center",
marginBottom: "15px",
color: "#220cea"
},

container: {
display: "flex",
flexDirection: "column",
gap: "15px"
},

containerFullscreen: {
display: "block"
},

sidebar: {},

content: {},

input: {
width: "90%",
padding: "10px",
marginBottom: "20px",
height: "40px"
},

filterBar: {
display: "flex",
gap: "8px",
marginBottom: "10px"
},

select: {
flex: 1,
padding: "10px"
},

songList: {
maxHeight: "50vh",
overflowY: "auto",
border: "1px solid #fde68a",
padding: "10px",
borderRadius: "10px",
background:"blue-50",
},

songItem: {
padding: "12px",
borderBottom: "1px solid #f3f3f3",
cursor: "pointer",
borderRadius: "6px"
},

songNumber: {
display: "inline-block",
minWidth: "2.2em",
marginRight: "8px",
padding: "1px 6px",
borderRadius: "4px",
background: "#ea580c",
color: "#fff7ed",
textAlign: "center",
fontVariantNumeric: "tabular-nums"
},

languageBar: {
display: "flex",
flexWrap: "wrap",
gap: "8px",
margin: "10px 0"
},

langButton: {
padding: "12px 16px",
border: "none",
cursor: "pointer",
borderRadius: "20px",
fontSize: "16px"
},

lyricsCard: {
background: "white",
padding: "22px",
borderRadius: "14px",
color: "#333",
lineHeight: "1.9",
overflowY: "auto",
boxShadow: "0 6px 16px rgba(0,0,0,0.15)",
border: "2px solid #fde68a",

userSelect: "none",
WebkitUserSelect: "none",
MozUserSelect: "none",
msUserSelect: "none",
WebkitTouchCallout: "none"
},

shareBar: {
display: "flex",
flexWrap: "wrap",
alignItems: "center",
gap: "8px",
margin: "4px 0 8px"
},

shareButton: {
padding: "8px 14px",
border: "1px solid #ea580c",
borderRadius: "20px",
background: "#fff7ed",
color: "#9a3412",
cursor: "pointer",
fontSize: "15px"
},

linkNote: {
color: "#166534",
fontSize: "14px",
wordBreak: "break-all"
},

songNav: {
display: "flex",
justifyContent: "space-between",
marginTop: "10px"
},

navButton: {
padding: "10px 20px",
borderRadius: "8px",
border: "none",
cursor: "pointer"
},

audioBar: {
position: "fixed",
bottom: 0,
left: 0,
right: 0,
background: "white",
padding: "10px",
borderTop: "1px solid #ddd",
zIndex: 1000
}

};

export default App;
