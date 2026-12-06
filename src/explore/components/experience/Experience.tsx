"use client";

import { MotionConfig } from "motion/react";
import dynamic from "next/dynamic";
import { Component, useCallback, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import ControlsHint from "@/explore/components/interface/ControlsHint";
import DiscoveryToast from "@/explore/components/interface/DiscoveryToast";
import InteractionPrompt from "@/explore/components/interface/InteractionPrompt";
import ArrivalSkip from "@/explore/components/interface/ArrivalSkip";
import { FindToast, RegionBanner } from "@/explore/components/interface/JourneyNotices";
import OrbitPanel from "@/explore/components/interface/OrbitPanel";
import PauseMenu from "@/explore/components/interface/PauseMenu";
import SlowDeviceNotice from "@/explore/components/interface/SlowDeviceNotice";
import SoundDirector from "@/explore/components/interface/SoundDirector";
import LoadingSky from "@/explore/components/interface/LoadingSky";
import WorldFallback from "@/explore/components/interface/WorldFallback";
import ExplorationHUD from "@/explore/components/navigation/ExplorationHUD";
import MobileControls from "@/explore/components/navigation/MobileControls";
import PlanetHUD, { PlanetVeil } from "@/explore/components/interface/PlanetHUD";
import ActivityLayer from "@/explore/components/interface/ActivityLayer";
import UniverseMap from "@/explore/components/navigation/UniverseMap";
import PanelHost from "@/explore/components/panels/PanelHost";
import { useInteractionKeys } from "@/explore/hooks/useInteractionKeys";
import { useReducedMotionSync } from "@/explore/hooks/useReducedMotionSync";
import { useTouchUISync } from "@/explore/hooks/useTouchUI";
import type { ResumeInfo } from "@/lib/resume";
import { cn } from "@/explore/lib/utils";
import { probeWebGL } from "@/explore/lib/webgl";
import { useWorld } from "@/explore/store/world";
import type { MotionPreference } from "@/explore/types/world";

// three.js and friends only ever load in the browser, after the page shell
// has painted — they never block the server-rendered HTML.
const CelestialWorld = dynamic(() => import("@/explore/components/experience/CelestialWorld"), { ssr: false });

const detectWebGL = () => probeWebGL().supported;
const noop = () => () => {};

/** Motion's setting for each choice: "user" follows the device. */
const MOTION_CONFIG: Record<MotionPreference, "user" | "always" | "never"> = { system: "user", reduce: "always", full: "never" };

/** Catches a 3D view that fails to start (or a part of it that fails to load) without taking the page down. */
class WorldErrorBoundary extends Component<{ onError: (error: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[astra] the 3D view failed:", error);
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Trouble = "error" | "lost" | null;

/**
 * The interactive portfolio: the 3D world plus every piece of interface
 * layered over it. All of them read the same store (src/store/world.ts).
 */
export default function Experience({ resume }: { resume: ResumeInfo }) {
  // null on the server / during hydration, then the real answer.
  const webgl = useSyncExternalStore(noop, detectWebGL, () => null);
  const [ready, setReady] = useState(false);
  // A restart (after a failure or a graphics reset) remounts the 3D view.
  const [view, setView] = useState<{ generation: number; trouble: Trouble }>({ generation: 0, trouble: null });
  const handleReady = useCallback(() => setReady(true), []);
  const handleLost = useCallback(() => setView((v) => ({ ...v, trouble: "lost" })), []);
  const handleError = useCallback(() => setView((v) => ({ ...v, trouble: "error" })), []);
  const restart = useCallback(() => {
    setReady(false);
    setView((v) => ({ generation: v.generation + 1, trouble: null }));
  }, []);
  const motionPreference = useWorld((s) => s.motionPreference);
  useInteractionKeys();
  useReducedMotionSync();
  useTouchUISync();

  // Development aid: `?focus=<destination>` skips the hyperspace arrival and
  // starts flying near that destination. Applied after hydration (before the
  // first paint), so the server-rendered page still matches.
  useLayoutEffect(() => {
    // Every visit begins with the arrival (coming back from the portfolio too).
    // Reset on the way out as well: the store outlives the page, and the next
    // visit's first render would otherwise briefly mount (and announce) this
    // visit's interface under the loading sky.
    const reset = () => useWorld.getState().startVisit();
    reset();
    if (new URLSearchParams(window.location.search).has("focus")) {
      const s = useWorld.getState();
      s.discover("welcome");
      s.setPhase("exploring");
    }
    return reset;
  }, []);

  if (webgl === false) return <WorldFallback reason="unsupported" />;
  if (view.trouble) return <WorldFallback reason={view.trouble} onRetry={restart} />;

  return (
    <MotionConfig reducedMotion={MOTION_CONFIG[motionPreference]}>
      {/* touch-none: a pinch on the universe moves the camera, not the page. */}
      <div className="absolute inset-0 touch-none">
        {webgl && (
          <WorldErrorBoundary key={view.generation} onError={handleError}>
            <div className={cn("absolute inset-0 transition-opacity duration-[1800ms] ease-out", ready ? "opacity-100" : "opacity-0")}>
              <CelestialWorld onReady={handleReady} onContextLost={handleLost} />
            </div>
          </WorldErrorBoundary>
        )}
      </div>

      <InteractionPrompt />
      <DiscoveryToast />
      <RegionBanner />
      <FindToast />
      <ControlsHint />
      <MobileControls />
      <PlanetHUD />
      <ActivityLayer />
      <ExplorationHUD />
      <SlowDeviceNotice />
      <PanelHost resume={resume} />
      <OrbitPanel />
      <UniverseMap />
      <PauseMenu />
      <PlanetVeil />
      <LoadingSky worldReady={ready} />
      <ArrivalSkip />
      <SoundDirector />
    </MotionConfig>
  );
}
