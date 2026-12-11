import { useState } from "react";
import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Badge,
  Box,
  Button,
  Flex,
  Grid,
  Input,
  Select,
  SimpleGrid,
  Slider,
  SliderFilledTrack,
  SliderThumb,
  SliderTrack,
  Text,
  useColorMode,
  useColorModeValue,
} from "@chakra-ui/react";
import PhotographyGraphic from "./PhotographyGraphic";
import { buildNativeSelectStyles } from "./selectStyles";
import { toImperial, toMetric } from "./utils/units";
import {
  calculateConfigurationOptics,
  CIRCLE_OF_CONFUSION_PRESETS,
  type ConfigurationOpticsResult,
  type OpticalConfiguration,
  type SensorPreset,
} from "./optics";

type ConfigurationId = "a" | "b";
type ConfigurationPair = Record<ConfigurationId, OpticalConfiguration>;

type ComparisonLabels = {
  title: string;
  description: string;
  configurationA: string;
  configurationB: string;
  reset: string;
  swap: string;
  sensor: string;
  customSensor: string;
  width: string;
  height: string;
  focalLength: string;
  aperture: string;
  distance: string;
  coc: string;
  hyperfocal: string;
  near: string;
  far: string;
  total: string;
  fieldOfView: string;
  differences: string;
};

type Props = {
  system: "Metric" | "Imperial";
  sensorName: (key: string) => string;
  labels: ComparisonLabels;
};

const DEFAULT_CONFIGURATIONS: ConfigurationPair = {
  a: {
    sensor: "35mm (full frame)",
    customSensorWidthMm: 36,
    customSensorHeightMm: 24,
    focalLengthMm: 50,
    aperture: 1.8,
    subjectDistanceInches: 72,
  },
  b: {
    sensor: "APS-C",
    customSensorWidthMm: 36,
    customSensorHeightMm: 24,
    focalLengthMm: 35,
    aperture: 2.8,
    subjectDistanceInches: 72,
  },
};

const FAR_DISTANCE_IN_INCHES = 360;

function formatDistance(inches: number, system: Props["system"]) {
  return system === "Imperial" ? toImperial(inches, 1) : toMetric(inches, 1);
}

function formatDifference(
  first: number,
  second: number,
  formatter: (value: number) => string
) {
  if (!Number.isFinite(first) || !Number.isFinite(second)) {
    if (first === second) return "Both ∞";
    return Number.isFinite(second) ? "−∞" : "+∞";
  }
  const difference = second - first;
  if (Math.abs(difference) < 1e-9) return formatter(0);
  return `${difference > 0 ? "+" : ""}${formatter(difference)}`;
}

function readoutValues(
  result: ConfigurationOpticsResult,
  system: Props["system"],
  labels: ComparisonLabels
) {
  if (!result.valid) return [];

  const nearInches = result.nearLimitMm / 25.4;
  const farInches = result.farLimitMm / 25.4;
  const totalInches = result.farLimitMm === Number.POSITIVE_INFINITY
    ? Number.POSITIVE_INFINITY
    : farInches - nearInches;
  return [
    { key: "coc", label: labels.coc, value: `${result.sensorMetrics.cocMm.toFixed(3)} mm` },
    { key: "hyperfocal", label: labels.hyperfocal, value: formatDistance(result.hyperfocalDistanceMm / 25.4, system) },
    { key: "near", label: labels.near, value: formatDistance(nearInches, system) },
    { key: "far", label: labels.far, value: Number.isFinite(farInches) ? formatDistance(farInches, system) : "∞" },
    { key: "total", label: labels.total, value: Number.isFinite(totalInches) ? formatDistance(totalInches, system) : "∞" },
    { key: "fov", label: labels.fieldOfView, value: `${result.verticalFieldOfViewDeg.toFixed(1)}°` },
  ];
}

function DifferenceValues({
  first,
  second,
  system,
  labels,
}: {
  first: ConfigurationOpticsResult;
  second: ConfigurationOpticsResult;
  system: Props["system"];
  labels: ComparisonLabels;
}) {
  if (!first.valid || !second.valid) return null;

  const firstNear = first.nearLimitMm / 25.4;
  const secondNear = second.nearLimitMm / 25.4;
  const firstFar = first.farLimitMm / 25.4;
  const secondFar = second.farLimitMm / 25.4;
  const firstTotal = firstFar - firstNear;
  const secondTotal = secondFar - secondNear;
  const distanceFormatter = (value: number) => formatDistance(value, system);
  const differences = [
    { label: labels.coc, value: formatDifference(first.sensorMetrics.cocMm, second.sensorMetrics.cocMm, (v) => `${v.toFixed(3)} mm`) },
    { label: labels.hyperfocal, value: formatDifference(first.hyperfocalDistanceMm / 25.4, second.hyperfocalDistanceMm / 25.4, distanceFormatter) },
    { label: labels.near, value: formatDifference(firstNear, secondNear, distanceFormatter) },
    { label: labels.far, value: formatDifference(firstFar, secondFar, distanceFormatter) },
    { label: labels.total, value: formatDifference(firstTotal, secondTotal, distanceFormatter) },
    { label: labels.fieldOfView, value: formatDifference(first.verticalFieldOfViewDeg, second.verticalFieldOfViewDeg, (v) => `${v.toFixed(1)}°`) },
  ];

  return (
    <>
      <Text fontSize="sm" fontWeight="semibold" mt={5} mb={2}>
        {labels.differences} (B − A)
      </Text>
      <SimpleGrid columns={{ base: 2, md: 3, xl: 6 }} spacing={2}>
        {differences.map(({ label, value }) => (
          <Box key={label} borderWidth="1px" borderRadius="md" p={2}>
            <Text fontSize="xs" color="gray.500">{label}</Text>
            <Badge mt={1} colorScheme={value === "Both ∞" || value === "0.000 mm" || value === "0.0°" || value === distanceFormatter(0) ? "gray" : "blue"}>
              {value}
            </Badge>
          </Box>
        ))}
      </SimpleGrid>
    </>
  );
}

function ConfigurationCard({
  configuration,
  result,
  onChange,
  system,
  sensorName,
  labels,
  title,
  textColor,
}: {
  configuration: OpticalConfiguration;
  result: ConfigurationOpticsResult;
  onChange: (patch: Partial<OpticalConfiguration>) => void;
  system: Props["system"];
  sensorName: Props["sensorName"];
  labels: ComparisonLabels;
  title: string;
  textColor: string;
}) {
  const cardBg = useColorModeValue("white", "gray.700");
  const borderColor = useColorModeValue("gray.200", "gray.600");
  const muted = useColorModeValue("gray.500", "gray.400");
  const nativeSelectStyles = buildNativeSelectStyles(useColorMode().colorMode);
  const distanceMin = Math.max(10, configuration.focalLengthMm / 25.4 + 0.1);
  const values = readoutValues(result, system, labels);
  const sensorOptions = Object.keys(CIRCLE_OF_CONFUSION_PRESETS) as SensorPreset[];
  const visualFarInches = result.valid
    ? Math.min(FAR_DISTANCE_IN_INCHES, result.farLimitMm / 25.4)
    : 0;

  return (
    <Box bg={cardBg} border="1px" borderColor={borderColor} rounded="lg" p={{ base: 3, md: 4 }}>
      <Text fontSize="lg" fontWeight="bold" mb={3}>{title}</Text>

      <Text fontSize="sm" mb={1}>{labels.sensor}</Text>
      <Select
        aria-label={`${title} ${labels.sensor}`}
        value={configuration.sensor}
        onChange={(event) => onChange({ sensor: event.target.value as SensorPreset | "Custom" })}
        bg={nativeSelectStyles.bg}
        color={nativeSelectStyles.color}
        borderColor={nativeSelectStyles.borderColor}
        iconColor={nativeSelectStyles.iconColor}
        sx={nativeSelectStyles.sx}
      >
        {sensorOptions.map((sensor) => (
          <option key={sensor} value={sensor}>{sensorName(sensor)}</option>
        ))}
        <option value="Custom">{labels.customSensor}</option>
      </Select>

      {configuration.sensor === "Custom" && (
        <SimpleGrid columns={2} spacing={2} mt={2}>
          <Box>
            <Text fontSize="xs" color={muted}>{labels.width}</Text>
            <Input
              aria-label={`${title} ${labels.width}`}
              type="number"
              min={0.1}
              max={10000}
              step="any"
              size="sm"
              value={configuration.customSensorWidthMm}
              onChange={(event) => onChange({ customSensorWidthMm: Number(event.target.value) })}
            />
          </Box>
          <Box>
            <Text fontSize="xs" color={muted}>{labels.height}</Text>
            <Input
              aria-label={`${title} ${labels.height}`}
              type="number"
              min={0.1}
              max={10000}
              step="any"
              size="sm"
              value={configuration.customSensorHeightMm}
              onChange={(event) => onChange({ customSensorHeightMm: Number(event.target.value) })}
            />
          </Box>
        </SimpleGrid>
      )}

      <Flex justify="space-between" mt={4}>
        <Text fontSize="sm">{labels.focalLength} ({configuration.focalLengthMm} mm)</Text>
      </Flex>
      <Slider
        aria-label={`${title} ${labels.focalLength}`}
        value={configuration.focalLengthMm}
        min={3}
        max={400}
        step={1}
        onChange={(focalLengthMm) => onChange({
          focalLengthMm,
          subjectDistanceInches: Math.max(
            configuration.subjectDistanceInches,
            Math.max(10, focalLengthMm / 25.4 + 0.1)
          ),
        })}
        colorScheme="blue"
      >
        <SliderTrack><SliderFilledTrack /></SliderTrack>
        <SliderThumb />
      </Slider>

      <Flex justify="space-between" mt={3}>
        <Text fontSize="sm">{labels.aperture}</Text>
        <Text fontSize="sm" color={muted}>f/{configuration.aperture.toFixed(1)}</Text>
      </Flex>
      <Slider
        aria-label={`${title} ${labels.aperture}`}
        value={configuration.aperture}
        min={0.8}
        max={22}
        step={0.1}
        onChange={(aperture) => onChange({ aperture })}
        colorScheme="blue"
      >
        <SliderTrack><SliderFilledTrack /></SliderTrack>
        <SliderThumb />
      </Slider>

      <Flex justify="space-between" mt={3}>
        <Text fontSize="sm">{labels.distance}</Text>
        <Text fontSize="sm" color={muted}>{formatDistance(configuration.subjectDistanceInches, system)}</Text>
      </Flex>
      <Slider
        aria-label={`${title} ${labels.distance}`}
        value={configuration.subjectDistanceInches}
        min={distanceMin}
        max={400}
        step={1}
        onChange={(subjectDistanceInches) => onChange({ subjectDistanceInches })}
        colorScheme="blue"
      >
        <SliderTrack><SliderFilledTrack /></SliderTrack>
        <SliderThumb />
      </Slider>

      {!result.valid ? (
        <Text role="alert" color="red.500" fontSize="sm" mt={3}>{result.error}</Text>
      ) : (
        <>
          <Box mt={3}>
            <PhotographyGraphic
              distanceToSubjectInInches={configuration.subjectDistanceInches}
              nearFocalPointInInches={Math.min(FAR_DISTANCE_IN_INCHES, result.nearLimitMm / 25.4)}
              farFocalPointInInches={visualFarInches}
              farDistanceInInches={FAR_DISTANCE_IN_INCHES}
              subject="Human"
              focalLength={configuration.focalLengthMm}
              aperture={configuration.aperture}
              system={system}
              verticalFieldOfView={result.verticalFieldOfViewDeg}
              textColor={textColor}
              onChangeDistance={(subjectDistanceInches) => onChange({
                subjectDistanceInches: Math.max(distanceMin, subjectDistanceInches),
              })}
            />
          </Box>
          <Grid templateColumns="1fr 1fr" gap={2} mt={3}>
            {values.map(({ key, label, value }) => (
              <Box key={key} borderWidth="1px" borderColor={borderColor} borderRadius="md" p={2}>
                <Text fontSize="xs" color={muted}>{label}</Text>
                <Text fontSize="sm" fontWeight="semibold">{value}</Text>
              </Box>
            ))}
          </Grid>
        </>
      )}
    </Box>
  );
}

export default function ComparisonPanel({ system, sensorName, labels }: Props) {
  const [configurations, setConfigurations] = useState<ConfigurationPair>(() => ({
    a: { ...DEFAULT_CONFIGURATIONS.a },
    b: { ...DEFAULT_CONFIGURATIONS.b },
  }));
  const textColor = useColorModeValue("#1A202C", "#F7FAFC");
  const muted = useColorModeValue("gray.600", "gray.300");
  const results = {
    a: calculateConfigurationOptics(configurations.a),
    b: calculateConfigurationOptics(configurations.b),
  };

  const updateConfiguration = (
    id: ConfigurationId,
    patch: Partial<OpticalConfiguration>
  ) => {
    setConfigurations((current) => ({
      ...current,
      [id]: { ...current[id], ...patch },
    }));
  };

  const reset = () => setConfigurations({
    a: { ...DEFAULT_CONFIGURATIONS.a },
    b: { ...DEFAULT_CONFIGURATIONS.b },
  });

  const swap = () => setConfigurations((current) => ({ a: current.b, b: current.a }));

  return (
    <Box px={{ base: 4, md: 6 }} pb={6}>
      <Accordion allowToggle>
        <AccordionItem border="1px" borderColor={useColorModeValue("gray.200", "gray.600")} rounded="lg">
          <AccordionButton py={4}>
            <Box flex="1" textAlign="left">
              <Text fontWeight="semibold">{labels.title}</Text>
              <Text fontSize="sm" color={muted}>{labels.description}</Text>
            </Box>
            <AccordionIcon />
          </AccordionButton>
          <AccordionPanel pb={5}>
            <Flex justify="flex-end" gap={2} mb={3}>
              <Button size="sm" variant="outline" onClick={swap}>{labels.swap}</Button>
              <Button size="sm" variant="ghost" onClick={reset}>{labels.reset}</Button>
            </Flex>
            <SimpleGrid columns={{ base: 1, xl: 2 }} spacing={4}>
              <ConfigurationCard
                configuration={configurations.a}
                result={results.a}
                onChange={(patch) => updateConfiguration("a", patch)}
                system={system}
                sensorName={sensorName}
                labels={labels}
                title={labels.configurationA}
                textColor={textColor}
              />
              <ConfigurationCard
                configuration={configurations.b}
                result={results.b}
                onChange={(patch) => updateConfiguration("b", patch)}
                system={system}
                sensorName={sensorName}
                labels={labels}
                title={labels.configurationB}
                textColor={textColor}
              />
            </SimpleGrid>
            <DifferenceValues
              first={results.a}
              second={results.b}
              system={system}
              labels={labels}
            />
          </AccordionPanel>
        </AccordionItem>
      </Accordion>
    </Box>
  );
}
