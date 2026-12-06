"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import Asteroids from "@/explore/components/experience/Asteroids";
import DebugStats from "@/explore/components/experience/DebugStats";
import Discoveries from "@/explore/components/experience/Discoveries";
import { AsteroidBelt, DistantSystems, RegionNebula } from "@/explore/components/experience/Environment";
import DiscoveryEffects from "@/explore/components/experience/DiscoveryEffects";
import GameGallery from "@/explore/components/experience/GameGallery";
import ArrivalSequence from "@/explore/components/experience/ArrivalSequence";
import Hyperspace from "@/explore/components/experience/Hyperspace";
import SpeedLines from "@/explore/components/experience/SpeedLines";
import CameraController from "@/explore/components/experience/CameraController";
import { LabelLayer, LabelProjector } from "@/explore/components/experience/DestinationLabels";
import { LandmarkLabelLayer, LandmarkLabelProjector } from "@/explore/components/experience/LandmarkLabels";
import CertificateArchive from "@/explore/components/experience/destinations/CertificateArchive";
import ExperienceConstellation from "@/explore/components/experience/destinations/ExperienceConstellation";
import FinalGateway from "@/explore/components/experience/destinations/FinalGateway";
import KnowledgeNebula from "@/explore/components/experience/destinations/KnowledgeNebula";
import ProjectsPlanet from "@/explore/components/experience/destinations/ProjectsPlanet";
import WelcomeStar from "@/explore/components/experience/destinations/WelcomeStar";
import PlanetTransition from "@/explore/components/experience/PlanetTransition";
import PostEffects from "@/explore/components/experience/PostEffects";
import QualityGovernor from "@/explore/components/experience/QualityGovernor";
import { RegionAmbience, RegionGroup, RegionSuns } from "@/explore/components/experience/Regions";
import ShaderWarmup, { finishGpuWork, warmUpShaders } from "@/explore/components/experience/ShaderWarmup";
import Autopilot from "@/explore/components/experience/ship/Autopilot";
import HyperspaceJump from "@/explore/components/experience/ship/HyperspaceJump";
import { WaypointLayer, WaypointProjector, type WaypointRefs } from "@/explore/components/navigation/Waypoint";
import ProximityTracker from "@/explore/components/experience/ship/ProximityTracker";
import Spaceship from "@/explore/components/experience/ship/Spaceship";
import Sky from "@/explore/components/experience/Sky";
import StarChart from "@/explore/components/experience/StarChart";
import StarField from "@/explore/components/experience/StarField";
import WorldClock from "@/explore/components/experience/WorldClock";
import WorldEnvironment from "@/explore/components/experience/WorldEnvironment";
import Worlds from "@/explore/components/experience/Worlds";
import { destinationById } from "@/explore/data/destinations";
import { director } from "@/explore/lib/director";
import { prepareBaking } from "@/explore/lib/planetBake";
import { QUALITY_PRESETS } from "@/explore/lib/quality";
import { useWorld } from "@/explore/store/world";

/**
 * The 3D universe. Browser-only (loaded through <Experience /> with SSR off).
 * Each layer is its own component; this file only assembles them.
 *
 * While the pause menu or the map is open it stops drawing new frames
 * ("demand" mode): the universe holds still behind them and the device gets
 * a rest. It still redraws if something changes (a graphics setting, a resize).
 */
export default function CelestialWorld({ onReady, onContextLost }: { onReady?: () => void; onContextLost?: () => void }) {
  const quality = useWorld((s) => s.quality);
  // The pause menu and the map both cover the universe: it holds still behind them.
  const paused = useWorld((s) => s.paused || s.mapOpen);
  // Nothing is drawn until every shader has compiled in the background (see Precompile).
  const [compiled, setCompiled] = useState(false);
  const preset = QUALITY_PRESETS[quality];
  const labelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const landmarkRefs = useRef(new Map<string, HTMLDivElement>());
  const waypointRefs = useRef({ root: null, label: null, arrow: null }) as WaypointRefs;

  return (
    <div className="relative h-full w-full">
      <Canvas
        dpr={preset.dpr}
        frameloop={!compiled ? "never" : paused ? "demand" : "always"}
        gl={{ antialias: true, powerPreference: "high-performance", stencil: false, alpha: false }}
        camera={{ fov: 50, near: 0.2, far: 2200, position: [0, 62, 120] }}
        onCreated={({ gl }) => {
          // Only a fallback: the effect composer suspends this and tone-maps itself.
          gl.toneMapping = THREE.NeutralToneMapping;
          // The graphics driver can take the context away (low memory, a GPU
          // reset). Experience then offers to restart the view.
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            // Already lost: nothing for the unmount to force (three would warn trying).
            gl.forceContextLoss = () => {};
            onContextLost?.();
          });
        }}
      >
        <WorldClock />
        <WorldEnvironment />
        <RegionAmbience />

        {/* Not drawn deep in a fast-travel jump's tunnel. */}
        <HiddenInHyperspace>
          <Sky />
          <StarChart />
          <StarField />
          <Asteroids count={preset.asteroids} />
          <RegionSuns />
          <DistantSystems />

          {/* Five star systems; each is drawn only while the camera is near it. */}
          <RegionGroup region="origin">
            <WelcomeStar destination={destinationById.welcome} />
            <GameGallery />
            <RegionNebula region="origin" />
            <AsteroidBelt region="origin" />
          </RegionGroup>
          <RegionGroup region="nebula">
            <ProjectsPlanet destination={destinationById.projects} />
            <RegionNebula region="nebula" />
            <AsteroidBelt region="nebula" />
          </RegionGroup>
          <RegionGroup region="frontier">
            <ExperienceConstellation destination={destinationById.experience} />
            <CertificateArchive destination={destinationById.experience} />
            <RegionNebula region="frontier" />
            <AsteroidBelt region="frontier" />
          </RegionGroup>
          <RegionGroup region="knowledge">
            <KnowledgeNebula destination={destinationById.knowledge} />
            <RegionNebula region="knowledge" />
          </RegionGroup>
          <RegionGroup region="outer">
            <FinalGateway destination={destinationById.contact} />
            <RegionNebula region="outer" />
            <AsteroidBelt region="outer" />
          </RegionGroup>

          {/* Order matters: frame callbacks run in mount order. Landmarks update
              their colliders → the ship flies → proximity → camera → labels.
              ArrivalSequence must come after Spaceship: both place the ship on
              their first render, and the intro's placement has to win. */}
          <DiscoveryEffects />
          <Discoveries />
          <Worlds />
        </HiddenInHyperspace>

        <Spaceship />
        <ArrivalSequence />
        <HyperspaceJump />
        <Hyperspace />
        <SpeedLines />
        <Autopilot />
        {/* Landing on a planet (and its surface, loaded then): places the ship before the camera follows. */}
        <PlanetTransition />
        <ProximityTracker />
        <CameraController />
        <LabelProjector refs={labelRefs} />
        <LandmarkLabelProjector refs={landmarkRefs} />
        <WaypointProjector refs={waypointRefs} />
        <PostEffects bloom={preset.bloom} multisampling={preset.multisampling} />
        <QualityGovernor />
        <ShaderWarmup />
        <ReadySignal onReady={onReady} />
        <PointerRefresh />
        <Precompile onDone={() => setCompiled(true)} />
        <DebugStats />
      </Canvas>
      <LabelLayer refs={labelRefs} />
      <LandmarkLabelLayer refs={landmarkRefs} />
      <WaypointLayer refs={waypointRefs} />
    </div>
  );
}

/**
 * Everything but the ship: not drawn at all while deep in a fast-travel
 * jump's tunnel, where none of it would show — and where anything near the
 * ship would otherwise poke through the tunnel or block its streaks of light.
 */
function HiddenInHyperspace({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = group.current;
    if (g && g.visible === director.worldHidden) g.visible = !director.worldHidden;
  });
  return <group ref={group}>{children}</group>;
}

/**
 * Before the first frame: compiles every shader in the scene in the
 * background (in parallel, off the main thread where the browser can), then
 * lets the render loop start. Drawing first would compile them one by one in
 * the middle of that frame, freezing the page (and the loading screen) for
 * seconds. The planet-baking shader starts compiling too, but nothing waits
 * for it: worlds appear as soon as their surfaces are baked.
 */
function Precompile({ onDone }: { onDone: () => void }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    let live = true;
    const { gl, scene, camera } = get();
    void prepareBaking(gl);
    void warmUpShaders(gl, scene, camera).then(() => live && onDone());
    return () => {
      live = false;
    };
    // Once, when the universe is first assembled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [get]);
  return null;
}

/**
 * Pointer events normally only check what's under the pointer when the mouse
 * moves; flying with the mouse at rest, a landmark could pass under it (or
 * away) unnoticed. While the pointer is over the universe, this checks again
 * ~20 times a second — cheap, as only the few invisible hit targets are
 * tested — so the cursor's hover state (and the click) stay true.
 */
function PointerRefresh() {
  const events = useThree((s) => s.events);
  const gl = useThree((s) => s.gl);
  const inside = useRef(false);
  const frame = useRef(0);
  useEffect(() => {
    const el = gl.domElement;
    const enter = () => (inside.current = true);
    const leave = () => (inside.current = false);
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
    };
  }, [gl]);
  useFrame(() => {
    if (!inside.current || ++frame.current % 3) return;
    events.update?.();
  });
  return null;
}

/**
 * Calls onReady once the universe can be shown without stutter: after the
 * first frames have drawn, every shader in the scene is compiled (see
 * ShaderWarmup) and the graphics card has caught up with everything queued
 * (planet surfaces included) — all while the loading screen still covers it.
 */
function ReadySignal({ onReady }: { onReady?: () => void }) {
  const frames = useRef(0);
  const get = useThree((s) => s.get);
  useFrame(() => {
    frames.current += 1;
    if (frames.current !== 2) return;
    const { gl, scene, camera } = get();
    // A few more frames (the post-processing passes compile on their first),
    // then wait for the graphics card to catch up, all behind the loading screen.
    void warmUpShaders(gl, scene, camera)
      .then(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))))
      .then(() => {
        finishGpuWork(gl);
        onReady?.();
      });
  });
  return null;
}
