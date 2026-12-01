"use client";

import { AnimatePresence } from "motion/react";
import AboutContent from "@/explore/components/content/AboutContent";
import ContactContent from "@/explore/components/content/ContactContent";
import ExperiencePanel from "@/explore/components/panels/ExperiencePanel";
import PanelFrame from "@/explore/components/panels/PanelFrame";
import ProjectsPanel from "@/explore/components/panels/ProjectsPanel";
import SkillsPanel from "@/explore/components/panels/SkillsPanel";
import { destinationById } from "@/explore/data/destinations";
import type { ResumeInfo } from "@/lib/resume";
import { useWorld } from "@/explore/store/world";
import type { DestinationId } from "@/explore/types/world";

const TITLES: Record<DestinationId, string> = {
  welcome: "About me",
  projects: "Projects",
  experience: "Experience & education",
  knowledge: "Skills & technologies",
  contact: "Contact",
};

/**
 * Shows the panel for whatever the store says is open. Every way of opening
 * one (E, the prompt, clicking a landmark, later the map and menu) only
 * changes the store, so this is the single place panels come from.
 */
export default function PanelHost({ resume }: { resume: ResumeInfo }) {
  const panel = useWorld((s) => s.panel);
  const closePanel = useWorld((s) => s.closePanel);

  const body = (id: DestinationId, item?: string) => {
    switch (id) {
      case "welcome":
        return <AboutContent resume={resume} focus={item} />;
      case "projects":
        return <ProjectsPanel item={item} />;
      case "experience":
        return <ExperiencePanel item={item} />;
      case "knowledge":
        return <SkillsPanel item={item} />;
      case "contact":
        return <ContactContent resume={resume} />;
    }
  };

  return (
    <AnimatePresence>
      {panel && (
        // Keyed by destination: switching items inside one panel doesn't re-open it.
        <PanelFrame
          key={panel.destination}
          eyebrow={destinationById[panel.destination].name}
          title={TITLES[panel.destination]}
          tagline={destinationById[panel.destination].tagline}
          accent={destinationById[panel.destination].accent}
          onClose={closePanel}
        >
          {body(panel.destination, panel.item)}
        </PanelFrame>
      )}
    </AnimatePresence>
  );
}
