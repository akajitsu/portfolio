import Image from "next/image";
import { gameCategories, games, gamesIntro } from "@/explore/data/games";
import { cn } from "@/explore/lib/utils";

/**
 * "Games I love", from the portfolio's own list (src/data/games.ts): every
 * game in each of its categories, with its artwork and genre. In the
 * universe the same games float around the Creative World; a card there
 * opens the About panel at its game (`focus` is its slug).
 */
export default function GamesContent({ focus }: { focus?: string }) {
  return (
    <section id="about-games" aria-labelledby="about-games-title" className="scroll-mt-4">
      <p className="astra-eyebrow">
        {games.length} worlds <span aria-hidden="true">·</span> {gameCategories.length} constellations
      </p>
      <h3 id="about-games-title" className="mt-2 font-display text-xl font-bold text-cream">
        Games I love
      </h3>
      <p className="mt-2 text-sm italic leading-relaxed text-cream/60">{gamesIntro}</p>

      {gameCategories.map((category) => (
        <section key={category.id} aria-labelledby={`games-${category.id}`} className="mt-7">
          <h4 id={`games-${category.id}`} className="astra-eyebrow text-gold">
            {category.title}
          </h4>
          <p className="mt-1 text-[0.8rem] italic text-cream/55">{category.blurb}</p>
          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4">
            {category.games.map((game) => (
              <li key={game.slug} id={`game-${game.slug}`} className={cn("astra-game scroll-mt-24", focus === game.slug && "astra-game--focus")}>
                <div className="astra-game__art">
                  {game.art ? (
                    <Image src={game.art} alt="" width={460} height={215} sizes="(min-width: 640px) 230px, 45vw" className="h-full w-full object-cover" />
                  ) : (
                    <span aria-hidden="true" className="astra-game__noart">
                      {game.name}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-sm leading-tight text-cream">{game.name}</p>
                <p className="text-[0.7rem] text-cream/50">{game.genre}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
