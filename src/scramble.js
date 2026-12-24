/* Scrambles song text on its way from /api/song to the app, so the browser's developer tools
   (Network tab) show unreadable characters instead of lyrics. This is a deterrent, not
   encryption: the app has to unscramble it to show it. Used by api/song.js and App.jsx. */

const SALT_BYTES = 12;

/* A stream of bytes that depends on the salt; the same salt always gives the same stream. */
function byteStream(salt, length) {
  let x = 0x811c9dc5;
  for (const b of salt) x = Math.imul(x ^ b, 0x01000193) >>> 0;
  for (const c of "aalayam-bhajans") x = Math.imul(x ^ c.charCodeAt(0), 0x01000193) >>> 0;
  if (!x) x = 0x9e3779b9;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    out[i] = x & 0xff;
  }
  return out;
}

const toBase64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Any JSON value to a scrambled string. A fresh salt each time, so the same song never looks the same. */
export function scramble(value, salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))) {
  const data = new TextEncoder().encode(JSON.stringify(value));
  const stream = byteStream(salt, data.length);
  const out = new Uint8Array(SALT_BYTES + data.length);
  out.set(salt);
  for (let i = 0; i < data.length; i++) out[SALT_BYTES + i] = data[i] ^ stream[i];
  return toBase64(out);
}

/** The scrambled string back to the value. */
export function unscramble(text) {
  const bytes = fromBase64(text);
  const salt = bytes.subarray(0, SALT_BYTES);
  const data = bytes.subarray(SALT_BYTES);
  const stream = byteStream(salt, data.length);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ stream[i];
  return JSON.parse(new TextDecoder().decode(out));
}
