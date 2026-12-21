"use client";

import { useEffect, useRef, useState } from "react";

import { ShellButton } from "@/components/shared/form-shell";
import {
  ANALYSIS_FRAME_HEIGHT,
  ANALYSIS_FRAME_WIDTH,
  decideSignerPhoto,
  describeSignerPhotoProblem,
  type FaceBox,
  measureFrame,
  meanFrameDifference,
  MOTION_FRAME_GAP_MS,
  type SignerPhotoFaceCheck,
} from "@/lib/signer-photo-analysis";

// The live photo a sender can ask a signer to take of themselves before
// signing (issue #354). Only the camera: there is no way to pick a file.
// What the browser checks is in signer-photo-analysis.ts; the server checks
// the image itself and keeps it.

/** The longest side of the photo sent, in pixels. */
const MAX_PHOTO_SIDE = 1280;
/** Under the server's limit with room to spare. */
const MAX_PHOTO_DATA_URL_LENGTH = 1_900_000;

type FaceDetectorLike = {
  detect(
    source: CanvasImageSource,
  ): Promise<Array<{ boundingBox: { height: number; width: number } }>>;
};

type FaceDetectorConstructor = new (options?: {
  fastMode?: boolean;
  maxDetectedFaces?: number;
}) => FaceDetectorLike;

/**
 * The faces the browser's face detector finds, or null when the browser
 * has none or it cannot run here (some browsers have the name but no
 * detector behind it).
 */
async function detectFaces(
  source: HTMLCanvasElement,
): Promise<FaceBox[] | null> {
  const FaceDetector = (
    globalThis as unknown as { FaceDetector?: FaceDetectorConstructor }
  ).FaceDetector;

  if (typeof FaceDetector !== "function") {
    return null;
  }

  try {
    const detector = new FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
    const faces = await detector.detect(source);

    return faces.map((face) => ({
      height: face.boundingBox.height,
      width: face.boundingBox.width,
    }));
  } catch {
    return null;
  }
}

function describeCameraError(error: unknown, embedded: boolean): string {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  const askSender =
    "If you cannot use a camera, ask the sender to send the document without a photo.";

  if (name === "NotAllowedError" || name === "SecurityError") {
    return embedded
      ? `The camera could not be used. Allow this page to use the camera when your browser asks, or in its settings. The app showing this page must also allow the camera. ${askSender}`
      : `The camera could not be used. Allow this page to use the camera when your browser asks, or in its site settings, then try again. ${askSender}`;
  }

  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return `No camera was found on this device. Open the link on a phone or computer with a camera. ${askSender}`;
  }

  if (name === "NotReadableError" || name === "AbortError") {
    return `The camera is in use by another app, or could not start. Close other apps that use it, then try again. ${askSender}`;
  }

  return `The camera could not be started in this browser. Try another browser, or a phone. ${askSender}`;
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

type Phase =
  "checking" | "error" | "idle" | "live" | "review" | "saving" | "starting";

type Taken = {
  dataUrl: string;
  faceCheck: SignerPhotoFaceCheck;
  motionDetected: boolean;
};

export function SignerPhotoCapture({
  captureUrl,
  embedded = false,
  onSaved,
}: {
  captureUrl: string;
  /** Shown inside another app's frame, which must allow the camera. */
  embedded?: boolean;
  onSaved: (result: { takenAt: number }) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // The camera can be granted after the dialog has closed, or after the
  // signer asked again: a stream that arrives for a request no longer
  // current is stopped at once, so no camera is left running unseen.
  const mountedRef = useRef(false);
  const cameraRequestRef = useRef(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [taken, setTaken] = useState<Taken | null>(null);

  function stopCamera() {
    for (const track of streamRef.current?.getTracks() ?? []) {
      track.stop();
    }

    streamRef.current = null;
  }

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      cameraRequestRef.current += 1;
      stopCamera();
    };
  }, []);

  async function startCamera() {
    setMessage(null);
    setTaken(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setPhase("error");
      setMessage(describeCameraError(null, embedded));
      return;
    }

    setPhase("starting");

    const request = ++cameraRequestRef.current;

    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          height: { ideal: 720 },
          width: { ideal: 1280 },
        },
      });

      if (!mountedRef.current || request !== cameraRequestRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }

        return;
      }

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }

      setPhase("live");
    } catch (error) {
      if (!mountedRef.current || request !== cameraRequestRef.current) {
        return;
      }

      stopCamera();
      setPhase("error");
      setMessage(describeCameraError(error, embedded));
    }
  }

  function readAnalysisFrame(
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
  ): Uint8ClampedArray | null {
    const context = canvas.getContext("2d", { willReadFrequently: true });

    if (!context) {
      return null;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  }

  async function takePhoto() {
    const video = videoRef.current;

    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setMessage("The camera is not ready yet. Try again in a moment.");
      return;
    }

    setPhase("checking");
    setMessage(null);

    const analysisCanvas = document.createElement("canvas");

    analysisCanvas.width = ANALYSIS_FRAME_WIDTH;
    analysisCanvas.height = ANALYSIS_FRAME_HEIGHT;

    const first = readAnalysisFrame(video, analysisCanvas);
    const scale = Math.min(
      1,
      MAX_PHOTO_SIDE / Math.max(video.videoWidth, video.videoHeight),
    );
    const photoCanvas = document.createElement("canvas");

    photoCanvas.width = Math.round(video.videoWidth * scale);
    photoCanvas.height = Math.round(video.videoHeight * scale);
    photoCanvas
      .getContext("2d")
      ?.drawImage(video, 0, 0, photoCanvas.width, photoCanvas.height);

    // The photo is the first frame. The second, a moment later, is only
    // compared with it, to see that the picture is live.
    let dataUrl = photoCanvas.toDataURL("image/jpeg", 0.85);

    if (dataUrl.length > MAX_PHOTO_DATA_URL_LENGTH) {
      dataUrl = photoCanvas.toDataURL("image/jpeg", 0.6);
    }

    await wait(MOTION_FRAME_GAP_MS);

    const second = readAnalysisFrame(video, analysisCanvas);

    if (!first || !second || !dataUrl.startsWith("data:image/jpeg")) {
      setPhase("live");
      setMessage("This browser could not take a photo. Try another browser.");
      return;
    }

    const decision = decideSignerPhoto({
      faces: await detectFaces(photoCanvas),
      frame: measureFrame(first),
      frameWidth: photoCanvas.width,
      motionDifference: meanFrameDifference(first, second),
    });

    if (!decision.ok) {
      setPhase("live");
      setMessage(describeSignerPhotoProblem(decision.problem));
      return;
    }

    setTaken({
      dataUrl,
      faceCheck: decision.faceCheck,
      motionDetected: decision.motionDetected,
    });
    setPhase("review");
  }

  async function savePhoto() {
    if (!taken) {
      return;
    }

    setPhase("saving");
    setMessage(null);

    try {
      const response = await fetch(captureUrl, {
        body: JSON.stringify({
          faceCheck: taken.faceCheck,
          imageDataUrl: taken.dataUrl,
          motionDetected: taken.motionDetected,
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        state?: string;
        takenAt?: number;
      } | null;

      if (!response.ok || typeof payload?.takenAt !== "number") {
        if (payload?.state) {
          window.location.reload();
          return;
        }

        setPhase("review");
        setMessage(
          payload?.error ?? "Your photo could not be saved right now.",
        );
        return;
      }

      stopCamera();
      onSaved({ takenAt: payload.takenAt });
    } catch {
      setPhase("review");
      setMessage("Your photo could not be saved right now.");
    }
  }

  const showVideo =
    phase === "starting" || phase === "live" || phase === "checking";

  return (
    <div className="grid gap-4">
      <p className="text-sm leading-6 text-(--secondary)">
        The sender asks for a photo of you, taken now with your device&apos;s
        camera. It is kept with this document&apos;s records and named on its
        certificate; it is not used to recognise you. When you press Take photo,
        look at the camera and move your head slightly for a second.
      </p>

      <div
        className={`relative overflow-hidden rounded-xl bg-black ${
          showVideo || phase === "review" || phase === "saving" ? "" : "hidden"
        }`}
      >
        <video
          aria-label="Camera preview"
          autoPlay
          className={`aspect-[4/3] w-full -scale-x-100 object-cover ${
            showVideo ? "" : "hidden"
          }`}
          muted
          playsInline
          ref={videoRef}
        />
        {taken && (phase === "review" || phase === "saving") ? (
          // A data URL from the camera, never sent anywhere but this site.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt="The photo you took"
            className="aspect-[4/3] w-full object-cover"
            src={taken.dataUrl}
          />
        ) : null}
        {phase === "checking" ? (
          <p
            className="absolute inset-x-0 bottom-0 bg-black/60 px-4 py-2 text-center text-sm font-semibold text-white"
            role="status"
          >
            Checking the photo&hellip; keep looking at the camera
          </p>
        ) : null}
      </div>

      {message ? (
        <div
          className={`notice ${phase === "error" ? "notice-danger" : "notice-accent"}`}
          role="alert"
        >
          {message}
        </div>
      ) : null}

      {taken && (phase === "review" || phase === "saving") ? (
        <p className="text-sm leading-6 text-(--secondary)">
          {taken.faceCheck === "face_detected"
            ? "Your browser found one face in the photo."
            : "Your browser cannot check for a face, so the photo is kept as it is."}{" "}
          Use it, or take it again.
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {phase === "idle" || phase === "error" ? (
          <ShellButton onClick={startCamera}>
            {phase === "error" ? "Try again" : "Turn on the camera"}
          </ShellButton>
        ) : null}
        {phase === "starting" || phase === "live" || phase === "checking" ? (
          <ShellButton
            disabled={phase !== "live"}
            loading={phase === "checking" || phase === "starting"}
            onClick={takePhoto}
          >
            Take photo
          </ShellButton>
        ) : null}
        {phase === "review" || phase === "saving" ? (
          <>
            <ShellButton
              disabled={phase === "saving"}
              onClick={() => {
                setTaken(null);
                setMessage(null);
                setPhase("live");
              }}
              variant="secondary"
            >
              Take it again
            </ShellButton>
            <ShellButton loading={phase === "saving"} onClick={savePhoto}>
              Use this photo
            </ShellButton>
          </>
        ) : null}
      </div>
    </div>
  );
}
