import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import PhotographyGraphic from "./PhotographyGraphic";

test("applies an explicit fill to SVG labels so they stay visible in dark mode", () => {
  const markup = renderToStaticMarkup(
    <PhotographyGraphic
      distanceToSubjectInInches={72}
      nearFocalPointInInches={60}
      farFocalPointInInches={90}
      farDistanceInInches={360}
      subject="Human"
      focalLength={50}
      aperture={1.8}
      system="Imperial"
      verticalFieldOfView={27}
      textColor="#f7fafc"
    />
  );

  assert.match(markup, /<text[^>]*fill="#f7fafc"/i);
});

test("renders vertical distance labels with a dark clipped overlay inside the field-of-view area", () => {
  const markup = renderToStaticMarkup(
    <PhotographyGraphic
      distanceToSubjectInInches={72}
      nearFocalPointInInches={60}
      farFocalPointInInches={90}
      farDistanceInInches={360}
      subject="Human"
      focalLength={50}
      aperture={1.8}
      system="Imperial"
      verticalFieldOfView={27}
      textColor="#f7fafc"
    />
  );

  assert.match(markup, /clip-path="url\(#fov\)"/i);
  assert.match(markup, /<text[^>]*fill="#1a202c"[^>]*rotate\(-90\)/i);
  assert.match(markup, /<text[^>]*fill="#1a202c"[^>]*rotate\(90\)/i);
});

test("viewBox includes the full scene range after allowing space before the lens", () => {
  const markup = renderToStaticMarkup(
    <PhotographyGraphic
      distanceToSubjectInInches={72}
      nearFocalPointInInches={60}
      farFocalPointInInches={90}
      farDistanceInInches={360}
      subject="Human"
      focalLength={50}
      aperture={1.8}
      system="Imperial"
      verticalFieldOfView={27}
      textColor="#f7fafc"
    />
  );

  assert.match(markup, /viewBox="-43\.5 0 403\.5 /);
});

test("camera height moves the camera illustration while subject coordinates stay fixed", () => {
  const render = (cameraHeightInInches?: number) => renderToStaticMarkup(
    <PhotographyGraphic
      distanceToSubjectInInches={72}
      nearFocalPointInInches={60}
      farFocalPointInInches={90}
      farDistanceInInches={360}
      subject="Human"
      focalLength={50}
      aperture={1.8}
      system="Imperial"
      verticalFieldOfView={27}
      cameraHeightInInches={cameraHeightInInches}
    />
  );

  const defaultMarkup = render();
  const raisedMarkup = render(67.7);
  assert.match(defaultMarkup, /data-testid="camera-illustration" transform="translate\(0 0\)"/);
  assert.match(raisedMarkup, /data-testid="camera-illustration" transform="translate\(0 -10\)"/);
  assert.match(defaultMarkup, /data-testid="subject-position" transform="translate\(72\)"/);
  assert.match(raisedMarkup, /data-testid="subject-position" transform="translate\(72\)"/);
});

test("vertical tilt changes both viewing cone and lens direction indicator", () => {
  const render = (cameraTiltDegrees: number) => renderToStaticMarkup(
    <PhotographyGraphic
      distanceToSubjectInInches={72}
      nearFocalPointInInches={60}
      farFocalPointInInches={90}
      farDistanceInInches={360}
      subject="Human"
      focalLength={50}
      aperture={1.8}
      system="Imperial"
      verticalFieldOfView={27}
      cameraTiltDegrees={cameraTiltDegrees}
    />
  );

  const levelMarkup = render(0);
  const tiltedMarkup = render(20);
  assert.match(tiltedMarkup, /data-testid="lens-direction" transform="translate\(0 14\.3\) rotate\(-20\)"/);
  assert.notEqual(
    levelMarkup.match(/data-testid="field-of-view" d="([^"]+)"/)?.[1],
    tiltedMarkup.match(/data-testid="field-of-view" d="([^"]+)"/)?.[1]
  );
});

test("camera height and tilt remain within visible scene bounds", () => {
  const markup = renderToStaticMarkup(
    <PhotographyGraphic
      distanceToSubjectInInches={72}
      nearFocalPointInInches={60}
      farFocalPointInInches={90}
      farDistanceInInches={360}
      subject="Human"
      focalLength={50}
      aperture={1.8}
      system="Imperial"
      verticalFieldOfView={27}
      cameraHeightInInches={200}
      cameraTiltDegrees={90}
    />
  );

  assert.match(markup, /data-testid="camera-illustration" transform="translate\(0 -38\.3\)"/);
  assert.match(markup, /data-testid="lens-direction" transform="translate\(0 -24\) rotate\(-30\)"/);
  const viewBox = markup.match(/viewBox="-43\.5 (-?[\d.]+) 403\.5 ([\d.]+)"/);
  assert.ok(viewBox);
  const top = Number(viewBox[1]);
  const sceneHeight = Number(viewBox[2]);
  const bottom = top + sceneHeight;
  assert.ok(top <= -38.3);
  assert.ok(bottom >= -38.3 + 70);
});
