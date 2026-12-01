import { useEffect, useMemo } from "react";

type Disposable = { dispose: () => void };

const disposeIfPossible = (v: unknown) => {
  if (v && typeof (v as Disposable).dispose === "function") (v as Disposable).dispose();
};

/**
 * useMemo for GPU resources created by hand (textures, geometries, materials
 * that aren't declared in JSX). Disposes the previous value whenever deps
 * change and on unmount, so nothing leaks GPU memory. For an object or array,
 * every member that can be disposed is (plain values alongside are ignored).
 */
export function useDisposable<T extends object>(factory: () => T, deps: React.DependencyList): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  useEffect(
    () => () => {
      if (Array.isArray(value)) value.forEach(disposeIfPossible);
      else if (typeof (value as Disposable).dispose === "function") (value as Disposable).dispose();
      else Object.values(value).forEach(disposeIfPossible);
    },
    [value],
  );
  return value;
}
