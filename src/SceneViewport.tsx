import { useContext, useEffect, useRef, type ReactNode } from "react";
import { Box, Button, Flex, Text, Slider, SliderTrack, SliderFilledTrack, SliderThumb } from "@chakra-ui/react";
import { PhotographySceneContext } from "./PhotographySceneContext";
import { focusRegion } from "./sceneModel";

export function CameraRotationSlider({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const context = useContext(PhotographySceneContext);
  return <Slider aria-label="Camera horizontal rotation" min={-60} max={60} step={1}
    value={value} onChange={onChange} colorScheme="blue" isDisabled={context?.failed}>
    <SliderTrack><SliderFilledTrack /></SliderTrack>
    <SliderThumb />
  </Slider>;
}

export default function SceneViewport({ kind, fallback }: { kind: "editor" | "pov"; fallback?: ReactNode }) {
  const context = useContext(PhotographySceneContext);
  const host = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>();
  const onDistance = useRef(context?.onDistance);
  onDistance.current = context?.onDistance;
  const scene = context?.scene;
  const failed = context?.failed;
  const fail = context?.fail;
  useEffect(() => {
    if (!host.current || !scene || failed) return;
    try {
      const view = scene.attach(host.current, kind, () => fail?.(), inches => onDistance.current?.(inches));
      reset.current = view.reset;
      return () => { reset.current = undefined; view.dispose(); };
    } catch {
      fail?.();
    }
  }, [scene, kind, failed, fail]);

  if (!context || failed) return <>{fallback}{kind === "editor" && <Text role="status" fontSize="xs" mt={2}>3D is unavailable in this browser. Showing the 2D diagram; horizontal rotation requires 3D. Other calculator controls remain available.</Text>}</>;
  const region = focusRegion(context.settings);
  return <Box h={kind === "pov" ? "100%" : undefined}>
    <Box ref={host} h={kind === "editor" ? { base: "260px", md: "360px" } : "100%"} w="100%" overflow="hidden" rounded="md" bg="gray.800" aria-busy={!scene}>
      {!scene && <Text role="status" color="white" fontSize="sm" p={3}>Loading 3D scene…</Text>}
    </Box>
    {kind === "editor" && <>
      <Flex mt={2} gap={2} align="center" justify="space-between">
        <Text fontSize="xs">Drag to orbit · right drag to pan · scroll/pinch to zoom. Drag the subject to set distance.</Text>
        <Button size="xs" flexShrink={0} variant="outline" onClick={() => reset.current?.()}>Reset editor view</Button>
      </Flex>
      <Text fontSize="xs" mt={1}>
        <Box as="span" color="green.500">Near</Box> · <Box as="span" color="blue.500">Focus</Box> · <Box as="span" color="orange.500">Far</Box>
        {region?.infinite ? " · Far limit: ∞ (open-ended)" : region?.farClipped ? " · Far limit extends beyond the 50 m scene guide" : ""}
        {region ? " · Guides show acceptable sharpness, not hard boundaries." : " · Enter valid optical settings to show focus guides."}
      </Text>
    </>}
  </Box>;
}
