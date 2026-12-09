import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  guestSessions,
  menuCategories,
  menuItems,
  orderItems,
  orders,
  payments,
  serviceAlerts,
  staffUsers,
  tablesRooms,
} from '../db/schema.ts';
import type {
  AdminAnalyticsDTO,
  AlertStatus,
  AlertType,
  DietaryType,
  GuestSessionStateDTO,
  MenuCategoryDTO,
  MenuItemDTO,
  OrderDTO,
  OrderItemDTO,
  OrderStatus,
  PaymentDTO,
  PaymentMode,
  PaymentStatus,
  ServiceAlertDTO,
  StaffRole,
  StaffUserDTO,
  TableRoomDTO,
  TableRoomStatus,
  TableRoomType,
} from '../types/pos.ts';
import {
  calculateEstimatedReadyAt,
  calculateOrderTotals,
  getAllowedPaymentModes,
  isSafeImageUrl,
  isValidOrderTransition,
  roundCurrency,
} from '../utils/posLogic.ts';
import { hashPassword, toStaffDTO } from './auth.ts';
import { realtimeHub } from './wsHub.ts';

const GST_RATE_PERCENT = Number(process.env.GST_RATE_PERCENT || '5') || 5;

function sanitizeDbError(context: string, error: unknown): never {
  console.error(`Database query failed (${context}):`, error);
  throw new Error(`Unable to ${context}. Please try again.`, { cause: error });
}

function generateReceiptNumber(): string {
  const rand = crypto.randomInt(1000, 9999);
  return `AUR-${new Date().getFullYear()}-${rand}`;
}

function generateTransactionRef(mode: PaymentMode): string {
  const prefix =
    mode === 'ONLINE'
      ? 'PAY'
      : mode === 'ROOM_CHARGE'
        ? 'FOLIO'
        : mode === 'OFFLINE_CARD'
          ? 'POS'
          : 'CASH';
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function getPublicTablesRooms(): Promise<TableRoomDTO[]> {
  try {
    const rows = await db
      .select()
      .from(tablesRooms)
      .orderBy(asc(tablesRooms.type), asc(tablesRooms.code));

    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      type: row.type as TableRoomType,
      label: row.label,
      capacity: row.capacity,
      qrToken: row.qrToken,
      status: row.status as TableRoomStatus,
    }));
  } catch (error) {
    sanitizeDbError('load tables and rooms', error);
  }
}

export async function getMenuCatalog(): Promise<{
  categories: MenuCategoryDTO[];
  items: MenuItemDTO[];
}> {
  try {
    const [catRows, itemRows] = await Promise.all([
      db.select().from(menuCategories).orderBy(asc(menuCategories.displayOrder)),
      db.select().from(menuItems).orderBy(desc(menuItems.isFeatured), asc(menuItems.id)),
    ]);

    const catMap = new Map(catRows.map((c) => [c.id, c.name]));

    return {
      categories: catRows.map((c) => ({
        id: c.id,
        name: c.name,
        displayOrder: c.displayOrder,
      })),
      items: itemRows.map((m) => ({
        id: m.id,
        categoryId: m.categoryId,
        categoryName: catMap.get(m.categoryId) || 'Menu',
        name: m.name,
        description: m.description,
        price: Number(m.price),
        prepTimeMinutes: m.prepTimeMinutes,
        dietaryType: m.dietaryType as DietaryType,
        isAvailable: m.isAvailable,
        imageUrl: m.imageUrl,
        isFeatured: m.isFeatured,
      })),
    };
  } catch (error) {
    sanitizeDbError('load menu catalog', error);
  }
}

async function hydrateOrders(orderRows: Array<typeof orders.$inferSelect>): Promise<OrderDTO[]> {
  if (orderRows.length === 0) return [];

  const orderIds = orderRows.map((o) => o.id);
  const sessionIds = Array.from(new Set(orderRows.map((o) => o.guestSessionId)));

  const [itemRows, sessionRows] = await Promise.all([
    db
      .select({
        id: orderItems.id,
        orderId: orderItems.orderId,
        menuItemId: orderItems.menuItemId,
        quantity: orderItems.quantity,
        unitPrice: orderItems.unitPrice,
        specialInstructions: orderItems.specialInstructions,
        menuItemName: menuItems.name,
        dietaryType: menuItems.dietaryType,
        prepTimeMinutes: menuItems.prepTimeMinutes,
      })
      .from(orderItems)
      .innerJoin(menuItems, eq(orderItems.menuItemId, menuItems.id))
      .where(inArray(orderItems.orderId, orderIds)),
    db
      .select({
        sessionId: guestSessions.id,
        sessionToken: guestSessions.sessionToken,
        tableRoomCode: tablesRooms.code,
        tableRoomLabel: tablesRooms.label,
        tableRoomType: tablesRooms.type,
      })
      .from(guestSessions)
      .innerJoin(tablesRooms, eq(guestSessions.tableRoomId, tablesRooms.id))
      .where(inArray(guestSessions.id, sessionIds)),
  ]);

  const sessionMap = new Map(sessionRows.map((s) => [s.sessionId, s]));
  const itemsByOrder = new Map<number, OrderItemDTO[]>();

  for (const row of itemRows) {
    const list = itemsByOrder.get(row.orderId) || [];
    list.push({
      id: row.id,
      orderId: row.orderId,
      menuItemId: row.menuItemId,
      menuItemName: row.menuItemName,
      dietaryType: row.dietaryType as DietaryType,
      prepTimeMinutes: row.prepTimeMinutes,
      quantity: row.quantity,
      unitPrice: Number(row.unitPrice),
      specialInstructions: row.specialInstructions,
    });
    itemsByOrder.set(row.orderId, list);
  }

  return orderRows.map((o) => {
    const sess = sessionMap.get(o.guestSessionId);
    return {
      id: o.id,
      guestSessionId: o.guestSessionId,
      sessionToken: sess?.sessionToken,
      tableRoomCode: sess?.tableRoomCode || 'N/A',
      tableRoomLabel: sess?.tableRoomLabel || 'Guest',
      tableRoomType: (sess?.tableRoomType as TableRoomType) || 'TABLE',
      status: o.status as OrderStatus,
      subtotalAmount: Number(o.subtotalAmount),
      taxAmount: Number(o.taxAmount),
      totalAmount: Number(o.totalAmount),
      estimatedReadyAt: o.estimatedReadyAt.toISOString(),
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      items: itemsByOrder.get(o.id) || [],
    };
  });
}

export async function initGuestSession(
  code: string,
  qrToken: string,
  existingSessionToken?: string
): Promise<GuestSessionStateDTO> {
  try {
    const locationRows = await db
      .select()
      .from(tablesRooms)
      .where(and(eq(tablesRooms.code, code.trim()), eq(tablesRooms.qrToken, qrToken.trim())))
      .limit(1);

    const location = locationRows[0];
    if (!location) {
      throw new Error('INVALID_QR');
    }

    let sessionRow: typeof guestSessions.$inferSelect | undefined;

    if (existingSessionToken) {
      const existing = await db
        .select()
        .from(guestSessions)
        .where(
          and(
            eq(guestSessions.sessionToken, existingSessionToken),
            eq(guestSessions.tableRoomId, location.id),
            eq(guestSessions.status, 'ACTIVE')
          )
        )
        .limit(1);
      sessionRow = existing[0];
    }

    if (!sessionRow) {
      const activeForTable = await db
        .select()
        .from(guestSessions)
        .where(
          and(
            eq(guestSessions.tableRoomId, location.id),
            eq(guestSessions.status, 'ACTIVE')
          )
        )
        .orderBy(desc(guestSessions.startedAt))
        .limit(1);
      sessionRow = activeForTable[0];
    }

    if (!sessionRow) {
      const token = `sess_${crypto.randomBytes(20).toString('hex')}`;
      const inserted = await db
        .insert(guestSessions)
        .values({
          tableRoomId: location.id,
          sessionToken: token,
          status: 'ACTIVE',
        })
        .returning();
      sessionRow = inserted[0];

      if (location.status === 'AVAILABLE') {
        await db
          .update(tablesRooms)
          .set({ status: 'OCCUPIED' })
          .where(eq(tablesRooms.id, location.id));
      }

      realtimeHub.broadcast(['/topic/admin', '/topic/waiter'], 'SESSION_STARTED', {
        tableRoomCode: location.code,
        tableRoomId: location.id,
      });
    }

    return await getGuestSessionState(sessionRow.sessionToken);
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_QR') {
      throw error;
    }
    sanitizeDbError('initialize guest QR session', error);
  }
}

export async function getGuestSessionState(
  sessionToken: string
): Promise<GuestSessionStateDTO> {
  try {
    const sessRows = await db
      .select()
      .from(guestSessions)
      .where(eq(guestSessions.sessionToken, sessionToken))
      .limit(1);

    const session = sessRows[0];
    if (!session) {
      throw new Error('SESSION_NOT_FOUND');
    }

    const [locRows, orderRows, paymentRows, alertRows] = await Promise.all([
      db.select().from(tablesRooms).where(eq(tablesRooms.id, session.tableRoomId)).limit(1),
      db
        .select()
        .from(orders)
        .where(eq(orders.guestSessionId, session.id))
        .orderBy(desc(orders.createdAt)),
      db
        .select()
        .from(payments)
        .where(eq(payments.guestSessionId, session.id))
        .orderBy(desc(payments.createdAt)),
      db
        .select()
        .from(serviceAlerts)
        .where(
          and(
            eq(serviceAlerts.guestSessionId, session.id),
            ne(serviceAlerts.status, 'RESOLVED')
          )
        )
        .orderBy(desc(serviceAlerts.createdAt)),
    ]);

    const loc = locRows[0];
    const hydratedOrders = await hydrateOrders(orderRows);
    const activeOrders = hydratedOrders.filter((o) => o.status !== 'CANCELLED');

    const subtotal = roundCurrency(
      activeOrders.reduce((acc, o) => acc + o.subtotalAmount, 0)
    );
    const taxAmount = roundCurrency(
      activeOrders.reduce((acc, o) => acc + o.taxAmount, 0)
    );
    const totalDue = roundCurrency(
      activeOrders.reduce((acc, o) => acc + o.totalAmount, 0)
    );
    const totalPaid = roundCurrency(
      paymentRows
        .filter((p) => p.paymentStatus === 'PAID')
        .reduce((acc, p) => acc + Number(p.amount), 0)
    );
    const outstandingBalance = roundCurrency(Math.max(0, totalDue - totalPaid));

    return {
      sessionId: session.id,
      sessionToken: session.sessionToken,
      status: session.status as 'ACTIVE' | 'CLOSED',
      startedAt: session.startedAt.toISOString(),
      tableRoom: {
        id: loc.id,
        code: loc.code,
        type: loc.type as TableRoomType,
        label: loc.label,
        capacity: loc.capacity,
        qrToken: loc.qrToken,
        status: loc.status as TableRoomStatus,
      },
      orders: hydratedOrders,
      payments: paymentRows.map((p) => ({
        id: p.id,
        orderId: p.orderId,
        guestSessionId: p.guestSessionId,
        tableRoomCode: loc.code,
        tableRoomLabel: loc.label,
        tableRoomType: loc.type as TableRoomType,
        paymentMode: p.paymentMode as PaymentMode,
        paymentStatus: p.paymentStatus as PaymentStatus,
        amount: Number(p.amount),
        taxAmount: Number(p.taxAmount),
        transactionRef: p.transactionRef,
        receiptNumber: p.receiptNumber,
        paidAt: p.paidAt ? p.paidAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
      })),
      openAlerts: alertRows.map((a) => ({
        id: a.id,
        guestSessionId: a.guestSessionId,
        tableRoomId: a.tableRoomId,
        tableRoomCode: loc.code,
        tableRoomLabel: loc.label,
        tableRoomType: loc.type as TableRoomType,
        alertType: a.alertType as AlertType,
        message: a.message,
        status: a.status as AlertStatus,
        createdAt: a.createdAt.toISOString(),
        resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
      })),
      summary: {
        subtotal,
        taxAmount,
        totalDue,
        totalPaid,
        outstandingBalance,
      },
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'SESSION_NOT_FOUND') {
      throw error;
    }
    sanitizeDbError('load guest session state', error);
  }
}

export async function placeGuestOrder(
  sessionToken: string,
  items: Array<{ menuItemId: number; quantity: number; specialInstructions?: string }>
): Promise<OrderDTO> {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('VALIDATION:Order must include at least one menu item.');
  }

  try {
    const sessRows = await db
      .select()
      .from(guestSessions)
      .where(and(eq(guestSessions.sessionToken, sessionToken), eq(guestSessions.status, 'ACTIVE')))
      .limit(1);

    const session = sessRows[0];
    if (!session) {
      throw new Error('VALIDATION:Guest session is closed or invalid.');
    }

    const requestedIds = Array.from(new Set(items.map((i) => Number(i.menuItemId))));
    const dbItems = await db
      .select()
      .from(menuItems)
      .where(inArray(menuItems.id, requestedIds));
    const dbItemMap = new Map(dbItems.map((m) => [m.id, m]));

    const validatedLines: Array<{
      menuItemId: number;
      quantity: number;
      unitPrice: number;
      prepTimeMinutes: number;
      specialInstructions: string | null;
    }> = [];

    for (const line of items) {
      const qty = Math.floor(Number(line.quantity));
      if (!Number.isFinite(qty) || qty < 1 || qty > 30) {
        throw new Error('VALIDATION:Item quantity must be between 1 and 30.');
      }
      const dbItem = dbItemMap.get(Number(line.menuItemId));
      if (!dbItem) {
        throw new Error('VALIDATION:One or more selected menu items were not found.');
      }
      if (!dbItem.isAvailable) {
        throw new Error(`VALIDATION:${dbItem.name} is currently sold out.`);
      }
      validatedLines.push({
        menuItemId: dbItem.id,
        quantity: qty,
        unitPrice: Number(dbItem.price),
        prepTimeMinutes: dbItem.prepTimeMinutes,
        specialInstructions: line.specialInstructions?.trim().slice(0, 220) || null,
      });
    }

    const totals = calculateOrderTotals(validatedLines, GST_RATE_PERCENT);
    const estimatedReadyAt = new Date(calculateEstimatedReadyAt(validatedLines));

    const insertedOrder = await db
      .insert(orders)
      .values({
        guestSessionId: session.id,
        status: 'PLACED',
        subtotalAmount: totals.subtotal.toFixed(2),
        taxAmount: totals.taxAmount.toFixed(2),
        totalAmount: totals.totalAmount.toFixed(2),
        estimatedReadyAt,
      })
      .returning();

    const orderRow = insertedOrder[0];

    await db.insert(orderItems).values(
      validatedLines.map((line) => ({
        orderId: orderRow.id,
        menuItemId: line.menuItemId,
        quantity: line.quantity,
        unitPrice: line.unitPrice.toFixed(2),
        specialInstructions: line.specialInstructions,
      }))
    );

    await db
      .update(tablesRooms)
      .set({ status: 'OCCUPIED' })
      .where(eq(tablesRooms.id, session.tableRoomId));

    const [hydrated] = await hydrateOrders([orderRow]);

    realtimeHub.broadcast(
      ['/topic/kitchen', '/topic/waiter', '/topic/admin', `/topic/session/${sessionToken}`],
      'ORDER_CREATED',
      hydrated
    );

    return hydrated;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('place guest order', error);
  }
}

export async function createServiceAlert(
  sessionToken: string,
  alertType: AlertType,
  customMessage?: string
): Promise<ServiceAlertDTO> {
  if (alertType !== 'CALL_WAITER' && alertType !== 'REQUEST_BILL') {
    throw new Error('VALIDATION:Unsupported service alert type.');
  }

  try {
    const sessRows = await db
      .select()
      .from(guestSessions)
      .where(and(eq(guestSessions.sessionToken, sessionToken), eq(guestSessions.status, 'ACTIVE')))
      .limit(1);

    const session = sessRows[0];
    if (!session) {
      throw new Error('VALIDATION:Active guest session not found.');
    }

    const locRows = await db
      .select()
      .from(tablesRooms)
      .where(eq(tablesRooms.id, session.tableRoomId))
      .limit(1);
    const loc = locRows[0];

    const defaultMsg =
      alertType === 'CALL_WAITER'
        ? `Guest at ${loc.label} (${loc.code}) requested service assistance.`
        : `Guest at ${loc.label} (${loc.code}) requested the final bill.`;

    const inserted = await db
      .insert(serviceAlerts)
      .values({
        guestSessionId: session.id,
        tableRoomId: loc.id,
        alertType,
        message: customMessage?.trim().slice(0, 240) || defaultMsg,
        status: 'OPEN',
      })
      .returning();

    if (alertType === 'REQUEST_BILL') {
      await db
        .update(tablesRooms)
        .set({ status: 'BILL_REQUESTED' })
        .where(eq(tablesRooms.id, loc.id));
    }

    const dto: ServiceAlertDTO = {
      id: inserted[0].id,
      guestSessionId: inserted[0].guestSessionId,
      tableRoomId: inserted[0].tableRoomId,
      tableRoomCode: loc.code,
      tableRoomLabel: loc.label,
      tableRoomType: loc.type as TableRoomType,
      alertType: inserted[0].alertType as AlertType,
      message: inserted[0].message,
      status: inserted[0].status as AlertStatus,
      createdAt: inserted[0].createdAt.toISOString(),
      resolvedAt: null,
    };

    realtimeHub.broadcast(
      [
        '/topic/waiter',
        '/topic/cashier',
        '/topic/admin',
        `/topic/session/${sessionToken}`,
      ],
      'ALERT_CREATED',
      dto
    );

    return dto;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('send service alert', error);
  }
}

export async function createGuestPayment(
  sessionToken: string,
  paymentMode: PaymentMode,
  channelDetail?: string
): Promise<PaymentDTO> {
  try {
    const state = await getGuestSessionState(sessionToken);
    if (state.status !== 'ACTIVE') {
      throw new Error('VALIDATION:This guest session is already closed.');
    }

    const allowedModes = getAllowedPaymentModes(state.tableRoom.type);
    if (!allowedModes.includes(paymentMode)) {
      throw new Error(
        `VALIDATION:${paymentMode} is not available for ${state.tableRoom.type === 'TABLE' ? 'restaurant tables' : 'hotel rooms'}.`
      );
    }

    if (state.summary.outstandingBalance <= 0) {
      throw new Error('VALIDATION:There is no outstanding balance to settle.');
    }

    const amount = state.summary.outstandingBalance;
    const taxAmount = state.summary.taxAmount;
    const isOnline = paymentMode === 'ONLINE';
    const latestOrderId = state.orders[0]?.id ?? null;

    const inserted = await db
      .insert(payments)
      .values({
        orderId: latestOrderId,
        guestSessionId: state.sessionId,
        paymentMode,
        paymentStatus: isOnline ? 'PAID' : 'PENDING',
        amount: amount.toFixed(2),
        taxAmount: taxAmount.toFixed(2),
        transactionRef: channelDetail
          ? `${generateTransactionRef(paymentMode)}-${channelDetail.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase()}`
          : generateTransactionRef(paymentMode),
        receiptNumber: generateReceiptNumber(),
        paidAt: isOnline ? new Date() : null,
      })
      .returning();

    if (isOnline) {
      await db
        .update(serviceAlerts)
        .set({ status: 'RESOLVED', resolvedAt: new Date() })
        .where(
          and(
            eq(serviceAlerts.guestSessionId, state.sessionId),
            eq(serviceAlerts.alertType, 'REQUEST_BILL'),
            ne(serviceAlerts.status, 'RESOLVED')
          )
        );
    } else {
      await db
        .update(tablesRooms)
        .set({ status: 'BILL_REQUESTED' })
        .where(eq(tablesRooms.id, state.tableRoom.id));

      const modeLabel =
        paymentMode === 'ROOM_CHARGE'
          ? 'Charge to Hotel Room Folio'
          : paymentMode === 'OFFLINE_CARD'
            ? 'Card Terminal at Table'
            : 'Cash at Table / Counter';

      await db.insert(serviceAlerts).values({
        guestSessionId: state.sessionId,
        tableRoomId: state.tableRoom.id,
        alertType: 'REQUEST_BILL',
        message: `${state.tableRoom.label} (${state.tableRoom.code}) selected ${modeLabel} — $${amount.toFixed(2)} pending confirmation.`,
        status: 'OPEN',
      });
    }

    const row = inserted[0];
    const dto: PaymentDTO = {
      id: row.id,
      orderId: row.orderId,
      guestSessionId: row.guestSessionId,
      tableRoomCode: state.tableRoom.code,
      tableRoomLabel: state.tableRoom.label,
      tableRoomType: state.tableRoom.type,
      paymentMode: row.paymentMode as PaymentMode,
      paymentStatus: row.paymentStatus as PaymentStatus,
      amount: Number(row.amount),
      taxAmount: Number(row.taxAmount),
      transactionRef: row.transactionRef,
      receiptNumber: row.receiptNumber,
      paidAt: row.paidAt ? row.paidAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };

    realtimeHub.broadcast(
      [
        '/topic/waiter',
        '/topic/cashier',
        '/topic/admin',
        `/topic/session/${sessionToken}`,
      ],
      isOnline ? 'PAYMENT_SETTLED' : 'PAYMENT_PENDING',
      dto
    );

    return dto;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('process guest payment', error);
  }
}

export async function getKitchenQueue(): Promise<OrderDTO[]> {
  try {
    const rows = await db
      .select()
      .from(orders)
      .where(inArray(orders.status, ['PLACED', 'PREPARING', 'READY']))
      .orderBy(asc(orders.createdAt));

    return await hydrateOrders(rows);
  } catch (error) {
    sanitizeDbError('load kitchen display queue', error);
  }
}

export async function updateOrderStatus(
  orderId: number,
  nextStatus: OrderStatus
): Promise<OrderDTO> {
  try {
    const existingRows = await db
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new Error('VALIDATION:Order not found.');
    }

    if (!isValidOrderTransition(existing.status as OrderStatus, nextStatus)) {
      throw new Error(
        `VALIDATION:Cannot move order #${orderId} from ${existing.status} to ${nextStatus}.`
      );
    }

    const updated = await db
      .update(orders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(orders.id, orderId))
      .returning();

    const [hydrated] = await hydrateOrders(updated);

    const topics = ['/topic/kitchen', '/topic/waiter', '/topic/admin'];
    if (hydrated.sessionToken) {
      topics.push(`/topic/session/${hydrated.sessionToken}`);
    }

    realtimeHub.broadcast(topics, 'ORDER_STATUS_UPDATED', hydrated);
    return hydrated;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('update order status', error);
  }
}

export async function getWaiterDashboardData(): Promise<{
  readyOrders: OrderDTO[];
  preparingOrders: OrderDTO[];
  alerts: ServiceAlertDTO[];
  pendingPayments: PaymentDTO[];
}> {
  try {
    const [orderRows, alertRows, paymentRows] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(inArray(orders.status, ['PREPARING', 'READY']))
        .orderBy(asc(orders.updatedAt)),
      db
        .select({
          id: serviceAlerts.id,
          guestSessionId: serviceAlerts.guestSessionId,
          tableRoomId: serviceAlerts.tableRoomId,
          alertType: serviceAlerts.alertType,
          message: serviceAlerts.message,
          status: serviceAlerts.status,
          createdAt: serviceAlerts.createdAt,
          resolvedAt: serviceAlerts.resolvedAt,
          tableRoomCode: tablesRooms.code,
          tableRoomLabel: tablesRooms.label,
          tableRoomType: tablesRooms.type,
        })
        .from(serviceAlerts)
        .innerJoin(tablesRooms, eq(serviceAlerts.tableRoomId, tablesRooms.id))
        .where(ne(serviceAlerts.status, 'RESOLVED'))
        .orderBy(desc(serviceAlerts.createdAt)),
      db
        .select({
          id: payments.id,
          orderId: payments.orderId,
          guestSessionId: payments.guestSessionId,
          paymentMode: payments.paymentMode,
          paymentStatus: payments.paymentStatus,
          amount: payments.amount,
          taxAmount: payments.taxAmount,
          transactionRef: payments.transactionRef,
          receiptNumber: payments.receiptNumber,
          paidAt: payments.paidAt,
          createdAt: payments.createdAt,
          tableRoomCode: tablesRooms.code,
          tableRoomLabel: tablesRooms.label,
          tableRoomType: tablesRooms.type,
        })
        .from(payments)
        .innerJoin(guestSessions, eq(payments.guestSessionId, guestSessions.id))
        .innerJoin(tablesRooms, eq(guestSessions.tableRoomId, tablesRooms.id))
        .where(eq(payments.paymentStatus, 'PENDING'))
        .orderBy(desc(payments.createdAt)),
    ]);

    const hydratedOrders = await hydrateOrders(orderRows);

    return {
      readyOrders: hydratedOrders.filter((o) => o.status === 'READY'),
      preparingOrders: hydratedOrders.filter((o) => o.status === 'PREPARING'),
      alerts: alertRows.map((a) => ({
        id: a.id,
        guestSessionId: a.guestSessionId,
        tableRoomId: a.tableRoomId,
        tableRoomCode: a.tableRoomCode,
        tableRoomLabel: a.tableRoomLabel,
        tableRoomType: a.tableRoomType as TableRoomType,
        alertType: a.alertType as AlertType,
        message: a.message,
        status: a.status as AlertStatus,
        createdAt: a.createdAt.toISOString(),
        resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
      })),
      pendingPayments: paymentRows.map((p) => ({
        id: p.id,
        orderId: p.orderId,
        guestSessionId: p.guestSessionId,
        tableRoomCode: p.tableRoomCode,
        tableRoomLabel: p.tableRoomLabel,
        tableRoomType: p.tableRoomType as TableRoomType,
        paymentMode: p.paymentMode as PaymentMode,
        paymentStatus: p.paymentStatus as PaymentStatus,
        amount: Number(p.amount),
        taxAmount: Number(p.taxAmount),
        transactionRef: p.transactionRef,
        receiptNumber: p.receiptNumber,
        paidAt: p.paidAt ? p.paidAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    sanitizeDbError('load waiter service feed', error);
  }
}

export async function updateAlertStatus(
  alertId: number,
  status: AlertStatus
): Promise<ServiceAlertDTO> {
  try {
    const updated = await db
      .update(serviceAlerts)
      .set({
        status,
        resolvedAt: status === 'RESOLVED' ? new Date() : null,
      })
      .where(eq(serviceAlerts.id, alertId))
      .returning();

    if (!updated[0]) {
      throw new Error('VALIDATION:Service alert not found.');
    }

    const locRows = await db
      .select()
      .from(tablesRooms)
      .where(eq(tablesRooms.id, updated[0].tableRoomId))
      .limit(1);
    const loc = locRows[0];

    const sessRows = await db
      .select()
      .from(guestSessions)
      .where(eq(guestSessions.id, updated[0].guestSessionId))
      .limit(1);

    const dto: ServiceAlertDTO = {
      id: updated[0].id,
      guestSessionId: updated[0].guestSessionId,
      tableRoomId: updated[0].tableRoomId,
      tableRoomCode: loc.code,
      tableRoomLabel: loc.label,
      tableRoomType: loc.type as TableRoomType,
      alertType: updated[0].alertType as AlertType,
      message: updated[0].message,
      status: updated[0].status as AlertStatus,
      createdAt: updated[0].createdAt.toISOString(),
      resolvedAt: updated[0].resolvedAt ? updated[0].resolvedAt.toISOString() : null,
    };

    const topics = ['/topic/waiter', '/topic/cashier', '/topic/admin'];
    if (sessRows[0]) {
      topics.push(`/topic/session/${sessRows[0].sessionToken}`);
    }
    realtimeHub.broadcast(topics, 'ALERT_UPDATED', dto);

    return dto;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('update service alert', error);
  }
}

export async function getCashierBillingData(): Promise<{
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
}> {
  try {
    const paymentRows = await db
      .select({
        id: payments.id,
        orderId: payments.orderId,
        guestSessionId: payments.guestSessionId,
        paymentMode: payments.paymentMode,
        paymentStatus: payments.paymentStatus,
        amount: payments.amount,
        taxAmount: payments.taxAmount,
        transactionRef: payments.transactionRef,
        receiptNumber: payments.receiptNumber,
        paidAt: payments.paidAt,
        createdAt: payments.createdAt,
        tableRoomCode: tablesRooms.code,
        tableRoomLabel: tablesRooms.label,
        tableRoomType: tablesRooms.type,
      })
      .from(payments)
      .innerJoin(guestSessions, eq(payments.guestSessionId, guestSessions.id))
      .innerJoin(tablesRooms, eq(guestSessions.tableRoomId, tablesRooms.id))
      .orderBy(desc(payments.createdAt))
      .limit(60);

    const sessionIds = Array.from(new Set(paymentRows.map((p) => p.guestSessionId)));
    const sessionOrders =
      sessionIds.length > 0
        ? await hydrateOrders(
            await db
              .select()
              .from(orders)
              .where(inArray(orders.guestSessionId, sessionIds))
          )
        : [];

    const itemsBySession = new Map<number, OrderItemDTO[]>();
    for (const order of sessionOrders) {
      const existing = itemsBySession.get(order.guestSessionId) || [];
      existing.push(...order.items);
      itemsBySession.set(order.guestSessionId, existing);
    }

    const activeSessRows = await db
      .select({
        sessionId: guestSessions.id,
        tableRoomCode: tablesRooms.code,
        tableRoomLabel: tablesRooms.label,
        tableRoomType: tablesRooms.type,
        status: tablesRooms.status,
      })
      .from(guestSessions)
      .innerJoin(tablesRooms, eq(guestSessions.tableRoomId, tablesRooms.id))
      .where(eq(guestSessions.status, 'ACTIVE'));

    const activeSessIds = activeSessRows.map((s) => s.sessionId);
    const activeOrders =
      activeSessIds.length > 0
        ? await db
            .select()
            .from(orders)
            .where(
              and(
                inArray(orders.guestSessionId, activeSessIds),
                ne(orders.status, 'CANCELLED')
              )
            )
        : [];

    const openSessions = activeSessRows.map((s) => {
      const sessOrders = activeOrders.filter((o) => o.guestSessionId === s.sessionId);
      const totalAmount = roundCurrency(
        sessOrders.reduce((acc, o) => acc + Number(o.totalAmount), 0)
      );
      return {
        sessionId: s.sessionId,
        tableRoomCode: s.tableRoomCode,
        tableRoomLabel: s.tableRoomLabel,
        tableRoomType: s.tableRoomType as TableRoomType,
        status: s.status as TableRoomStatus,
        orderCount: sessOrders.length,
        totalAmount,
      };
    });

    return {
      payments: paymentRows.map((p) => ({
        id: p.id,
        orderId: p.orderId,
        guestSessionId: p.guestSessionId,
        tableRoomCode: p.tableRoomCode,
        tableRoomLabel: p.tableRoomLabel,
        tableRoomType: p.tableRoomType as TableRoomType,
        paymentMode: p.paymentMode as PaymentMode,
        paymentStatus: p.paymentStatus as PaymentStatus,
        amount: Number(p.amount),
        taxAmount: Number(p.taxAmount),
        transactionRef: p.transactionRef,
        receiptNumber: p.receiptNumber,
        paidAt: p.paidAt ? p.paidAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
        items: itemsBySession.get(p.guestSessionId) || [],
      })),
      openSessions,
    };
  } catch (error) {
    sanitizeDbError('load cashier billing counter', error);
  }
}

export async function settlePaymentAndFreeLocation(paymentId: number): Promise<PaymentDTO> {
  try {
    const existingRows = await db
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1);

    const payment = existingRows[0];
    if (!payment) {
      throw new Error('VALIDATION:Payment record not found.');
    }

    const updatedRows = await db
      .update(payments)
      .set({
        paymentStatus: 'PAID',
        paidAt: new Date(),
      })
      .where(eq(payments.id, paymentId))
      .returning();

    const sessRows = await db
      .select()
      .from(guestSessions)
      .where(eq(guestSessions.id, payment.guestSessionId))
      .limit(1);

    const session = sessRows[0];
    if (session) {
      await db
        .update(guestSessions)
        .set({ status: 'CLOSED', closedAt: new Date() })
        .where(eq(guestSessions.id, session.id));

      await db
        .update(tablesRooms)
        .set({ status: 'AVAILABLE' })
        .where(eq(tablesRooms.id, session.tableRoomId));

      await db
        .update(serviceAlerts)
        .set({ status: 'RESOLVED', resolvedAt: new Date() })
        .where(
          and(
            eq(serviceAlerts.guestSessionId, session.id),
            ne(serviceAlerts.status, 'RESOLVED')
          )
        );
    }

    const locRows = session
      ? await db
          .select()
          .from(tablesRooms)
          .where(eq(tablesRooms.id, session.tableRoomId))
          .limit(1)
      : [];
    const loc = locRows[0];

    const dto: PaymentDTO = {
      id: updatedRows[0].id,
      orderId: updatedRows[0].orderId,
      guestSessionId: updatedRows[0].guestSessionId,
      tableRoomCode: loc?.code || 'N/A',
      tableRoomLabel: loc?.label || 'Guest',
      tableRoomType: (loc?.type as TableRoomType) || 'TABLE',
      paymentMode: updatedRows[0].paymentMode as PaymentMode,
      paymentStatus: 'PAID',
      amount: Number(updatedRows[0].amount),
      taxAmount: Number(updatedRows[0].taxAmount),
      transactionRef: updatedRows[0].transactionRef,
      receiptNumber: updatedRows[0].receiptNumber,
      paidAt: updatedRows[0].paidAt ? updatedRows[0].paidAt.toISOString() : null,
      createdAt: updatedRows[0].createdAt.toISOString(),
    };

    const topics = ['/topic/cashier', '/topic/waiter', '/topic/admin'];
    if (session) {
      topics.push(`/topic/session/${session.sessionToken}`);
    }
    realtimeHub.broadcast(topics, 'PAYMENT_SETTLED', dto);

    return dto;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('confirm payment receipt', error);
  }
}

export async function createCounterSettlement(
  sessionId: number,
  paymentMode: PaymentMode
): Promise<PaymentDTO> {
  try {
    const sessRows = await db
      .select()
      .from(guestSessions)
      .where(and(eq(guestSessions.id, sessionId), eq(guestSessions.status, 'ACTIVE')))
      .limit(1);

    const session = sessRows[0];
    if (!session) {
      throw new Error('VALIDATION:Active guest session not found.');
    }

    const state = await getGuestSessionState(session.sessionToken);
    const amount = state.summary.outstandingBalance;
    if (amount <= 0) {
      // Close session and free table even if already paid online
      await db
        .update(guestSessions)
        .set({ status: 'CLOSED', closedAt: new Date() })
        .where(eq(guestSessions.id, session.id));
      await db
        .update(tablesRooms)
        .set({ status: 'AVAILABLE' })
        .where(eq(tablesRooms.id, session.tableRoomId));

      realtimeHub.broadcast(
        ['/topic/cashier', '/topic/waiter', '/topic/admin', `/topic/session/${session.sessionToken}`],
        'SESSION_CLOSED',
        { sessionId: session.id, tableRoomCode: state.tableRoom.code }
      );

      if (state.payments[0]) return state.payments[0];
      throw new Error('VALIDATION:Session closed with zero balance.');
    }

    const inserted = await db
      .insert(payments)
      .values({
        orderId: state.orders[0]?.id ?? null,
        guestSessionId: session.id,
        paymentMode,
        paymentStatus: 'PAID',
        amount: amount.toFixed(2),
        taxAmount: state.summary.taxAmount.toFixed(2),
        transactionRef: generateTransactionRef(paymentMode),
        receiptNumber: generateReceiptNumber(),
        paidAt: new Date(),
      })
      .returning();

    return await settlePaymentAndFreeLocation(inserted[0].id);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('settle open session at counter', error);
  }
}

export async function getAdminOverview(): Promise<{
  analytics: AdminAnalyticsDTO;
  locations: TableRoomDTO[];
  staff: StaffUserDTO[];
  categories: MenuCategoryDTO[];
  menuItems: MenuItemDTO[];
}> {
  try {
    const [locRows, activeSessRows, allOrders, allPayments, allOrderItems, staffRows, catalog] =
      await Promise.all([
        db.select().from(tablesRooms).orderBy(asc(tablesRooms.type), asc(tablesRooms.code)),
        db.select().from(guestSessions).where(eq(guestSessions.status, 'ACTIVE')),
        db.select().from(orders),
        db.select().from(payments),
        db
          .select({
            menuItemId: orderItems.menuItemId,
            quantity: orderItems.quantity,
            unitPrice: orderItems.unitPrice,
            name: menuItems.name,
            prepTimeMinutes: menuItems.prepTimeMinutes,
          })
          .from(orderItems)
          .innerJoin(menuItems, eq(orderItems.menuItemId, menuItems.id)),
        db.select().from(staffUsers).orderBy(asc(staffUsers.id)),
        getMenuCatalog(),
      ]);

    const activeSessByTable = new Map(activeSessRows.map((s) => [s.tableRoomId, s]));

    const locations: TableRoomDTO[] = locRows.map((loc) => {
      const sess = activeSessByTable.get(loc.id);
      const sessOrders = sess
        ? allOrders.filter(
            (o) => o.guestSessionId === sess.id && o.status !== 'CANCELLED'
          )
        : [];
      return {
        id: loc.id,
        code: loc.code,
        type: loc.type as TableRoomType,
        label: loc.label,
        capacity: loc.capacity,
        qrToken: loc.qrToken,
        status: loc.status as TableRoomStatus,
        activeSessionToken: sess?.sessionToken ?? null,
        activeOrderCount: sessOrders.length,
        activeTotalAmount: roundCurrency(
          sessOrders.reduce((acc, o) => acc + Number(o.totalAmount), 0)
        ),
      };
    });

    const paidPayments = allPayments.filter((p) => p.paymentStatus === 'PAID');
    const onlineRevenue = roundCurrency(
      paidPayments
        .filter((p) => p.paymentMode === 'ONLINE')
        .reduce((acc, p) => acc + Number(p.amount), 0)
    );
    const offlineRevenue = roundCurrency(
      paidPayments
        .filter(
          (p) => p.paymentMode === 'OFFLINE_CASH' || p.paymentMode === 'OFFLINE_CARD'
        )
        .reduce((acc, p) => acc + Number(p.amount), 0)
    );
    const roomChargeRevenue = roundCurrency(
      paidPayments
        .filter((p) => p.paymentMode === 'ROOM_CHARGE')
        .reduce((acc, p) => acc + Number(p.amount), 0)
    );
    const totalRevenue = roundCurrency(
      onlineRevenue + offlineRevenue + roomChargeRevenue
    );

    const activeOrders = allOrders.filter((o) =>
      ['PLACED', 'PREPARING', 'READY'].includes(o.status)
    ).length;

    const avgPrepTimeMinutes =
      allOrderItems.length > 0
        ? Math.round(
            allOrderItems.reduce((acc, i) => acc + i.prepTimeMinutes, 0) /
              allOrderItems.length
          )
        : 14;

    const salesMap = new Map<
      number,
      { menuItemId: number; name: string; quantitySold: number; revenue: number }
    >();
    for (const item of allOrderItems) {
      const curr = salesMap.get(item.menuItemId);
      const lineRev = Number(item.unitPrice) * item.quantity;
      if (curr) {
        curr.quantitySold += item.quantity;
        curr.revenue = roundCurrency(curr.revenue + lineRev);
      } else {
        salesMap.set(item.menuItemId, {
          menuItemId: item.menuItemId,
          name: item.name,
          quantitySold: item.quantity,
          revenue: roundCurrency(lineRev),
        });
      }
    }

    const topSellingItems = Array.from(salesMap.values())
      .sort((a, b) => b.quantitySold - a.quantitySold || b.revenue - a.revenue)
      .slice(0, 6);

    const analytics: AdminAnalyticsDTO = {
      totalRevenue,
      onlineRevenue,
      offlineRevenue,
      roomChargeRevenue,
      totalOrders: allOrders.length,
      activeOrders,
      avgPrepTimeMinutes,
      occupiedCount: locations.filter((l) => l.status !== 'AVAILABLE').length,
      totalLocations: locations.length,
      topSellingItems,
    };

    return {
      analytics,
      locations,
      staff: staffRows.map(toStaffDTO),
      categories: catalog.categories,
      menuItems: catalog.items,
    };
  } catch (error) {
    sanitizeDbError('load admin overview', error);
  }
}

export async function createTableRoom(input: {
  code: string;
  type: TableRoomType;
  label: string;
  capacity: number;
}): Promise<TableRoomDTO> {
  const code = input.code.trim().toUpperCase();
  const label = input.label.trim();
  const capacity = Math.max(1, Math.min(20, Math.floor(Number(input.capacity) || 2)));

  if (!code || !/^[A-Z0-9-]{2,12}$/.test(code)) {
    throw new Error('VALIDATION:Code must be 2–12 alphanumeric characters (e.g. T-11 or R-204).');
  }
  if (!label) {
    throw new Error('VALIDATION:Display label is required.');
  }
  if (input.type !== 'TABLE' && input.type !== 'ROOM') {
    throw new Error('VALIDATION:Location type must be TABLE or ROOM.');
  }

  try {
    const qrToken = `qr_${code.toLowerCase().replace(/[^a-z0-9]/g, '')}_${crypto
      .randomBytes(5)
      .toString('hex')}`;
    const inserted = await db
      .insert(tablesRooms)
      .values({
        code,
        type: input.type,
        label,
        capacity,
        qrToken,
        status: 'AVAILABLE',
      })
      .returning();

    const row = inserted[0];
    const dto: TableRoomDTO = {
      id: row.id,
      code: row.code,
      type: row.type as TableRoomType,
      label: row.label,
      capacity: row.capacity,
      qrToken: row.qrToken,
      status: row.status as TableRoomStatus,
    };

    realtimeHub.broadcast(['/topic/admin'], 'LOCATION_CREATED', dto);
    return dto;
  } catch (error) {
    if (String(error).includes('unique')) {
      throw new Error(`VALIDATION:Location code ${code} already exists.`);
    }
    sanitizeDbError('create table or room', error);
  }
}

export async function createOrUpdateMenuItem(
  input: {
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
  }
): Promise<MenuItemDTO> {
  const name = input.name.trim();
  const description = input.description.trim();
  const price = Number(input.price);
  const prepTimeMinutes = Math.max(2, Math.min(120, Math.floor(Number(input.prepTimeMinutes) || 15)));
  const imageUrl = input.imageUrl?.trim() || null;

  if (!name || name.length < 2) {
    throw new Error('VALIDATION:Dish name must be at least 2 characters.');
  }
  if (!description) {
    throw new Error('VALIDATION:Dish description is required.');
  }
  if (!Number.isFinite(price) || price <= 0 || price > 5000) {
    throw new Error('VALIDATION:Price must be a positive number.');
  }
  if (!['VEG', 'NON_VEG', 'VEGAN'].includes(input.dietaryType)) {
    throw new Error('VALIDATION:Invalid dietary type.');
  }
  if (!isSafeImageUrl(imageUrl)) {
    throw new Error('VALIDATION:Image URL must be a valid HTTPS link or local asset.');
  }

  try {
    let row: typeof menuItems.$inferSelect;
    if (input.id) {
      const updated = await db
        .update(menuItems)
        .set({
          categoryId: Number(input.categoryId),
          name,
          description,
          price: price.toFixed(2),
          prepTimeMinutes,
          dietaryType: input.dietaryType,
          isAvailable: Boolean(input.isAvailable),
          imageUrl,
          isFeatured: Boolean(input.isFeatured),
        })
        .where(eq(menuItems.id, Number(input.id)))
        .returning();
      if (!updated[0]) throw new Error('VALIDATION:Menu item not found.');
      row = updated[0];
    } else {
      const inserted = await db
        .insert(menuItems)
        .values({
          categoryId: Number(input.categoryId),
          name,
          description,
          price: price.toFixed(2),
          prepTimeMinutes,
          dietaryType: input.dietaryType,
          isAvailable: Boolean(input.isAvailable),
          imageUrl,
          isFeatured: Boolean(input.isFeatured),
        })
        .returning();
      row = inserted[0];
    }

    const dto: MenuItemDTO = {
      id: row.id,
      categoryId: row.categoryId,
      name: row.name,
      description: row.description,
      price: Number(row.price),
      prepTimeMinutes: row.prepTimeMinutes,
      dietaryType: row.dietaryType as DietaryType,
      isAvailable: row.isAvailable,
      imageUrl: row.imageUrl,
      isFeatured: row.isFeatured,
    };

    realtimeHub.broadcast(['/topic/public', '/topic/admin'], 'MENU_UPDATED', dto);
    return dto;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('save menu item', error);
  }
}

export async function toggleMenuItemAvailability(
  menuItemId: number,
  isAvailable: boolean
): Promise<MenuItemDTO> {
  try {
    const updated = await db
      .update(menuItems)
      .set({ isAvailable })
      .where(eq(menuItems.id, menuItemId))
      .returning();

    if (!updated[0]) {
      throw new Error('VALIDATION:Menu item not found.');
    }

    const row = updated[0];
    const dto: MenuItemDTO = {
      id: row.id,
      categoryId: row.categoryId,
      name: row.name,
      description: row.description,
      price: Number(row.price),
      prepTimeMinutes: row.prepTimeMinutes,
      dietaryType: row.dietaryType as DietaryType,
      isAvailable: row.isAvailable,
      imageUrl: row.imageUrl,
      isFeatured: row.isFeatured,
    };

    realtimeHub.broadcast(['/topic/public', '/topic/admin'], 'MENU_UPDATED', dto);
    return dto;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('toggle menu item stock', error);
  }
}

export async function createStaffUser(input: {
  name: string;
  email: string;
  password: string;
  role: StaffRole;
}): Promise<StaffUserDTO> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name || name.length < 2) {
    throw new Error('VALIDATION:Staff name is required.');
  }
  if (!email || !email.includes('@')) {
    throw new Error('VALIDATION:A valid staff email is required.');
  }
  if (!input.password || input.password.length < 8) {
    throw new Error('VALIDATION:Password must be at least 8 characters.');
  }
  if (!['ADMIN', 'KITCHEN', 'WAITER', 'CASHIER'].includes(input.role)) {
    throw new Error('VALIDATION:Invalid staff role.');
  }

  try {
    const inserted = await db
      .insert(staffUsers)
      .values({
        name,
        email,
        passwordHash: hashPassword(input.password),
        role: input.role,
        isActive: true,
      })
      .returning();
    return toStaffDTO(inserted[0]);
  } catch (error) {
    if (String(error).includes('unique')) {
      throw new Error('VALIDATION:A staff account with this email already exists.');
    }
    sanitizeDbError('create staff member', error);
  }
}

export async function toggleStaffActive(
  staffId: number,
  isActive: boolean
): Promise<StaffUserDTO> {
  try {
    const updated = await db
      .update(staffUsers)
      .set({ isActive })
      .where(eq(staffUsers.id, staffId))
      .returning();
    if (!updated[0]) {
      throw new Error('VALIDATION:Staff account not found.');
    }
    return toStaffDTO(updated[0]);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      throw error;
    }
    sanitizeDbError('update staff status', error);
  }
}
