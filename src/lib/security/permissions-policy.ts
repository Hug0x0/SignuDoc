// The Permissions-Policy header: which powerful browser features a page of
// this site may use. None, except the camera on signing pages.

const DEFAULT_PERMISSIONS_POLICY = [
  "accelerometer=()",
  "camera=()",
  "geolocation=()",
  "gyroscope=()",
  "microphone=()",
  "payment=()",
  "publickey-credentials-get=()",
  "serial=()",
  "usb=()",
].join(", ");

// A signing page may use the camera, for the photo a sender can ask a
// signer to take of themselves (issue #354), and only for this site's own
// pages. Framed for embedded signing, the frame must allow it too
// (allow="camera"; see docs/api.md).
const SIGNING_PAGE_PERMISSIONS_POLICY = DEFAULT_PERMISSIONS_POLICY.replace(
  "camera=()",
  "camera=(self)",
);

export function permissionsPolicyFor(pathname: string): string {
  return pathname.startsWith("/sign/") || pathname.startsWith("/embed/sign/")
    ? SIGNING_PAGE_PERMISSIONS_POLICY
    : DEFAULT_PERMISSIONS_POLICY;
}
