import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page, type LaunchOptions } from "playwright";

const VITE_BIN = fileURLToPath(
  new URL("../node_modules/vite/bin/vite.js", import.meta.url)
);

async function launchTestBrowser(options: LaunchOptions = {}) {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (executablePath) return chromium.launch({ ...options, executablePath });
  try {
    return await chromium.launch(options);
  } catch (error) {
    // A fresh npm install may not include Playwright's browser download.
    // Only recover from a missing binary; actual browser launch failures must surface.
    if (!(error instanceof Error) || !error.message.includes("Executable doesn't exist")) throw error;
    return chromium.launch({ ...options, channel: "chrome" });
  }
}

// Allow tiny GPU rasterization differences, while checking actual rendered pixels.
async function imageDifference(page: Page, a: Buffer, b: Buffer) {
  return page.evaluate(async sources => {
    const pixels = await Promise.all(sources.map(async src => {
      const image = new Image(); image.src = src; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext("2d")!; context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    }));
    if (pixels[0].length !== pixels[1].length) return Infinity;
    return pixels[0].reduce((sum, value, i) => sum + Math.abs(value - pixels[1][i]), 0) / pixels[0].length;
  }, [a, b].map(buffer => `data:image/png;base64,${buffer.toString("base64")}`));
}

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

test("2D fallback: mobile controls and comparison configurations remain usable and independent", async () => {
  const port = await getOpenPort();
  const { server, appUrl } = await startVite(port);
  let browser: Browser | undefined;

  try {
    browser = await launchTestBrowser({
      headless: true,
      args: ["--disable-webgl"],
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
    browser = await launchTestBrowser({
      headless: true,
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

test("monitor enlarges, follows scrolling on demand, and keeps one synchronized POV", async () => {
  const { server, appUrl } = await startVite(await getOpenPort());
  let browser: Browser | undefined;
  try {
    browser = await launchTestBrowser({
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "en-US" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(appUrl, { waitUntil: "networkidle" });
    const pov = page.getByTestId("scene-pov");
    const initial = await pov.getAttribute("data-camera");
    const inlineWidth = (await pov.boundingBox())!.width;
    const expand = page.getByRole("button", { name: "Enlarge preview", exact: true });
    await expand.click();
    const dialog = page.getByRole("dialog", { name: "Camera preview", exact: true });
    await dialog.waitFor();
    await dialog.getByTestId("scene-pov").waitFor();
    assert.ok((await pov.boundingBox())!.width > inlineWidth * 1.5);
    assert.equal(await pov.count(), 1);
    await page.waitForFunction(expected => document.querySelector('[data-testid="scene-pov"]')?.getAttribute("data-camera") === expected, initial);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await expand.evaluate(element => element === document.activeElement), true);
    const follow = page.getByRole("checkbox", { name: "Follow while scrolling", exact: true });
    await follow.press("Space");
    await page.getByRole("link", { name: "Benedict (Luminously-afk)" }).scrollIntoViewIfNeeded();
    const floating = page.getByRole("region", { name: "Floating camera preview", exact: true });
    await floating.waitFor();
    assert.equal(await pov.count(), 1);
    assert.equal(await floating.evaluate(element => getComputedStyle(element).position), "fixed");
    await page.getByRole("slider", { name: "focal length", exact: true }).press("End");
    await page.waitForFunction(() => {
      const camera = document.querySelector('[data-testid="scene-pov"]')?.getAttribute("data-camera");
      return camera && JSON.parse(camera).fov < 10;
    });
    await floating.getByRole("button", { name: "Enlarge preview", exact: true }).click();
    await dialog.waitFor();
    assert.equal(await pov.count(), 1);
    await dialog.getByRole("button", { name: "Close enlarged preview" }).click();
    await dialog.waitFor({ state: "hidden" });
    await floating.waitFor();
    await floating.getByRole("button", { name: "Stop following preview" }).click();
    await floating.waitFor({ state: "hidden" });
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.equal(await follow.isChecked(), false);
    await page.setViewportSize({ width: 390, height: 844 });
    await expand.click();
    await dialog.waitFor();
    assert.ok((await dialog.boundingBox())!.width <= 390);
    await dialog.getByRole("checkbox", { name: "Follow while scrolling", exact: true }).press("Space");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.getByRole("link", { name: "Benedict (Luminously-afk)" }).scrollIntoViewIfNeeded();
    await floating.waitFor();
    const mobileBox = (await floating.boundingBox())!;
    assert.ok(mobileBox.x >= 0 && mobileBox.x + mobileBox.width <= 390);
    assert.ok(mobileBox.y >= 0 && mobileBox.y + mobileBox.height <= 844);
    await page.evaluate(() => window.scrollTo(0, 0));
    await floating.waitFor({ state: "hidden" });
    assert.equal(await follow.isChecked(), true);
    assert.equal(await pov.count(), 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close().catch(() => undefined);
    server.kill();
    await once(server, "exit").catch(() => undefined);
  }
});

test("live 3D views share camera state, preserve optics, and keep editor navigation independent", async () => {
  const { server, appUrl } = await startVite(await getOpenPort());
  let browser: Browser | undefined;
  try {
    browser = await launchTestBrowser({
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "en-US" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(appUrl, { waitUntil: "networkidle" });
    const preview = page.getByTestId("scene-pov");
    const editor = page.getByTestId("scene-editor");
    await preview.waitFor();
    type State = { height: number; tilt: number; rotation: number; fov: number; aspect: number; focus: number; subjectZ: number; near: number; far: number };
    const state = async (): Promise<State> => JSON.parse((await preview.getAttribute("data-camera"))!);
    const waitState = async (key: keyof State, value: number) => {
      await page.waitForFunction(({ key, value }) => {
        const data = document.querySelector('[data-testid="scene-pov"]')?.getAttribute("data-camera");
        return data && JSON.parse(data)[key] === value;
      }, { key, value });
      assert.equal(await preview.getAttribute("data-camera"), await editor.getAttribute("data-camera"));
    };
    const initial = await state();
    const initialPixels = await preview.screenshot();
    const near = page.getByText("Near Focus", { exact: true }).first().locator("..");
    const nearText = await near.innerText();
    const height = page.getByRole("slider", { name: "Camera height above ground" });
    const tilt = page.getByRole("slider", { name: "Camera vertical tilt" });
    const rotation = page.getByRole("slider", { name: "Camera horizontal rotation" });
    await height.press("End");
    await waitState("height", 96);
    assert.ok(await imageDifference(page, initialPixels, await preview.screenshot()) > 1, "height changes the rendered scene");
    await tilt.press("End"); await waitState("tilt", 30);
    const upPixels = await preview.screenshot();
    await tilt.press("Home"); await waitState("tilt", -30);
    assert.ok(await imageDifference(page, upPixels, await preview.screenshot()) > 1, "tilt changes the rendered scene");
    await rotation.press("End"); await waitState("rotation", 60);
    assert.equal((await state()).subjectZ, initial.subjectZ);
    assert.equal(await near.innerText(), nearText);
    await height.press("Home"); await waitState("height", 0);
    await page.getByRole("button", { name: "Reset camera position", exact: true }).click();
    await waitState("height", 57.7);
    assert.deepEqual(await state(), initial);
    assert.ok(await imageDifference(page, initialPixels, await preview.screenshot()) < 0.05, "reset restores the original composition");

    const editorPixels = await editor.screenshot();
    const rect = (await editor.boundingBox())!;
    await page.mouse.move(rect.x + 40, rect.y + 40);
    await page.mouse.down(); await page.mouse.move(rect.x + 150, rect.y + 95, { steps: 8 }); await page.mouse.up();
    await page.mouse.wheel(0, -100);
    assert.equal(editorPixels.equals(await editor.screenshot()), false);
    assert.deepEqual(await state(), initial);
    assert.ok(await imageDifference(page, initialPixels, await preview.screenshot()) < 0.05, "editor orbit/zoom leaves POV pixels unchanged");
    await page.getByRole("button", { name: "Reset editor view" }).click();

    await page.getByRole("slider", { name: "aperture", exact: true }).press("End");
    await page.waitForFunction(nearLimit => {
      const data = document.querySelector('[data-testid="scene-pov"]')?.getAttribute("data-camera");
      return data && JSON.parse(data).near !== nearLimit;
    }, initial.near);
    assert.equal((await state()).fov, initial.fov);
    assert.notEqual((await state()).near, initial.near);
    const focal = page.getByRole("slider", { name: "focal length", exact: true });
    await focal.press("End");
    await page.waitForFunction(fov => {
      const data = document.querySelector('[data-testid="scene-pov"]')?.getAttribute("data-camera");
      return data && JSON.parse(data).fov < fov;
    }, initial.fov);
    await page.getByRole("slider", { name: "distance to subject", exact: true }).press("End");
    await waitState("focus", 400 * 0.0254);
    assert.equal((await state()).subjectZ, -400 * 0.0254);

    await page.getByRole("combobox", { name: "Sensor", exact: true }).selectOption("Custom");
    await page.getByRole("spinbutton", { name: "Width (mm)" }).fill("24");
    await page.getByRole("spinbutton", { name: "Height (mm)" }).fill("36");
    await waitState("aspect", 2 / 3);
    const previewBox = (await preview.boundingBox())!;
    assert.ok(Math.abs(previewBox.width / previewBox.height - 2 / 3) < 0.01, "sensor frame is letterboxed without distortion");
    await page.getByRole("spinbutton", { name: "Width (mm)" }).fill("0");
    assert.equal(await page.getByRole("alert").isVisible(), true);
    await page.getByRole("spinbutton", { name: "Width (mm)" }).fill("36");

    // Camera/lens restrictions still drive the existing focal length and aperture state.
    const camera = page.getByRole("combobox", { name: "Camera", exact: true });
    const cameraId = await camera.locator("option").nth(1).getAttribute("value");
    await camera.selectOption(cameraId!);
    const lens = page.getByRole("combobox", { name: "Lens", exact: true });
    const lensId = await lens.locator('option[value]:not([value=""])').first().getAttribute("value");
    await lens.selectOption(lensId!);
    assert.ok(Number(await focal.getAttribute("aria-valuenow")) > 0);

    const monitor = preview.locator("..").locator("..").locator("..");
    const beforeLighting = await monitor.screenshot();
    await page.locator('select').filter({ has: page.locator('option[value="golden"]') }).selectOption("winter");
    assert.ok(await imageDifference(page, beforeLighting, await monitor.screenshot()) > 1, "lighting updates the live scene");
    const beforeExposure = await monitor.screenshot();
    await page.getByRole("slider", { name: "Light intensity", exact: true }).press("Home");
    assert.ok(await imageDifference(page, beforeExposure, await monitor.screenshot()) > 1, "exposure filter still affects the live camera image");
    await page.getByRole("checkbox", { name: "Polariser (CPL)" }).press("Space");
    await page.getByRole("checkbox", { name: "UV filter", exact: true }).press("Space");

    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const overflow = await page.evaluate(() => ({
        viewport: window.innerWidth,
        width: document.documentElement.scrollWidth,
        elements: Array.from(document.querySelectorAll<HTMLElement>("body *")).filter(element => element instanceof HTMLElement && element.getBoundingClientRect().right + window.scrollX > window.innerWidth + 1).map(element => ({ tag: element.tagName, text: element.textContent?.slice(0, 80), right: element.getBoundingClientRect().right + window.scrollX })).slice(-8),
      }));
      assert.ok(overflow.width <= overflow.viewport, JSON.stringify(overflow));
      const box = (await editor.boundingBox())!;
      assert.ok(box.width > 250 && box.height >= 260);
    }
    assert.deepEqual(errors, []);

    // Loss of either WebGL context switches both views to the working 2D fallback.
    await preview.evaluate(canvas => {
      (canvas as HTMLCanvasElement).getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    await page.getByText(/3D is unavailable in this browser/).waitFor();
    assert.equal(await page.locator("canvas").count(), 0);
    assert.equal(await page.getByTestId("subject-position").first().isVisible(), true);
  } finally {
    await browser?.close().catch(() => undefined);
    server.kill();
    await once(server, "exit").catch(() => undefined);
  }
});
