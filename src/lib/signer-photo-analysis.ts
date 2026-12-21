// What the signer's browser checks about the photo it takes when the sender
// asked for one (issue #354). Shared by the capture screen and the server,
// and free of any browser or Node API so it can be tested on its own.
//
// These are light checks, run in the signer's own browser, and they are
// recorded for what they are:
//
// - The picture is not blank: its brightness varies across the frame, and
//   it is neither almost black nor almost white. A covered lens or a blank
//   screen fails.
// - Something moved: two frames taken about a second apart differ by more
//   than camera noise, measured on small, smoothed copies of them. A still
//   image held to the camera, or a blank screen, fails; a person in front
//   of it, who is never perfectly still, passes. It is a cue, not proof:
//   a video played to the camera would pass too.
// - One face: only where the browser has a face detector (the Shape
//   Detection API's FaceDetector, missing from most browsers today). It
//   must find exactly one face, big enough to be the person at the device.
//   Where there is none, the photo is still taken and the record says that
//   no face check was possible.
//
// None of this says who the person is. The photo is kept with the envelope
// so that a person can look at it later; the server cannot check the face
// itself, and the certificate says only what was checked.

export const signerPhotoFaceChecks = [
  "face_detected",
  "face_check_unavailable",
] as const;

export type SignerPhotoFaceCheck = (typeof signerPhotoFaceChecks)[number];

/** The size the browser analyses frames at: small, so noise averages out. */
export const ANALYSIS_FRAME_WIDTH = 96;
export const ANALYSIS_FRAME_HEIGHT = 72;

/** How long the browser waits between the two frames it compares. */
export const MOTION_FRAME_GAP_MS = 1000;

/**
 * Below this spread of brightness (0 to 255) the frame is one flat colour:
 * a covered lens, a blank screen, a wall.
 */
export const MIN_LUMINANCE_STDDEV = 12;
export const MIN_MEAN_LUMINANCE = 25;
export const MAX_MEAN_LUMINANCE = 235;

/**
 * The mean change of brightness per pixel (0 to 255) between the two small
 * frames above which something is taken to have moved. Camera noise on a
 * still scene stays well under it once the frames are scaled down.
 */
export const MIN_MOTION_DIFFERENCE = 1.5;

/** A face narrower than this share of the frame is too far away. */
export const MIN_FACE_WIDTH_RATIO = 0.15;

export type FrameStats = { mean: number; stdDev: number };

export type FaceBox = { height: number; width: number };

/** Perceived brightness of each pixel of an RGBA frame, 0 to 255. */
function luminanceAt(rgba: ArrayLike<number>, offset: number): number {
  return (
    0.299 * (rgba[offset] ?? 0) +
    0.587 * (rgba[offset + 1] ?? 0) +
    0.114 * (rgba[offset + 2] ?? 0)
  );
}

/** Mean and spread of the brightness of an RGBA frame. */
export function measureFrame(rgba: ArrayLike<number>): FrameStats {
  const pixels = Math.floor(rgba.length / 4);

  if (pixels === 0) {
    return { mean: 0, stdDev: 0 };
  }

  let sum = 0;
  let sumOfSquares = 0;

  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const value = luminanceAt(rgba, pixel * 4);

    sum += value;
    sumOfSquares += value * value;
  }

  const mean = sum / pixels;
  const variance = Math.max(0, sumOfSquares / pixels - mean * mean);

  return { mean, stdDev: Math.sqrt(variance) };
}

/**
 * The mean change of brightness per pixel between two RGBA frames of the
 * same size, 0 to 255. Frames of different sizes count as no change.
 */
export function meanFrameDifference(
  first: ArrayLike<number>,
  second: ArrayLike<number>,
): number {
  if (first.length !== second.length || first.length < 4) {
    return 0;
  }

  const pixels = Math.floor(first.length / 4);
  let total = 0;

  for (let pixel = 0; pixel < pixels; pixel += 1) {
    total += Math.abs(
      luminanceAt(first, pixel * 4) - luminanceAt(second, pixel * 4),
    );
  }

  return total / pixels;
}

export type FrameProblem = "blank" | "too_bright" | "too_dark";

export function judgeFrame(stats: FrameStats): FrameProblem | null {
  if (stats.mean < MIN_MEAN_LUMINANCE) {
    return "too_dark";
  }

  if (stats.mean > MAX_MEAN_LUMINANCE) {
    return "too_bright";
  }

  return stats.stdDev < MIN_LUMINANCE_STDDEV ? "blank" : null;
}

export type FaceProblem = "face_too_small" | "no_face" | "several_faces";

export function judgeFaces(
  faces: readonly FaceBox[],
  frameWidth: number,
): FaceProblem | null {
  if (faces.length === 0) {
    return "no_face";
  }

  if (faces.length > 1) {
    return "several_faces";
  }

  const [face] = faces;

  return face &&
    frameWidth > 0 &&
    face.width / frameWidth >= MIN_FACE_WIDTH_RATIO
    ? null
    : "face_too_small";
}

export type SignerPhotoProblem = FaceProblem | FrameProblem | "no_motion";

export type SignerPhotoDecision =
  | {
      faceCheck: SignerPhotoFaceCheck;
      motionDetected: true;
      ok: true;
    }
  | { ok: false; problem: SignerPhotoProblem };

/**
 * Whether the photo can be kept, from what the browser measured. `faces` is
 * null when the browser has no face detector, or it failed to run.
 */
export function decideSignerPhoto(input: {
  faces: readonly FaceBox[] | null;
  frame: FrameStats;
  frameWidth: number;
  motionDifference: number;
}): SignerPhotoDecision {
  const frameProblem = judgeFrame(input.frame);

  if (frameProblem) {
    return { ok: false, problem: frameProblem };
  }

  if (input.motionDifference < MIN_MOTION_DIFFERENCE) {
    return { ok: false, problem: "no_motion" };
  }

  if (input.faces === null) {
    return {
      faceCheck: "face_check_unavailable",
      motionDetected: true,
      ok: true,
    };
  }

  const faceProblem = judgeFaces(input.faces, input.frameWidth);

  return faceProblem
    ? { ok: false, problem: faceProblem }
    : { faceCheck: "face_detected", motionDetected: true, ok: true };
}

const PROBLEM_MESSAGES: Record<SignerPhotoProblem, string> = {
  blank:
    "The picture looks blank. Check that nothing covers the camera and that your face is in view.",
  face_too_small: "Move closer, so your face fills more of the picture.",
  no_face:
    "No face was found. Face the camera in good light, with your whole face in view.",
  no_motion:
    "The picture did not change at all, as if it were a still image. Look at the camera and move your head slightly while the photo is taken.",
  several_faces:
    "More than one face is in the picture. Only you should be in view.",
  too_bright: "The picture is too bright. Move away from direct light.",
  too_dark: "The picture is too dark. Move somewhere with more light.",
};

export function describeSignerPhotoProblem(problem: SignerPhotoProblem) {
  return PROBLEM_MESSAGES[problem];
}

/**
 * The certificate's words for what the browser checked. Never more than
 * that: the face check is only named as passed where it ran.
 */
export function describeSignerPhotoChecks(input: {
  faceCheck: string | null | undefined;
  motionDetected: boolean | null | undefined;
}): string {
  const face =
    input.faceCheck === "face_detected"
      ? "face detection: passed (one face found by the signer's browser)"
      : "face detection: not available in the signer's browser";
  const motion =
    input.motionDetected === true
      ? "movement between two frames: seen"
      : "movement between two frames: not seen";

  return `Photo taken with the device camera; ${face}; ${motion}`;
}
