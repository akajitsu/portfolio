"use client";

import ProjectDetail from "@/explore/components/content/ProjectDetail";
import { realProjects } from "@/explore/data/projects";
import { cn } from "@/explore/lib/utils";
import { useWorld } from "@/explore/store/world";

/**
 * The Planet of Projects. A switcher across the top (choosing a project also
 * swings the camera to its planet), then the chosen project in full.
 */
export default function ProjectsPanel({ item }: { item?: string }) {
  const openPanel = useWorld((s) => s.openPanel);
  const current = realProjects.find((p) => p.slug === item) ?? realProjects[0];
  if (!current) return <p className="astra-body">Projects are on their way.</p>;

  return (
    <div className="space-y-7">
      {realProjects.length > 1 && (
        <div role="group" aria-label="Choose a project" className="flex flex-wrap gap-2">
          {realProjects.map((p) => {
            const active = p.slug === current.slug;
            return (
              <button
                key={p.slug}
                type="button"
                aria-pressed={active}
                onClick={() => openPanel({ destination: "projects", item: p.slug })}
                className={cn("astra-chip transition-colors", active ? "border-gold/70 bg-gold/15 text-cream" : "hover:border-gold/45")}
              >
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: `radial-gradient(circle at 35% 30%, ${p.planet.palette[3]}, ${p.planet.palette[1]})` }} />
                {p.name}
              </button>
            );
          })}
        </div>
      )}
      <ProjectDetail key={current.slug} project={current} />
    </div>
  );
}
