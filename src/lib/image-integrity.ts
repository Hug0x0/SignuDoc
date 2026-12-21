import { Buffer } from "node:buffer";
import { crc32, inflateSync } from "node:zlib";

// Checks that an image's bytes hold a whole picture, not only a header that
// names a size. The project has no image decoder, so the checks go as far
// as proving the picture can be decoded without drawing it:
//
// - PNG: every chunk is whole and its CRC is right, IHDR comes first and
//   IEND last, and the image data inflates to exactly the rows the header
//   promises, each with a known filter.
// - JPEG: a baseline JPEG (what a browser's canvas makes) is walked marker
//   by marker, its Huffman tables are read, and the entropy-coded data is
//   decoded block by block for every 8x8 block the frame header declares,
//   restart markers included, up to the end-of-image marker. The pixel
//   values themselves are not computed.
//
// A file that fails throws ImageIntegrityError; its message is for logs,
// not for people.

export class ImageIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageIntegrityError";
  }
}

export type ImageSize = { height: number; width: number };

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

// Samples per pixel for each PNG colour type.
const PNG_CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const PNG_BIT_DEPTHS: Record<number, readonly number[]> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};

export function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= PNG_SIGNATURE.byteLength &&
    PNG_SIGNATURE.every((value, index) => bytes[index] === value)
  );
}

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

/**
 * The size of a whole, non-interlaced PNG. Throws when a chunk is cut off
 * or damaged, or the image data does not fill the rows its header names.
 * `maxPixels` is checked before anything is inflated.
 */
export function checkPngComplete(
  input: Uint8Array,
  { maxPixels }: { maxPixels: number },
): ImageSize {
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);

  if (!isPng(bytes)) {
    throw new ImageIntegrityError("Not a PNG.");
  }

  let offset = PNG_SIGNATURE.byteLength;
  let header: {
    bitDepth: number;
    colorType: number;
    height: number;
    width: number;
  } | null = null;
  let hasPalette = false;
  let ended = false;
  const imageData: Buffer[] = [];

  while (offset < bytes.byteLength) {
    if (ended) {
      throw new ImageIntegrityError("Data after IEND.");
    }

    if (offset + 12 > bytes.byteLength) {
      throw new ImageIntegrityError("A chunk is cut off.");
    }

    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("latin1", offset + 4, offset + 8);
    const end = offset + 12 + length;

    if (length > 0x7fffffff || end > bytes.byteLength) {
      throw new ImageIntegrityError(`The ${type} chunk is cut off.`);
    }

    const data = bytes.subarray(offset + 8, offset + 8 + length);
    const expectedCrc = bytes.readUInt32BE(offset + 8 + length);

    if (
      crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== expectedCrc
    ) {
      throw new ImageIntegrityError(`The ${type} chunk is damaged.`);
    }

    if (header === null && type !== "IHDR") {
      throw new ImageIntegrityError("IHDR is not the first chunk.");
    }

    switch (type) {
      case "IHDR": {
        if (header !== null || length !== 13) {
          throw new ImageIntegrityError("Bad IHDR.");
        }

        const width = data.readUInt32BE(0);
        const height = data.readUInt32BE(4);
        const bitDepth = data[8]!;
        const colorType = data[9]!;
        const compression = data[10]!;
        const filter = data[11]!;
        const interlace = data[12]!;

        if (
          width === 0 ||
          height === 0 ||
          !PNG_BIT_DEPTHS[colorType]?.includes(bitDepth) ||
          compression !== 0 ||
          filter !== 0
        ) {
          throw new ImageIntegrityError("Bad IHDR.");
        }

        // A browser's canvas never interlaces; checking Adam7 passes is not
        // worth the code.
        if (interlace !== 0) {
          throw new ImageIntegrityError("Interlaced PNGs are not accepted.");
        }

        if (width * height > maxPixels) {
          throw new ImageIntegrityError("Too many pixels.");
        }

        header = { bitDepth, colorType, height, width };
        break;
      }
      case "PLTE":
        hasPalette = true;
        break;
      case "IDAT":
        imageData.push(data);
        break;
      case "IEND":
        ended = true;
        break;
      default:
        // Ancillary chunks (lower-case first letter) may be skipped; an
        // unknown critical one means the file cannot be read.
        if (type.charCodeAt(0) < 0x61) {
          throw new ImageIntegrityError(`Unknown critical chunk ${type}.`);
        }
    }

    offset = end;
  }

  if (!header || !ended || imageData.length === 0) {
    throw new ImageIntegrityError("The image data is missing.");
  }

  if (header.colorType === 3 && !hasPalette) {
    throw new ImageIntegrityError("A palette image has no palette.");
  }

  const bitsPerPixel = PNG_CHANNELS[header.colorType]! * header.bitDepth;
  const rowBytes = 1 + Math.ceil((header.width * bitsPerPixel) / 8);
  const expectedLength = rowBytes * header.height;
  let raw: Buffer;

  try {
    raw = inflateSync(Buffer.concat(imageData), {
      maxOutputLength: expectedLength + 1,
    });
  } catch {
    throw new ImageIntegrityError("The image data does not inflate.");
  }

  if (raw.byteLength !== expectedLength) {
    throw new ImageIntegrityError("The image data does not fill the image.");
  }

  for (let row = 0; row < header.height; row += 1) {
    if (raw[row * rowBytes]! > 4) {
      throw new ImageIntegrityError("A row has an unknown filter.");
    }
  }

  return { height: header.height, width: header.width };
}

type HuffmanTable = {
  /** For each code length 1..16, the largest code, or -1 for none. */
  maxCode: Int32Array;
  /** For each code length, the first code's index in `symbols` minus it. */
  offset: Int32Array;
  symbols: Uint8Array;
};

function buildHuffmanTable(
  counts: Uint8Array,
  symbols: Uint8Array,
): HuffmanTable {
  const maxCode = new Int32Array(17).fill(-1);
  const offset = new Int32Array(17);
  let code = 0;
  let index = 0;

  for (let length = 1; length <= 16; length += 1) {
    const count = counts[length - 1]!;

    if (count > 0) {
      offset[length] = index - code;
      code += count;
      index += count;
      maxCode[length] = code - 1;
    }

    // More codes of a length than it has room for.
    if (code > 1 << length) {
      throw new ImageIntegrityError("Bad Huffman table.");
    }

    code <<= 1;
  }

  return { maxCode, offset, symbols };
}

class EntropyReader {
  private bitBuffer = 0;
  private bitCount = 0;
  private readonly bytes: Buffer;
  position: number;

  constructor(bytes: Buffer, start: number) {
    this.bytes = bytes;
    this.position = start;
  }

  private readBit(): number {
    if (this.bitCount === 0) {
      if (this.position >= this.bytes.byteLength) {
        throw new ImageIntegrityError("The image data is cut off.");
      }

      const byte = this.bytes[this.position]!;

      if (byte === 0xff) {
        // A stuffed zero byte follows a data 0xFF; anything else is a
        // marker, and a whole picture never needs bits past one.
        if (this.bytes[this.position + 1] !== 0x00) {
          throw new ImageIntegrityError("The image data ends too soon.");
        }

        this.position += 2;
      } else {
        this.position += 1;
      }

      this.bitBuffer = byte;
      this.bitCount = 8;
    }

    this.bitCount -= 1;

    return (this.bitBuffer >> this.bitCount) & 1;
  }

  readBits(count: number): void {
    for (let index = 0; index < count; index += 1) {
      this.readBit();
    }
  }

  decode(table: HuffmanTable): number {
    let code = 0;

    for (let length = 1; length <= 16; length += 1) {
      code = (code << 1) | this.readBit();

      if (code <= table.maxCode[length]!) {
        const symbol = table.symbols[code + table.offset[length]!];

        if (symbol === undefined) {
          throw new ImageIntegrityError("Bad Huffman code.");
        }

        return symbol;
      }
    }

    throw new ImageIntegrityError("Bad Huffman code.");
  }

  /** Drops the bits left in the current byte, as a restart or the end does. */
  alignToByte(): void {
    this.bitCount = 0;
  }
}

type JpegComponent = {
  h: number;
  id: number;
  quantTable: number;
  v: number;
};

/**
 * The size of a whole baseline JPEG: one scan holding every component,
 * decoded through to its end-of-image marker. Progressive, lossless and
 * arithmetic-coded JPEGs are refused: a browser's canvas makes none of
 * them. `maxPixels` is checked before any image data is read.
 */
export function checkBaselineJpegComplete(
  input: Uint8Array,
  { maxPixels }: { maxPixels: number },
): ImageSize {
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);

  if (!isJpeg(bytes)) {
    throw new ImageIntegrityError("Not a JPEG.");
  }

  const quantTables = new Set<number>();
  const dcTables = new Map<number, HuffmanTable>();
  const acTables = new Map<number, HuffmanTable>();
  let frame: {
    components: JpegComponent[];
    height: number;
    width: number;
  } | null = null;
  let restartInterval = 0;
  let offset = 2;

  for (;;) {
    if (offset + 4 > bytes.byteLength || bytes[offset] !== 0xff) {
      throw new ImageIntegrityError("A marker is missing.");
    }

    const marker = bytes[offset + 1]!;

    if (marker === 0xff) {
      offset += 1;
      continue;
    }

    if (marker === 0xd9) {
      throw new ImageIntegrityError("The image ends before its data.");
    }

    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }

    const length = bytes.readUInt16BE(offset + 2);
    const segmentStart = offset + 4;
    const segmentEnd = offset + 2 + length;

    if (length < 2 || segmentEnd > bytes.byteLength) {
      throw new ImageIntegrityError("A segment is cut off.");
    }

    const segment = bytes.subarray(segmentStart, segmentEnd);

    if (marker === 0xdb) {
      // DQT: one or more tables of 64 values of 8 or 16 bits.
      let at = 0;

      while (at < segment.byteLength) {
        const precision = segment[at]! >> 4;
        const id = segment[at]! & 0x0f;
        const size = 1 + 64 * (precision === 0 ? 1 : 2);

        if (precision > 1 || id > 3 || at + size > segment.byteLength) {
          throw new ImageIntegrityError("Bad quantization table.");
        }

        quantTables.add(id);
        at += size;
      }
    } else if (marker === 0xc4) {
      // DHT: one or more Huffman tables.
      let at = 0;

      while (at < segment.byteLength) {
        if (at + 17 > segment.byteLength) {
          throw new ImageIntegrityError("Bad Huffman table.");
        }

        const tableClass = segment[at]! >> 4;
        const id = segment[at]! & 0x0f;
        const counts = segment.subarray(at + 1, at + 17);
        const total = counts.reduce((sum, count) => sum + count, 0);

        if (
          tableClass > 1 ||
          id > 3 ||
          total === 0 ||
          at + 17 + total > segment.byteLength
        ) {
          throw new ImageIntegrityError("Bad Huffman table.");
        }

        const table = buildHuffmanTable(
          counts,
          segment.subarray(at + 17, at + 17 + total),
        );

        (tableClass === 0 ? dcTables : acTables).set(id, table);
        at += 17 + total;
      }
    } else if (marker === 0xdd) {
      if (segment.byteLength !== 2) {
        throw new ImageIntegrityError("Bad restart interval.");
      }

      restartInterval = segment.readUInt16BE(0);
    } else if (marker === 0xc0 || marker === 0xc1) {
      if (frame !== null || segment.byteLength < 6) {
        throw new ImageIntegrityError("Bad frame header.");
      }

      const precision = segment[0]!;
      const height = segment.readUInt16BE(1);
      const width = segment.readUInt16BE(3);
      const count = segment[5]!;

      if (
        precision !== 8 ||
        height === 0 ||
        width === 0 ||
        count === 0 ||
        count > 4 ||
        segment.byteLength !== 6 + 3 * count
      ) {
        throw new ImageIntegrityError("Bad frame header.");
      }

      if (width * height > maxPixels) {
        throw new ImageIntegrityError("Too many pixels.");
      }

      const components: JpegComponent[] = [];

      for (let index = 0; index < count; index += 1) {
        const at = 6 + 3 * index;
        const h = segment[at + 1]! >> 4;
        const v = segment[at + 1]! & 0x0f;

        if (h < 1 || h > 4 || v < 1 || v > 4) {
          throw new ImageIntegrityError("Bad sampling factors.");
        }

        components.push({
          h,
          id: segment[at]!,
          quantTable: segment[at + 2]!,
          v,
        });
      }

      frame = { components, height, width };
    } else if (marker >= 0xc2 && marker <= 0xcf && marker !== 0xc4) {
      // SOF2 (progressive) and the rest, apart from DHT, JPG and DAC which
      // are not frame headers but are not used by baseline files either.
      throw new ImageIntegrityError("Only baseline JPEGs are accepted.");
    } else if (marker === 0xda) {
      if (!frame) {
        throw new ImageIntegrityError("The scan comes before the frame.");
      }

      return decodeBaselineScan(bytes, segment, segmentEnd, {
        acTables,
        dcTables,
        frame,
        quantTables,
        restartInterval,
      });
    }

    offset = segmentEnd;
  }
}

function decodeBaselineScan(
  bytes: Buffer,
  scanHeader: Buffer,
  dataStart: number,
  context: {
    acTables: Map<number, HuffmanTable>;
    dcTables: Map<number, HuffmanTable>;
    frame: { components: JpegComponent[]; height: number; width: number };
    quantTables: Set<number>;
    restartInterval: number;
  },
): ImageSize {
  const { frame } = context;
  const count = scanHeader[0];

  // A canvas writes one interleaved scan with every component in it.
  if (
    count !== frame.components.length ||
    scanHeader.byteLength !== 1 + 2 * count + 3
  ) {
    throw new ImageIntegrityError("The scan does not hold every component.");
  }

  const spectralStart = scanHeader[1 + 2 * count];
  const spectralEnd = scanHeader[2 + 2 * count];
  const approximation = scanHeader[3 + 2 * count];

  if (spectralStart !== 0 || spectralEnd !== 63 || approximation !== 0) {
    throw new ImageIntegrityError("Only baseline JPEGs are accepted.");
  }

  const scanComponents = frame.components.map((component, index) => {
    const id = scanHeader[1 + 2 * index]!;
    const tables = scanHeader[2 + 2 * index]!;
    const dc = context.dcTables.get(tables >> 4);
    const ac = context.acTables.get(tables & 0x0f);

    if (
      id !== component.id ||
      !dc ||
      !ac ||
      !context.quantTables.has(component.quantTable)
    ) {
      throw new ImageIntegrityError("A table the scan needs is missing.");
    }

    return { ac, blocks: component.h * component.v, dc };
  });
  const maxH = Math.max(...frame.components.map((component) => component.h));
  const maxV = Math.max(...frame.components.map((component) => component.v));
  // A single-component scan is not interleaved: its "MCU" is one block, and
  // the blocks cover the component's own sampled size.
  const single = frame.components.length === 1;
  const mcuCount = single
    ? Math.ceil(Math.ceil((frame.width * frame.components[0]!.h) / maxH) / 8) *
      Math.ceil(Math.ceil((frame.height * frame.components[0]!.v) / maxV) / 8)
    : Math.ceil(frame.width / (8 * maxH)) *
      Math.ceil(frame.height / (8 * maxV));
  const reader = new EntropyReader(bytes, dataStart);
  let restartIndex = 0;

  for (let mcu = 0; mcu < mcuCount; mcu += 1) {
    if (
      context.restartInterval > 0 &&
      mcu > 0 &&
      mcu % context.restartInterval === 0
    ) {
      reader.alignToByte();

      const expected = 0xd0 + (restartIndex % 8);

      if (
        bytes[reader.position] !== 0xff ||
        bytes[reader.position + 1] !== expected
      ) {
        throw new ImageIntegrityError("A restart marker is missing.");
      }

      reader.position += 2;
      restartIndex += 1;
    }

    for (const component of scanComponents) {
      const blocks = single ? 1 : component.blocks;

      for (let block = 0; block < blocks; block += 1) {
        const dcSize = reader.decode(component.dc);

        if (dcSize > 11) {
          throw new ImageIntegrityError("Bad DC coefficient.");
        }

        reader.readBits(dcSize);

        let k = 1;

        while (k < 64) {
          const symbol = reader.decode(component.ac);
          const run = symbol >> 4;
          const size = symbol & 0x0f;

          if (size === 0) {
            if (run === 15) {
              k += 16;
              continue;
            }

            if (run !== 0) {
              throw new ImageIntegrityError("Bad AC coefficient.");
            }

            break;
          }

          k += run;

          if (k > 63 || size > 10) {
            throw new ImageIntegrityError("Bad AC coefficient.");
          }

          reader.readBits(size);
          k += 1;
        }

        if (k > 64) {
          throw new ImageIntegrityError("Bad AC coefficient.");
        }
      }
    }
  }

  // The rest of the last byte is padding; the image then ends.
  reader.alignToByte();

  let position = reader.position;

  while (bytes[position] === 0xff && bytes[position + 1] === 0xff) {
    position += 1;
  }

  if (bytes[position] !== 0xff || bytes[position + 1] !== 0xd9) {
    throw new ImageIntegrityError("The image does not end after its data.");
  }

  return { height: frame.height, width: frame.width };
}
