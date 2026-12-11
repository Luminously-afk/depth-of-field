import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { PhotographyScene } from "./PhotographyScene";
import { PhotographySceneContext } from "./PhotographySceneContext";
import { projectSubject, type SceneSettings } from "./sceneModel";

export default function PhotographySceneProvider({ settings, onDistance, children }: {
  settings: SceneSettings; onDistance: (inches: number) => void; children: ReactNode;
}) {
  const [scene, setScene] = useState<PhotographyScene | null>(null);
  const [framing, setFraming] = useState<ReturnType<typeof projectSubject> | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(settings);
  latest.current = settings;
  const fail = useCallback(() => setFailed(true), []);
  useEffect(() => {
    let cancelled = false;
    let world: PhotographyScene | undefined;
    // Keep WebGLRenderer and its addons out of the initial calculator bundle.
    import("./PhotographyScene").then(({ PhotographyScene }) => {
      if (cancelled) return;
      world = new PhotographyScene();
      world.update(latest.current);
      setScene(world);
    }).catch(() => { if (!cancelled) fail(); });
    return () => { cancelled = true; world?.dispose(); };
  }, [fail]);
  useLayoutEffect(() => {
    if (!scene) return;
    scene.update(settings);
    setFraming(projectSubject(scene.camera, settings.distanceInches, settings.subjectHeightInches));
  }, [scene, settings]);
  return <PhotographySceneContext.Provider value={{ scene, framing, settings, failed, fail, onDistance }}>{children}</PhotographySceneContext.Provider>;
}
