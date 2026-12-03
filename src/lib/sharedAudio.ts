// ─── The universe's audio context, shared with the portfolio's pages ─────────
// Browsers only let sound start from a click (Safari strictly: inside the
// click itself). The universe at /explore loads a moment after the click on
// an Explore link that takes you there, so that click starts the audio
// context here, silent, and the universe's sound engine
// (src/explore/lib/audio.ts) plays through it the moment it opens.

/** Where the universe remembers the visitor's sound settings. */
export const SOUND_STORAGE_KEY = "astra:sound:v2";

let ctx: AudioContext | null = null;
/** The universe is playing through it (it never sleeps then). */
let inUse = false;
let sleepTimer = 0;

/** The one audio context, created on first use (null where there's no Web Audio). */
export function getAudioContext(): AudioContext | null {
  if (!ctx && typeof window !== "undefined" && "AudioContext" in window) {
    try {
      ctx = new AudioContext();
    } catch {
      ctx = null;
    }
  }
  return ctx;
}

/** Whether the context already exists (so starting it needs no new one). */
export const hasAudioContext = () => ctx !== null;

export function setAudioInUse(on: boolean) {
  inUse = on;
  window.clearTimeout(sleepTimer);
}

/** Sound is on unless the visitor turned it off (the universe's setting). */
export function soundWanted() {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { on?: unknown }).on !== false : true;
  } catch {
    return true;
  }
}

/**
 * Called from the click on a link into the universe: starts (or wakes) the
 * audio context while the browser allows it. It stays silent until the
 * universe plays through it; if the universe never opens, it goes back to
 * sleep.
 */
export function primeAudio() {
  if (!soundWanted()) return;
  const c = getAudioContext();
  if (!c) return;
  void c.resume().catch(() => {});
  window.clearTimeout(sleepTimer);
  sleepTimer = window.setTimeout(() => {
    if (!inUse) void c.suspend().catch(() => {});
  }, 15000);
}
