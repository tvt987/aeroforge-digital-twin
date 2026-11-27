import { useState } from 'react';
import { VIETQR_ACCOUNT } from '../data/factoryCatalog';
import { buildLiveVietQrImageUrl, buildVietQrPayload } from '../engines/vietQr';
import { QrSvg } from './QrSvg';

interface VietQrDisplayProps {
  amountVnd: number;
  memo: string;
  liveLabel: string;
  offlineLabel: string;
}

export function VietQrDisplay({
  amountVnd,
  memo,
  liveLabel,
  offlineLabel,
}: VietQrDisplayProps) {
  const [mode, setMode] = useState<'live' | 'offline'>('live');
  const [liveError, setLiveError] = useState(false);

  const emvPayload = buildVietQrPayload(amountVnd, memo);
  const liveImageUrl = buildLiveVietQrImageUrl(amountVnd, memo, 'compact2');
  const useOffline = mode === 'offline' || liveError;

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="flex h-[248px] w-[224px] items-center justify-center overflow-hidden rounded-lg border border-[var(--border-strong)] bg-white p-2 shadow-sm">
        {useOffline ? (
          <QrSvg
            value={emvPayload}
            sizePx={196}
            label={`${VIETQR_ACCOUNT.bankName} EMVCo VietQR ${VIETQR_ACCOUNT.accountNumber}`}
          />
        ) : (
          <img
            src={liveImageUrl}
            data-testid="mbbank-live-vietqr-img"
            alt={`${VIETQR_ACCOUNT.bankName} Live VietQR ${VIETQR_ACCOUNT.accountNumber} ${VIETQR_ACCOUNT.accountHolder}`}
            width={208}
            height={232}
            loading="eager"
            referrerPolicy="no-referrer"
            onError={() => setLiveError(true)}
            className="h-full w-full object-contain"
          />
        )}
      </div>

      <div
        className="flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] p-0.5 font-mono-tech text-[10px]"
        role="group"
        aria-label="VietQR render mode"
      >
        <button
          type="button"
          data-testid="vietqr-mode-live"
          aria-pressed={!useOffline}
          onClick={() => {
            setLiveError(false);
            setMode('live');
          }}
          className={`rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
            !useOffline
              ? 'bg-[var(--cyan)] text-[#041016]'
              : 'text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
        >
          {liveLabel}
        </button>
        <button
          type="button"
          data-testid="vietqr-mode-offline"
          aria-pressed={useOffline}
          onClick={() => setMode('offline')}
          className={`rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
            useOffline
              ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
              : 'text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
        >
          {offlineLabel}
        </button>
      </div>
    </div>
  );
}
