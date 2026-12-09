import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, BellRing, CheckCircle2, Utensils } from 'lucide-react';
import { api } from '../lib/api';
import { useRealtime } from '../lib/useRealtime';
import { useAppStore } from '../store/useAppStore';
import { formatCurrency } from '../utils/posLogic';
import { playKitchenChime } from '../utils/sound';

export function WaiterPortalView() {
  const queryClient = useQueryClient();
  const chimeEnabled = useAppStore((s) => s.chimeEnabled);
  const [feedback, setFeedback] = useState<string | null>(null);

  const feedQuery = useQuery({
    queryKey: ['waiter-feed'],
    queryFn: api.getWaiterFeed,
    refetchInterval: 15000,
  });

  useRealtime(['/topic/waiter'], (msg) => {
    queryClient.invalidateQueries({ queryKey: ['waiter-feed'] });
    if (
      chimeEnabled &&
      (msg.event === 'ALERT_CREATED' || msg.event === 'ORDER_STATUS_UPDATED')
    ) {
      playKitchenChime('alert');
    }
  });

  const deliverMutation = useMutation({
    mutationFn: (orderId: number) => api.deliverOrder(orderId),
    onSuccess: (order) => {
      setFeedback(`Order #${order.id} marked delivered to ${order.tableRoomCode}.`);
      queryClient.invalidateQueries({ queryKey: ['waiter-feed'] });
    },
  });

  const alertMutation = useMutation({
    mutationFn: ({
      alertId,
      status,
    }: {
      alertId: number;
      status: 'ACKNOWLEDGED' | 'RESOLVED';
    }) => api.updateAlert(alertId, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['waiter-feed'] });
    },
  });

  const confirmPaymentMutation = useMutation({
    mutationFn: (paymentId: number) => api.waiterConfirmPayment(paymentId),
    onSuccess: (payment) => {
      setFeedback(
        `Confirmed ${formatCurrency(payment.amount)} for ${payment.tableRoomCode}. Table is now available.`
      );
      queryClient.invalidateQueries({ queryKey: ['waiter-feed'] });
    },
  });

  const readyOrders = feedQuery.data?.readyOrders || [];
  const preparingOrders = feedQuery.data?.preparingOrders || [];
  const alerts = feedQuery.data?.alerts || [];
  const pendingPayments = feedQuery.data?.pendingPayments || [];

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-2 border-b border-neutral-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#D95D24]">
            Floor Stewards &amp; Room Service Runners
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-neutral-950">
            Service Dispatch &amp; Alerts
          </h1>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-neutral-600">
          <span>
            <strong className="font-mono-num text-neutral-950">
              {readyOrders.length}
            </strong>{' '}
            ready to serve
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono-num text-neutral-950">
              {alerts.length}
            </strong>{' '}
            open alerts
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono-num text-neutral-950">
              {pendingPayments.length}
            </strong>{' '}
            pending bills
          </span>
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

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Column 1: Food Ready for Pickup */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-neutral-950">
              Food Ready at Pass
            </h2>
            <span className="font-mono-num text-xs font-semibold text-emerald-700">
              {readyOrders.length} waiting
            </span>
          </div>

          {readyOrders.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-6 text-center">
              <Utensils className="mx-auto h-5 w-5 text-neutral-400" />
              <p className="mt-2 text-xs font-medium text-neutral-700">
                No dishes waiting at kitchen pass
              </p>
              {preparingOrders.length > 0 && (
                <p className="mt-1 text-xs text-neutral-500">
                  {preparingOrders.length} order(s) currently cooking in kitchen.
                </p>
              )}
            </div>
          ) : (
            readyOrders.map((order) => (
              <div
                key={order.id}
                className="rounded-xl border border-neutral-200 bg-white p-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-mono-num text-base font-bold text-neutral-950">
                      {order.tableRoomCode}
                    </p>
                    <p className="text-xs text-neutral-500">
                      {order.tableRoomLabel} ·{' '}
                      {order.tableRoomType === 'ROOM' ? 'Room Delivery' : 'Table Serve'}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700">
                    Ready Now
                  </span>
                </div>

                <ul className="mt-3 space-y-1 border-t border-neutral-100 pt-2.5 text-xs text-neutral-700">
                  {order.items.map((item) => (
                    <li key={item.id}>
                      <span className="font-mono-num font-semibold text-neutral-950">
                        {item.quantity}×
                      </span>{' '}
                      {item.menuItemName}
                      {item.specialInstructions && (
                        <span className="text-neutral-500">
                          {' '}
                          ({item.specialInstructions})
                        </span>
                      )}
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  disabled={deliverMutation.isPending}
                  onClick={() => deliverMutation.mutate(order.id)}
                  className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Mark Delivered
                </button>
              </div>
            ))
          )}
        </section>

        {/* Column 2: Call Waiter & Bill Request Alerts */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-neutral-950">
              Guest Call &amp; Service Alerts
            </h2>
            <span className="font-mono-num text-xs font-semibold text-[#D95D24]">
              {alerts.length} active
            </span>
          </div>

          {alerts.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-6 text-center">
              <BellRing className="mx-auto h-5 w-5 text-neutral-400" />
              <p className="mt-2 text-xs font-medium text-neutral-700">
                All guest calls attended
              </p>
            </div>
          ) : (
            alerts.map((alert) => (
              <div
                key={alert.id}
                className="rounded-xl border border-neutral-200 bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono-num text-base font-bold text-neutral-950">
                      {alert.tableRoomCode}
                    </p>
                    <p className="text-xs font-medium text-[#D95D24]">
                      {alert.alertType === 'CALL_WAITER'
                        ? 'Call Waiter'
                        : 'Bill Requested'}
                    </p>
                  </div>
                  <span className="font-mono-num text-[11px] text-neutral-500">
                    {new Date(alert.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-neutral-700">
                  {alert.message}
                </p>

                <div className="mt-3.5 flex gap-2">
                  {alert.status === 'OPEN' && (
                    <button
                      type="button"
                      onClick={() =>
                        alertMutation.mutate({
                          alertId: alert.id,
                          status: 'ACKNOWLEDGED',
                        })
                      }
                      className="min-h-[40px] flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                    >
                      On My Way
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      alertMutation.mutate({
                        alertId: alert.id,
                        status: 'RESOLVED',
                      })
                    }
                    className="min-h-[40px] flex-1 rounded-lg bg-[#D95D24] px-3 py-2 text-xs font-semibold text-white hover:bg-[#bf4e1c]"
                  >
                    Resolve Alert
                  </button>
                </div>
              </div>
            ))
          )}
        </section>

        {/* Column 3: Offline Payments to Collect at Table */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-neutral-950">
              Collect Offline Payment
            </h2>
            <span className="font-mono-num text-xs font-semibold text-amber-700">
              {pendingPayments.length} pending
            </span>
          </div>

          {pendingPayments.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-6 text-center">
              <Banknote className="mx-auto h-5 w-5 text-neutral-400" />
              <p className="mt-2 text-xs font-medium text-neutral-700">
                No pending table-side collections
              </p>
            </div>
          ) : (
            pendingPayments.map((payment) => (
              <div
                key={payment.id}
                className="rounded-xl border border-neutral-200 bg-white p-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-mono-num text-base font-bold text-neutral-950">
                      {payment.tableRoomCode}
                    </p>
                    <p className="text-xs text-neutral-500">
                      {payment.tableRoomLabel} ·{' '}
                      {payment.paymentMode.replace('_', ' ')}
                    </p>
                  </div>
                  <p className="font-mono-num text-base font-bold text-neutral-950">
                    {formatCurrency(payment.amount)}
                  </p>
                </div>
                <p className="mt-1.5 font-mono-num text-[11px] text-neutral-500">
                  Receipt {payment.receiptNumber} · Pending staff confirmation
                </p>

                <button
                  type="button"
                  disabled={confirmPaymentMutation.isPending}
                  onClick={() => confirmPaymentMutation.mutate(payment.id)}
                  className="mt-3.5 min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  Confirm Payment Received
                </button>
              </div>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
