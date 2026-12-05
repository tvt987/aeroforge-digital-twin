import { useState } from 'react';
import { VIETQR_ACCOUNT } from '../data/factoryCatalog';
import { buildVietQrPayload } from '../engines/vietQr';
import { QrSvg } from './QrSvg';

interface VietQrDisplayProps {
  amountVnd: number;
  memo: string;
  liveLabel: string;
  offlineLabel: string;
}

/**
 * Deterministic Offline EMVCo SVG VietQR renderer (zero external CDN/image requests
 * to comply with strict OWASP CSP img-src 'self' data: blob:).
 */
export function VietQrDisplay({
  amountVnd,
  memo,
  offlineLabel,
}: VietQrDisplayProps) {
  const [compactMode, setCompactMode] = useState(false);
  const emvPayload = buildVietQrPayload(amountVnd, memo);

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="flex h-[240px] w-[224px] items-center justify-center overflow-hidden rounded-[4px] border border-[var(--border-strong)] bg-white p-2">
        <QrSvg
          value={emvPayload}
          sizePx={compactMode ? 172 : 196}
          label={`${VIETQR_ACCOUNT.bankName} EMVCo VietQR ${VIETQR_ACCOUNT.accountNumber}`}
        />
      </div>

      <button
        type="button"
        data-testid="vietqr-mode-offline"
        onClick={() => setCompactMode((prev) => !prev)}
        className="w-full rounded-[4px] border border-[var(--amber)] bg-[var(--amber)] px-2 py-1.5 text-center font-mono-tech text-[9.5px] font-bold text-[var(--on-amber)] cursor-pointer"
      >
        {offlineLabel} · EMVCo CRC-16
      </button>
    </div>
  );
}
