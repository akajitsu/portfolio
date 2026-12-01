import { gameCategories as portfolioCategories, gamesIntro } from "@/data/games";
import type { Game, GameCategory } from "@/explore/types/portfolio";

// The universe reads the portfolio's games (src/data/games.ts): add one there
// and it appears in both experiences. Each gets a slug, for linking from a
// floating card in the universe to its place in the About panel.

export type GameEntry = Game & { slug: string; category: string };

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const gameCategories: (Omit<GameCategory, "games"> & { games: GameEntry[] })[] = portfolioCategories.map((c) => ({
  ...c,
  games: c.games.map((g) => ({ ...g, slug: slugify(g.name), category: c.id })),
}));

export const games: GameEntry[] = gameCategories.flatMap((c) => c.games);
export const gameBySlug = (slug: string) => games.find((g) => g.slug === slug);

export { gamesIntro };
