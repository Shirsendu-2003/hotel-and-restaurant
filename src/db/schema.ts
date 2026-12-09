import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const staffUsers = pgTable(
  'staff_users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    role: text('role').notNull(), // ADMIN | KITCHEN | WAITER | CASHIER
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('idx_staff_users_role').on(table.role)]
);

export const tablesRooms = pgTable(
  'tables_rooms',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(), // e.g., T-01, R-101
    type: text('type').notNull(), // TABLE | ROOM
    label: text('label').notNull(), // e.g., Window Booth 01, Deluxe Suite 101
    capacity: integer('capacity').notNull().default(4),
    qrToken: text('qr_token').notNull().unique(),
    status: text('status').notNull().default('AVAILABLE'), // AVAILABLE | OCCUPIED | BILL_REQUESTED
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_tables_rooms_type').on(table.type),
    index('idx_tables_rooms_status').on(table.status),
  ]
);

export const guestSessions = pgTable(
  'guest_sessions',
  {
    id: serial('id').primaryKey(),
    tableRoomId: integer('table_room_id')
      .notNull()
      .references(() => tablesRooms.id, { onDelete: 'cascade' }),
    sessionToken: text('session_token').notNull().unique(),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | CLOSED
    startedAt: timestamp('started_at').notNull().defaultNow(),
    closedAt: timestamp('closed_at'),
  },
  (table) => [
    index('idx_guest_sessions_table_room').on(table.tableRoomId),
    index('idx_guest_sessions_status').on(table.status),
  ]
);

export const menuCategories = pgTable('menu_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  displayOrder: integer('display_order').notNull().default(0),
});

export const menuItems = pgTable(
  'menu_items',
  {
    id: serial('id').primaryKey(),
    categoryId: integer('category_id')
      .notNull()
      .references(() => menuCategories.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull(),
    price: numeric('price', { precision: 10, scale: 2 }).notNull(),
    prepTimeMinutes: integer('prep_time_minutes').notNull().default(15),
    dietaryType: text('dietary_type').notNull().default('VEG'), // VEG | NON_VEG | VEGAN
    isAvailable: boolean('is_available').notNull().default(true),
    imageUrl: text('image_url'),
    isFeatured: boolean('is_featured').notNull().default(false),
  },
  (table) => [
    index('idx_menu_items_category').on(table.categoryId),
    index('idx_menu_items_available').on(table.isAvailable),
  ]
);

export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    guestSessionId: integer('guest_session_id')
      .notNull()
      .references(() => guestSessions.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('PLACED'), // PLACED | PREPARING | READY | DELIVERED | CANCELLED
    subtotalAmount: numeric('subtotal_amount', { precision: 10, scale: 2 }).notNull(),
    taxAmount: numeric('tax_amount', { precision: 10, scale: 2 }).notNull(),
    totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
    estimatedReadyAt: timestamp('estimated_ready_at').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_orders_session').on(table.guestSessionId),
    index('idx_orders_status').on(table.status),
    index('idx_orders_created').on(table.createdAt),
  ]
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    menuItemId: integer('menu_item_id')
      .notNull()
      .references(() => menuItems.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }).notNull(),
    specialInstructions: text('special_instructions'),
  },
  (table) => [index('idx_order_items_order').on(table.orderId)]
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    guestSessionId: integer('guest_session_id')
      .notNull()
      .references(() => guestSessions.id, { onDelete: 'cascade' }),
    paymentMode: text('payment_mode').notNull(), // ONLINE | OFFLINE_CASH | OFFLINE_CARD | ROOM_CHARGE
    paymentStatus: text('payment_status').notNull().default('PENDING'), // PENDING | PAID | FAILED
    amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
    taxAmount: numeric('tax_amount', { precision: 10, scale: 2 }).notNull(),
    transactionRef: text('transaction_ref').notNull(),
    receiptNumber: text('receipt_number').notNull(),
    paidAt: timestamp('paid_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_payments_session').on(table.guestSessionId),
    index('idx_payments_status').on(table.paymentStatus),
  ]
);

export const serviceAlerts = pgTable(
  'service_alerts',
  {
    id: serial('id').primaryKey(),
    guestSessionId: integer('guest_session_id')
      .notNull()
      .references(() => guestSessions.id, { onDelete: 'cascade' }),
    tableRoomId: integer('table_room_id')
      .notNull()
      .references(() => tablesRooms.id, { onDelete: 'cascade' }),
    alertType: text('alert_type').notNull(), // CALL_WAITER | REQUEST_BILL
    message: text('message').notNull(),
    status: text('status').notNull().default('OPEN'), // OPEN | ACKNOWLEDGED | RESOLVED
    createdAt: timestamp('created_at').notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at'),
  },
  (table) => [index('idx_service_alerts_status').on(table.status)]
);

// Relations
export const tablesRoomsRelations = relations(tablesRooms, ({ many }) => ({
  sessions: many(guestSessions),
  alerts: many(serviceAlerts),
}));

export const guestSessionsRelations = relations(guestSessions, ({ one, many }) => ({
  tableRoom: one(tablesRooms, {
    fields: [guestSessions.tableRoomId],
    references: [tablesRooms.id],
  }),
  orders: many(orders),
  payments: many(payments),
  alerts: many(serviceAlerts),
}));

export const menuCategoriesRelations = relations(menuCategories, ({ many }) => ({
  items: many(menuItems),
}));

export const menuItemsRelations = relations(menuItems, ({ one, many }) => ({
  category: one(menuCategories, {
    fields: [menuItems.categoryId],
    references: [menuCategories.id],
  }),
  orderItems: many(orderItems),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  session: one(guestSessions, {
    fields: [orders.guestSessionId],
    references: [guestSessions.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  menuItem: one(menuItems, {
    fields: [orderItems.menuItemId],
    references: [menuItems.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  session: one(guestSessions, {
    fields: [payments.guestSessionId],
    references: [guestSessions.id],
  }),
  order: one(orders, {
    fields: [payments.orderId],
    references: [orders.id],
  }),
}));

export const serviceAlertsRelations = relations(serviceAlerts, ({ one }) => ({
  session: one(guestSessions, {
    fields: [serviceAlerts.guestSessionId],
    references: [guestSessions.id],
  }),
  tableRoom: one(tablesRooms, {
    fields: [serviceAlerts.tableRoomId],
    references: [tablesRooms.id],
  }),
}));
