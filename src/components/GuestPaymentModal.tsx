import { useState } from 'react';
import { Banknote, Building2, CreditCard, Smartphone, X } from 'lucide-react';
import type { GuestSessionStateDTO, PaymentDTO, PaymentMode } from '../types/pos';
import { formatCurrency, getAllowedPaymentModes } from '../utils/posLogic';

interface GuestPaymentModalProps {
  session: GuestSessionStateDTO;
  onSubmitPayment: (
    mode: PaymentMode,
    channelDetail?: string
  ) => Promise<PaymentDTO>;
  onClose: () => void;
}

type OnlineMethod = 'UPI' | 'CARD' | 'WALLET';

export function GuestPaymentModal({
  session,
  onSubmitPayment,
  onClose,
}: GuestPaymentModalProps) {
  const allowedModes = getAllowedPaymentModes(session.tableRoom.type);
  const [selectedMode, setSelectedMode] = useState<PaymentMode>('ONLINE');
  const [onlineMethod, setOnlineMethod] = useState<OnlineMethod>('UPI');
  const [upiId, setUpiId] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [walletName, setWalletName] = useState('Apple Pay');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (selectedMode === 'ONLINE') {
      if (onlineMethod === 'UPI' && (!upiId.trim() || !upiId.includes('@'))) {
        setError('Enter a valid UPI handle (for example, guest@okaxis).');
        return;
      }
      if (onlineMethod === 'CARD' && cardLast4.replace(/\D/g, '').length < 4) {
        setError('Enter the last 4 digits of your payment card to authorize.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const channelDetail =
        selectedMode === 'ONLINE'
          ? onlineMethod === 'UPI'
            ? 'UPI'
            : onlineMethod === 'CARD'
              ? `CARD${cardLast4.replace(/\D/g, '').slice(-4)}`
              : walletName.replace(/\s+/g, '')
          : undefined;

      await onSubmitPayment(selectedMode, channelDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment could not be processed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="w-full max-w-lg rounded-t-2xl border border-neutral-200 bg-white shadow-2xl sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
          <div>
            <h2
              id="checkout-modal-title"
              className="text-base font-semibold text-neutral-950"
            >
              Settle Check · {session.tableRoom.code}
            </h2>
            <p className="text-xs text-neutral-500">
              {session.tableRoom.label} · Balance due{' '}
              <span className="font-mono-num font-semibold text-neutral-900">
                {formatCurrency(session.summary.outstandingBalance)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="space-y-5 p-6">
          <div>
            <p className="mb-2.5 text-xs font-semibold text-neutral-700">
              Select Payment Mode
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setSelectedMode('ONLINE')}
                className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                  selectedMode === 'ONLINE'
                    ? 'border-[#D95D24] bg-[#D95D24]/5 text-neutral-950'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
                }`}
              >
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#D95D24]" />
                <div>
                  <p className="text-sm font-semibold">Pay Online Now</p>
                  <p className="text-xs text-neutral-500">
                    UPI, Card, or Wallet · Instant receipt
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMode('OFFLINE_CASH')}
                className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                  selectedMode === 'OFFLINE_CASH'
                    ? 'border-[#D95D24] bg-[#D95D24]/5 text-neutral-950'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
                }`}
              >
                <Banknote className="mt-0.5 h-4 w-4 shrink-0 text-neutral-700" />
                <div>
                  <p className="text-sm font-semibold">Pay Cash</p>
                  <p className="text-xs text-neutral-500">
                    At table or cashier counter
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMode('OFFLINE_CARD')}
                className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                  selectedMode === 'OFFLINE_CARD'
                    ? 'border-[#D95D24] bg-[#D95D24]/5 text-neutral-950'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
                }`}
              >
                <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-neutral-700" />
                <div>
                  <p className="text-sm font-semibold">Card at Table</p>
                  <p className="text-xs text-neutral-500">
                    Steward brings portable POS terminal
                  </p>
                </div>
              </button>

              {allowedModes.includes('ROOM_CHARGE') && (
                <button
                  type="button"
                  onClick={() => setSelectedMode('ROOM_CHARGE')}
                  className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                    selectedMode === 'ROOM_CHARGE'
                      ? 'border-[#D95D24] bg-[#D95D24]/5 text-neutral-950'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
                  }`}
                >
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D95D24]" />
                  <div>
                    <p className="text-sm font-semibold">Charge to Room Bill</p>
                    <p className="text-xs text-neutral-500">
                      Post to {session.tableRoom.code} hotel folio
                    </p>
                  </div>
                </button>
              )}
            </div>
          </div>

          {selectedMode === 'ONLINE' && (
            <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
              <div className="flex gap-1 rounded-lg bg-neutral-200/70 p-1">
                {(['UPI', 'CARD', 'WALLET'] as OnlineMethod[]).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setOnlineMethod(method)}
                    className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      onlineMethod === method
                        ? 'bg-white text-neutral-950 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {method === 'UPI'
                      ? 'UPI Instant'
                      : method === 'CARD'
                        ? 'Credit / Debit Card'
                        : 'Digital Wallet'}
                  </button>
                ))}
              </div>

              {onlineMethod === 'UPI' && (
                <div>
                  <label
                    htmlFor="upi-input"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    UPI ID (Razorpay / Unified Payments)
                  </label>
                  <input
                    id="upi-input"
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="guest@okaxis"
                    className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-[#D95D24] focus:outline-none"
                  />
                </div>
              )}

              {onlineMethod === 'CARD' && (
                <div>
                  <label
                    htmlFor="card-input"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Card Last 4 Digits (Stripe / Razorpay Checkout)
                  </label>
                  <input
                    id="card-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={cardLast4}
                    onChange={(e) => setCardLast4(e.target.value)}
                    placeholder="4242"
                    className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 font-mono-num text-sm text-neutral-900 focus:border-[#D95D24] focus:outline-none"
                  />
                </div>
              )}

              {onlineMethod === 'WALLET' && (
                <div>
                  <label
                    htmlFor="wallet-select"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Wallet Provider
                  </label>
                  <select
                    id="wallet-select"
                    value={walletName}
                    onChange={(e) => setWalletName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-[#D95D24] focus:outline-none"
                  >
                    <option value="Apple Pay">Apple Pay</option>
                    <option value="Google Pay">Google Pay</option>
                    <option value="Paytm Wallet">Paytm Wallet</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {selectedMode !== 'ONLINE' && (
            <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs leading-relaxed text-neutral-600">
              {selectedMode === 'ROOM_CHARGE'
                ? `Your bill of ${formatCurrency(session.summary.outstandingBalance)} will be queued for Front Desk posting to ${session.tableRoom.label}.`
                : `Your bill of ${formatCurrency(session.summary.outstandingBalance)} will be flagged as Pending on the Waiter and Cashier desks until payment is collected.`}
            </p>
          )}

          <div className="space-y-1 border-t border-neutral-200 pt-3 text-xs text-neutral-600">
            <div className="flex justify-between">
              <span>Orders Subtotal</span>
              <span className="font-mono-num">
                {formatCurrency(session.summary.subtotal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>GST (5%)</span>
              <span className="font-mono-num">
                {formatCurrency(session.summary.taxAmount)}
              </span>
            </div>
            <div className="flex justify-between pt-1 text-sm font-bold text-neutral-950">
              <span>Amount to Settle</span>
              <span className="font-mono-num">
                {formatCurrency(session.summary.outstandingBalance)}
              </span>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#D95D24] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#bf4e1c] disabled:opacity-60"
          >
            {submitting
              ? 'Processing...'
              : selectedMode === 'ONLINE'
                ? `Pay ${formatCurrency(session.summary.outstandingBalance)} Now`
                : selectedMode === 'ROOM_CHARGE'
                  ? `Charge ${formatCurrency(session.summary.outstandingBalance)} to ${session.tableRoom.code}`
                  : `Request ${selectedMode === 'OFFLINE_CASH' ? 'Cash' : 'Card'} Settlement`}
          </button>
        </form>
      </div>
    </div>
  );
}
