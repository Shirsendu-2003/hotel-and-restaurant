import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChefHat, Flame, Volume2, VolumeX } from 'lucide-react';
import { api } from '../lib/api';
import { useRealtime } from '../lib/useRealtime';
import { useAppStore } from '../store/useAppStore';
import type { OrderDTO } from '../types/pos';
import {
  aggregateKitchenBatchCounts,
  formatCountdown,
  formatElapsedMinutes,
} from '../utils/posLogic';
import { playKitchenChime } from '../utils/sound';

export function KitchenKdsView() {
  const queryClient = useQueryClient();
  const chimeEnabled = useAppStore((s) => s.chimeEnabled);
  const toggleChime = useAppStore((s) => s.toggleChime);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'PLACED' | 'PREPARING' | 'READY'>('ACTIVE');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seenOrderIdsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const kitchenQuery = useQuery({
    queryKey: ['kitchen-orders'],
    queryFn: api.getKitchenOrders,
    refetchInterval: 15000,
  });

  useRealtime(['/topic/kitchen'], (msg) => {
    queryClient.invalidateQueries({ queryKey: ['kitchen-orders'] });
    if (msg.event === 'ORDER_CREATED' && chimeEnabled) {
      playKitchenChime('order');
    }
  });

  const orders = kitchenQuery.data?.orders || [];

  useEffect(() => {
    const currentIds = new Set(orders.map((o) => o.id));
    if (seenOrderIdsRef.current.size > 0 && chimeEnabled) {
      const hasNewPlaced = orders.some(
        (o) => o.status === 'PLACED' && !seenOrderIdsRef.current.has(o.id)
      );
      if (hasNewPlaced) playKitchenChime('order');
    }
    seenOrderIdsRef.current = currentIds;
  }, [orders, chimeEnabled]);

  const statusMutation = useMutation({
    mutationFn: ({
      orderId,
      status,
    }: {
      orderId: number;
      status: 'PREPARING' | 'READY' | 'CANCELLED';
    }) => api.updateKitchenOrderStatus(orderId, status),
    onSuccess: () => {
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['kitchen-orders'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Status update failed.');
    },
  });

  const batchCounts = useMemo(() => aggregateKitchenBatchCounts(orders), [orders]);

  const visibleOrders = useMemo(() => {
    if (statusFilter === 'ACTIVE') {
      return orders.filter((o) => o.status === 'PLACED' || o.status === 'PREPARING');
    }
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const placedCount = orders.filter((o) => o.status === 'PLACED').length;
  const preparingCount = orders.filter((o) => o.status === 'PREPARING').length;
  const readyCount = orders.filter((o) => o.status === 'READY').length;

  return (
    <main className="min-h-[calc(100vh-64px)] bg-[#0F1419] text-neutral-100">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* KDS Header Strip */}
        <div className="flex flex-col justify-between gap-4 border-b border-[#27313D] pb-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-medium text-[#F59E0B]">
              Kitchen Display System · Live Pass Queue
            </p>
            <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-white">
              Active Cooking Line
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className="inline-flex items-center gap-1 rounded-lg bg-[#161D24] p-1"
              role="tablist"
              aria-label="Filter kitchen queue"
            >
              {(
                [
                  { id: 'ACTIVE', label: `Active (${placedCount + preparingCount})` },
                  { id: 'PLACED', label: `New (${placedCount})` },
                  { id: 'PREPARING', label: `Cooking (${preparingCount})` },
                  { id: 'READY', label: `Ready (${readyCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-[#D95D24] text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleChime}
              aria-label={chimeEnabled ? 'Mute incoming order chime' : 'Enable incoming order chime'}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#27313D] bg-[#161D24] px-3.5 py-2 text-xs font-medium text-neutral-200 hover:border-neutral-500 whitespace-nowrap"
            >
              {chimeEnabled ? (
                <>
                  <Volume2 className="h-4 w-4 text-emerald-400" />
                  Chime On
                </>
              ) : (
                <>
                  <VolumeX className="h-4 w-4 text-neutral-400" />
                  Chime Muted
                </>
              )}
            </button>
          </div>
        </div>

        {/* Active Dish Batch Counter (Top Summary Bar) */}
        <section
          aria-label="Active Dish Batch Counter"
          className="mt-5 rounded-xl border border-[#27313D] bg-[#161D24] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-neutral-300">
              All-Day Batch Counter (Pending &amp; Cooking)
            </h2>
            <span className="font-mono-num text-xs text-neutral-400">
              {batchCounts.reduce((acc, b) => acc + b.totalQuantity, 0)} dishes queued
            </span>
          </div>

          {batchCounts.length === 0 ? (
            <p className="mt-3 text-xs text-neutral-400">
              All cooking batches are clear. New items will aggregate here
              automatically.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {batchCounts.map((dish) => (
                <div
                  key={dish.menuItemId}
                  className="rounded-lg border border-[#27313D] bg-[#0F1419] px-3 py-2.5"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono-num text-xl font-bold text-[#F59E0B]">
                      {dish.totalQuantity}×
                    </span>
                    <span className="font-mono-num text-[11px] text-neutral-400">
                      {dish.prepTimeMinutes}m
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-medium text-neutral-100">
                    {dish.name}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-xs font-medium text-red-200"
          >
            {errorMsg}
          </div>
        )}

        {/* Ticket Grid */}
        {kitchenQuery.isLoading ? (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-xl border border-[#27313D] bg-[#161D24]"
              />
            ))}
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="mt-6 rounded-xl border border-[#27313D] bg-[#161D24] px-6 py-16 text-center">
            <ChefHat className="mx-auto h-8 w-8 text-neutral-500" />
            <p className="mt-3 font-display text-base font-semibold text-white">
              No tickets in this queue
            </p>
            <p className="mt-1 text-xs text-neutral-400">
              Incoming QR table and room orders will chime and appear here instantly.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visibleOrders.map((order: OrderDTO) => {
              const elapsed = formatElapsedMinutes(order.createdAt, nowMs);
              const eta = formatCountdown(order.estimatedReadyAt, nowMs);
              const isNew = order.status === 'PLACED';
              const isPreparing = order.status === 'PREPARING';

              return (
                <article
                  key={order.id}
                  className="flex flex-col justify-between rounded-xl border border-[#27313D] bg-[#161D24]"
                >
                  <div>
                    {/* Ticket Header */}
                    <div className="flex items-start justify-between gap-3 border-b border-[#27313D] px-4 py-3.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-lg font-bold text-white">
                            {order.tableRoomCode}
                          </span>
                          <span className="text-xs text-neutral-400 whitespace-nowrap">
                            · {order.tableRoomType === 'ROOM' ? 'Room Service' : 'Dine-In'}
                          </span>
                        </div>
                        <p className="truncate text-xs text-neutral-400">
                          Ticket #{order.id} · {order.tableRoomLabel}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p
                          className={`text-xs font-semibold ${
                            isNew
                              ? 'text-[#F59E0B]'
                              : isPreparing
                                ? 'text-sky-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {isNew
                            ? 'NEW ORDER'
                            : isPreparing
                              ? 'PREPARING'
                              : 'READY AT PASS'}
                        </p>
                        <p className="mt-0.5 font-mono-num text-xs text-neutral-300 whitespace-nowrap">
                          {elapsed}
                          {order.status !== 'READY' && (
                            <span
                              className={
                                eta.isOverdue ? ' text-red-400' : ' text-neutral-400'
                              }
                            >
                              {' '}
                              / ETA {eta.label}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Ticket Line Items */}
                    <div className="divide-y divide-[#27313D]/70 px-4 py-2">
                      {order.items.map((item) => (
                        <div key={item.id} className="py-2.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-white">
                              <span className="mr-2 font-mono-num text-base font-bold text-[#F59E0B]">
                                {item.quantity}×
                              </span>
                              {item.menuItemName}
                            </p>
                            <span className="font-mono-num text-[11px] text-neutral-400">
                              {item.prepTimeMinutes}m
                            </span>
                          </div>
                          {item.specialInstructions && (
                            <p className="mt-1 pl-7 text-xs font-medium text-amber-300">
                              Note: {item.specialInstructions}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Ticket Action Footer */}
                  <div className="border-t border-[#27313D] p-3.5">
                    {isNew && (
                      <button
                        type="button"
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({
                            orderId: order.id,
                            status: 'PREPARING',
                          })
                        }
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#D95D24] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#bf4e1c] disabled:opacity-60"
                      >
                        <Flame className="h-4 w-4" />
                        Start Preparing
                      </button>
                    )}

                    {isPreparing && (
                      <button
                        type="button"
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({
                            orderId: order.id,
                            status: 'READY',
                          })
                        }
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
                      >
                        <Check className="h-4 w-4" />
                        Mark Ready for Pickup
                      </button>
                    )}

                    {order.status === 'READY' && (
                      <p className="py-2 text-center text-xs font-medium text-emerald-400">
                        Notified Waiter / Runner for delivery
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
