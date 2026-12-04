import TechMark from "@/explore/components/content/TechMark";
import { resumeCopy, resumeProfile } from "@/explore/data/resume";
import { skillCategories } from "@/explore/data/skills";
import { cn, isUsableLink } from "@/explore/lib/utils";

type Props = {
  /** Category id to highlight (the crystal the visitor chose). */
  selected?: string;
  /** When given, category headings become buttons (inside the 3D panel). */
  onSelect?: (id: string) => void;
  headingLevel?: 3 | 4;
};

/**
 * Skills grouped by category, each with its logo or monogram and an honest
 * level — then the soft skills (src/data/resume.ts), listed without ratings.
 */
export default function SkillsContent({ selected, onSelect, headingLevel = 3 }: Props) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="space-y-4">
      {skillCategories
        .filter((c) => c.skills.length > 0)
        .map((category) => {
          const isSelected = selected === category.id;
          const title = <Heading className="font-display text-lg font-bold text-cream">{category.title}</Heading>;
          return (
            <section key={category.id} id={`skills-${category.id}`} className={cn("astra-entry", isSelected && "astra-entry--selected")}>
              {onSelect ? (
                <button type="button" onClick={() => onSelect(category.id)} aria-current={isSelected ? "true" : undefined} className="w-full text-left">
                  {title}
                </button>
              ) : (
                title
              )}
              {category.description && <p className="mt-1 text-sm text-cream/55">{category.description}</p>}
              <ul className="mt-4 grid grid-cols-2 gap-2.5">
                {category.skills.map((skill) => {
                  const inner = (
                    <>
                      <span className="astra-seal__mark">
                        <TechMark name={skill.name} monogram={skill.monogram} className="h-[1.15rem] w-[1.15rem] text-[0.7rem]" />
                      </span>
                      {/* Names wrap between words rather than cut off ("Claude, Gemini, ChatGPT" stays whole). */}
                      <span className="min-w-0">
                        <span className="block text-sm leading-snug text-cream [overflow-wrap:break-word]">{skill.name}</span>
                        {skill.level && <span className="block text-[0.7rem] leading-snug text-cream/50">{skill.level}</span>}
                      </span>
                    </>
                  );
                  // As on the site: a skill with an official site links to it.
                  return (
                    <li key={skill.name}>
                      {isUsableLink(skill.url) ? (
                        <a href={skill.url} target="_blank" rel="noopener noreferrer" className="astra-seal h-full transition-colors hover:bg-navy-lift/70">
                          {inner}
                          <span className="sr-only">(opens in a new tab)</span>
                        </a>
                      ) : (
                        <span className="astra-seal h-full">{inner}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      {resumeProfile.softSkills.length > 0 && (
        <section id="skills-soft" className="astra-entry">
          <Heading className="font-display text-lg font-bold text-cream">{resumeCopy.softSkillsTitle}</Heading>
          <ul className="mt-4 flex flex-wrap gap-2">
            {resumeProfile.softSkills.map((skill) => (
              <li key={skill} className="rounded-full border border-gold/30 bg-midnight/30 px-3 py-1 text-[0.78rem] leading-snug text-champagne">
                {skill}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
