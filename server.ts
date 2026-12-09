import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { eq, isNull } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { staffUsers } from './src/db/schema.ts';
import {
  getOrCreateFirebaseStaff,
  hashPassword,
  requireStaffAuth,
  signStaffToken,
  toStaffDTO,
  verifyPassword,
  type StaffAuthRequest,
} from './src/server/auth.ts';
import {
  createCounterSettlement,
  createGuestPayment,
  createOrUpdateMenuItem,
  createServiceAlert,
  createStaffUser,
  createTableRoom,
  getAdminOverview,
  getCashierBillingData,
  getGuestSessionState,
  getKitchenQueue,
  getMenuCatalog,
  getPublicTablesRooms,
  getWaiterDashboardData,
  initGuestSession,
  placeGuestOrder,
  settlePaymentAndFreeLocation,
  toggleMenuItemAvailability,
  toggleStaffActive,
  updateAlertStatus,
  updateOrderStatus,
} from './src/server/posService.ts';
import { realtimeHub } from './src/server/wsHub.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

function sendRouteError(res: Response, error: unknown, fallback = 'Request failed') {
  if (error instanceof Error) {
    if (error.message === 'INVALID_QR') {
      return res.status(404).json({ error: 'Invalid or expired table/room QR code.' });
    }
    if (error.message === 'SESSION_NOT_FOUND') {
      return res.status(404).json({ error: 'Guest session not found.' });
    }
    if (error.message.startsWith('VALIDATION:')) {
      return res.status(400).json({ error: error.message.slice('VALIDATION:'.length) });
    }
    return res.status(500).json({ error: error.message || fallback });
  }
  return res.status(500).json({ error: fallback });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // =========================================================================
  // 1. PUBLIC QR GUEST ENDPOINTS (100% Zero-Login / Zero-Registration)
  // =========================================================================

  app.get('/api/public/qr/directory', async (_req: Request, res: Response) => {
    try {
      const locations = await getPublicTablesRooms();
      res.json({ locations });
    } catch (error) {
      sendRouteError(res, error, 'Failed to load venue directory');
    }
  });

  app.get('/api/public/qr/menu', async (_req: Request, res: Response) => {
    try {
      const catalog = await getMenuCatalog();
      res.json(catalog);
    } catch (error) {
      sendRouteError(res, error, 'Failed to load menu');
    }
  });

  app.post('/api/public/qr/session/init', async (req: Request, res: Response) => {
    try {
      const { code, token, existingSessionToken } = req.body as {
        code?: string;
        token?: string;
        existingSessionToken?: string;
      };
      if (!code || !token) {
        return res.status(400).json({ error: 'Table or room code and QR token are required.' });
      }
      const state = await initGuestSession(code, token, existingSessionToken);
      res.json(state);
    } catch (error) {
      sendRouteError(res, error, 'Failed to initialize QR session');
    }
  });

  app.get('/api/public/qr/session/:sessionToken', async (req: Request, res: Response) => {
    try {
      const state = await getGuestSessionState(req.params.sessionToken);
      res.json(state);
    } catch (error) {
      sendRouteError(res, error, 'Failed to load session');
    }
  });

  app.post('/api/public/qr/session/:sessionToken/orders', async (req: Request, res: Response) => {
    try {
      const { items } = req.body as {
        items?: Array<{ menuItemId: number; quantity: number; specialInstructions?: string }>;
      };
      const order = await placeGuestOrder(req.params.sessionToken, items || []);
      res.status(201).json(order);
    } catch (error) {
      sendRouteError(res, error, 'Failed to place order');
    }
  });

  app.post('/api/public/qr/session/:sessionToken/alerts', async (req: Request, res: Response) => {
    try {
      const { alertType, message } = req.body as {
        alertType?: 'CALL_WAITER' | 'REQUEST_BILL';
        message?: string;
      };
      const alert = await createServiceAlert(
        req.params.sessionToken,
        alertType || 'CALL_WAITER',
        message
      );
      res.status(201).json(alert);
    } catch (error) {
      sendRouteError(res, error, 'Failed to send service alert');
    }
  });

  app.post('/api/public/qr/session/:sessionToken/payments', async (req: Request, res: Response) => {
    try {
      const { paymentMode, channelDetail } = req.body as {
        paymentMode?: 'ONLINE' | 'OFFLINE_CASH' | 'OFFLINE_CARD' | 'ROOM_CHARGE';
        channelDetail?: string;
      };
      if (!paymentMode) {
        return res.status(400).json({ error: 'Payment mode is required.' });
      }
      const payment = await createGuestPayment(
        req.params.sessionToken,
        paymentMode,
        channelDetail
      );
      res.status(201).json(payment);
    } catch (error) {
      sendRouteError(res, error, 'Failed to process payment');
    }
  });

  // =========================================================================
  // 2. INTERNAL STAFF AUTHENTICATION (Email/Password JWT + Firebase Google)
  // =========================================================================

  app.get('/api/auth/status', async (_req: Request, res: Response) => {
    try {
      const rows = await db.select().from(staffUsers);
      const hasEnvPasscode = Boolean(
        process.env.STAFF_DEFAULT_PASSCODE &&
          process.env.STAFF_DEFAULT_PASSCODE.trim().length >= 8
      );
      const hasAnyPasswordHash = rows.some((r) => Boolean(r.passwordHash));
      const seededAccounts = rows
        .filter((r) => r.isActive)
        .map((r) => ({ name: r.name, email: r.email, role: r.role }));

      res.json({
        needsInitialSetup: !hasEnvPasscode && !hasAnyPasswordHash,
        seededAccounts,
      });
    } catch (error) {
      sendRouteError(res, error, 'Failed to check authentication status');
    }
  });

  app.post('/api/auth/setup', async (req: Request, res: Response) => {
    try {
      const hasEnvPasscode = Boolean(
        process.env.STAFF_DEFAULT_PASSCODE &&
          process.env.STAFF_DEFAULT_PASSCODE.trim().length >= 8
      );
      if (hasEnvPasscode) {
        return res.status(403).json({
          error: 'Staff access is managed by server environment configuration.',
        });
      }

      const existing = await db.select().from(staffUsers);
      if (existing.some((r) => Boolean(r.passwordHash))) {
        return res.status(409).json({
          error: 'Initial staff passcode has already been configured. Please sign in.',
        });
      }

      const { passcode, email } = req.body as { passcode?: string; email?: string };
      if (!passcode || passcode.length < 8) {
        return res
          .status(400)
          .json({ error: 'Staff passcode must be at least 8 characters long.' });
      }

      for (const account of existing) {
        await db
          .update(staffUsers)
          .set({ passwordHash: hashPassword(passcode) })
          .where(eq(staffUsers.id, account.id));
      }

      const targetEmail = (email || 'admin@aurelia.hotel').toLowerCase().trim();
      const targetRows = await db
        .select()
        .from(staffUsers)
        .where(eq(staffUsers.email, targetEmail))
        .limit(1);

      const userRow = targetRows[0] || existing[0];
      const user = toStaffDTO(userRow);
      const token = signStaffToken(user);

      res.status(201).json({ token, user });
    } catch (error) {
      sendRouteError(res, error, 'Failed to initialize staff passcode');
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const rows = await db
        .select()
        .from(staffUsers)
        .where(eq(staffUsers.email, email.trim().toLowerCase()))
        .limit(1);

      const account = rows[0];
      if (!account || !account.isActive) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const envPasscode = process.env.STAFF_DEFAULT_PASSCODE?.trim();
      let valid = false;

      if (envPasscode && envPasscode.length >= 8 && password === envPasscode) {
        valid = true;
      } else if (account.passwordHash) {
        valid = verifyPassword(password, account.passwordHash);
      } else {
        return res.status(409).json({
          error: 'Staff passcode has not been initialized yet. Complete first-run setup first.',
        });
      }

      if (!valid) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const user = toStaffDTO(account);
      const token = signStaffToken(user);
      res.json({ token, user });
    } catch (error) {
      sendRouteError(res, error, 'Sign in failed');
    }
  });

  app.post('/api/auth/firebase', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Missing Firebase ID token.' });
      }
      const idToken = authHeader.slice('Bearer '.length).trim();
      const decoded = await adminAuth.verifyIdToken(idToken);
      if (!decoded.email) {
        return res.status(400).json({ error: 'Google account must provide an email address.' });
      }

      const user = await getOrCreateFirebaseStaff(decoded.uid, decoded.email, decoded.name);
      if (!user.isActive) {
        return res.status(403).json({ error: 'This staff account is inactive.' });
      }
      const token = signStaffToken(user);
      res.json({ token, user });
    } catch (error) {
      console.error('Firebase token verification failed:', error);
      res.status(401).json({ error: 'Unable to verify Google Sign-In session.' });
    }
  });

  app.get('/api/auth/me', requireStaffAuth(), (req: StaffAuthRequest, res: Response) => {
    res.json({ user: req.staffUser });
  });

  // =========================================================================
  // 3. KITCHEN DISPLAY SYSTEM (KDS) — KITCHEN & ADMIN
  // =========================================================================

  app.get(
    '/api/kitchen/orders',
    requireStaffAuth(['KITCHEN']),
    async (_req: StaffAuthRequest, res: Response) => {
      try {
        const queue = await getKitchenQueue();
        res.json({ orders: queue });
      } catch (error) {
        sendRouteError(res, error, 'Failed to load kitchen queue');
      }
    }
  );

  app.patch(
    '/api/kitchen/orders/:orderId/status',
    requireStaffAuth(['KITCHEN']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const orderId = Number(req.params.orderId);
        const { status } = req.body as { status?: 'PREPARING' | 'READY' | 'CANCELLED' };
        if (!status || !['PREPARING', 'READY', 'CANCELLED'].includes(status)) {
          return res.status(400).json({ error: 'Kitchen can set PREPARING, READY, or CANCELLED.' });
        }
        const updated = await updateOrderStatus(orderId, status);
        res.json(updated);
      } catch (error) {
        sendRouteError(res, error, 'Failed to update kitchen ticket status');
      }
    }
  );

  // =========================================================================
  // 4. WAITER & ROOM SERVICE PORTAL — WAITER & ADMIN
  // =========================================================================

  app.get(
    '/api/waiter/feed',
    requireStaffAuth(['WAITER']),
    async (_req: StaffAuthRequest, res: Response) => {
      try {
        const feed = await getWaiterDashboardData();
        res.json(feed);
      } catch (error) {
        sendRouteError(res, error, 'Failed to load waiter service feed');
      }
    }
  );

  app.patch(
    '/api/waiter/orders/:orderId/deliver',
    requireStaffAuth(['WAITER']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const updated = await updateOrderStatus(Number(req.params.orderId), 'DELIVERED');
        res.json(updated);
      } catch (error) {
        sendRouteError(res, error, 'Failed to mark order delivered');
      }
    }
  );

  app.patch(
    '/api/waiter/alerts/:alertId',
    requireStaffAuth(['WAITER', 'CASHIER']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const { status } = req.body as { status?: 'ACKNOWLEDGED' | 'RESOLVED' };
        if (!status || !['ACKNOWLEDGED', 'RESOLVED'].includes(status)) {
          return res.status(400).json({ error: 'Alert status must be ACKNOWLEDGED or RESOLVED.' });
        }
        const updated = await updateAlertStatus(Number(req.params.alertId), status);
        res.json(updated);
      } catch (error) {
        sendRouteError(res, error, 'Failed to update service alert');
      }
    }
  );

  app.post(
    '/api/waiter/payments/:paymentId/confirm',
    requireStaffAuth(['WAITER', 'CASHIER']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const settled = await settlePaymentAndFreeLocation(Number(req.params.paymentId));
        res.json(settled);
      } catch (error) {
        sendRouteError(res, error, 'Failed to confirm payment');
      }
    }
  );

  // =========================================================================
  // 5. CASHIER & FRONT DESK BILLING — CASHIER & ADMIN
  // =========================================================================

  app.get(
    '/api/cashier/billing',
    requireStaffAuth(['CASHIER']),
    async (_req: StaffAuthRequest, res: Response) => {
      try {
        const data = await getCashierBillingData();
        res.json(data);
      } catch (error) {
        sendRouteError(res, error, 'Failed to load billing counter');
      }
    }
  );

  app.post(
    '/api/cashier/payments/:paymentId/confirm',
    requireStaffAuth(['CASHIER']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const settled = await settlePaymentAndFreeLocation(Number(req.params.paymentId));
        res.json(settled);
      } catch (error) {
        sendRouteError(res, error, 'Failed to confirm payment');
      }
    }
  );

  app.post(
    '/api/cashier/sessions/:sessionId/settle',
    requireStaffAuth(['CASHIER']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const { paymentMode } = req.body as {
          paymentMode?: 'OFFLINE_CASH' | 'OFFLINE_CARD' | 'ROOM_CHARGE';
        };
        const settled = await createCounterSettlement(
          Number(req.params.sessionId),
          paymentMode || 'OFFLINE_CASH'
        );
        res.json(settled);
      } catch (error) {
        sendRouteError(res, error, 'Failed to settle open check');
      }
    }
  );

  // =========================================================================
  // 6. ADMIN & MANAGER PORTAL — ADMIN ONLY
  // =========================================================================

  app.get(
    '/api/admin/overview',
    requireStaffAuth(['ADMIN']),
    async (_req: StaffAuthRequest, res: Response) => {
      try {
        const data = await getAdminOverview();
        res.json(data);
      } catch (error) {
        sendRouteError(res, error, 'Failed to load admin overview');
      }
    }
  );

  app.post(
    '/api/admin/locations',
    requireStaffAuth(['ADMIN']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const created = await createTableRoom(req.body);
        res.status(201).json(created);
      } catch (error) {
        sendRouteError(res, error, 'Failed to create table or room');
      }
    }
  );

  app.post(
    '/api/admin/menu-items',
    requireStaffAuth(['ADMIN']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const saved = await createOrUpdateMenuItem(req.body);
        res.status(201).json(saved);
      } catch (error) {
        sendRouteError(res, error, 'Failed to save menu item');
      }
    }
  );

  app.put(
    '/api/admin/menu-items/:id',
    requireStaffAuth(['ADMIN']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const saved = await createOrUpdateMenuItem({
          ...req.body,
          id: Number(req.params.id),
        });
        res.json(saved);
      } catch (error) {
        sendRouteError(res, error, 'Failed to update menu item');
      }
    }
  );

  app.patch(
    '/api/admin/menu-items/:id/availability',
    requireStaffAuth(['ADMIN', 'KITCHEN']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const { isAvailable } = req.body as { isAvailable?: boolean };
        const updated = await toggleMenuItemAvailability(
          Number(req.params.id),
          Boolean(isAvailable)
        );
        res.json(updated);
      } catch (error) {
        sendRouteError(res, error, 'Failed to toggle stock availability');
      }
    }
  );

  app.post(
    '/api/admin/staff',
    requireStaffAuth(['ADMIN']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const created = await createStaffUser(req.body);
        res.status(201).json(created);
      } catch (error) {
        sendRouteError(res, error, 'Failed to create staff user');
      }
    }
  );

  app.patch(
    '/api/admin/staff/:id/active',
    requireStaffAuth(['ADMIN']),
    async (req: StaffAuthRequest, res: Response) => {
      try {
        const { isActive } = req.body as { isActive?: boolean };
        const updated = await toggleStaffActive(Number(req.params.id), Boolean(isActive));
        res.json(updated);
      } catch (error) {
        sendRouteError(res, error, 'Failed to update staff member');
      }
    }
  );

  // Health probe (no DB queries on startup)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // Ensure null-password check helper doesn't leave unused import warning
  void isNull;

  // =========================================================================
  // 7. VITE DEV MIDDLEWARE / STATIC PRODUCTION SPA
  // =========================================================================

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  realtimeHub.attach(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Aurelia POS server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
