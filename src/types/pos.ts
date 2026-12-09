export type StaffRole = 'ADMIN' | 'KITCHEN' | 'WAITER' | 'CASHIER';
export type TableRoomType = 'TABLE' | 'ROOM';
export type TableRoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'BILL_REQUESTED';
export type DietaryType = 'VEG' | 'NON_VEG' | 'VEGAN';
export type OrderStatus = 'PLACED' | 'PREPARING' | 'READY' | 'DELIVERED' | 'CANCELLED';
export type PaymentMode = 'ONLINE' | 'OFFLINE_CASH' | 'OFFLINE_CARD' | 'ROOM_CHARGE';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED';
export type AlertType = 'CALL_WAITER' | 'REQUEST_BILL';
export type AlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface StaffUserDTO {
  id: number;
  name: string;
  email: string;
  role: StaffRole;
  isActive: boolean;
  createdAt?: string;
}

export interface TableRoomDTO {
  id: number;
  code: string;
  type: TableRoomType;
  label: string;
  capacity: number;
  qrToken: string;
  status: TableRoomStatus;
  activeSessionToken?: string | null;
  activeOrderCount?: number;
  activeTotalAmount?: number;
}

export interface MenuCategoryDTO {
  id: number;
  name: string;
  displayOrder: number;
}

export interface MenuItemDTO {
  id: number;
  categoryId: number;
  categoryName?: string;
  name: string;
  description: string;
  price: number;
  prepTimeMinutes: number;
  dietaryType: DietaryType;
  isAvailable: boolean;
  imageUrl: string | null;
  isFeatured: boolean;
}

export interface OrderItemDTO {
  id: number;
  orderId: number;
  menuItemId: number;
  menuItemName: string;
  dietaryType: DietaryType;
  prepTimeMinutes: number;
  quantity: number;
  unitPrice: number;
  specialInstructions: string | null;
}

export interface OrderDTO {
  id: number;
  guestSessionId: number;
  sessionToken?: string;
  tableRoomCode: string;
  tableRoomLabel: string;
  tableRoomType: TableRoomType;
  status: OrderStatus;
  subtotalAmount: number;
  taxAmount: number;
  totalAmount: number;
  estimatedReadyAt: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItemDTO[];
}

export interface PaymentDTO {
  id: number;
  orderId: number | null;
  guestSessionId: number;
  tableRoomCode: string;
  tableRoomLabel: string;
  tableRoomType: TableRoomType;
  paymentMode: PaymentMode;
  paymentStatus: PaymentStatus;
  amount: number;
  taxAmount: number;
  transactionRef: string;
  receiptNumber: string;
  paidAt: string | null;
  createdAt: string;
  items?: OrderItemDTO[];
}

export interface ServiceAlertDTO {
  id: number;
  guestSessionId: number;
  tableRoomId: number;
  tableRoomCode: string;
  tableRoomLabel: string;
  tableRoomType: TableRoomType;
  alertType: AlertType;
  message: string;
  status: AlertStatus;
  createdAt: string;
  resolvedAt: string | null;
}

export interface GuestSessionStateDTO {
  sessionId: number;
  sessionToken: string;
  status: 'ACTIVE' | 'CLOSED';
  startedAt: string;
  tableRoom: TableRoomDTO;
  orders: OrderDTO[];
  payments: PaymentDTO[];
  openAlerts: ServiceAlertDTO[];
  summary: {
    subtotal: number;
    taxAmount: number;
    totalDue: number;
    totalPaid: number;
    outstandingBalance: number;
  };
}

export interface KitchenBatchCount {
  menuItemId: number;
  name: string;
  totalQuantity: number;
  prepTimeMinutes: number;
  dietaryType: DietaryType;
}

export interface AdminAnalyticsDTO {
  totalRevenue: number;
  onlineRevenue: number;
  offlineRevenue: number;
  roomChargeRevenue: number;
  totalOrders: number;
  activeOrders: number;
  avgPrepTimeMinutes: number;
  occupiedCount: number;
  totalLocations: number;
  topSellingItems: Array<{
    menuItemId: number;
    name: string;
    quantitySold: number;
    revenue: number;
  }>;
}
