import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useRealtime } from '../lib/useRealtime';
import { useAppStore } from '../store/useAppStore';
import type {
  DietaryType,
  GuestSessionStateDTO,
  MenuItemDTO,
  OrderDTO,
  PaymentDTO,
  PaymentMode,
} from '../types/pos';
import {
  calculateOrderTotals,
  formatCountdown,
  formatCurrency,
} from '../utils/posLogic';
import { GuestPaymentModal } from './GuestPaymentModal';
import { TaxReceiptModal } from './TaxReceiptModal';

interface GuestMenuViewProps {
  code: string;
  qrToken: string;
  onExitToHub: () => void;
}

const ORDER_STEPS = [
  { key: 'PLACED', label: 'Order Placed' },
  { key: 'PREPARING', label: 'Preparing in Kitchen' },
  { key: 'READY', label: 'Ready to Serve' },
  { key: 'DELIVERED', label: 'Delivered' },
] as const;

const DIETARY_META: Record<DietaryType, { label: string; color: string }> = {
  VEG: { label: 'Vegetarian', color: 'text-emerald-700' },
  VEGAN: { label: 'Vegan', color: 'text-emerald-700' },
  NON_VEG: { label: 'Non-Veg', color: 'text-red-700' },
};

function OrderCountdownCard({ order, nowMs }: { order: OrderDTO; nowMs: number }) {
  const stepIndex = ORDER_STEPS.findIndex((s) => s.key === order.status);
  const isFinished = order.status === 'DELIVERED' || order.status === 'READY';
  const countdown = formatCountdown(order.estimatedReadyAt, nowMs);

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono-num text-xs font-semibold text-neutral-500">
            Order #{order.id} ·{' '}
            {new Date(order.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
          <p className="mt-0.5 text-sm font-semibold text-neutral-950">
            {ORDER_STEPS[Math.max(0, stepIndex)]?.label || order.status}
          </p>
        </div>
        <div className="text-right">
          {isFinished ? (
            <span className="text-xs font-semibold text-emerald-700">
              {order.status === 'DELIVERED' ? 'Served' : 'Ready at Pass'}
            </span>
          ) : (
            <div>
              <p className="text-[11px] text-neutral-500">
                {countdown.isOverdue ? 'Overdue' : 'Est. Ready'}
              </p>
              <p
                className={`font-mono-num text-base font-bold ${
                  countdown.isOverdue ? 'text-amber-700' : 'text-[#D95D24]'
                }`}
              >
                {countdown.label}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 4-Step Progress Track */}
      <div className="mt-3 grid grid-cols-4 gap-1.5" aria-label={`Order #${order.id} progress`}>
        {ORDER_STEPS.map((step, idx) => {
          const active = idx <= stepIndex;
          return (
            <div key={step.key} className="space-y-1">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  active ? 'bg-[#D95D24]' : 'bg-neutral-200'
                }`}
              />
              <p
                className={`truncate text-[10px] font-medium ${
                  active ? 'text-neutral-900' : 'text-neutral-400'
                }`}
              >
                {step.key === 'PLACED'
                  ? 'Placed'
                  : step.key === 'PREPARING'
                    ? 'Cooking'
                    : step.key === 'READY'
                      ? 'Ready'
                      : 'Served'}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-3 space-y-1 border-t border-neutral-100 pt-2.5 text-xs text-neutral-700">
        {order.items.map((line) => (
          <div key={line.id} className="flex items-baseline justify-between gap-2">
            <span>
              <span className="font-mono-num font-semibold text-neutral-900">
                {line.quantity}×
              </span>{' '}
              {line.menuItemName}
              {line.specialInstructions && (
                <span className="text-neutral-500"> — {line.specialInstructions}</span>
              )}
            </span>
            <span className="font-mono-num text-neutral-600">
              {formatCurrency(line.unitPrice * line.quantity)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function GuestMenuView({
  code,
  qrToken,
  onExitToHub,
}: GuestMenuViewProps) {
  const queryClient = useQueryClient();
  const {
    cart,
    addToCart,
    updateCartQty,
    updateCartNote,
    clearCart,
  } = useAppStore();

  const storageKey = `aurelia_qr_session_${code}`;
  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });

  const [sessionError, setSessionError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'ALL'>('ALL');
  const [dietaryFilter, setDietaryFilter] = useState<'ALL' | 'VEG' | 'NON_VEG' | 'VEGAN'>('ALL');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [activeSideTab, setActiveSideTab] = useState<'cart' | 'orders'>('cart');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentDTO | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  // 1-second live countdown ticker
  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Initialize / validate QR session automatically (Zero Login)
  useEffect(() => {
    let active = true;
    setSessionError(null);
    const saved = (() => {
      try {
        return window.sessionStorage.getItem(storageKey) || undefined;
      } catch {
        return undefined;
      }
    })();

    api
      .initGuestSession({ code, token: qrToken, existingSessionToken: saved })
      .then((state) => {
        if (!active) return;
        setSessionToken(state.sessionToken);
        try {
          window.sessionStorage.setItem(storageKey, state.sessionToken);
        } catch {
          // Ignore storage quota errors
        }
        queryClient.setQueryData(['guest-session', state.sessionToken], state);
      })
      .catch((err) => {
        if (!active) return;
        setSessionError(
          err instanceof Error ? err.message : 'Unable to validate QR code.'
        );
      });

    return () => {
      active = false;
    };
  }, [code, qrToken, storageKey, queryClient]);

  const menuQuery = useQuery({
    queryKey: ['public-menu'],
    queryFn: api.getMenu,
  });

  const sessionQuery = useQuery<GuestSessionStateDTO>({
    queryKey: ['guest-session', sessionToken],
    queryFn: () => api.getGuestSession(sessionToken!),
    enabled: Boolean(sessionToken),
  });

  // Live WebSocket updates for this exact guest session + menu stock toggles
  const wsTopics = useMemo(
    () =>
      sessionToken
        ? ['/topic/public', `/topic/session/${sessionToken}`]
        : ['/topic/public'],
    [sessionToken]
  );

  useRealtime(wsTopics, (msg) => {
    if (msg.event === 'MENU_UPDATED') {
      queryClient.invalidateQueries({ queryKey: ['public-menu'] });
    } else if (sessionToken) {
      queryClient.invalidateQueries({ queryKey: ['guest-session', sessionToken] });
    }
  });

  const session = sessionQuery.data;
  const categories = menuQuery.data?.categories || [];
  const allItems = menuQuery.data?.items || [];

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((item) => {
      if (selectedCategoryId !== 'ALL' && item.categoryId !== selectedCategoryId) {
        return false;
      }
      if (dietaryFilter !== 'ALL') {
        if (dietaryFilter === 'VEG' && item.dietaryType !== 'VEG' && item.dietaryType !== 'VEGAN') {
          return false;
        }
        if (dietaryFilter === 'NON_VEG' && item.dietaryType !== 'NON_VEG') {
          return false;
        }
        if (dietaryFilter === 'VEGAN' && item.dietaryType !== 'VEGAN') {
          return false;
        }
      }
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allItems, selectedCategoryId, dietaryFilter, searchQuery]);

  const cartTotals = useMemo(
    () =>
      calculateOrderTotals(
        cart.map((c) => ({ unitPrice: c.menuItem.price, quantity: c.quantity })),
        5
      ),
    [cart]
  );

  const totalCartItems = cart.reduce((acc, c) => acc + c.quantity, 0);

  const handlePlaceOrder = async () => {
    if (!sessionToken || cart.length === 0) return;
    setPlacingOrder(true);
    setFeedbackBanner(null);
    try {
      await api.placeGuestOrder(
        sessionToken,
        cart.map((c) => ({
          menuItemId: c.menuItem.id,
          quantity: c.quantity,
          specialInstructions: c.specialInstructions || undefined,
        }))
      );
      clearCart();
      setActiveSideTab('orders');
      setFeedbackBanner('Order sent directly to the kitchen. Live timer is now active.');
      await queryClient.invalidateQueries({
        queryKey: ['guest-session', sessionToken],
      });
    } catch (err) {
      setFeedbackBanner(
        err instanceof Error ? err.message : 'Unable to place order.'
      );
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleServiceAlert = async (alertType: 'CALL_WAITER' | 'REQUEST_BILL') => {
    if (!sessionToken) return;
    try {
      await api.sendServiceAlert(sessionToken, alertType);
      setFeedbackBanner(
        alertType === 'CALL_WAITER'
          ? 'Your steward has been notified and is on the way.'
          : 'Bill request sent to your steward and cashier counter.'
      );
      await queryClient.invalidateQueries({
        queryKey: ['guest-session', sessionToken],
      });
    } catch (err) {
      setFeedbackBanner(
        err instanceof Error ? err.message : 'Could not send request.'
      );
    }
  };

  const handlePaymentSubmit = async (
    mode: PaymentMode,
    channelDetail?: string
  ): Promise<PaymentDTO> => {
    if (!sessionToken) {
      throw new Error('Active session required.');
    }
    const payment = await api.submitGuestPayment(sessionToken, mode, channelDetail);
    setPaymentModalOpen(false);
    await queryClient.invalidateQueries({
      queryKey: ['guest-session', sessionToken],
    });
    if (payment.paymentStatus === 'PAID') {
      setReceiptPayment(payment);
      setFeedbackBanner(`Payment confirmed · Receipt ${payment.receiptNumber} issued.`);
    } else {
      setFeedbackBanner(
        `Settlement request (${payment.receiptNumber}) sent to staff. Awaiting confirmation.`
      );
    }
    return payment;
  };

  const allSessionItems = useMemo(
    () => (session?.orders || []).flatMap((o) => o.items),
    [session]
  );

  if (sessionError) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-neutral-200 bg-white p-8">
          <h1 className="font-display text-xl font-bold text-neutral-950">
            QR Code Could Not Be Verified
          </h1>
          <p className="mt-2 text-sm text-neutral-600">{sessionError}</p>
          <button
            type="button"
            onClick={onExitToHub}
            className="mt-6 rounded-lg bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800"
          >
            Return to Table &amp; Room Directory
          </button>
        </div>
      </main>
    );
  }

  const locationTitle = session
    ? session.tableRoom.type === 'ROOM'
      ? `Room ${session.tableRoom.code} Service`
      : `Ordering for Table ${session.tableRoom.code}`
    : `Connecting ${code}...`;

  const renderCartAndTrackerPanel = () => (
    <div className="flex h-full flex-col">
      {/* Segmented Switcher: Order Bag vs Live Tracker */}
      <div className="flex gap-1 rounded-lg bg-neutral-100 p-1">
        <button
          type="button"
          onClick={() => setActiveSideTab('cart')}
          className={`min-h-[38px] flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            activeSideTab === 'cart'
              ? 'bg-white text-neutral-950 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          Current Round ({totalCartItems})
        </button>
        <button
          type="button"
          onClick={() => setActiveSideTab('orders')}
          className={`min-h-[38px] flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            activeSideTab === 'orders'
              ? 'bg-white text-neutral-950 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          Live Orders ({session?.orders.length || 0})
        </button>
      </div>

      {activeSideTab === 'cart' ? (
        <div className="mt-4 flex flex-1 flex-col">
          {cart.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-neutral-200 px-4 py-10 text-center">
              <ShoppingBag className="h-6 w-6 text-neutral-400" />
              <p className="mt-2 text-sm font-medium text-neutral-800">
                Your order tray is empty
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Tap any dish to add items. You can place multiple rounds under this
                session.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.map((line) => (
                <div
                  key={line.menuItem.id}
                  className="rounded-xl border border-neutral-200 bg-white p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-neutral-950">
                        {line.menuItem.name}
                      </p>
                      <p className="font-mono-num text-xs text-neutral-500">
                        {formatCurrency(line.menuItem.price)} each ·{' '}
                        {line.menuItem.prepTimeMinutes}m prep
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${line.menuItem.name}`}
                        onClick={() => updateCartQty(line.menuItem.id, -1)}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-neutral-300 text-neutral-700 hover:bg-neutral-100"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono-num text-xs font-semibold">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${line.menuItem.name}`}
                        onClick={() => updateCartQty(line.menuItem.id, 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-neutral-300 text-neutral-700 hover:bg-neutral-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    aria-label={`Spice or kitchen note for ${line.menuItem.name}`}
                    value={line.specialInstructions}
                    onChange={(e) =>
                      updateCartNote(line.menuItem.id, e.target.value)
                    }
                    placeholder="Add spice level, allergies, or plating note..."
                    className="mt-2.5 w-full rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-800 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none"
                  />
                </div>
              ))}

              <div className="space-y-1.5 border-t border-neutral-200 pt-3 text-xs text-neutral-600">
                <div className="flex justify-between">
                  <span>Round Subtotal</span>
                  <span className="font-mono-num">
                    {formatCurrency(cartTotals.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>GST (5%)</span>
                  <span className="font-mono-num">
                    {formatCurrency(cartTotals.taxAmount)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 text-sm font-bold text-neutral-950">
                  <span>Round Total</span>
                  <span className="font-mono-num">
                    {formatCurrency(cartTotals.totalAmount)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={placingOrder || !sessionToken || session?.status === 'CLOSED'}
                onClick={handlePlaceOrder}
                className="min-h-[46px] w-full rounded-lg bg-[#D95D24] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#bf4e1c] disabled:opacity-60"
              >
                {placingOrder
                  ? 'Sending to Kitchen...'
                  : `Send Order to Kitchen · ${formatCurrency(cartTotals.totalAmount)}`}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {!session || session.orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-200 px-4 py-10 text-center">
              <Clock className="mx-auto h-6 w-6 text-neutral-400" />
              <p className="mt-2 text-sm font-medium text-neutral-800">
                No orders placed yet
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Once you send a round, live kitchen progress and timers appear here.
              </p>
            </div>
          ) : (
            session.orders.map((order) => (
              <OrderCountdownCard key={order.id} order={order} nowMs={nowMs} />
            ))
          )}
        </div>
      )}

      {/* Session Running Bill Summary + Pay CTA */}
      {session && session.summary.totalDue > 0 && (
        <div className="mt-5 border-t border-neutral-200 pt-4">
          <div className="flex items-center justify-between text-xs text-neutral-600">
            <span>Session Running Total</span>
            <span className="font-mono-num font-semibold text-neutral-950">
              {formatCurrency(session.summary.totalDue)}
            </span>
          </div>
          {session.summary.totalPaid > 0 && (
            <div className="mt-1 flex items-center justify-between text-xs text-emerald-700">
              <span>Paid</span>
              <span className="font-mono-num font-semibold">
                -{formatCurrency(session.summary.totalPaid)}
              </span>
            </div>
          )}

          {session.summary.outstandingBalance > 0 ? (
            <button
              type="button"
              onClick={() => setPaymentModalOpen(true)}
              className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-neutral-800"
            >
              <Receipt className="h-4 w-4" />
              Pay or Settle Bill · {formatCurrency(session.summary.outstandingBalance)}
            </button>
          ) : (
            session.payments[0] && (
              <button
                type="button"
                onClick={() => setReceiptPayment(session.payments[0])}
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <CheckCircle2 className="h-4 w-4" />
                View Paid GST Receipt ({session.payments[0].receiptNumber})
              </button>
            )
          )}
        </div>
      )}
    </div>
  );

  return (
    <main className="mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-12">
      {/* Auto-Locked Table / Room Banner */}
      <section className="rounded-xl border border-neutral-200 bg-white px-5 py-4">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-medium text-[#D95D24]">
              Instant QR Guest Session · Zero Login Required
            </p>
            <h1 className="mt-0.5 font-display text-xl font-bold text-neutral-950 sm:text-2xl">
              {locationTitle}
            </h1>
            {session && (
              <p className="mt-0.5 text-xs text-neutral-500">
                {session.tableRoom.label} · Session active ·{' '}
                {session.tableRoom.type === 'ROOM'
                  ? 'Room Charge, Online & Offline Billing Enabled'
                  : 'Dine-In Table Service · Multi-Round Ordering'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleServiceAlert('CALL_WAITER')}
              disabled={!sessionToken}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 whitespace-nowrap"
            >
              <Bell className="h-4 w-4 text-[#D95D24]" />
              Call Waiter
            </button>
            <button
              type="button"
              onClick={() => handleServiceAlert('REQUEST_BILL')}
              disabled={!sessionToken}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 whitespace-nowrap"
            >
              <Receipt className="h-4 w-4 text-neutral-700" />
              Request Bill
            </button>
          </div>
        </div>

        {feedbackBanner && (
          <div
            role="status"
            className="mt-3 flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs font-medium text-neutral-800"
          >
            <span>{feedbackBanner}</span>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              aria-label="Dismiss notification"
              className="ml-3 text-neutral-400 hover:text-neutral-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>

      {/* Main 2-Column Workspace: Menu Catalog + Sticky Cart / Live Tracker */}
      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="lg:col-span-8">
          {/* Search & Dietary Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <label htmlFor="guest-menu-search" className="sr-only">
                Search menu dishes
              </label>
              <input
                id="guest-menu-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search biryani, risotto, naan, drinks..."
                className="min-h-[44px] w-full rounded-lg border border-neutral-200 bg-white pl-10 pr-4 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div
              className="inline-flex items-center gap-1 rounded-lg bg-neutral-200/70 p-1"
              role="group"
              aria-label="Dietary filter"
            >
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'VEG', label: 'Veg' },
                  { id: 'NON_VEG', label: 'Non-Veg' },
                  { id: 'VEGAN', label: 'Vegan' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDietaryFilter(opt.id)}
                  className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    dietaryFilter === opt.id
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category Tabs */}
          <div
            className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible"
            role="tablist"
            aria-label="Menu categories"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategoryId === 'ALL'}
              onClick={() => setSelectedCategoryId('ALL')}
              className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedCategoryId === 'ALL'
                  ? 'border-neutral-950 bg-neutral-950 text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
              }`}
            >
              Full Menu
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={selectedCategoryId === cat.id}
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategoryId === cat.id
                    ? 'border-neutral-950 bg-neutral-950 text-white'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Dish Grid */}
          {menuQuery.isLoading ? (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-44 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="mt-6 rounded-xl border border-neutral-200 bg-white p-10 text-center">
              <UtensilsCrossed className="mx-auto h-6 w-6 text-neutral-400" />
              <p className="mt-2 text-sm font-semibold text-neutral-900">
                No dishes match your filter
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategoryId('ALL');
                  setDietaryFilter('ALL');
                }}
                className="mt-3 text-xs font-semibold text-[#D95D24] hover:underline"
              >
                Clear menu filters
              </button>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {filteredItems.map((item: MenuItemDTO) => {
                const inCart = cart.find((c) => c.menuItem.id === item.id);
                const dietary = DIETARY_META[item.dietaryType];
                const hasImage = Boolean(item.imageUrl) && !failedImages[item.id];

                return (
                  <article
                    key={item.id}
                    className={`flex flex-col justify-between overflow-hidden rounded-xl border bg-white transition-colors ${
                      item.isAvailable
                        ? 'border-neutral-200 hover:border-neutral-300'
                        : 'border-neutral-200 bg-neutral-50/80 opacity-75'
                    }`}
                  >
                    <div>
                      {hasImage && (
                        <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                          <img
                            src={item.imageUrl!}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [item.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}

                      <div className="p-4">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 text-neutral-500">
                            <span className={`font-semibold ${dietary.color}`}>
                              {dietary.label}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.prepTimeMinutes} min</span>
                            {!item.isAvailable && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-red-700">
                                  Sold Out
                                </span>
                              </>
                            )}
                          </div>
                          <span className="font-mono-num text-sm font-bold text-neutral-950">
                            {formatCurrency(item.price)}
                          </span>
                        </div>

                        <h3 className="mt-1.5 font-display text-base font-semibold text-neutral-950">
                          {item.name}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-neutral-600">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-neutral-100 px-4 py-3">
                      {!item.isAvailable ? (
                        <p className="py-1.5 text-center text-xs font-semibold text-red-700">
                          Temporarily Sold Out
                        </p>
                      ) : inCart ? (
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-neutral-600">
                            In tray
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`Remove one ${item.name}`}
                              onClick={() => updateCartQty(item.id, -1)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="w-6 text-center font-mono-num text-sm font-bold">
                              {inCart.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Add one more ${item.name}`}
                              onClick={() => updateCartQty(item.id, 1)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-950 text-white hover:bg-neutral-800"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            aria-label={`Special note for ${item.name}`}
                            value={noteDrafts[item.id] || ''}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            placeholder="Spice / note (optional)"
                            className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-2 text-xs text-neutral-800 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              addToCart(item, noteDrafts[item.id] || '');
                              setNoteDrafts((prev) => ({ ...prev, [item.id]: '' }));
                            }}
                            className="min-h-[40px] rounded-lg bg-neutral-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 whitespace-nowrap shrink-0"
                          >
                            Add · {formatCurrency(item.price)}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Desktop Sticky Order Tray & Live Countdown Tracker */}
        <aside className="hidden lg:col-span-4 lg:block">
          <div className="sticky top-20 rounded-xl border border-neutral-200 bg-white p-5">
            {renderCartAndTrackerPanel()}
          </div>
        </aside>
      </div>

      {/* Compact Mobile Bottom Action Bar (<= 15% viewport height) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-neutral-200 bg-white/95 px-4 py-2.5 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveSideTab(totalCartItems > 0 ? 'cart' : 'orders');
              setMobileDrawerOpen(true);
            }}
            className="flex min-h-[44px] flex-1 items-center justify-between rounded-lg bg-[#D95D24] px-4 py-2 text-sm font-semibold text-white"
          >
            <span>
              {totalCartItems > 0
                ? `View Tray (${totalCartItems})`
                : `Live Orders (${session?.orders.length || 0})`}
            </span>
            <span className="font-mono-num">
              {totalCartItems > 0
                ? formatCurrency(cartTotals.totalAmount)
                : formatCurrency(session?.summary.outstandingBalance || 0)}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Bottom Sheet Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-xs lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Order tray and live status"
        >
          <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <p className="font-display text-base font-bold text-neutral-950">
                {locationTitle}
              </p>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close order tray"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderCartAndTrackerPanel()}
          </div>
        </div>
      )}

      {/* Dual Payment Modal */}
      {paymentModalOpen && session && (
        <GuestPaymentModal
          session={session}
          onSubmitPayment={handlePaymentSubmit}
          onClose={() => setPaymentModalOpen(false)}
        />
      )}

      {/* Digital GST Tax Receipt */}
      {receiptPayment && (
        <TaxReceiptModal
          payment={receiptPayment}
          items={allSessionItems}
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </main>
  );
}
