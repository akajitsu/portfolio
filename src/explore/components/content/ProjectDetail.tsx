import { ExternalLink } from "lucide-react";
import Image from "next/image";
import TechMark from "@/explore/components/content/TechMark";
import { isUsableLink } from "@/explore/lib/utils";
import type { Project, ProjectStatus } from "@/explore/types/portfolio";

const STATUS_LABEL: Record<ProjectStatus, string> = {
  live: "Live",
  "in-development": "In development",
  "coming-soon": "Coming soon",
  archived: "Archived",
};

/** One project: what it is, how it was built, what it looks like, and where to see it. */
export default function ProjectDetail({ project, headingLevel = 3 }: { project: Project; headingLevel?: 2 | 3 }) {
  const Heading = `h${headingLevel}` as const;
  const live = isUsableLink(project.liveUrl) ? project.liveUrl : undefined;
  const repo = isUsableLink(project.githubUrl) ? project.githubUrl : undefined;

  return (
    <article className="space-y-6">
      <div>
        <p className="astra-eyebrow flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{project.category}</span>
          {project.year && <span className="text-cream/45">{project.year}</span>}
          <span className="astra-chip astra-chip--status">{STATUS_LABEL[project.status]}</span>
        </p>
        <Heading className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-cream">{project.name}</Heading>
      </div>

      <p className="astra-body">{project.description}</p>

      {project.thumbnail && (
        <figure className="overflow-hidden rounded-xl border border-gold/15 bg-navy">
          <Image
            src={project.thumbnail.src}
            alt={project.thumbnail.alt}
            width={project.thumbnail.width ?? 1440}
            height={project.thumbnail.height ?? 900}
            sizes="(min-width: 640px) 30rem, 92vw"
            className="h-auto w-full"
          />
        </figure>
      )}

      {(live || repo) && (
        <div className="flex flex-wrap gap-3">
          {live && (
            <a href={live} target="_blank" rel="noopener noreferrer" className="astra-button">
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              Visit the live site
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
          {repo && (
            <a href={repo} target="_blank" rel="noopener noreferrer" className="astra-button astra-button--quiet">
              <TechMark name="GitHub" />
              Source on GitHub
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </div>
      )}

      <div>
        <p className="astra-eyebrow">Built with</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {project.technologies.map((tech) => (
            <li key={tech} className="astra-chip">
              <TechMark name={tech} className="h-3.5 w-3.5" />
              {tech}
            </li>
          ))}
        </ul>
      </div>

      {project.highlights && project.highlights.length > 0 && (
        <div>
          <p className="astra-eyebrow">Highlights</p>
          <ul className="mt-3 space-y-3">
            {project.highlights.map((h) => (
              <li key={h.title} className="astra-body">
                <span className="font-medium text-cream">{h.title}.</span> {h.body}
              </li>
            ))}
          </ul>
        </div>
      )}

      {project.details?.map((paragraph) => (
        <p key={paragraph} className="astra-body">
          {paragraph}
        </p>
      ))}

      {project.previews && project.previews.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {project.previews.map((img) => (
            <figure key={img.src} className="overflow-hidden rounded-lg border border-gold/15 bg-navy">
              <Image src={img.src} alt={img.alt} width={img.width ?? 1440} height={img.height ?? 900} sizes="(min-width: 640px) 15rem, 45vw" className="h-auto w-full" />
            </figure>
          ))}
        </div>
      )}

      {project.mobileThumbnail && (
        <figure className="flex items-end gap-4">
          <div className="w-32 shrink-0 overflow-hidden rounded-[1.3rem] border border-gold/20 bg-navy">
            <Image
              src={project.mobileThumbnail.src}
              alt={project.mobileThumbnail.alt}
              width={project.mobileThumbnail.width ?? 780}
              height={project.mobileThumbnail.height ?? 1688}
              sizes="8rem"
              className="h-auto w-full"
            />
          </div>
          <figcaption className="astra-eyebrow pb-2 text-cream/50">On a phone</figcaption>
        </figure>
      )}
    </article>
  );
}
