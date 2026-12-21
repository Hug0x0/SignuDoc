import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ANALYSIS_FRAME_HEIGHT,
  ANALYSIS_FRAME_WIDTH,
  decideSignerPhoto,
  describeSignerPhotoChecks,
  describeSignerPhotoProblem,
  judgeFaces,
  judgeFrame,
  meanFrameDifference,
  measureFrame,
  MIN_MOTION_DIFFERENCE,
} from "./signer-photo-analysis.ts";

const PIXELS = ANALYSIS_FRAME_WIDTH * ANALYSIS_FRAME_HEIGHT;

/** An RGBA frame whose grey level at each pixel comes from `level`. */
function frame(level: (pixel: number) => number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(PIXELS * 4);

  for (let pixel = 0; pixel < PIXELS; pixel += 1) {
    const value = level(pixel);

    data[pixel * 4] = value;
    data[pixel * 4 + 1] = value;
    data[pixel * 4 + 2] = value;
    data[pixel * 4 + 3] = 255;
  }

  return data;
}

/** Something like a face on a background: stripes of light and shade. */
const scene = (shift = 0) =>
  frame(
    (pixel) =>
      60 + ((((pixel % ANALYSIS_FRAME_WIDTH) + shift) >> 3) % 2 ? 120 : 0),
  );

test("a uniform frame is blank, and a dark or bright one is said to be so", () => {
  assert.equal(judgeFrame(measureFrame(frame(() => 128))), "blank");
  assert.equal(judgeFrame(measureFrame(frame(() => 5))), "too_dark");
  assert.equal(judgeFrame(measureFrame(frame(() => 250))), "too_bright");
  assert.equal(judgeFrame(measureFrame(scene())), null);
  assert.deepEqual(measureFrame(new Uint8ClampedArray(0)), {
    mean: 0,
    stdDev: 0,
  });
});

test("two identical frames show no movement, and a moved scene does", () => {
  assert.equal(meanFrameDifference(scene(), scene()), 0);
  assert.ok(meanFrameDifference(scene(), scene(4)) > MIN_MOTION_DIFFERENCE);
  // Frames of different sizes are never taken for movement.
  assert.equal(meanFrameDifference(scene(), new Uint8ClampedArray(8)), 0);
});

test("a still image held to the camera fails, and so does a blank screen", () => {
  const still = decideSignerPhoto({
    faces: null,
    frame: measureFrame(scene()),
    frameWidth: 1280,
    motionDifference: meanFrameDifference(scene(), scene()),
  });

  assert.deepEqual(still, { ok: false, problem: "no_motion" });

  const blank = decideSignerPhoto({
    faces: [{ height: 400, width: 400 }],
    frame: measureFrame(frame(() => 120)),
    frameWidth: 1280,
    motionDifference: 10,
  });

  assert.deepEqual(blank, { ok: false, problem: "blank" });
});

test("without a face detector, a live picture passes and says no face check ran", () => {
  assert.deepEqual(
    decideSignerPhoto({
      faces: null,
      frame: measureFrame(scene()),
      frameWidth: 1280,
      motionDifference: meanFrameDifference(scene(), scene(4)),
    }),
    { faceCheck: "face_check_unavailable", motionDetected: true, ok: true },
  );
});

test("with a face detector, exactly one face big enough is needed", () => {
  const live = {
    frame: measureFrame(scene()),
    frameWidth: 1280,
    motionDifference: 5,
  };

  assert.deepEqual(
    decideSignerPhoto({ ...live, faces: [{ height: 380, width: 320 }] }),
    { faceCheck: "face_detected", motionDetected: true, ok: true },
  );
  assert.deepEqual(decideSignerPhoto({ ...live, faces: [] }), {
    ok: false,
    problem: "no_face",
  });
  assert.deepEqual(
    decideSignerPhoto({
      ...live,
      faces: [
        { height: 300, width: 300 },
        { height: 300, width: 300 },
      ],
    }),
    { ok: false, problem: "several_faces" },
  );
  assert.deepEqual(
    decideSignerPhoto({ ...live, faces: [{ height: 60, width: 60 }] }),
    { ok: false, problem: "face_too_small" },
  );
  assert.equal(judgeFaces([{ height: 10, width: 10 }], 0), "face_too_small");
});

test("every problem has words for the signer", () => {
  for (const problem of [
    "blank",
    "face_too_small",
    "no_face",
    "no_motion",
    "several_faces",
    "too_bright",
    "too_dark",
  ] as const) {
    assert.ok(describeSignerPhotoProblem(problem).length > 10, problem);
  }
});

test("the certificate wording never claims a face check that did not run", () => {
  assert.equal(
    describeSignerPhotoChecks({
      faceCheck: "face_check_unavailable",
      motionDetected: true,
    }),
    "Photo taken with the device camera; face detection: not available in the signer's browser; movement between two frames: seen",
  );
  assert.match(
    describeSignerPhotoChecks({
      faceCheck: "face_detected",
      motionDetected: false,
    }),
    /face detection: passed .*; movement between two frames: not seen$/,
  );
  // Anything unknown is read as no face check.
  assert.match(
    describeSignerPhotoChecks({ faceCheck: "verified", motionDetected: null }),
    /face detection: not available/,
  );
});
