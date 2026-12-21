# Signer photo

A sender can ask a signer to take a live photo of themselves before they
sign. On the signers page, tick **Ask for a photo of the signer before they
sign** under the signer's extra check. It is off by default and set per
signer. Through the API it is `requirePhoto: true` on a signer; bulk sending
has one box for every signer of the batch.

## What the signer sees

Once the document is open (and after agreeing to use electronic records,
when the install asks for that first), the page asks for the photo before
anything can be filled in:

1. The signer turns on the camera. The browser asks for permission. The
   front camera is used where there is one (`facingMode: "user"`).
2. They press **Take photo** and look at the camera for about a second.
3. They see the photo and choose **Use this photo** or **Take it again**.

There is no way to pick a file: the photo comes from the camera, now. After
it is saved, the page says so and offers **Take it again** until the signer
finishes. One photo is kept per signer; a retake replaces it.

A signer who cannot use a camera, because they refused the permission, the
device has none or the browser cannot use one, is told so and cannot sign.
They can decline, or ask the sender to send the document again without a
photo.

## What is checked, and what is not

The checks run in the signer's browser. They are light, and the record says
exactly which of them ran:

- **Not blank.** The picture's brightness must vary across the frame, and it
  must be neither almost black nor almost white. A covered lens, a blank
  screen or a wall fails.
- **Movement.** The browser compares two small, smoothed frames taken about
  a second apart, and needs them to differ by more than camera noise. A
  still image held to the camera fails; a person, who is never perfectly
  still, passes. A video played to the camera would pass too: this is a
  cue, not proof of liveness.
- **One face**, only where the browser has a face detector (the Shape
  Detection API's `FaceDetector`, which most browsers do not have today).
  It must find exactly one face, wide enough to be the person at the
  device. Where there is no detector, the photo is still taken and the
  record says **face detection: not available in the signer's browser**.
  It never says the face check passed when it did not run.

The server checks the file itself: a JPEG or PNG by its bytes, at most
1.5 MB, between 120 and 4096 pixels a side. It cannot check what the photo
shows, and does not try. Nothing compares the face with anything, here or
elsewhere: the photo does not identify the signer. It is kept so that a
person can look at it later.

## What is recorded

- The photo, stored with the envelope's files.
- A `photo_captured` event in the envelope's audit trail, with the time,
  the signer's IP address and browser, the photo's SHA-256, its size, and
  what the browser checked (`faceCheck`: `face_detected` or
  `face_check_unavailable`; `motionDetected`). A retake is a second event
  marked `retake`.
- The `signed` event names the photo that stood when the signer signed.
- The certificate of completion, under the signer: when the photo was
  taken, its SHA-256, and the checks, in these words: "Photo taken with the
  device camera; face detection: passed / not available in the signer's
  browser; movement between two frames: seen". Anyone holding the photo can
  check it is the one named by computing its SHA-256.

Signing is refused on the server while a signer who was asked for a photo
has none, whatever the page does.

## Who can see the photo

The envelope page shows **Photo taken** and a **View photo** link for each
signer asked for one. The photo opens for the people who can see the
envelope: its sender, and once it is sent, a teammate or an administrator,
whose viewing is recorded in the site audit trail. It is never sent back to
the signer, and never returned by the API or in a webhook: those say only
`photoRequired` and `photoTakenAt` for each signer.

## How long it is kept

The photo is personal data. It is deleted with the envelope: by the
retention period, a scheduled deletion, an administrator's erasure of a
signer's data, or when an account is purged. A replaced photo is deleted
when it is replaced, and so is the previous person's photo when a sender
corrects a signer. The built-in privacy notice for signers mentions the
photo.

## Embedded signing

The photo works in an embedded signing page when the frame allows the
camera:

```html
<iframe allow="camera" src="https://sign.example.com/embed/sign/…"></iframe>
```

Without `allow="camera"` the browser refuses the camera and the signer
cannot sign. Signing pages send `Permissions-Policy: camera=(self)`; every
other page keeps the camera off.
