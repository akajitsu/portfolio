// The chess opponent thinks here, off the main thread, so the 3D view never
// stalls while it searches.
import { bestMove, type EngineMove, type Level } from "@/explore/planets/game/chess/engine";

type Request = { id: number; fen: string; level: Level };
const reply = self as unknown as { postMessage(message: { id: number; move: EngineMove | null; error?: string }): void };

self.onmessage = (event: MessageEvent<Request>) => {
  const { id, fen, level } = event.data;
  try {
    reply.postMessage({ id, move: bestMove(fen, level) });
  } catch (err) {
    reply.postMessage({ id, move: null, error: err instanceof Error ? err.message : String(err) });
  }
};
