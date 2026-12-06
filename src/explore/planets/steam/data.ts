import { useEffect } from "react";
import { create } from "zustand";
import type { SteamResult } from "@/lib/steam/types";

// ─── The Steam Planet's data, from /api/steam/* ──────────────────────────────
// Each part of the profile is asked for once (when a hall that shows it is
// near or open) and kept for the visit; a failed or busy answer can be asked
// again. The server reads Steam — the page never sees an API key.

type Entry = { loading: boolean; result: SteamResult<unknown> | null; at: number };

const useSteamStore = create<Record<string, Entry>>(() => ({}));

/** Kept answers are good for this long on the page (the server keeps its own). */
const FRESH = 5 * 60_000;

/** Asks the server for a part of the profile ("profile", "library", "achievements/1245620"…), unless it's fresh or on its way. */
export function loadSteam(path: string, { force = false } = {}) {
  const now = Date.now();
  const e = useSteamStore.getState()[path];
  if (e?.loading) return;
  if (!force && e?.result && (e.result.ok || e.result.reason === "no-key" || e.result.reason === "private" || e.result.reason === "not-found") && now - e.at < FRESH) return;
  useSteamStore.setState({ [path]: { loading: true, result: e?.result ?? null, at: e?.at ?? 0 } });
  fetch(`/api/steam/${path}`, { headers: { accept: "application/json" } })
    .then(async (res) => {
      const body = (await res.json().catch(() => null)) as SteamResult<unknown> | null;
      return body && typeof body === "object" && "ok" in body ? body : ({ ok: false, reason: "unavailable", message: "The server's answer couldn't be read." } as const);
    })
    .catch(() => ({ ok: false, reason: "unavailable", message: "Couldn't reach the server." }) as const)
    .then((result) => useSteamStore.setState({ [path]: { loading: false, result, at: Date.now() } }));
}

/** A part of the profile: asked for when first used; `result` null until the first answer. */
export function useSteam<T>(path: string | null) {
  useEffect(() => {
    if (path) loadSteam(path);
  }, [path]);
  const entry = useSteamStore((s) => (path ? s[path] : undefined));
  return { loading: !entry || entry.loading, result: (entry?.result ?? null) as SteamResult<T> | null, retry: () => path && loadSteam(path, { force: true }) };
}

/** Reads a part already asked for, without asking (for the 3D halls). */
export function useSteamKept<T>(path: string) {
  const entry = useSteamStore((s) => s[path]);
  const r = entry?.result as SteamResult<T> | null | undefined;
  return r && r.ok ? r.data : null;
}

/** For the browser tests (only with ?debug): put an answer in as if the server had given it. */
export function injectSteam(path: string, result: SteamResult<unknown>) {
  useSteamStore.setState({ [path]: { loading: false, result, at: Date.now() } });
}
