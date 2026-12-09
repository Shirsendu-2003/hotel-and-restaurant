import { Printer, X } from 'lucide-react';
import type { OrderItemDTO, PaymentDTO } from '../types/pos';
import { formatCurrency } from '../utils/posLogic';

interface TaxReceiptModalProps {
  payment: PaymentDTO;
  items?: OrderItemDTO[];
  onClose: () => void;
}

const MODE_LABELS: Record<string, string> = {
  ONLINE: 'Online Payment (Card / UPI / Wallet)',
  OFFLINE_CASH: 'Cash at Table / Counter',
  OFFLINE_CARD: 'Card Terminal at Table',
  ROOM_CHARGE: 'Posted to Hotel Room Folio',
};

export function TaxReceiptModal({ payment, items, onClose }: TaxReceiptModalProps) {
  const lineItems = items && items.length > 0 ? items : payment.items || [];
  const subtotal = Math.max(0, payment.amount - payment.taxAmount);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4 no-print">
          <h2
            id="receipt-modal-title"
            className="text-base font-semibold text-neutral-900"
          >
            Digital GST Tax Receipt
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 text-sm text-neutral-700">
          <div className="border-b border-dashed border-neutral-300 pb-4 text-center">
            <p className="font-display text-lg font-bold tracking-tight text-neutral-950">
              Aurelia Grand Hotel &amp; Bistro
            </p>
            <p className="mt-0.5 text-xs text-neutral-500">
              Tax Invoice · GSTIN 27AABCA8921K1Z5
            </p>
            <p className="mt-1 font-mono-num text-xs text-neutral-600">
              Receipt {payment.receiptNumber} · Ref {payment.transactionRef}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-y-2 border-b border-dashed border-neutral-300 py-4 text-xs">
            <span className="text-neutral-500">Location</span>
            <span className="text-right font-medium text-neutral-900">
              {payment.tableRoomCode} · {payment.tableRoomLabel}
            </span>
            <span className="text-neutral-500">Payment Mode</span>
            <span className="text-right font-medium text-neutral-900">
              {MODE_LABELS[payment.paymentMode] || payment.paymentMode}
            </span>
            <span className="text-neutral-500">Settlement Status</span>
            <span
              className={`text-right font-semibold ${
                payment.paymentStatus === 'PAID'
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {payment.paymentStatus === 'PAID' ? 'PAID IN FULL' : 'PENDING CONFIRMATION'}
            </span>
            <span className="text-neutral-500">Timestamp</span>
            <span className="text-right font-mono-num text-neutral-900">
              {new Date(payment.paidAt || payment.createdAt).toLocaleString()}
            </span>
          </div>

          {lineItems.length > 0 && (
            <div className="border-b border-dashed border-neutral-300 py-4">
              <p className="mb-2 text-xs font-semibold text-neutral-900">
                Itemized Charges
              </p>
              <div className="space-y-1.5">
                {lineItems.map((line, idx) => (
                  <div
                    key={`${line.id}-${idx}`}
                    className="flex items-baseline justify-between gap-3 text-xs"
                  >
                    <span className="text-neutral-700">
                      <span className="font-mono-num font-medium text-neutral-900">
                        {line.quantity}×
                      </span>{' '}
                      {line.menuItemName}
                    </span>
                    <span className="font-mono-num text-neutral-900">
                      {formatCurrency(line.unitPrice * line.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5 py-4 text-xs">
            <div className="flex justify-between text-neutral-600">
              <span>Subtotal</span>
              <span className="font-mono-num">{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>GST / Hospitality Tax (5%)</span>
              <span className="font-mono-num">{formatCurrency(payment.taxAmount)}</span>
            </div>
            <div className="flex justify-between border-t border-neutral-200 pt-2 text-base font-bold text-neutral-950">
              <span>Total</span>
              <span className="font-mono-num">{formatCurrency(payment.amount)}</span>
            </div>
          </div>

          <div className="mt-2 flex items-center gap-3 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50"
            >
              <Printer className="h-4 w-4" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
