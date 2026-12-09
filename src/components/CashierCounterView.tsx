import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ReceiptText } from 'lucide-react';
import { api } from '../lib/api';
import { useRealtime } from '../lib/useRealtime';
import type { PaymentDTO } from '../types/pos';
import { formatCurrency } from '../utils/posLogic';
import { TaxReceiptModal } from './TaxReceiptModal';

const MODE_DISPLAY: Record<string, string> = {
  ONLINE: 'Online Checkout',
  OFFLINE_CASH: 'Cash',
  OFFLINE_CARD: 'Card Terminal',
  ROOM_CHARGE: 'Hotel Room Folio',
};

export function CashierCounterView() {
  const queryClient = useQueryClient();
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentDTO | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const billingQuery = useQuery({
    queryKey: ['cashier-billing'],
    queryFn: api.getCashierBilling,
    refetchInterval: 15000,
  });

  useRealtime(['/topic/cashier'], () => {
    queryClient.invalidateQueries({ queryKey: ['cashier-billing'] });
  });

  const confirmMutation = useMutation({
    mutationFn: (paymentId: number) => api.cashierConfirmPayment(paymentId),
    onSuccess: (settled) => {
      setFeedback(
        `Payment ${settled.receiptNumber} settled (${formatCurrency(settled.amount)}). ${settled.tableRoomCode} is now Available.`
      );
      queryClient.invalidateQueries({ queryKey: ['cashier-billing'] });
    },
  });

  const settleOpenMutation = useMutation({
    mutationFn: ({
      sessionId,
      mode,
    }: {
      sessionId: number;
      mode: 'OFFLINE_CASH' | 'OFFLINE_CARD' | 'ROOM_CHARGE';
    }) => api.cashierSettleSession(sessionId, mode),
    onSuccess: (settled) => {
      setFeedback(
        `Counter checkout complete · Receipt ${settled.receiptNumber} issued.`
      );
      setSelectedReceipt(settled);
      queryClient.invalidateQueries({ queryKey: ['cashier-billing'] });
    },
  });

  const payments = billingQuery.data?.payments || [];
  const openSessions = billingQuery.data?.openSessions || [];
  const pendingPayments = payments.filter((p) => p.paymentStatus === 'PENDING');
  const settledPayments = payments.filter((p) => p.paymentStatus === 'PAID');

  const settledTotal = settledPayments.reduce((acc, p) => acc + p.amount, 0);
  const pendingTotal = pendingPayments.reduce((acc, p) => acc + p.amount, 0);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-neutral-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#D95D24]">
            Cashier Counter &amp; Hotel Front Desk Billing
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-neutral-950">
            Settlements &amp; GST Tax Invoices
          </h1>
        </div>
        <div className="flex items-center gap-6 text-xs">
          <div>
            <p className="text-neutral-500">Pending Settlement</p>
            <p className="font-mono-num text-lg font-bold text-amber-700">
              {formatCurrency(pendingTotal)}
            </p>
          </div>
          <div>
            <p className="text-neutral-500">Settled Today</p>
            <p className="font-mono-num text-lg font-bold text-emerald-700">
              {formatCurrency(settledTotal)}
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
        >
          {feedback}
        </div>
      )}

      {/* Pending Offline & Room Folio Queue */}
      <section className="mt-6">
        <h2 className="font-display text-base font-bold text-neutral-950">
          Pending Confirmation ({pendingPayments.length})
        </h2>
        <p className="mt-0.5 text-xs text-neutral-500">
          Confirm cash, table card, or hotel room folio charges to finalize receipt
          and release the table.
        </p>

        {pendingPayments.length === 0 ? (
          <div className="mt-3 rounded-xl border border-neutral-200 bg-white p-6 text-center text-xs text-neutral-500">
            No pending offline or room charge settlements right now.
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {pendingPayments.map((payment) => (
              <div
                key={payment.id}
                className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono-num text-lg font-bold text-neutral-950">
                        {payment.tableRoomCode}
                      </p>
                      <p className="text-xs text-neutral-500">
                        {payment.tableRoomLabel} ·{' '}
                        {MODE_DISPLAY[payment.paymentMode] || payment.paymentMode}
                      </p>
                    </div>
                    <p className="font-mono-num text-lg font-bold text-neutral-950">
                      {formatCurrency(payment.amount)}
                    </p>
                  </div>
                  <p className="mt-2 font-mono-num text-xs text-neutral-500">
                    {payment.receiptNumber} · GST {formatCurrency(payment.taxAmount)}
                  </p>
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedReceipt(payment)}
                    className="min-h-[42px] rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                  >
                    Preview Bill
                  </button>
                  <button
                    type="button"
                    disabled={confirmMutation.isPending}
                    onClick={() => confirmMutation.mutate(payment.id)}
                    className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Confirm Payment Received
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Open Table & Room Checks (Walk-Up Counter Settlement) */}
      {openSessions.length > 0 && (
        <section className="mt-8 border-t border-neutral-200 pt-6">
          <h2 className="font-display text-base font-bold text-neutral-950">
            Active Open Checks ({openSessions.length})
          </h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Location</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Orders</th>
                  <th className="px-4 py-3 text-right font-semibold">Running Total</th>
                  <th className="px-4 py-3 text-right font-semibold">Counter Settle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {openSessions.map((sess) => (
                  <tr key={sess.sessionId} className="hover:bg-neutral-50/70">
                    <td className="px-4 py-3">
                      <span className="font-mono-num font-bold text-neutral-950">
                        {sess.tableRoomCode}
                      </span>{' '}
                      <span className="text-neutral-500">· {sess.tableRoomLabel}</span>
                    </td>
                    <td className="px-4 py-3 text-neutral-700">
                      {sess.status.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-neutral-700">
                      {sess.orderCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-neutral-950">
                      {formatCurrency(sess.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            settleOpenMutation.mutate({
                              sessionId: sess.sessionId,
                              mode: 'OFFLINE_CASH',
                            })
                          }
                          className="rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                        >
                          Cash
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            settleOpenMutation.mutate({
                              sessionId: sess.sessionId,
                              mode: 'OFFLINE_CARD',
                            })
                          }
                          className="rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                        >
                          Card
                        </button>
                        {sess.tableRoomType === 'ROOM' && (
                          <button
                            type="button"
                            onClick={() =>
                              settleOpenMutation.mutate({
                                sessionId: sess.sessionId,
                                mode: 'ROOM_CHARGE',
                              })
                            }
                            className="rounded-md bg-neutral-950 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                          >
                            Post Room Folio
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recent Settled GST Invoices */}
      <section className="mt-8 border-t border-neutral-200 pt-6">
        <h2 className="font-display text-base font-bold text-neutral-950">
          Settled Receipts Ledger ({settledPayments.length})
        </h2>

        <div className="mt-3 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Receipt #</th>
                <th className="px-4 py-3 font-semibold">Location</th>
                <th className="px-4 py-3 font-semibold">Mode</th>
                <th className="px-4 py-3 text-right font-semibold">GST (5%)</th>
                <th className="px-4 py-3 text-right font-semibold">Total Paid</th>
                <th className="px-4 py-3 text-right font-semibold">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {settledPayments.map((payment) => (
                <tr key={payment.id} className="hover:bg-neutral-50/70">
                  <td className="px-4 py-3 font-mono-num font-semibold text-neutral-950">
                    {payment.receiptNumber}
                  </td>
                  <td className="px-4 py-3 text-neutral-700">
                    {payment.tableRoomCode} · {payment.tableRoomLabel}
                  </td>
                  <td className="px-4 py-3 text-neutral-600">
                    {MODE_DISPLAY[payment.paymentMode] || payment.paymentMode}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-neutral-600">
                    {formatCurrency(payment.taxAmount)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold text-emerald-700">
                    {formatCurrency(payment.amount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(payment)}
                      className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                    >
                      <ReceiptText className="h-3.5 w-3.5" />
                      GST Receipt
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selectedReceipt && (
        <TaxReceiptModal
          payment={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </main>
  );
}
