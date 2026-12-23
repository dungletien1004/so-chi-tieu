// Nhận dạng định dạng bằng byte đầu; đuôi file không nói lên gì.
import { StatementError } from './errors.js';
import { decodeText } from './csv.js';

function includesUtf16(bytes, word) {
  const want = [...word].flatMap((c) => [c.charCodeAt(0), 0]);
  outer: for (let i = bytes.indexOf(want[0]); i >= 0; i = bytes.indexOf(want[0], i + 1)) {
    if (i + want.length > bytes.length) return false;
    for (let k = 1; k < want.length; k++) if (bytes[i + k] !== want[k]) continue outer;
    return true;
  }
  return false;
}

/** Trả 'xlsx' | 'html' | 'csv', hoặc ném lỗi có mã với loại không đọc được. */
export function detectFormat(bytes) {
  if (!bytes.length) throw new StatementError('EMPTY_FILE');
  const starts = (...sig) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x50, 0x4b) && [3, 5, 7].includes(bytes[2])) return 'xlsx';
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new StatementError(includesUtf16(bytes, 'EncryptedPackage') ? 'PASSWORD_PROTECTED' : 'LEGACY_XLS');
  if (starts(0x09, 0x08, 0x10, 0) || starts(0x09, 0x08, 0x08, 0) || starts(0x09, 0x04, 0x06, 0)) throw new StatementError('LEGACY_XLS'); // BIFF trần
  if (starts(0xff, 0xd8, 0xff) || starts(0x89, 0x50, 0x4e, 0x47) || starts(0x47, 0x49, 0x46, 0x38)) throw new StatementError('UNSUPPORTED_FORMAT', { kind: 'image' });
  // PDF cho phép vài byte rác trước "%PDF".
  const head = decodeText(bytes.subarray(0, 4096)).text.replace(/^[\ufeff\s]+/, '');
  if (head.slice(0, 1024).includes('%PDF-')) throw new StatementError('PDF');
  if (/^mime-version:/i.test(head)) throw new StatementError('UNSUPPORTED_FORMAT', { kind: 'mhtml' });
  if (head[0] === '<') {
    if (/urn:schemas-microsoft-com:office:spreadsheet"/i.test(head) && !/<(html|table)/i.test(head)) throw new StatementError('UNSUPPORTED_FORMAT', { kind: 'spreadsheetml' });
    return 'html';
  }
  return 'csv';
}
