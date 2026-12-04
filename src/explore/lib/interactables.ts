import type { DestinationId } from "@/explore/types/world";

// ─── Interactable registry ───────────────────────────────────────────────────
// Items inside a destination that the ship can interact with one by one:
// each project planet, each experience star, each skill crystal. They
// register here with a live world position (orbiting and drifting ones
// update every frame); the proximity tracker picks the nearest, and the
// camera frames it when its panel opens.

export type Interactable = {
  destination: DestinationId;
  item: string;
  /** Shown in the prompt, e.g. "BeanZz". */
  label: string;
  x: number;
  y: number;
  z: number;
  /** How close the ship must be (horizontally) to target this item. */
  radius: number;
  /** Rough size of the item, so the camera can frame it. */
  frameRadius: number;
};

/** The Constellation of Experience's item that stands for the Certificate Archive. */
export const ARCHIVE_ITEM = "certificates";

const list: Interactable[] = [];

export function addInteractable(entry: Interactable) {
  list.push(entry);
  return () => {
    const i = list.indexOf(entry);
    if (i >= 0) list.splice(i, 1);
  };
}

export const getInteractables = (): readonly Interactable[] => list;

export const findInteractable = (destination: DestinationId, item?: string) =>
  item === undefined ? undefined : list.find((e) => e.destination === destination && e.item === item);

/** The verb that fits what's being opened ("Explore", "View project"…): shared by the prompt and the cursor. */
export function interactionVerb(destination: DestinationId, item?: string) {
  if (item === undefined) return "Explore";
  switch (destination) {
    case "projects":
      return "View project";
    case "experience":
      return item === ARCHIVE_ITEM ? "Open" : "Read about";
    case "knowledge":
      return "Open";
    default:
      return "Explore";
  }
}
