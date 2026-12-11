import { useRef, useState } from "react";
import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Badge,
  Box,
  Button,
  Flex,
  Input,
  SimpleGrid,
  Stack,
  Text,
  useColorModeValue,
} from "@chakra-ui/react";
import {
  BUILT_IN_PRESETS,
  isValidConfigurationSnapshot,
  loadSavedConfigurations,
  removeSavedConfiguration,
  saveSavedConfigurations,
  upsertSavedConfiguration,
  type CameraConfigurationSnapshot,
  type SavedConfiguration,
} from "./savedConfigurations";

type Props = {
  configuration: CameraConfigurationSnapshot;
  onLoad: (configuration: CameraConfigurationSnapshot) => void;
  sensorName: (sensor: string) => string;
};

function describeConfiguration(configuration: CameraConfigurationSnapshot, sensorName: Props["sensorName"]) {
  return `${sensorName(configuration.sensor)} · ${configuration.focalLengthMm} mm · f/${configuration.aperture.toFixed(1)} · ${configuration.subjectDistanceInches} in`;
}

function createId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `config-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function SavedConfigurationsPanel({ configuration, onLoad, sensorName }: Props) {
  const [saved, setSaved] = useState<SavedConfiguration[]>(() => loadSavedConfigurations());
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [configurationError, setConfigurationError] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SavedConfiguration | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const borderColor = useColorModeValue("gray.200", "gray.600");
  const muted = useColorModeValue("gray.600", "gray.300");

  const persist = (next: SavedConfiguration[]) => {
    setSaved(next);
    setStorageError(!saveSavedConfigurations(next));
  };

  const beginSave = () => {
    setEditingId(null);
    setName("");
    setConfigurationError(false);
    setFormOpen(true);
  };

  const beginEdit = (entry: SavedConfiguration) => {
    onLoad(entry.configuration);
    setEditingId(entry.id);
    setName(entry.name);
    setConfigurationError(false);
    setFormOpen(true);
  };

  const save = () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    if (!isValidConfigurationSnapshot(configuration)) {
      setConfigurationError(true);
      return;
    }
    setConfigurationError(false);
    const existing = editingId ? saved.find((item) => item.id === editingId) : undefined;
    const now = new Date().toISOString();
    const entry: SavedConfiguration = {
      id: existing?.id ?? createId(),
      name: trimmedName,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      configuration: { ...configuration },
    };
    persist(upsertSavedConfiguration(saved, entry));
    setFormOpen(false);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    persist(removeSavedConfiguration(saved, deleteTarget.id));
    setDeleteTarget(null);
  };

  return (
    <Box px={{ base: 4, md: 6 }} pb={6}>
      <Accordion allowToggle>
        <AccordionItem border="1px" borderColor={borderColor} rounded="lg">
          <AccordionButton py={4}>
            <Box flex="1" textAlign="left">
              <Text fontWeight="semibold">Saved Camera Configurations &amp; Presets</Text>
              <Text fontSize="sm" color={muted}>Save and restore camera setups on this device.</Text>
            </Box>
            <AccordionIcon />
          </AccordionButton>
          <AccordionPanel pb={5}>
            <Flex justify="space-between" align="center" gap={3} mb={4} wrap="wrap">
              <Text fontSize="sm" color={muted}>Saved configurations are stored in this browser.</Text>
              <Button size="sm" colorScheme="teal" onClick={beginSave}>Save current configuration</Button>
            </Flex>

            {formOpen && (
              <Flex gap={2} mb={4} align="center" wrap="wrap">
                <Input
                  aria-label="Configuration name"
                  value={name}
                  maxLength={60}
                  placeholder="Configuration name"
                  onChange={(event) => setName(event.target.value)}
                  width={{ base: "100%", sm: "auto" }}
                  flex={{ sm: "1" }}
                />
                <Button size="sm" colorScheme="teal" onClick={save} isDisabled={!name.trim()}>
                  {editingId ? "Overwrite configuration" : "Save configuration"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setEditingId(null); setFormOpen(false); }}>Cancel</Button>
              </Flex>
            )}
            {configurationError && <Text role="alert" color="red.500" fontSize="sm" mb={3}>Correct invalid camera settings before saving this configuration.</Text>}
            {storageError && <Text role="alert" color="orange.500" fontSize="sm" mb={3}>Browser storage is unavailable. Changes are only kept until this page closes.</Text>}

            <Text fontSize="sm" fontWeight="semibold" mb={2}>Your configurations</Text>
            {saved.length === 0 ? (
              <Text fontSize="sm" color={muted} mb={5}>No saved configurations yet.</Text>
            ) : (
              <Stack spacing={2} mb={5}>
                {saved.map((entry) => (
                  <Flex key={entry.id} borderWidth="1px" borderColor={borderColor} rounded="md" p={3} gap={3} justify="space-between" align={{ base: "stretch", sm: "center" }} direction={{ base: "column", sm: "row" }}>
                    <Box minW={0}>
                      <Flex align="center" gap={2}>
                        <Text fontWeight="medium" noOfLines={1}>{entry.name}</Text>
                        {editingId === entry.id && <Badge colorScheme="blue">Editing</Badge>}
                      </Flex>
                      <Text fontSize="xs" color={muted}>{describeConfiguration(entry.configuration, sensorName)}</Text>
                    </Box>
                    <Flex gap={2} wrap="wrap">
                      <Button size="xs" onClick={() => onLoad(entry.configuration)}>Load</Button>
                      <Button size="xs" variant="outline" onClick={() => beginEdit(entry)}>Edit / Overwrite</Button>
                      <Button size="xs" colorScheme="red" variant="ghost" onClick={() => setDeleteTarget(entry)}>Delete</Button>
                    </Flex>
                  </Flex>
                ))}
              </Stack>
            )}

            <Text fontSize="sm" fontWeight="semibold" mb={2}>Built-in presets</Text>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={2}>
              {BUILT_IN_PRESETS.map((preset) => (
                <Flex key={preset.id} borderWidth="1px" borderColor={borderColor} rounded="md" p={3} gap={3} justify="space-between" align="center">
                  <Box>
                    <Text fontWeight="medium">{preset.name}</Text>
                    <Text fontSize="xs" color={muted}>{preset.description}</Text>
                  </Box>
                  <Button size="xs" colorScheme="teal" variant="outline" onClick={() => onLoad(preset.configuration)}>Apply</Button>
                </Flex>
              ))}
            </SimpleGrid>
          </AccordionPanel>
        </AccordionItem>
      </Accordion>

      <AlertDialog isOpen={!!deleteTarget} leastDestructiveRef={cancelRef} onClose={() => setDeleteTarget(null)}>
        <AlertDialogOverlay>
          <AlertDialogContent>
            <AlertDialogHeader>Delete saved configuration?</AlertDialogHeader>
            <AlertDialogBody>Delete “{deleteTarget?.name}”? This cannot be undone.</AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={cancelRef} onClick={() => setDeleteTarget(null)}>Cancel</Button>
              <Button colorScheme="red" onClick={confirmDelete} ml={3}>Delete</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </Box>
  );
}
