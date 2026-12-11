import { createContext } from "react";
import type { PhotographyScene } from "./PhotographyScene";
import type { SceneSettings } from "./sceneModel";

export const PhotographySceneContext = createContext<{
  scene: PhotographyScene | null;
  framing: { x: number; y: number; visible: boolean } | null;
  settings: SceneSettings;
  failed: boolean;
  fail: () => void;
  onDistance: (inches: number) => void;
} | null>(null);
