import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  // eslint-disable-next-line no-var
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 15000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      // Cloud SQL Developer Edition scales to zero when idle and terminates idle
      // sockets with PostgreSQL code 57P01/57P02/57P03 or ECONNRESET. pg.Pool
      // automatically discards the closed client and reconnects lazily on the next query.
      const isExpectedIdleDisconnect =
        err.code === '57P01' ||
        err.code === '57P02' ||
        err.code === '57P03' ||
        err.code === 'ECONNRESET' ||
        /terminating connection due to administrator command/i.test(err.message);

      if (isExpectedIdleDisconnect) {
        return;
      }
      console.warn('Idle SQL pool client closed:', err.message);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
