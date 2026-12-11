import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright";

const VITE_BIN = fileURLToPath(
  new URL("../node_modules/vite/bin/vite.js", import.meta.url)
);

async function getOpenPort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  server.close();
  await once(server, "close");

  if (!address || typeof address === "string") {
    throw new Error("Could not allocate a local test port");
  }

  return address.port;
}

async function startVite(port: number) {
  const appUrl = `http://127.0.0.1:${port}/depth-of-field/`;
  const server = spawn(
    process.execPath,
    [VITE_BIN, "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  let output = "";
  server.stdout.on("data", (chunk) => {
    output += chunk.toString();
  });
  server.stderr.on("data", (chunk) => {
    output += chunk.toString();
  });

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(appUrl);
      if (response.ok) {
        return { server, appUrl };
      }
    } catch {
      // Keep polling until the dev server accepts connections.
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  server.kill();
  throw new Error(`Vite server did not start:\n${output}`);
}

test("mobile controls and comparison configurations remain usable and independent", async () => {
  const port = await getOpenPort();
  const { server, appUrl } = await startVite(port);
  let browser: Browser | undefined;

  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    });
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: "en-US",
    });

    await page.goto(appUrl, { waitUntil: "networkidle" });

    const subjectPosition = page.getByTestId("subject-position").first();
    const initialSubjectTransform = await subjectPosition.getAttribute("transform");
    const nearReadout = page.getByText("Near Focus", { exact: true }).first().locator("..");
    const initialNearReadout = await nearReadout.innerText();
    const cameraHeight = page.getByRole("slider", { name: "Camera height above ground" });
    const cameraTilt = page.getByRole("slider", { name: "Camera vertical tilt" });
    const preview = page.locator('svg[role="img"]').first();
    const previewSubject = page.getByTestId("monitor-subject");
    const previewY = async () => Number(
      (await previewSubject.getAttribute("transform"))?.match(/translate\(150 ([^)]+)\)/)?.[1]
    );
    const initialPreviewY = await previewY();
    const initialPreview = await preview.screenshot();
    const initialFocusY = Number(await page.getByTestId("monitor-focus-box").getAttribute("y"));
    const initialTrees = await page.getByTestId("monitor-trees").getAttribute("transform");
    const initialLights = await page.getByTestId("monitor-lights").getAttribute("transform");
    const initialForeground = await page.getByTestId("monitor-foreground").getAttribute("transform");
    await cameraHeight.press("End");
    assert.equal(await cameraHeight.getAttribute("aria-valuenow"), "96");
    const raisedPreviewY = await previewY();
    assert.ok(raisedPreviewY > initialPreviewY, "raising the camera lowers the subject in the monitor");
    assert.ok(Number(await page.getByTestId("monitor-focus-box").getAttribute("y")) > initialFocusY);
    assert.notEqual(await page.getByTestId("monitor-trees").getAttribute("transform"), initialTrees);
    assert.notEqual(await page.getByTestId("monitor-lights").getAttribute("transform"), initialLights);
    assert.notEqual(await page.getByTestId("monitor-foreground").getAttribute("transform"), initialForeground);
    assert.equal(initialPreview.equals(await preview.screenshot()), false, "monitor pixels change with camera height");
    const levelView = await page.getByTestId("field-of-view").first().getAttribute("d");
    await cameraTilt.press("End");
    assert.equal(await cameraTilt.getAttribute("aria-valuenow"), "30");
    assert.ok(await previewY() > raisedPreviewY, "tilting upward lowers the scene in the monitor");
    assert.ok(Number(await page.getByTestId("monitor-ground").getAttribute("y")) > 100);
    assert.notEqual(await page.getByTestId("field-of-view").first().getAttribute("d"), levelView);
    assert.match(await page.getByTestId("lens-direction").first().getAttribute("transform") ?? "", /rotate\(-30\)/);
    await cameraTilt.press("Home");
    assert.equal(await cameraTilt.getAttribute("aria-valuenow"), "-30");
    assert.ok(await previewY() < raisedPreviewY, "tilting downward raises the scene in the monitor");
    assert.ok(Number(await page.getByTestId("monitor-ground").getAttribute("y")) < 100);
    assert.equal(await page.getByTestId("monitor-hud").getAttribute("y"), "186");
    assert.equal(await nearReadout.innerText(), initialNearReadout);
    assert.match(await page.getByTestId("lens-direction").first().getAttribute("transform") ?? "", /rotate\(30\)/);
    await cameraHeight.press("Home");
    assert.equal(await cameraHeight.getAttribute("aria-valuenow"), "0");
    const viewBox = (await subjectPosition.evaluate((element) => element.closest("svg")?.getAttribute("viewBox")))?.split(" ").map(Number);
    assert.ok(viewBox);
    const cameraTransform = await page.getByTestId("camera-illustration").first().getAttribute("transform");
    const cameraShift = Number(cameraTransform?.match(/translate\(0 (-?[\d.]+)\)/)?.[1]);
    assert.ok(viewBox[1] <= cameraShift);
    assert.ok(viewBox[1] + viewBox[3] >= cameraShift + 70);
    await page.getByRole("button", { name: "Reset camera position" }).click();
    assert.equal(await cameraHeight.getAttribute("aria-valuenow"), "57.7");
    assert.equal(await cameraTilt.getAttribute("aria-valuenow"), "0");
    assert.equal(await previewY(), initialPreviewY);
    assert.equal(Number(await page.getByTestId("monitor-focus-box").getAttribute("y")), initialFocusY);
    assert.equal(await page.getByTestId("monitor-trees").getAttribute("transform"), initialTrees);
    assert.equal(await page.getByTestId("monitor-ground").getAttribute("y"), "100");
    assert.equal(await subjectPosition.getAttribute("transform"), initialSubjectTransform);
    assert.equal(await nearReadout.innerText(), initialNearReadout);

    const sensorSelect = page.getByRole("combobox", { name: "Sensor" });
    const width = await sensorSelect.evaluate((select) => ({
      client: select.clientWidth,
      scroll: select.scrollWidth,
    }));

    await sensorSelect.selectOption("Custom");
    const customWidth = page.getByRole("spinbutton", { name: "Width (mm)" });
    await customWidth.fill("0");
    assert.equal(await page.getByRole("alert").isVisible(), true);
    await customWidth.fill("36");
    assert.equal(await page.getByRole("alert").count(), 0);

    const focalSlider = page.getByRole("slider", { name: "focal length" });
    await focalSlider.press("End");
    const distanceSlider = page.getByRole("slider", { name: "distance to subject" });
    const distance = Number(await distanceSlider.getAttribute("aria-valuenow"));
    assert.ok(distance > 400 / 25.4, "focus distance remains beyond focal length");

    await page.getByRole("button", { name: /Camera Configuration Comparison/ }).click();
    const focalA = page.getByRole("slider", { name: "Configuration A Focal Length" });
    const focalB = page.getByRole("slider", { name: "Configuration B Focal Length" });
    await focalA.press("End");
    assert.equal(await focalA.getAttribute("aria-valuenow"), "400");
    assert.equal(await focalB.getAttribute("aria-valuenow"), "35");

    await page.getByRole("button", { name: "Swap configurations" }).click();
    assert.equal(await focalA.getAttribute("aria-valuenow"), "35");
    assert.equal(await focalB.getAttribute("aria-valuenow"), "400");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    assert.equal(await focalA.getAttribute("aria-valuenow"), "50");
    assert.equal(await focalB.getAttribute("aria-valuenow"), "35");

    assert.ok(
      width.client >= width.scroll,
      `expected sensor select visible width ${width.client}px to fit ${width.scroll}px of content`
    );
  } finally {
    await browser?.close().catch(() => undefined);
    server.kill();
    await once(server, "exit").catch(() => undefined);
  }
});

test("saved configurations persist and support save, load, overwrite, presets, and confirmed delete", async () => {
  const port = await getOpenPort();
  const { server, appUrl } = await startVite(port);
  let browser: Browser | undefined;

  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "en-US" });
    await page.goto(appUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Understand the calculations/ }).click();
    const hyperfocalExample = page.getByText(/10\.83 m/);
    assert.equal(await hyperfocalExample.isVisible(), false);
    await page.getByRole("button", { name: "Hyperfocal distance" }).click();
    await hyperfocalExample.waitFor({ state: "visible" });
    assert.equal(await hyperfocalExample.isVisible(), true);
    await page.getByRole("button", { name: /Saved Camera Configurations & Presets/ }).click();
    await page.getByRole("button", { name: "Save current configuration" }).click();
    await page.getByRole("textbox", { name: "Configuration name" }).fill("Test setup");
    await page.getByRole("button", { name: "Save configuration" }).click();
    assert.equal(await page.getByText("Test setup", { exact: true }).count(), 1);

    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Saved Camera Configurations & Presets/ }).click();
    assert.equal(await page.getByText("Test setup", { exact: true }).count(), 1);
    await page.getByRole("button", { name: "Load", exact: true }).click();
    assert.equal(await page.getByRole("slider", { name: "focal length" }).getAttribute("aria-valuenow"), "50");

    await page.getByRole("button", { name: "Edit / Overwrite" }).click();
    await page.getByRole("slider", { name: "aperture" }).press("End");
    await page.getByRole("button", { name: "Overwrite configuration" }).click();
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Saved Camera Configurations & Presets/ }).click();
    await page.getByRole("button", { name: "Load", exact: true }).click();
    assert.equal(await page.getByRole("slider", { name: "aperture" }).getAttribute("aria-valuenow"), "22");

    await page.getByRole("button", { name: "Apply", exact: true }).first().click();
    assert.equal(await page.getByRole("slider", { name: "focal length" }).getAttribute("aria-valuenow"), "85");

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    assert.equal(await dialog.isVisible(), true);
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    assert.equal(await page.getByText("Test setup", { exact: true }).count(), 0);
  } finally {
    await browser?.close().catch(() => undefined);
    server.kill();
    await once(server, "exit").catch(() => undefined);
  }
});
