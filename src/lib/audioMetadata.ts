export interface ParsedAudioMetadata {
  title: string;
  artist: string;
  album?: string;
  coverBlob?: Blob;
}

const NOISY_SUFFIX_PATTERNS = [
  /\s*[\(\[]\s*\d{2,4}\s*kbps\s*[\)\]]/gi,
  /\s*[\(\[]\s*(?:flac|mp3|wav|aac|opus|ogg|m4a|lossless|hi-res|hq|hd|320k|256k|192k|128k)\s*[\)\]]/gi,
  /\s*[\(\[]\s*official\s*(?:audio|video|music\s*video|lyric\s*video|visualizer)?\s*[\)\]]/gi,
  /\s*[\(\[]\s*(?:audio|lyrics?|lyric\s*video|visualizer|explicit|clean|remastered(?:\s*\d{4})?)\s*[\)\]]/gi,
];

function stripNoisySuffixes(text: string): string {
  let out = text;
  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of NOISY_SUFFIX_PATTERNS) {
      const next = out.replace(pattern, '').trim();
      if (next !== out) {
        out = next;
        changed = true;
      }
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function cleanFilenameToMeta(filename: string): { artist: string; title: string } {
  const withoutExt = filename.replace(/\.[^/.]+$/, '').trim();
  const normalized = stripNoisySuffixes(withoutExt.replace(/_/g, ' ').replace(/\s+/g, ' ').trim());

  if (!normalized) {
    return { artist: 'LOCAL TAPE', title: 'Untitled Reel' };
  }

  // Split by dash separators to inspect leading track numbers like "01 - Artist - Title" or "76 - Title"
  const parts = normalized
    .split(/\s+[-–—]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 3 && /^\d{1,3}$/.test(parts[0])) {
    const artist = parts[1].replace(/^\d{1,3}\.\s*/, '').trim();
    const title = parts.slice(2).join(' - ').trim();
    if (artist && title) {
      return { artist, title };
    }
  }

  if (parts.length === 2) {
    const first = parts[0];
    const second = parts[1];
    // Handle "76 - Song Title" without leaving "76" as artist
    if (/^\d{1,3}$/.test(first)) {
      return {
        artist: 'LOCAL TAPE',
        title: second || normalized,
      };
    }
    // Handle "01. Artist - Title" or "76 Artist - Title"
    const cleanedArtist = first
      .replace(/^\d{1,3}\.\s+/, '')
      .replace(/^\d{1,3}\s+(?=\S)/, '')
      .trim();
    return {
      artist: cleanedArtist || 'LOCAL TAPE',
      title: second || cleanedArtist || normalized,
    };
  }

  // Single-part filename: strip leading "01. " or "76 "
  const cleanedTitle = normalized
    .replace(/^\d{1,3}\.\s+/, '')
    .replace(/^\d{1,3}\s+(?=[A-Za-z])/, '')
    .trim();

  return {
    artist: 'LOCAL TAPE',
    title: cleanedTitle || normalized,
  };
}

function readSynchsafeUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] +
    (bytes[offset + 1] << 8) +
    (bytes[offset + 2] << 16) +
    ((bytes[offset + 3] << 24) >>> 0)
  );
}

function decodeLatin1(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeUtf16(bytes: Uint8Array, defaultLE = true): string {
  if (bytes.length < 2) return '';
  let littleEndian = defaultLE;
  let start = 0;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    littleEndian = true;
    start = 2;
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    littleEndian = false;
    start = 2;
  }
  let out = '';
  for (let i = start; i + 1 < bytes.length; i += 2) {
    const code = littleEndian
      ? bytes[i] | (bytes[i + 1] << 8)
      : (bytes[i] << 8) | bytes[i + 1];
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function decodeId3Text(encoding: number, payload: Uint8Array): string {
  let raw = '';
  if (encoding === 0) {
    raw = decodeLatin1(payload);
  } else if (encoding === 1) {
    raw = decodeUtf16(payload, true);
  } else if (encoding === 2) {
    raw = decodeUtf16(payload, false);
  } else {
    raw = new TextDecoder('utf-8', { fatal: false }).decode(payload);
  }
  return raw.replace(/\0+$/g, '').trim();
}

function removeUnsync(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let j = 0;
  for (let i = 0; i < bytes.length; i++) {
    out[j++] = bytes[i];
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i++;
    }
  }
  return out.subarray(0, j);
}

function parseApicFrame(data: Uint8Array): { mime: string; blob: Blob; picType: number } | null {
  if (data.length < 4) return null;
  const encoding = data[0];
  let pos = 1;

  // Null-terminated ASCII MIME type
  let mimeEnd = pos;
  while (mimeEnd < data.length && data[mimeEnd] !== 0) mimeEnd++;
  let mime = decodeLatin1(data.subarray(pos, mimeEnd)).trim().toLowerCase();
  pos = mimeEnd + 1;
  if (pos >= data.length) return null;

  if (!mime || mime === 'jpg') mime = 'image/jpeg';
  else if (mime === 'png') mime = 'image/png';
  else if (!mime.includes('/')) mime = `image/${mime}`;

  const picType = data[pos];
  pos += 1;
  if (pos >= data.length) return null;

  // Skip null-terminated description based on encoding
  if (encoding === 1 || encoding === 2) {
    while (pos + 1 < data.length && !(data[pos] === 0 && data[pos + 1] === 0)) {
      pos += 2;
    }
    pos += 2;
  } else {
    while (pos < data.length && data[pos] !== 0) {
      pos += 1;
    }
    pos += 1;
  }

  if (pos >= data.length) return null;
  const imgBytes = data.slice(pos);
  if (imgBytes.byteLength < 16) return null;

  return {
    mime,
    picType,
    blob: new Blob([imgBytes], { type: mime }),
  };
}

function parseId3v2Buffer(bytes: Uint8Array): {
  title?: string;
  artist?: string;
  album?: string;
  coverBlob?: Blob;
} {
  if (bytes.length < 10) return {};
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return {};

  const majorVersion = bytes[3];
  if (majorVersion !== 3 && majorVersion !== 4) return {};

  const flags = bytes[5];
  const tagUnsync = (flags & 0x80) !== 0;
  const hasExtHeader = (flags & 0x40) !== 0;
  const tagSize = readSynchsafeUint32(bytes, 6);
  const tagEnd = Math.min(bytes.length, 10 + tagSize);

  let pos = 10;
  if (hasExtHeader && pos + 4 <= tagEnd) {
    const extSize =
      majorVersion === 4 ? readSynchsafeUint32(bytes, pos) : readUint32BE(bytes, pos);
    pos += majorVersion === 4 ? extSize : 4 + extSize;
  }

  let title: string | undefined;
  let artist: string | undefined;
  let album: string | undefined;
  let coverBlob: Blob | undefined;
  let hasFrontCover = false;

  while (pos + 10 <= tagEnd) {
    // Padding reached
    if (bytes[pos] === 0) break;

    const frameId = decodeLatin1(bytes.subarray(pos, pos + 4));
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

    const frameSize =
      majorVersion === 4 ? readSynchsafeUint32(bytes, pos + 4) : readUint32BE(bytes, pos + 4);
    const frameFlags2 = bytes[pos + 9];
    pos += 10;

    if (frameSize <= 0 || pos + frameSize > tagEnd) break;

    let frameData = bytes.subarray(pos, pos + frameSize);
    pos += frameSize;

    const frameUnsync = majorVersion === 4 && (frameFlags2 & 0x02) !== 0;
    if (tagUnsync || frameUnsync) {
      frameData = removeUnsync(frameData);
    }

    if (frameId === 'TIT2' && frameData.length > 1) {
      const val = decodeId3Text(frameData[0], frameData.subarray(1));
      if (val) title = val;
    } else if (frameId === 'TPE1' && frameData.length > 1) {
      const val = decodeId3Text(frameData[0], frameData.subarray(1));
      if (val) artist = val;
    } else if (frameId === 'TALB' && frameData.length > 1) {
      const val = decodeId3Text(frameData[0], frameData.subarray(1));
      if (val) album = val;
    } else if (frameId === 'APIC' && !hasFrontCover) {
      const parsed = parseApicFrame(frameData);
      if (parsed) {
        if (!coverBlob || parsed.picType === 3) {
          coverBlob = parsed.blob;
          if (parsed.picType === 3) hasFrontCover = true;
        }
      }
    }
  }

  return { title, artist, album, coverBlob };
}

function parseFlacVorbisComments(block: Uint8Array): {
  title?: string;
  artist?: string;
  album?: string;
} {
  if (block.length < 8) return {};
  const utf8 = new TextDecoder('utf-8', { fatal: false });
  let pos = 0;

  const vendorLen = readUint32LE(block, pos);
  pos += 4 + vendorLen;
  if (pos + 4 > block.length) return {};

  const commentCount = readUint32LE(block, pos);
  pos += 4;

  let title: string | undefined;
  let artist: string | undefined;
  let album: string | undefined;

  for (let i = 0; i < commentCount && pos + 4 <= block.length; i++) {
    const len = readUint32LE(block, pos);
    pos += 4;
    if (len <= 0 || pos + len > block.length) break;

    const comment = utf8.decode(block.subarray(pos, pos + len));
    pos += len;

    const eqIdx = comment.indexOf('=');
    if (eqIdx === -1) continue;
    const key = comment.slice(0, eqIdx).trim().toUpperCase();
    const val = comment.slice(eqIdx + 1).trim();
    if (!val) continue;

    if (key === 'TITLE' && !title) title = val;
    else if (key === 'ARTIST' && !artist) artist = val;
    else if (key === 'ALBUM' && !album) album = val;
  }

  return { title, artist, album };
}

function parseFlacPicture(block: Uint8Array): { picType: number; blob: Blob } | null {
  if (block.length < 32) return null;
  let pos = 0;

  const picType = readUint32BE(block, pos);
  pos += 4;

  const mimeLen = readUint32BE(block, pos);
  pos += 4;
  if (pos + mimeLen + 4 > block.length) return null;
  let mime = decodeLatin1(block.subarray(pos, pos + mimeLen)).trim().toLowerCase();
  if (!mime) mime = 'image/jpeg';
  pos += mimeLen;

  const descLen = readUint32BE(block, pos);
  pos += 4 + descLen + 16; // skip description + width/height/depth/colors
  if (pos + 4 > block.length) return null;

  const dataLen = readUint32BE(block, pos);
  pos += 4;
  if (dataLen <= 0 || pos + dataLen > block.length) return null;

  const imgBytes = block.slice(pos, pos + dataLen);
  return {
    picType,
    blob: new Blob([imgBytes], { type: mime }),
  };
}

async function parseFlacFile(file: File, initialBytes: Uint8Array): Promise<{
  title?: string;
  artist?: string;
  album?: string;
  coverBlob?: Blob;
}> {
  let bytes = initialBytes;
  let pos = 4;
  let title: string | undefined;
  let artist: string | undefined;
  let album: string | undefined;
  let coverBlob: Blob | undefined;
  let hasFrontCover = false;

  const MAX_FLAC_HEADER = Math.min(file.size, 8 * 1024 * 1024);

  while (pos + 4 <= bytes.length) {
    const header0 = bytes[pos];
    const isLast = (header0 & 0x80) !== 0;
    const blockType = header0 & 0x7f;
    const blockLength = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    pos += 4;

    if (pos + blockLength > bytes.length) {
      const needed = Math.min(MAX_FLAC_HEADER, pos + blockLength + 4096);
      if (needed > bytes.length) {
        const extraBuf = await file.slice(0, needed).arrayBuffer();
        bytes = new Uint8Array(extraBuf);
      }
      if (pos + blockLength > bytes.length) break;
    }

    const blockData = bytes.subarray(pos, pos + blockLength);
    pos += blockLength;

    if (blockType === 4) {
      const vc = parseFlacVorbisComments(blockData);
      if (vc.title) title = vc.title;
      if (vc.artist) artist = vc.artist;
      if (vc.album) album = vc.album;
    } else if (blockType === 6 && !hasFrontCover) {
      const pic = parseFlacPicture(blockData);
      if (pic) {
        if (!coverBlob || pic.picType === 3) {
          coverBlob = pic.blob;
          if (pic.picType === 3) hasFrontCover = true;
        }
      }
    }

    if (isLast) break;
  }

  return { title, artist, album, coverBlob };
}

export async function parseAudioMetadata(file: File): Promise<ParsedAudioMetadata> {
  const fallback = cleanFilenameToMeta(file.name);

  try {
    const initialSize = Math.min(file.size, 64 * 1024);
    const headBuf = await file.slice(0, initialSize).arrayBuffer();
    const headBytes = new Uint8Array(headBuf);

    let parsed: {
      title?: string;
      artist?: string;
      album?: string;
      coverBlob?: Blob;
    } = {};

    // Check ID3v2 header
    if (
      headBytes.length >= 10 &&
      headBytes[0] === 0x49 &&
      headBytes[1] === 0x44 &&
      headBytes[2] === 0x33
    ) {
      const tagSize = readSynchsafeUint32(headBytes, 6);
      const totalNeeded = Math.min(file.size, 10 + tagSize, 8 * 1024 * 1024);
      let fullBytes = headBytes;
      if (totalNeeded > headBytes.length) {
        const fullBuf = await file.slice(0, totalNeeded).arrayBuffer();
        fullBytes = new Uint8Array(fullBuf);
      }
      parsed = parseId3v2Buffer(fullBytes);
    } else if (
      headBytes.length >= 4 &&
      headBytes[0] === 0x66 &&
      headBytes[1] === 0x4c &&
      headBytes[2] === 0x61 &&
      headBytes[3] === 0x43
    ) {
      // Check FLAC header ("fLaC")
      parsed = await parseFlacFile(file, headBytes);
    }

    return {
      title: parsed.title?.trim() || fallback.title,
      artist: parsed.artist?.trim() || fallback.artist,
      album: parsed.album?.trim() || undefined,
      coverBlob: parsed.coverBlob,
    };
  } catch {
    return fallback;
  }
}
