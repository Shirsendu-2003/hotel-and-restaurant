import type {
  DietaryType,
  KitchenBatchCount,
  OrderDTO,
  OrderStatus,
  PaymentMode,
  TableRoomType,
} from '../types/pos';

export interface CartCalculationItem {
  unitPrice: number;
  quantity: number;
  prepTimeMinutes?: number;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateOrderTotals(
  items: CartCalculationItem[],
  taxRatePercent = 5
): { subtotal: number; taxAmount: number; totalAmount: number } {
  const subtotal = roundCurrency(
    items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  );
  const taxAmount = roundCurrency((subtotal * taxRatePercent) / 100);
  const totalAmount = roundCurrency(subtotal + taxAmount);
  return { subtotal, taxAmount, totalAmount };
}

export function calculateEstimatedReadyAt(
  items: Array<{ prepTimeMinutes: number; quantity: number }>,
  nowMs = Date.now()
): string {
  if (items.length === 0) {
    return new Date(nowMs + 10 * 60 * 1000).toISOString();
  }
  const maxPrep = Math.max(...items.map((item) => Math.max(4, item.prepTimeMinutes)));
  const totalCount = items.reduce((acc, item) => acc + item.quantity, 0);
  const batchOverheadMinutes = Math.floor(Math.max(0, totalCount - 2) / 3) * 2;
  const totalMinutes = maxPrep + batchOverheadMinutes;
  return new Date(nowMs + totalMinutes * 60 * 1000).toISOString();
}

export function aggregateKitchenBatchCounts(orders: OrderDTO[]): KitchenBatchCount[] {
  const map = new Map<number, KitchenBatchCount>();

  for (const order of orders) {
    if (order.status !== 'PLACED' && order.status !== 'PREPARING') {
      continue;
    }
    for (const item of order.items) {
      const existing = map.get(item.menuItemId);
      if (existing) {
        existing.totalQuantity += item.quantity;
      } else {
        map.set(item.menuItemId, {
          menuItemId: item.menuItemId,
          name: item.menuItemName,
          totalQuantity: item.quantity,
          prepTimeMinutes: item.prepTimeMinutes,
          dietaryType: item.dietaryType as DietaryType,
        });
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.totalQuantity - a.totalQuantity || a.name.localeCompare(b.name)
  );
}

function formatCompactDuration(absSeconds: number): string {
  const totalMins = Math.floor(absSeconds / 60);
  if (totalMins >= 60) {
    const hrs = Math.floor(totalMins / 60);
    const remMins = totalMins % 60;
    return `${hrs}h ${String(remMins).padStart(2, '0')}m`;
  }
  const secs = absSeconds % 60;
  return `${String(totalMins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatCountdown(
  targetIso: string,
  nowMs = Date.now()
): { remainingSeconds: number; label: string; isOverdue: boolean } {
  const diffMs = new Date(targetIso).getTime() - nowMs;
  const isOverdue = diffMs <= 0;
  const absSeconds = Math.floor(Math.abs(diffMs) / 1000);
  const formatted = formatCompactDuration(absSeconds);

  return {
    remainingSeconds: Math.floor(diffMs / 1000),
    label: isOverdue ? `+${formatted}` : formatted,
    isOverdue,
  };
}

export function formatElapsedMinutes(createdIso: string, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(createdIso).getTime()) / 1000));
  return formatCompactDuration(diffSec);
}

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export function isValidOrderTransition(
  currentStatus: OrderStatus,
  nextStatus: OrderStatus
): boolean {
  return VALID_TRANSITIONS[currentStatus]?.includes(nextStatus) ?? false;
}

export function getAllowedPaymentModes(locationType: TableRoomType): PaymentMode[] {
  if (locationType === 'ROOM') {
    return ['ONLINE', 'OFFLINE_CASH', 'OFFLINE_CARD', 'ROOM_CHARGE'];
  }
  return ['ONLINE', 'OFFLINE_CASH', 'OFFLINE_CARD'];
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(amount);
}
