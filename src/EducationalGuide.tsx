import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Box,
  Code,
  SimpleGrid,
  Text,
  useColorModeValue,
} from "@chakra-ui/react";

type Explanation = {
  title: string;
  explanation: string;
  effect: string;
  formula?: string;
  variables?: string;
  example?: string;
  practical?: string;
};

const EXPLANATIONS: Explanation[] = [
  {
    title: "Depth of field",
    explanation: "The range in front of and behind the focus distance that meets the selected acceptable-blur criterion. It is a gradual change in sharpness, not a perfectly sharp boundary.",
    effect: "Opening the aperture (a smaller f-number), focusing closer, or changing focal length and framing can make this range shallower. The result depends on the combination of settings.",
    practical: "This is a theoretical estimate. Diffraction, lens aberrations, focus accuracy, subject movement, and the final image size affect perceived sharpness.",
  },
  {
    title: "Circle of Confusion",
    explanation: "The largest blur spot on the sensor that is treated as acceptably sharp for a chosen viewing size and distance. It is a viewing convention, not a physical edge in the scene.",
    effect: "A smaller CoC is a stricter sharpness criterion. It increases the calculated hyperfocal distance and usually reduces the calculated depth of field. This app uses conventional values for sensor presets.",
    formula: "Custom sensor CoC = sensor diagonal / 1500",
    variables: "The diagonal is calculated from the custom sensor width and height, in millimeters. The divisor is this app's chosen viewing convention.",
  },
  {
    title: "Hyperfocal distance",
    explanation: "The closest focus distance at which the far depth-of-field limit reaches infinity under the selected CoC criterion. Focusing there places the near limit at roughly half that distance.",
    effect: "A longer focal length or smaller aperture opening (larger f-number) increases hyperfocal distance. A smaller CoC also increases it.",
    formula: "H = f² / (N × c) + f",
    variables: "H = hyperfocal distance; f = focal length; N = f-number; c = circle of confusion. Keep f and c in the same distance units.",
    example: "For f = 50 mm, N = 8, and c = 0.029 mm: H = 50² / (8 × 0.029) + 50 ≈ 10,826 mm, or 10.83 m.",
  },
  {
    title: "Near focus limit",
    explanation: "The closest distance that falls within the calculated acceptable-sharpness range when focused at subject distance s.",
    effect: "Focusing closer or using a shallower depth of field moves the near limit closer to the focus distance.",
    formula: "Dnear = (H × s) / (H + s − 2f)",
    variables: "Dnear = near limit; H = hyperfocal distance; s = focus distance; f = focal length. All distances use the same units.",
    example: "With H ≈ 10,826 mm, s = 3,000 mm, and f = 50 mm, the near limit is about 2,366 mm (2.37 m).",
  },
  {
    title: "Far focus limit",
    explanation: "The farthest distance that meets the same acceptable-sharpness criterion when focused at distance s.",
    effect: "As the focus distance approaches or passes the hyperfocal distance, the calculated far limit reaches infinity.",
    formula: "Dfar = (H × s) / (H − s), when s < H; otherwise Dfar = infinity",
    variables: "Dfar = far limit; H = hyperfocal distance; s = focus distance. Infinity means the model has no finite far cutoff.",
    example: "Using H ≈ 10,826 mm and s = 3,000 mm gives a far limit of about 4,150 mm (4.15 m).",
    practical: "Near and far limits describe a chosen blur tolerance. Real sharpness changes continuously, and a scene can still look soft inside the calculated range.",
  },
  {
    title: "Focal length",
    explanation: "The lens's optical focal length, shown in millimeters. It affects magnification and the angle of view for a given sensor size.",
    effect: "With camera position and sensor held fixed, a longer focal length narrows the field of view. It also changes depth-of-field calculations; comparisons depend on framing and focus distance as well as focal length.",
  },
  {
    title: "Aperture",
    explanation: "The lens opening is described by an f-number, such as f/2.8. A smaller f-number means a wider opening.",
    effect: "At the same focus distance and focal length, opening the aperture generally makes depth of field shallower. Ideal exposure per unit time varies approximately with 1 / N².",
    formula: "N = f / D",
    variables: "N = f-number; f = focal length; D = effective entrance-pupil diameter. The app uses N in its hyperfocal calculation.",
  },
  {
    title: "Sensor size",
    explanation: "The physical dimensions of the image sensor. The selected format affects the app's CoC preset and the sensor height used for vertical field of view.",
    effect: "For the same focal length and camera position, a larger sensor height shows a taller angle of view. Sensor comparisons also depend on how focal length, framing, and viewing size are matched.",
  },
  {
    title: "Field of view",
    explanation: "The extent of the scene included in the frame. This calculator reports vertical field of view from sensor height and focal length.",
    effect: "A taller sensor increases vertical field of view; a longer focal length decreases it.",
    formula: "Vertical FOV = 2 × arctan(sensor height / (2 × f))",
    variables: "Sensor height and focal length must use the same units. The result is converted from radians to degrees.",
  },
];

export default function EducationalGuide() {
  const borderColor = useColorModeValue("gray.200", "gray.600");
  const muted = useColorModeValue("gray.600", "gray.300");

  return (
    <Box px={{ base: 4, md: 6 }} pb={6}>
      <Accordion allowToggle>
        <AccordionItem border="1px" borderColor={borderColor} rounded="lg">
          <AccordionButton py={4}>
            <Box flex="1" textAlign="left">
              <Text fontWeight="semibold">Understand the calculations</Text>
              <Text fontSize="sm" color={muted}>Optional explanations of the optical terms and formulas used here.</Text>
            </Box>
            <AccordionIcon />
          </AccordionButton>
          <AccordionPanel pb={5}>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={2}>
              {EXPLANATIONS.map((item) => (
                <Accordion key={item.title} allowToggle>
                  <AccordionItem border="1px" borderColor={borderColor} rounded="md">
                    <AccordionButton py={3}>
                      <Text flex="1" textAlign="left" fontSize="sm" fontWeight="medium">{item.title}</Text>
                      <AccordionIcon />
                    </AccordionButton>
                    <AccordionPanel>
                      <Text fontSize="sm">{item.explanation}</Text>
                      <Text fontSize="sm" mt={2} color={muted}>{item.effect}</Text>
                      {item.formula && <Code display="block" whiteSpace="normal" p={2} mt={3} borderRadius="md">{item.formula}</Code>}
                      {item.variables && <Text fontSize="xs" mt={2} color={muted}>{item.variables}</Text>}
                      {item.example && <Text fontSize="sm" mt={3}><Text as="span" fontWeight="semibold">Example: </Text>{item.example}</Text>}
                      {item.practical && <Text fontSize="xs" mt={3} color={muted}>{item.practical}</Text>}
                    </AccordionPanel>
                  </AccordionItem>
                </Accordion>
              ))}
            </SimpleGrid>
          </AccordionPanel>
        </AccordionItem>
      </Accordion>
    </Box>
  );
}
