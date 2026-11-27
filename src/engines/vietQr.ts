import QRCode from 'qrcode';
import { ENTERPRISE_LICENSE_VND, VIETQR_ACCOUNT } from '../data/factoryCatalog';

function formatTlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

/**
 * ISO/IEC 13239 CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) required by EMVCo / VietQR.
 */
export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Builds an authentic NAPAS 247 / VietQR EMVCo payload for MBBank (BIN 970422).
 */
export function buildVietQrPayload(
  amountVnd: number = ENTERPRISE_LICENSE_VND,
  memo: string = VIETQR_ACCOUNT.defaultMemo,
): string {
  const cleanMemo = memo
    .replace(/[^A-Za-z0-9 -]/g, '')
    .trim()
    .slice(0, 40);

  const beneficiaryInfo =
    formatTlv('00', VIETQR_ACCOUNT.bankBin) +
    formatTlv('01', VIETQR_ACCOUNT.accountNumber);

  const merchantAccountInfo =
    formatTlv('00', 'A000000727') +
    formatTlv('01', beneficiaryInfo) +
    formatTlv('02', 'QRIBFTTA');

  const additionalData = cleanMemo ? formatTlv('08', cleanMemo) : '';

  const basePayload = [
    formatTlv('00', '01'),
    formatTlv('01', amountVnd > 0 ? '12' : '11'),
    formatTlv('38', merchantAccountInfo),
    formatTlv('53', '704'),
    amountVnd > 0 ? formatTlv('54', String(Math.round(amountVnd))) : '',
    formatTlv('58', 'VN'),
    additionalData ? formatTlv('62', additionalData) : '',
    '6304',
  ].join('');

  return `${basePayload}${computeCrc16Ccitt(basePayload)}`;
}

/**
 * Generates an official live VietQR Quick Link image URL hosted by img.vietqr.io
 * for MBBank (970422 / 0325456574 / TRUONG VAN TINH).
 */
export function buildLiveVietQrImageUrl(
  amountVnd: number = ENTERPRISE_LICENSE_VND,
  memo: string = VIETQR_ACCOUNT.defaultMemo,
  template: 'compact2' | 'compact' | 'qr_only' = 'compact2',
): string {
  const cleanMemo = memo
    .replace(/[^A-Za-z0-9 -]/g, '')
    .trim()
    .slice(0, 40);
  const params = new URLSearchParams();
  if (amountVnd > 0) {
    params.set('amount', String(Math.round(amountVnd)));
  }
  if (cleanMemo) {
    params.set('addInfo', cleanMemo);
  }
  params.set('accountName', VIETQR_ACCOUNT.accountHolder);
  return `https://img.vietqr.io/image/${VIETQR_ACCOUNT.bankBin}-${VIETQR_ACCOUNT.accountNumber}-${template}.png?${params.toString()}`;
}

/**
 * Synchronously generates an SVG QR matrix via qrcode QRCode.create (zero innerHTML).
 */
export function generateQrMatrix(content: string): { size: number; modules: boolean[] } {
  const qr = QRCode.create(content, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const modules: boolean[] = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      modules.push(Boolean(qr.modules.get(r, c)));
    }
  }
  return { size, modules };
}
