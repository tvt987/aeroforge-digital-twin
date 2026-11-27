import { useState } from 'react';
import { ENTERPRISE_LICENSE_VND, VIETQR_ACCOUNT } from '../data/factoryCatalog';
import { formatVnd, I18N } from '../data/i18n';
import type { Lang } from '../types/factory';
import { CloseIcon, CopyIcon, KeyEnterpriseIcon, ShieldCheckIcon } from './Icons';
import { VietQrDisplay } from './VietQrDisplay';

interface EnterpriseLicenseModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

export function EnterpriseLicenseModal({
  open,
  lang,
  onClose,
}: EnterpriseLicenseModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const t = I18N[lang];
  const memo = VIETQR_ACCOUNT.defaultMemo;

  const handleCopy = async () => {
    const summary = [
      `Bank: ${VIETQR_ACCOUNT.bankName} (BIN ${VIETQR_ACCOUNT.bankBin})`,
      `Account: ${VIETQR_ACCOUNT.accountNumber}`,
      `Holder: ${VIETQR_ACCOUNT.accountHolder}`,
      `Amount: ${ENTERPRISE_LICENSE_VND.toLocaleString('vi-VN')} VND`,
      `Memo: ${memo}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  return (
    <div
      data-testid="enterprise-license-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enterprise-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 shadow-2xl md:p-6">
        <button
          type="button"
          data-testid="close-license-modal"
          onClick={onClose}
          aria-label={t.closeModal}
          className="absolute right-4 top-4 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-2 text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
        >
          <CloseIcon className="h-4 w-4" />
        </button>

        {/* Modal Header */}
        <div className="pr-10">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cyan)] bg-[var(--cyan-soft)] px-2.5 py-1 font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--cyan-bright)]">
            <KeyEnterpriseIcon className="h-3.5 w-3.5" />
            {t.modalBadge}
          </div>
          <h2
            id="enterprise-modal-title"
            className="font-display mt-2.5 text-xl font-bold tracking-tight text-[var(--ink)] md:text-2xl"
          >
            {t.modalTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {t.modalSubtitle}
          </p>
        </div>

        {/* Content Grid: MBBank Live VietQR + Beneficiary & Deliverables */}
        <div className="mt-5 grid gap-5 md:grid-cols-[248px_1fr]">
          <div className="flex flex-col items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
            <div className="mb-2 text-center">
              <span className="font-mono-tech block text-[10px] uppercase tracking-wider text-[var(--muted)]">
                {t.bankTransfer}
              </span>
              <span className="font-mono-tech mt-0.5 block text-lg font-bold text-[var(--amber-bright)]">
                {formatVnd(ENTERPRISE_LICENSE_VND, lang)}
              </span>
            </div>

            <VietQrDisplay
              amountVnd={ENTERPRISE_LICENSE_VND}
              memo={memo}
              liveLabel={t.liveQr}
              offlineLabel={t.offlineQr}
            />
          </div>

          <div className="flex flex-col justify-between gap-4">
            {/* MBBank Account Specification */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono-tech text-[11px] font-bold uppercase tracking-wider text-[var(--cyan-bright)]">
                  {t.licenseFee}
                </span>
                <span className="font-mono-tech rounded bg-[var(--amber-soft)] px-2 py-0.5 text-xs font-bold text-[var(--amber-bright)]">
                  29.900.000 VND
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-2 font-mono-tech text-xs sm:grid-cols-2">
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2">
                  <dt className="text-[10px] uppercase text-[var(--muted)]">{t.bankLabel}</dt>
                  <dd className="mt-0.5 font-bold text-[var(--ink)]">
                    {VIETQR_ACCOUNT.bankName} (BIN {VIETQR_ACCOUNT.bankBin})
                  </dd>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2">
                  <dt className="text-[10px] uppercase text-[var(--muted)]">{t.accountLabel}</dt>
                  <dd className="mt-0.5 font-bold text-[var(--cyan-bright)]">
                    {VIETQR_ACCOUNT.accountNumber}
                  </dd>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2">
                  <dt className="text-[10px] uppercase text-[var(--muted)]">{t.holderLabel}</dt>
                  <dd className="mt-0.5 font-bold text-[var(--ink)]">
                    {VIETQR_ACCOUNT.accountHolder}
                  </dd>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2">
                  <dt className="text-[10px] uppercase text-[var(--muted)]">{t.memoLabel}</dt>
                  <dd className="mt-0.5 truncate font-bold text-[var(--emerald-bright)]">
                    {memo}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                data-testid="copy-bank-details"
                onClick={handleCopy}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--cyan)] bg-[var(--cyan-soft)] px-3 py-2 font-mono-tech text-xs font-bold text-[var(--cyan-bright)] transition-colors hover:bg-[var(--cyan)] hover:text-[#041016] cursor-pointer"
              >
                <CopyIcon className="h-3.5 w-3.5" />
                {copied ? t.copiedDetails : t.copyDetails}
              </button>
            </div>

            {/* Deliverables Checklist */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
              <h3 className="font-mono-tech mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--ink)]">
                {t.deliverablesTitle}
              </h3>
              <ul className="space-y-1.5 text-xs text-[var(--ink-secondary)]">
                {t.deliverables.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <ShieldCheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--emerald-bright)]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
