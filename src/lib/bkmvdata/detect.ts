import { decodeBuffer } from './encoding';

/**
 * Check if a file is a BKMVDATA file by examining its content
 */
export function isBkmvDataFile(content: string | Buffer): boolean {
  try {
    const textContent = Buffer.isBuffer(content) ? decodeBuffer(content) : content;

    if (!textContent || textContent.length < 10) {
      return false;
    }

    const firstLine = textContent.split(/\r?\n/)[0];
    if (!firstLine) {
      return false;
    }

    return firstLine.startsWith('A10');
  } catch {
    return false;
  }
}
