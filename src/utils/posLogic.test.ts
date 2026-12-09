import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateKitchenBatchCounts,
  calculateEstimatedReadyAt,
  calculateOrderTotals,
  formatCountdown,
  getAllowedPaymentModes,
  isSafeImageUrl,
  isValidOrderTransition,
} from './posLogic';
import type { OrderDTO } from '../types/pos';

test('calculateOrderTotals computes exact subtotal, 5% GST tax, and total', () => {
  const result = calculateOrderTotals(
    [
      { unitPrice: 24.0, quantity: 2 },
      { unitPrice: 5.5, quantity: 2 },
    ],
    5
  );
  assert.equal(result.subtotal, 59.0);
  assert.equal(result.taxAmount, 2.95);
  assert.equal(result.totalAmount, 61.95);
});

test('calculateEstimatedReadyAt respects max prep time and batch load overhead', () => {
  const baseMs = Date.UTC(2026, 11, 2, 12, 0, 0);
  const eta = calculateEstimatedReadyAt(
    [
      { prepTimeMinutes: 20, quantity: 3 },
      { prepTimeMinutes: 6, quantity: 2 },
    ],
    baseMs
  );
  // maxPrep = 20, totalCount = 5 -> floor((5-2)/3)*2 = 2 -> 22 minutes
  assert.equal(eta, new Date(baseMs + 22 * 60 * 1000).toISOString());
});

test('aggregateKitchenBatchCounts sums only PLACED and PREPARING orders', () => {
  const mockOrders: OrderDTO[] = [
    {
      id: 1,
      guestSessionId: 1,
      tableRoomCode: 'T-01',
      tableRoomLabel: 'Window 01',
      tableRoomType: 'TABLE',
      status: 'PLACED',
      subtotalAmount: 48,
      taxAmount: 2.4,
      totalAmount: 50.4,
      estimatedReadyAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [
        {
          id: 1,
          orderId: 1,
          menuItemId: 10,
          menuItemName: 'Chicken Biryani',
          dietaryType: 'NON_VEG',
          prepTimeMinutes: 20,
          quantity: 2,
          unitPrice: 24,
          specialInstructions: null,
        },
      ],
    },
    {
      id: 2,
      guestSessionId: 2,
      tableRoomCode: 'T-03',
      tableRoomLabel: 'Main 03',
      tableRoomType: 'TABLE',
      status: 'PREPARING',
      subtotalAmount: 72,
      taxAmount: 3.6,
      totalAmount: 75.6,
      estimatedReadyAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [
        {
          id: 2,
          orderId: 2,
          menuItemId: 10,
          menuItemName: 'Chicken Biryani',
          dietaryType: 'NON_VEG',
          prepTimeMinutes: 20,
          quantity: 3,
          unitPrice: 24,
          specialInstructions: null,
        },
      ],
    },
    {
      id: 3,
      guestSessionId: 3,
      tableRoomCode: 'R-102',
      tableRoomLabel: 'Room 102',
      tableRoomType: 'ROOM',
      status: 'READY',
      subtotalAmount: 24,
      taxAmount: 1.2,
      totalAmount: 25.2,
      estimatedReadyAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [
        {
          id: 3,
          orderId: 3,
          menuItemId: 10,
          menuItemName: 'Chicken Biryani',
          dietaryType: 'NON_VEG',
          prepTimeMinutes: 20,
          quantity: 4,
          unitPrice: 24,
          specialInstructions: null,
        },
      ],
    },
  ];

  const batch = aggregateKitchenBatchCounts(mockOrders);
  assert.equal(batch.length, 1);
  assert.equal(batch[0].totalQuantity, 5);
});

test('isValidOrderTransition enforces kitchen-to-delivery state machine', () => {
  assert.equal(isValidOrderTransition('PLACED', 'PREPARING'), true);
  assert.equal(isValidOrderTransition('PREPARING', 'READY'), true);
  assert.equal(isValidOrderTransition('READY', 'DELIVERED'), true);
  assert.equal(isValidOrderTransition('PLACED', 'DELIVERED'), false);
  assert.equal(isValidOrderTransition('DELIVERED', 'PREPARING'), false);
});

test('getAllowedPaymentModes unlocks ROOM_CHARGE strictly for hotel rooms', () => {
  assert.equal(getAllowedPaymentModes('TABLE').includes('ROOM_CHARGE'), false);
  assert.equal(getAllowedPaymentModes('ROOM').includes('ROOM_CHARGE'), true);
});

test('formatCountdown handles future and overdue timestamps', () => {
  const now = Date.UTC(2026, 11, 2, 12, 0, 0);
  const future = formatCountdown(new Date(now + 125_000).toISOString(), now);
  assert.equal(future.label, '02:05');
  assert.equal(future.isOverdue, false);

  const past = formatCountdown(new Date(now - 65_000).toISOString(), now);
  assert.equal(past.label, '+01:05');
  assert.equal(past.isOverdue, true);
});

test('isSafeImageUrl blocks javascript and data URIs while allowing local assets and https', () => {
  assert.equal(isSafeImageUrl('/src/assets/images/dish.jpg'), true);
  assert.equal(isSafeImageUrl('https://cdn.example.com/dish.jpg'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('data:text/html,<script>alert(1)</script>'), false);
});
