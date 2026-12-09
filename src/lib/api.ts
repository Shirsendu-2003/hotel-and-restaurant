import { useAppStore } from '../store/useAppStore';
import type {
  AdminAnalyticsDTO,
  AlertStatus,
  AlertType,
  DietaryType,
  GuestSessionStateDTO,
  MenuCategoryDTO,
  MenuItemDTO,
  OrderDTO,
  PaymentDTO,
  PaymentMode,
  ServiceAlertDTO,
  StaffRole,
  StaffUserDTO,
  TableRoomDTO,
  TableRoomStatus,
  TableRoomType,
} from '../types/pos';

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  explicitToken?: string
): Promise<T> {
  const token = explicitToken ?? useAppStore.getState().staffToken;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (payload as { error?: string }).error || `Request failed (${res.status})`
    );
  }
  return payload as T;
}

export const api = {
  // Public Guest QR endpoints
  getDirectory: () => apiFetch<{ locations: TableRoomDTO[] }>('/api/public/qr/directory'),
  getMenu: () =>
    apiFetch<{ categories: MenuCategoryDTO[]; items: MenuItemDTO[] }>(
      '/api/public/qr/menu'
    ),
  initGuestSession: (body: {
    code: string;
    token: string;
    existingSessionToken?: string;
  }) =>
    apiFetch<GuestSessionStateDTO>('/api/public/qr/session/init', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getGuestSession: (sessionToken: string) =>
    apiFetch<GuestSessionStateDTO>(
      `/api/public/qr/session/${encodeURIComponent(sessionToken)}`
    ),
  placeGuestOrder: (
    sessionToken: string,
    items: Array<{ menuItemId: number; quantity: number; specialInstructions?: string }>
  ) =>
    apiFetch<OrderDTO>(
      `/api/public/qr/session/${encodeURIComponent(sessionToken)}/orders`,
      {
        method: 'POST',
        body: JSON.stringify({ items }),
      }
    ),
  sendServiceAlert: (
    sessionToken: string,
    alertType: AlertType,
    message?: string
  ) =>
    apiFetch<ServiceAlertDTO>(
      `/api/public/qr/session/${encodeURIComponent(sessionToken)}/alerts`,
      {
        method: 'POST',
        body: JSON.stringify({ alertType, message }),
      }
    ),
  submitGuestPayment: (
    sessionToken: string,
    paymentMode: PaymentMode,
    channelDetail?: string
  ) =>
    apiFetch<PaymentDTO>(
      `/api/public/qr/session/${encodeURIComponent(sessionToken)}/payments`,
      {
        method: 'POST',
        body: JSON.stringify({ paymentMode, channelDetail }),
      }
    ),

  // Staff Auth endpoints
  getAuthStatus: () =>
    apiFetch<{
      needsInitialSetup: boolean;
      seededAccounts: Array<{ name: string; email: string; role: StaffRole }>;
    }>('/api/auth/status'),
  setupStaffPasscode: (body: { passcode: string; email: string }) =>
    apiFetch<{ token: string; user: StaffUserDTO }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  loginStaff: (body: { email: string; password: string }) =>
    apiFetch<{ token: string; user: StaffUserDTO }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  loginWithFirebaseToken: (firebaseIdToken: string) =>
    apiFetch<{ token: string; user: StaffUserDTO }>(
      '/api/auth/firebase',
      { method: 'POST' },
      firebaseIdToken
    ),

  // Kitchen Display System (KDS)
  getKitchenOrders: () => apiFetch<{ orders: OrderDTO[] }>('/api/kitchen/orders'),
  updateKitchenOrderStatus: (
    orderId: number,
    status: 'PREPARING' | 'READY' | 'CANCELLED'
  ) =>
    apiFetch<OrderDTO>(`/api/kitchen/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Waiter Portal
  getWaiterFeed: () =>
    apiFetch<{
      readyOrders: OrderDTO[];
      preparingOrders: OrderDTO[];
      alerts: ServiceAlertDTO[];
      pendingPayments: PaymentDTO[];
    }>('/api/waiter/feed'),
  deliverOrder: (orderId: number) =>
    apiFetch<OrderDTO>(`/api/waiter/orders/${orderId}/deliver`, {
      method: 'PATCH',
    }),
  updateAlert: (alertId: number, status: AlertStatus) =>
    apiFetch<ServiceAlertDTO>(`/api/waiter/alerts/${alertId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  waiterConfirmPayment: (paymentId: number) =>
    apiFetch<PaymentDTO>(`/api/waiter/payments/${paymentId}/confirm`, {
      method: 'POST',
    }),

  // Cashier Portal
  getCashierBilling: () =>
    apiFetch<{
      payments: PaymentDTO[];
      openSessions: Array<{
        sessionId: number;
        tableRoomCode: string;
        tableRoomLabel: string;
        tableRoomType: TableRoomType;
        status: TableRoomStatus;
        orderCount: number;
        totalAmount: number;
      }>;
    }>('/api/cashier/billing'),
  cashierConfirmPayment: (paymentId: number) =>
    apiFetch<PaymentDTO>(`/api/cashier/payments/${paymentId}/confirm`, {
      method: 'POST',
    }),
  cashierSettleSession: (
    sessionId: number,
    paymentMode: 'OFFLINE_CASH' | 'OFFLINE_CARD' | 'ROOM_CHARGE'
  ) =>
    apiFetch<PaymentDTO>(`/api/cashier/sessions/${sessionId}/settle`, {
      method: 'POST',
      body: JSON.stringify({ paymentMode }),
    }),

  // Admin Portal
  getAdminOverview: () =>
    apiFetch<{
      analytics: AdminAnalyticsDTO;
      locations: TableRoomDTO[];
      staff: StaffUserDTO[];
      categories: MenuCategoryDTO[];
      menuItems: MenuItemDTO[];
    }>('/api/admin/overview'),
  createLocation: (body: {
    code: string;
    type: TableRoomType;
    label: string;
    capacity: number;
  }) =>
    apiFetch<TableRoomDTO>('/api/admin/locations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  saveMenuItem: (body: {
    id?: number;
    categoryId: number;
    name: string;
    description: string;
    price: number;
    prepTimeMinutes: number;
    dietaryType: DietaryType;
    isAvailable: boolean;
    imageUrl?: string | null;
    isFeatured?: boolean;
  }) =>
    apiFetch<MenuItemDTO>(
      body.id ? `/api/admin/menu-items/${body.id}` : '/api/admin/menu-items',
      {
        method: body.id ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      }
    ),
  toggleMenuItemStock: (id: number, isAvailable: boolean) =>
    apiFetch<MenuItemDTO>(`/api/admin/menu-items/${id}/availability`, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable }),
    }),
  createStaff: (body: {
    name: string;
    email: string;
    password: string;
    role: StaffRole;
  }) =>
    apiFetch<StaffUserDTO>('/api/admin/staff', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  toggleStaffActive: (id: number, isActive: boolean) =>
    apiFetch<StaffUserDTO>(`/api/admin/staff/${id}/active`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
};
