import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";

// Camera-like images for the signer photo tests. The server checks that a
// photo is whole (image-integrity.ts), so these are real, decodable images:
//
// - jpegBytes: a baseline grayscale JPEG of any size, every block a flat
//   grey, coded with two tiny Huffman tables.
// - pngBytes: a grayscale PNG of any size.
// - cameraJpeg: a JPEG written by a standard encoder (macOS sips): colour,
//   2x2 chroma subsampling and restart markers, 160 by 120.

/** Packs bits, most significant first, with JPEG's 0xFF byte stuffing. */
class BitWriter {
  private readonly bytes: number[] = [];
  private current = 0;
  private count = 0;

  write(bits: string): void {
    for (const bit of bits) {
      this.current = (this.current << 1) | (bit === "1" ? 1 : 0);
      this.count += 1;

      if (this.count === 8) {
        this.flushByte();
      }
    }
  }

  private flushByte(): void {
    this.bytes.push(this.current);

    if (this.current === 0xff) {
      this.bytes.push(0x00);
    }

    this.current = 0;
    this.count = 0;
  }

  /** Pads the last byte with 1 bits, as JPEG asks. */
  finish(): Buffer {
    if (this.count > 0) {
      this.write("1".repeat(8 - this.count));
    }

    return Buffer.from(this.bytes);
  }
}

function segment(marker: number, body: Buffer): Buffer {
  const header = Buffer.alloc(4);

  header.writeUInt16BE(0xff00 | marker, 0);
  header.writeUInt16BE(body.byteLength + 2, 2);

  return Buffer.concat([header, body]);
}

/**
 * A whole baseline grayscale JPEG of this size. `variant` changes the first
 * block's brightness, so two photos of one size differ in their bytes.
 */
export function jpegBytes(
  width: number,
  height: number,
  {
    fillBefore = false,
    variant = 0,
  }: { fillBefore?: boolean; variant?: number } = {},
): Buffer {
  const app0 = Buffer.from([
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01,
    0x00, 0x00,
  ]);
  const dqt = Buffer.concat([Buffer.from([0x00]), Buffer.alloc(64, 1)]);
  const sof0 = Buffer.alloc(9);

  sof0.writeUInt8(8, 0);
  sof0.writeUInt16BE(height, 1);
  sof0.writeUInt16BE(width, 3);
  sof0.writeUInt8(1, 5);
  sof0.writeUInt8(1, 6);
  sof0.writeUInt8(0x11, 7);
  sof0.writeUInt8(0, 8);

  // DC table 0: "00" is size 0, "01" is size 1. AC table 0: "0" is the
  // end of block.
  const dcCounts = Buffer.alloc(16);
  const acCounts = Buffer.alloc(16);

  dcCounts[1] = 2;
  acCounts[0] = 1;

  const dht = Buffer.concat([
    Buffer.from([0x00]),
    dcCounts,
    Buffer.from([0x00, 0x01]),
    Buffer.from([0x10]),
    acCounts,
    Buffer.from([0x00]),
  ]);
  const sos = Buffer.from([0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]);
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  const bits = new BitWriter();

  for (let block = 0; block < blocks; block += 1) {
    if (block === 0 && variant !== 0) {
      bits.write(variant > 0 ? "011" : "010");
    } else {
      bits.write("00");
    }

    bits.write("0");
  }

  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    // Fill bytes may come before any marker.
    fillBefore ? Buffer.from([0xff]) : Buffer.alloc(0),
    segment(0xe0, app0),
    segment(0xdb, dqt),
    segment(0xc0, sof0),
    segment(0xc4, dht),
    segment(0xda, sos),
    bits.finish(),
    Buffer.from([0xff, 0xd9]),
  ]);
}

export function jpegDataUrl(width: number, height: number): string {
  return `data:image/jpeg;base64,${jpegBytes(width, height).toString("base64")}`;
}

/** A JPEG that names its size but stops before any image data. */
export function headerOnlyJpeg(width: number, height: number): Buffer {
  const whole = jpegBytes(width, height);
  const scanStart = whole.indexOf(Buffer.from([0xff, 0xda]));

  return Buffer.concat([
    whole.subarray(0, scanStart),
    Buffer.from([0xff, 0xd9]),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  const typeAndData = Buffer.concat([Buffer.from(type, "latin1"), data]);

  length.writeUInt32BE(data.byteLength, 0);
  crc.writeUInt32BE(crc32(typeAndData), 0);

  return Buffer.concat([length, typeAndData, crc]);
}

/** A whole 8-bit grayscale PNG of this size. */
export function pngBytes(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);

  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(0, 9);

  const rows = Buffer.alloc((width + 1) * height, 0x80);

  for (let row = 0; row < height; row += 1) {
    rows[row * (width + 1)] = 0;
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(rows)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A PNG with only its signature and IHDR: a size, and no picture. */
export function headerOnlyPng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);

  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(0, 9);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
  ]);
}

/** A 160 by 120 colour photo from a standard JPEG encoder. */
export function cameraJpeg(): Buffer {
  return readFileSync(
    new URL("./test-fixtures/camera-photo.jpg", import.meta.url),
  );
}
