"use client";

import type { ThreeEvent } from "@react-three/fiber";
import { useEffect } from "react";
import { sceneHover } from "@/explore/lib/cursor";
import { useWorld } from "@/explore/store/world";
import type { DestinationId } from "@/explore/types/world";

type Props = {
  destination: DestinationId;
  item?: string;
  radius: number;
  position?: [number, number, number];
};

/** Clicking works only when you could also press E for it: exploring, nearby, no panel open. */
const canOpen = (destination: DestinationId) => {
  const s = useWorld.getState();
  return s.phase === "exploring" && s.panel === null && s.nearDestination === destination;
};

/**
 * An invisible sphere that makes a landmark (or an item in it) clickable /
 * tappable — the pointer equivalent of pressing E next to it. Not rendered
 * (`visible={false}`), so it costs nothing to draw; raycasting still hits it.
 */
export default function HitTarget({ destination, item, radius, position }: Props) {
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!canOpen(destination)) return;
    e.stopPropagation();
    useWorld.getState().openPanel({ destination, item });
    document.body.style.cursor = "";
  };
  const onOver = (e: ThreeEvent<PointerEvent>) => {
    // The nearest landmark under the pointer is the one hovered.
    e.stopPropagation();
    // The celestial cursor names it (and shows when it can be opened)…
    sceneHover.current = { kind: "destination", destination, item };
    // …and the system cursor, when that's in use, turns to a hand only when a click would open it.
    if (canOpen(destination)) document.body.style.cursor = "pointer";
  };
  const forget = () => {
    const h = sceneHover.current;
    if (h?.kind === "destination" && h.destination === destination && h.item === item) sceneHover.current = null;
  };
  const onOut = () => {
    forget();
    document.body.style.cursor = "";
  };

  // Gone (a world's detail sleeping, the view restarting): no longer hovered.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => forget, [destination, item]);

  return (
    <mesh position={position} visible={false} onClick={onClick} onPointerOver={onOver} onPointerOut={onOut}>
      <sphereGeometry args={[radius, 12, 8]} />
    </mesh>
  );
}
