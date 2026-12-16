import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

type DrizzleDb = NodePgDatabase<typeof schema>;

declare global {
  var _postgresPool: Pool | undefined;
  var _drizzleDb: DrizzleDb | undefined;
  var _postgresResetPromise: Promise<void> | undefined;
}

export const isCloudSqlConfigured = (): boolean => {
  return Boolean(
    process.env.SQL_HOST &&
      process.env.SQL_USER &&
      process.env.SQL_DB_NAME,
  );
};

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const pool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 5000,
    });

    pool.on('error', (err) => {
      console.warn('Idle PostgreSQL pool client error (recovering automatically):', err?.message || err);
    });

    global._postgresPool = pool;
  }
  return global._postgresPool;
};

export const getDb = (): DrizzleDb => {
  const pool = createPool();
  if (!global._drizzleDb) {
    global._drizzleDb = drizzle(pool, { schema });
  }
  return global._drizzleDb;
};

export const resetPool = async (): Promise<void> => {
  if (global._postgresResetPromise) {
    return global._postgresResetPromise;
  }
  global._postgresResetPromise = (async () => {
    const oldPool = global._postgresPool;
    global._postgresPool = undefined;
    global._drizzleDb = undefined;
    if (oldPool) {
      await oldPool.end().catch(() => {});
    }
  })().finally(() => {
    global._postgresResetPromise = undefined;
  });
  return global._postgresResetPromise;
};

export const db: DrizzleDb = new Proxy({} as DrizzleDb, {
  get(_target, prop, receiver) {
    const target = getDb() as any;
    const value = Reflect.get(target, prop, receiver);
    return typeof value === 'function' ? value.bind(target) : value;
  },
});

