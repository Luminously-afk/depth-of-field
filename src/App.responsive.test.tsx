import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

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

  try {
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    });
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: "en-US",
    });

    await page.goto(appUrl, { waitUntil: "networkidle" });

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

    await browser.close();

    assert.ok(
      width.client >= width.scroll,
      `expected sensor select visible width ${width.client}px to fit ${width.scroll}px of content`
    );
  } finally {
    server.kill();
    await once(server, "exit").catch(() => undefined);
  }
});

test("saved configurations persist and support save, load, overwrite, presets, and confirmed delete", async () => {
  const port = await getOpenPort();
  const { server, appUrl } = await startVite(port);

  try {
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "en-US" });
    await page.goto(appUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Understand the calculations/ }).click();
    const hyperfocalExample = page.getByText(/10\.83 m/);
    assert.equal(await hyperfocalExample.isVisible(), false);
    await page.getByRole("button", { name: "Hyperfocal distance" }).click();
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
    await browser.close();
  } finally {
    server.kill();
    await once(server, "exit").catch(() => undefined);
  }
});
