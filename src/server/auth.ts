import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { staffUsers } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { StaffRole, StaffUserDTO } from '../types/pos.ts';

const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export interface StaffAuthRequest extends Request {
  staffUser?: StaffUserDTO;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signStaffToken(user: StaffUserDTO): string {
  return jwt.sign(
    {
      sub: String(user.id),
      email: user.email,
      role: user.role,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

export function toStaffDTO(row: typeof staffUsers.$inferSelect): StaffUserDTO {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as StaffRole,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getOrCreateFirebaseStaff(
  uid: string,
  email: string,
  displayName?: string
): Promise<StaffUserDTO> {
  try {
    const existingByUid = await db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.uid, uid))
      .limit(1);
    if (existingByUid[0]) {
      return toStaffDTO(existingByUid[0]);
    }

    const existingByEmail = await db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.email, email.toLowerCase()))
      .limit(1);

    if (existingByEmail[0]) {
      const updated = await db
        .update(staffUsers)
        .set({ uid })
        .where(eq(staffUsers.id, existingByEmail[0].id))
        .returning();
      return toStaffDTO(updated[0]);
    }

    const inserted = await db
      .insert(staffUsers)
      .values({
        uid,
        name: displayName?.trim() || email.split('@')[0],
        email: email.toLowerCase(),
        role: 'ADMIN',
        isActive: true,
      })
      .onConflictDoUpdate({
        target: staffUsers.uid,
        set: { email: email.toLowerCase() },
      })
      .returning();

    return toStaffDTO(inserted[0]);
  } catch (error) {
    console.error('Database query failed during Firebase staff sync:', error);
    throw new Error('Authentication synchronization failed. Please try again.', {
      cause: error,
    });
  }
}

export function requireStaffAuth(allowedRoles?: StaffRole[]) {
  return async (req: StaffAuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return res.status(401).json({ error: 'Missing bearer token' });
    }

    let staffUser: StaffUserDTO | null = null;

    // 1. Try internal Spring-compatible staff JWT verification
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { sub?: string };
      if (decoded?.sub) {
        const staffId = Number(decoded.sub);
        if (Number.isInteger(staffId) && staffId > 0) {
          const rows = await db
            .select()
            .from(staffUsers)
            .where(eq(staffUsers.id, staffId))
            .limit(1);
          if (rows[0] && rows[0].isActive) {
            staffUser = toStaffDTO(rows[0]);
          }
        }
      }
    } catch {
      // Fall through to Firebase ID token verification
    }

    // 2. Fallback to Firebase Auth Google Sign-In ID token verification
    if (!staffUser) {
      try {
        const decodedFirebase = await adminAuth.verifyIdToken(token);
        if (decodedFirebase.email) {
          staffUser = await getOrCreateFirebaseStaff(
            decodedFirebase.uid,
            decodedFirebase.email,
            decodedFirebase.name
          );
        }
      } catch {
        return res.status(401).json({ error: 'Invalid or expired staff token' });
      }
    }

    if (!staffUser || !staffUser.isActive) {
      return res.status(403).json({ error: 'Staff account is inactive or not found' });
    }

    if (
      allowedRoles &&
      allowedRoles.length > 0 &&
      staffUser.role !== 'ADMIN' &&
      !allowedRoles.includes(staffUser.role)
    ) {
      return res
        .status(403)
        .json({ error: `Role ${staffUser.role} is not permitted for this station` });
    }

    req.staffUser = staffUser;
    next();
  };
}
