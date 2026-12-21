import { Buffer } from "node:buffer";

// Small, valid-looking camera images for the signer photo tests. The server
// reads only their headers, so the image data after them is filler.

/** A baseline JPEG header (SOI, APP0, SOF0) of this size, then filler. */
export function jpegBytes(
  width: number,
  height: number,
  { fillBefore = false }: { fillBefore?: boolean } = {},
): Buffer {
  const app0 = Buffer.from([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ]);
  const sof0 = Buffer.alloc(19);

  sof0.writeUInt16BE(0xffc0, 0);
  sof0.writeUInt16BE(17, 2);
  sof0.writeUInt8(8, 4);
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);
  sof0.writeUInt8(3, 9);

  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    // Fill bytes may come before any marker.
    fillBefore ? Buffer.from([0xff]) : Buffer.alloc(0),
    app0,
    sof0,
    Buffer.from([0xff, 0xda, 0x00, 0x02]),
    Buffer.alloc(64, 0x11),
    Buffer.from([0xff, 0xd9]),
  ]);
}

export function jpegDataUrl(width: number, height: number): string {
  return `data:image/jpeg;base64,${jpegBytes(width, height).toString("base64")}`;
}

export function pngBytes(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(33);

  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);

  return bytes;
}
