/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  requireTypedConfirm: boolean;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

export function ConfirmModal({
  open,
  title,
  description,
  requireTypedConfirm,
  confirmLabel = 'Confirm',
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  const [typed, setTyped] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setTyped('');
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const canSubmit = !requireTypedConfirm || typed.trim() === 'CONFIRM';

  const handleConfirm = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="oten-confirm-title"
    >
      <div className="noir-surface w-full max-w-md rounded-xl p-6 animate-oten-enter">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-[#F4F4F5] shrink-0" />
            <h2 id="oten-confirm-title" className="text-base font-semibold text-[#FAFAFA]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-[#71717A] hover:text-[#FAFAFA] transition-colors p-1"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">{description}</p>

        {requireTypedConfirm && (
          <div className="mt-5">
            <label htmlFor="confirm-word-input" className="block text-xs text-[#A1A1AA] mb-2">
              Type <span className="font-mono text-[#FAFAFA]">CONFIRM</span> to proceed
            </label>
            <input
              id="confirm-word-input"
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canSubmit) void handleConfirm();
                if (e.key === 'Escape') onCancel();
              }}
              placeholder="CONFIRM"
              autoFocus
              className="noir-input w-full rounded-lg px-3 py-2 text-sm font-mono tracking-wide"
            />
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm rounded-lg border border-white/12 text-[#D4D4D8] hover:text-white hover:border-white/25 transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSubmit || submitting}
            onClick={() => void handleConfirm()}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] disabled:opacity-35 transition-colors whitespace-nowrap"
          >
            {submitting ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
