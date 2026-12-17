/*
 * Easy-to-read English spelling for people who read no Indian language.
 *
 * Worked out from the Roman (ITRANS) lyrics when a song is shown. It is for reading only:
 * it drops distinctions such as T/t and N/n, so never save it or convert from it.
 */

const VOWELS = ["R^i", "R^I", "ai", "au", "^e", "^o", "A", "I", "U", "a", "i", "u", "e", "o"];
const CONSONANTS = [
  "j~n", "kSh", "chh", "Ch", "ch", "kh", "gh", "jh", "Th", "Dh", "th", "dh", "ph", "bh", "zh", "Sh", "sh",
  "~N", "~n", "k", "g", "j", "T", "D", "N", "t", "d", "n", "p", "b", "m", "y", "r", "R", "l", "L", "v", "s", "h",
];
const SOUNDS = [...VOWELS, ...CONSONANTS, "M", "H"].sort((a, b) => b.length - a.length);

const SPELLING = {
  A: "aa", I: "ee", U: "oo", "^e": "e", "^o": "o", "R^i": "ri", "R^I": "ree", au: "ow",
  "j~n": "gny", kSh: "ksh", chh: "ch", Ch: "ch", Sh: "sh", Th: "th", Dh: "dh",
  T: "t", D: "d", N: "n", R: "r", L: "l", H: "h",
};
/* A vowel at the end of a longer word: English readers say "a", "i" and "u" long there anyway. */
const AT_END = { A: "a", I: "i", U: "u", e: "ay", "^e": "eh" };

function split(word) {
  const sounds = [];
  for (let i = 0; i < word.length;) {
    const sound = SOUNDS.find((s) => word.startsWith(s, i)) ?? word[i];
    sounds.push(sound);
    i += sound.length;
  }
  return sounds;
}

function spellWord(word) {
  const s = split(word);
  const syllables = s.filter((x) => VOWELS.includes(x)).length;

  return s.map((x, i) => {
    const prev = s[i - 1];
    const next = s[i + 1];

    if (VOWELS.includes(x)) {
      if (x === "ai" && next === "y" && s[i + 2] === "y") return "ay";
      if (!next && x in AT_END && (syllables > 1 || x.endsWith("e"))) return AT_END[x];
    }
    if (x === "ch" && ["ch", "chh", "Ch"].includes(next)) return "";
    /* Tamil RR is sung "tr" and nR "ndr". */
    if (x === "R" && next === "R") return "t";
    if (x === "R" && prev === "n") return "dr";
    if (x === "~N") return /^[gk]/.test(next) ? "n" : "ng";
    if (x === "~n") return VOWELS.includes(next) ? "ny" : "n";
    if (x === "M") return next && !/^[pbmsShvyrl]/.test(next) ? "n" : "m";
    if (x === "v" && ["s", "sh", "Sh", "t", "d", "dh"].includes(prev)) return "w";
    return SPELLING[x] ?? x;
  }).join("");
}

export function toEasyEnglish(roman) {
  return (roman || "")
    .split("\n")
    .map((line) =>
      line
        .replace(/(?<=[A-Za-z])\.a(?=[A-Za-z])/g, "'")
        .replace(/[A-Za-z~^]+/g, spellWord)
        .replace(/[a-z]/, (c) => c.toUpperCase())
    )
    .join("\n");
}
