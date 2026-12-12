import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Box, Button, Flex, FormControl, FormLabel, IconButton, Modal, ModalBody,
  ModalCloseButton, ModalContent, ModalHeader, ModalOverlay, Portal, Switch,
  Text, useColorModeValue,
} from "@chakra-ui/react";
import { FiX } from "react-icons/fi";

/** Relocates one monitor, keeping camera state owned by the shared scene provider. */
export default function MonitorPreview({ children }: { children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const [follow, setFollow] = useState(false);
  const [aboveViewport, setAboveViewport] = useState(false);
  const [inlineHeight, setInlineHeight] = useState<number>();
  const anchor = useRef<HTMLDivElement>(null);
  const inline = useRef<HTMLDivElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const switchId = useId();
  const floating = follow && aboveViewport && !expanded;
  const relocated = floating || expanded;
  const background = useColorModeValue("white", "gray.800");
  const border = useColorModeValue("gray.200", "gray.600");

  useEffect(() => {
    if (!anchor.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      setAboveViewport(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(anchor.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!inline.current || relocated) return;
    const element = inline.current;
    const measure = () => setInlineHeight(element.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [relocated]);

  const followControl = <FormControl display="flex" alignItems="center" width="auto">
    <FormLabel htmlFor={switchId} fontSize="xs" mb={0} mr={2}>Follow while scrolling</FormLabel>
    <Switch id={switchId} size="sm" isChecked={follow} onChange={event => setFollow(event.target.checked)} />
  </FormControl>;

  const panel = <Box bg={background} rounded="lg" p={floating ? 2 : 0}>
    <Flex gap={2} align="center" justify="space-between" wrap="wrap" mb={2}>
      <Button ref={expandButton} size="xs" variant="outline" onClick={() => setExpanded(true)}>Enlarge preview</Button>
      {floating ? <IconButton aria-label="Stop following preview" icon={<FiX />} size="xs" variant="ghost" onClick={() => setFollow(false)} /> : followControl}
    </Flex>
    {children}
  </Box>;

  return <>
    <Box ref={anchor} minH={relocated ? inlineHeight : undefined} data-testid="monitor-anchor">
      {relocated ? <Text fontSize="xs" color="gray.500" pt={2}>Preview is {expanded ? "enlarged" : "following your scroll"}.</Text> : <Box ref={inline}>{panel}</Box>}
    </Box>
    {floating && <Portal>
      <Box data-testid="floating-monitor" role="region" aria-label="Floating camera preview"
        position="fixed" bottom={3} right={3} zIndex="sticky" w={{ base: "260px", md: "360px" }}
        maxW="calc(100vw - 24px)" maxH="calc(100dvh - 24px)" overflowY="auto"
        border="1px" borderColor={border} rounded="lg" shadow="xl">
        {panel}
      </Box>
    </Portal>}
    <Modal isOpen={expanded} onClose={() => setExpanded(false)} isCentered
      initialFocusRef={closeButton} finalFocusRef={expandButton}>
      <ModalOverlay />
      <ModalContent maxW="min(1100px, calc(100vw - 24px))" maxH="calc(100dvh - 24px)">
        <ModalHeader fontSize="md" pr={12}>Camera preview</ModalHeader>
        <ModalCloseButton ref={closeButton} aria-label="Close enlarged preview" />
        <ModalBody px={{ base: 2, md: 6 }} pb={4} overflowY="auto">
          <Flex justify="flex-end" mb={3}>{expanded && followControl}</Flex>
          <Box w="100%" maxW="max(180px, calc(150dvh - 300px))" mx="auto">{expanded && children}</Box>
        </ModalBody>
      </ModalContent>
    </Modal>
  </>;
}
