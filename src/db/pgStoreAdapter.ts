import crypto from 'crypto';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { createPool, db, resetPool } from './index.ts';
import {
  adminTransactions,
  appSettings,
  auditHistory,
  chatMessages,
  chats,
  clients,
  produtos,
  pushSentLogs,
  pushSubscriptions,
  whatsappScheduleLogs,
} from './schema.ts';

const TRANSIENT_PG_CODES = new Set([
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '53300',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENOTFOUND',
]);

const TRANSIENT_PG_MSG_RE =
  /connection terminated|connection closed|connection ended|socket hang up|econnreset|etimedout|epipe|econnrefused|broken pipe|terminating connection|server closed the connection|cannot_connect_now|admin_shutdown|crash_shutdown|too many clients|client has encountered a connection error|the database system is starting up/i;

function isTransientPgConnectionError(err: unknown): boolean {
  let cur: any = err;
  for (let depth = 0; depth < 5 && cur; depth++) {
    const code = typeof cur?.code === 'string' ? cur.code : '';
    const msg = typeof cur?.message === 'string' ? cur.message : '';
    if (code && TRANSIENT_PG_CODES.has(code)) return true;
    if (msg && TRANSIENT_PG_MSG_RE.test(msg)) return true;
    cur = cur?.cause || cur?.originalError || null;
  }
  return false;
}

async function withPgRetry<T>(
  opLabel: string,
  fn: () => Promise<T>,
  maxAttempts = 4,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientPgConnectionError(error) || attempt >= maxAttempts) {
        throw error;
      }
      if (attempt >= 2) {
        await resetPool().catch(() => {});
      }
      const delayMs = 150 * attempt + Math.floor(Math.random() * 100);
      console.warn(
        `[PG Retry ${attempt}/${maxAttempts - 1}] Transient error in ${opLabel}, retrying in ${delayMs}ms:`,
        (error as any)?.cause?.message || (error as any)?.message || error,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export const PG_INCREMENT_KEY = '__pgIncrement';

export function makePgIncrement(n: number) {
  return { [PG_INCREMENT_KEY]: n };
}

function isPgIncrement(val: unknown): val is { [PG_INCREMENT_KEY]: number } {
  return Boolean(
    val &&
      typeof val === 'object' &&
      PG_INCREMENT_KEY in val &&
      typeof (val as any)[PG_INCREMENT_KEY] === 'number',
  );
}

function normalizeJsonDados(raw: unknown): Record<string, any> {
  let obj: Record<string, any> = {};
  if (!raw) return obj;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      obj = {};
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = { ...(raw as Record<string, any>) };
  }
  return obj;
}

function stripArquivosFromDados(dadosObj: Record<string, any>): Record<string, any> {
  if (!dadosObj || !('arquivos' in dadosObj)) return dadosObj;
  const { arquivos: _ignored, ...rest } = dadosObj;
  return rest;
}

function mapClientRowToDoc(row: {
  id: string;
  cpf: string;
  nomeCompleto: string;
  dataCadastro: string;
  dataAtualizacaoDados?: string | null;
  fichaVisualizada: boolean;
  arquivos?: any[] | unknown;
  dados: Record<string, any> | unknown;
}): Record<string, any> {
  const docObj: Record<string, any> = {
    id: row.id,
    cpf: row.cpf,
    nomeCompleto: row.nomeCompleto,
    dataCadastro: row.dataCadastro,
    fichaVisualizada: row.fichaVisualizada,
    arquivos: Array.isArray(row.arquivos) ? row.arquivos : [],
    dados: row.dados && typeof row.dados === 'object' ? row.dados : {},
  };
  if (row.dataAtualizacaoDados) {
    docObj.dataAtualizacaoDados = row.dataAtualizacaoDados;
  }
  return docObj;
}

function mapProdutoRowToDoc(row: typeof produtos.$inferSelect): Record<string, any> {
  return {
    id: row.id,
    nome: row.nome,
    descricao: row.descricao,
    preco: row.preco,
    precoOferta: row.precoOferta,
    imagemUrl: row.imagemUrl,
  };
}

function mapChatRowToDoc(row: typeof chats.$inferSelect): Record<string, any> {
  return {
    id: row.clientId,
    clientName: row.clientName,
    lastMessage: row.lastMessage,
    lastMessageTimestamp: row.lastMessageTimestamp,
    lastSender: row.lastSender,
    unreadAdmin: row.unreadAdmin,
    unreadClient: row.unreadClient,
  };
}

function mapChatMessageRowToDoc(row: typeof chatMessages.$inferSelect): Record<string, any> {
  return {
    id: row.id,
    sender: row.sender,
    text: row.text,
    timestamp: row.timestamp,
    read: row.read,
  };
}

interface FilterClause {
  field: string;
  op: string;
  value: any;
}

interface OrderClause {
  field: string;
  dir: string;
}

function buildDocSnapshot(id: string, data: Record<string, any> | null, refObj: any) {
  return {
    id,
    exists: data !== null,
    ref: refObj,
    data: () => (data ? { ...data } : undefined),
  };
}

function buildQuerySnapshot(docsList: Array<{ id: string; data: Record<string, any>; ref: any }>) {
  const mapped = docsList.map((item) => ({
    id: item.id,
    exists: true,
    ref: item.ref,
    data: () => ({ ...item.data }),
  }));
  return {
    docs: mapped,
    empty: mapped.length === 0,
    size: mapped.length,
    forEach: (cb: (doc: any) => void) => mapped.forEach(cb),
  };
}

async function readAllCollectionDocs(collectionPath: string): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const parts = collectionPath.split('/').filter(Boolean);
  try {
    return await withPgRetry(`readAll(${collectionPath})`, async () => {
      if (parts.length === 1) {
        const name = parts[0];
        switch (name) {
          case 'produtos': {
          const rows = await db.select().from(produtos);
          return rows.map((r) => ({ id: r.id, data: mapProdutoRowToDoc(r) }));
        }
        case 'clients': {
          const rows = await db.select().from(clients);
          return rows.map((r) => ({ id: r.id, data: mapClientRowToDoc(r) }));
        }
        case 'chats': {
          const rows = await db.select().from(chats);
          return rows.map((r) => ({ id: r.clientId, data: mapChatRowToDoc(r) }));
        }
        case 'whatsapp_schedule_logs': {
          const rows = await db.select().from(whatsappScheduleLogs);
          return rows.map((r) => ({ id: r.id, data: { ...(r.data || {}), id: r.id } }));
        }
        case 'audit_history': {
          const rows = await db.select().from(auditHistory);
          return rows.map((r) => ({ id: r.id, data: { ...(r.data || {}), id: r.id } }));
        }
        case 'push_subscriptions': {
          const rows = await db.select().from(pushSubscriptions);
          return rows.map((r) => ({ id: r.id, data: { ...(r.data || {}), id: r.id } }));
        }
        case 'push_sent_logs': {
          const rows = await db.select().from(pushSentLogs);
          return rows.map((r) => ({
            id: r.id,
            data: { id: r.id, dateISO: r.dateISO, sentAt: r.sentAt },
          }));
        }
        case 'admin_settings':
        case 'public_settings': {
          const rows = await db.select().from(appSettings);
          const prefix = `${name}/`;
          return rows
            .filter((r) => r.docKey.startsWith(prefix))
            .map((r) => ({
              id: r.docKey.slice(prefix.length),
              data: r.data && typeof r.data === 'object' ? r.data : {},
            }));
        }
        case 'admin_transactions': {
          const rows = await db.select().from(adminTransactions);
          return rows.map((r) => ({ id: r.id, data: { ...(r.data || {}), id: r.id } }));
        }
        default:
          return [];
      }
    }

    if (parts.length === 3 && parts[0] === 'chats' && parts[2] === 'messages') {
      const clientId = parts[1];
      const rows = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.clientId, clientId))
        .orderBy(asc(chatMessages.timestamp));
      return rows.map((r) => ({ id: r.id, data: mapChatMessageRowToDoc(r) }));
    }

      return [];
    });
  } catch (error) {
    console.error(`PostgreSQL readAll failed for ${collectionPath}:`, error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

async function readSingleDoc(docPath: string): Promise<Record<string, any> | null> {
  const parts = docPath.split('/').filter(Boolean);
  try {
    return await withPgRetry(`readSingleDoc(${docPath})`, async () => {
      if (parts.length === 2) {
        const [col, id] = parts;
        switch (col) {
          case 'produtos': {
          const rows = await db.select().from(produtos).where(eq(produtos.id, id));
          return rows[0] ? mapProdutoRowToDoc(rows[0]) : null;
        }
        case 'clients': {
          const rows = await db.select().from(clients).where(eq(clients.id, id));
          return rows[0] ? mapClientRowToDoc(rows[0]) : null;
        }
        case 'chats': {
          const rows = await db.select().from(chats).where(eq(chats.clientId, id));
          return rows[0] ? mapChatRowToDoc(rows[0]) : null;
        }
        case 'whatsapp_schedule_logs': {
          const rows = await db
            .select()
            .from(whatsappScheduleLogs)
            .where(eq(whatsappScheduleLogs.id, id));
          return rows[0] ? { ...(rows[0].data || {}), id: rows[0].id } : null;
        }
        case 'audit_history': {
          const rows = await db.select().from(auditHistory).where(eq(auditHistory.id, id));
          return rows[0] ? { ...(rows[0].data || {}), id: rows[0].id } : null;
        }
        case 'push_subscriptions': {
          const rows = await db
            .select()
            .from(pushSubscriptions)
            .where(eq(pushSubscriptions.id, id));
          return rows[0] ? { ...(rows[0].data || {}), id: rows[0].id } : null;
        }
        case 'push_sent_logs': {
          const rows = await db.select().from(pushSentLogs).where(eq(pushSentLogs.id, id));
          return rows[0]
            ? { id: rows[0].id, dateISO: rows[0].dateISO, sentAt: rows[0].sentAt }
            : null;
        }
        case 'admin_settings':
        case 'public_settings': {
          const rows = await db
            .select()
            .from(appSettings)
            .where(eq(appSettings.docKey, `${col}/${id}`));
          return rows[0] ? (rows[0].data && typeof rows[0].data === 'object' ? rows[0].data : {}) : null;
        }
        case 'admin_transactions': {
          const rows = await db
            .select()
            .from(adminTransactions)
            .where(eq(adminTransactions.id, id));
          return rows[0] ? { ...(rows[0].data || {}), id: rows[0].id } : null;
        }
        default:
          return null;
      }
    }

    if (parts.length === 4 && parts[0] === 'chats' && parts[2] === 'messages') {
      const [, , , msgId] = parts;
      const rows = await db.select().from(chatMessages).where(eq(chatMessages.id, msgId));
      return rows[0] ? mapChatMessageRowToDoc(rows[0]) : null;
    }

      return null;
    });
  } catch (error) {
    console.error(`PostgreSQL readSingleDoc failed for ${docPath}:`, error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

function applyFieldUpdates(
  base: Record<string, any>,
  patch: Record<string, any>,
): Record<string, any> {
  const next = { ...base };
  for (const key of Object.keys(patch || {})) {
    const val = patch[key];
    if (val === undefined) continue;
    if (isPgIncrement(val)) {
      const cur = Number(next[key] || 0);
      next[key] = (Number.isFinite(cur) ? cur : 0) + val[PG_INCREMENT_KEY];
    } else {
      next[key] = val;
    }
  }
  return next;
}

async function writeSingleDoc(
  docPath: string,
  rawData: Record<string, any>,
  mode: 'replace' | 'merge' | 'update',
): Promise<void> {
  const parts = docPath.split('/').filter(Boolean);
  try {
    let existing: Record<string, any> | null = null;
    if (mode === 'merge' || mode === 'update') {
      existing = await readSingleDoc(docPath);
    }
    if (mode === 'update' && !existing) {
      throw new Error(`Document ${docPath} not found for update`);
    }
    const finalPayload =
      mode === 'replace'
        ? applyFieldUpdates({}, rawData)
        : applyFieldUpdates(existing || {}, rawData);

    await withPgRetry(`writeSingleDoc(${docPath})`, async () => {
      if (parts.length === 2) {
        const [col, id] = parts;
        switch (col) {
        case 'produtos': {
          const values = {
            id,
            nome: String(finalPayload.nome || ''),
            descricao: String(finalPayload.descricao || ''),
            preco: String(finalPayload.preco ?? ''),
            precoOferta: String(finalPayload.precoOferta ?? ''),
            imagemUrl: String(finalPayload.imagemUrl || ''),
            updatedAt: new Date(),
          };
          await db
            .insert(produtos)
            .values(values)
            .onConflictDoUpdate({
              target: produtos.id,
              set: {
                nome: values.nome,
                descricao: values.descricao,
                preco: values.preco,
                precoOferta: values.precoOferta,
                imagemUrl: values.imagemUrl,
                updatedAt: values.updatedAt,
              },
            });
          return;
        }
        case 'clients': {
          const rawDadosObj = normalizeJsonDados(finalPayload.dados);
          const arquivosArr = Array.isArray(finalPayload.arquivos)
            ? finalPayload.arquivos
            : Array.isArray(rawDadosObj.arquivos)
              ? rawDadosObj.arquivos
              : [];
          const dadosObj = stripArquivosFromDados(rawDadosObj);
          const values = {
            id,
            cpf: String(finalPayload.cpf || dadosObj.cpf || ''),
            nomeCompleto: String(
              finalPayload.nomeCompleto ||
                dadosObj.nomeCompleto ||
                (id === 'admin-transactions' ? 'Admin Transactions' : 'Cliente'),
            ),
            dataCadastro: String(finalPayload.dataCadastro || dadosObj.dataCadastro || ''),
            dataAtualizacaoDados: String(
              finalPayload.dataAtualizacaoDados || dadosObj.dataAtualizacaoDados || '',
            ),
            fichaVisualizada: Boolean(
              finalPayload.fichaVisualizada ?? dadosObj.fichaVisualizada ?? false,
            ),
            arquivos: arquivosArr,
            dados: dadosObj,
            updatedAt: new Date(),
          };
          await db
            .insert(clients)
            .values(values)
            .onConflictDoUpdate({
              target: clients.id,
              set: {
                cpf: values.cpf,
                nomeCompleto: values.nomeCompleto,
                dataCadastro: values.dataCadastro,
                dataAtualizacaoDados: values.dataAtualizacaoDados,
                fichaVisualizada: values.fichaVisualizada,
                arquivos: values.arquivos,
                dados: values.dados,
                updatedAt: values.updatedAt,
              },
            });
          return;
        }
        case 'chats': {
          const values = {
            clientId: id,
            clientName: String(finalPayload.clientName || ''),
            lastMessage: String(finalPayload.lastMessage || ''),
            lastMessageTimestamp: String(finalPayload.lastMessageTimestamp || ''),
            lastSender: String(finalPayload.lastSender || 'client'),
            unreadAdmin: Number(finalPayload.unreadAdmin || 0),
            unreadClient: Number(finalPayload.unreadClient || 0),
            updatedAt: new Date(),
          };
          await db
            .insert(chats)
            .values(values)
            .onConflictDoUpdate({
              target: chats.clientId,
              set: {
                clientName: values.clientName,
                lastMessage: values.lastMessage,
                lastMessageTimestamp: values.lastMessageTimestamp,
                lastSender: values.lastSender,
                unreadAdmin: values.unreadAdmin,
                unreadClient: values.unreadClient,
                updatedAt: values.updatedAt,
              },
            });
          return;
        }
        case 'whatsapp_schedule_logs': {
          const values = {
            id,
            clientId: String(finalPayload.clientId || ''),
            status: String(finalPayload.status || 'pending'),
            dateISO: String(finalPayload.dateISO || ''),
            data: { ...finalPayload, id },
            updatedAt: new Date(),
          };
          await db
            .insert(whatsappScheduleLogs)
            .values(values)
            .onConflictDoUpdate({
              target: whatsappScheduleLogs.id,
              set: {
                clientId: values.clientId,
                status: values.status,
                dateISO: values.dateISO,
                data: values.data,
                updatedAt: values.updatedAt,
              },
            });
          return;
        }
        case 'audit_history': {
          const values = {
            id,
            type: String(finalPayload.type || ''),
            clientId: String(finalPayload.clientId || ''),
            timestamp: String(finalPayload.timestamp || new Date().toISOString()),
            data: { ...finalPayload, id },
          };
          await db
            .insert(auditHistory)
            .values(values)
            .onConflictDoUpdate({
              target: auditHistory.id,
              set: {
                type: values.type,
                clientId: values.clientId,
                timestamp: values.timestamp,
                data: values.data,
              },
            });
          return;
        }
        case 'push_subscriptions': {
          const values = {
            id,
            endpoint: String(finalPayload.endpoint || ''),
            data: { ...finalPayload, id },
            updatedAt: new Date(),
          };
          await db
            .insert(pushSubscriptions)
            .values(values)
            .onConflictDoUpdate({
              target: pushSubscriptions.id,
              set: {
                endpoint: values.endpoint,
                data: values.data,
                updatedAt: values.updatedAt,
              },
            });
          return;
        }
        case 'push_sent_logs': {
          const values = {
            id,
            dateISO: String(finalPayload.dateISO || ''),
            sentAt: String(finalPayload.sentAt || new Date().toISOString()),
          };
          await db
            .insert(pushSentLogs)
            .values(values)
            .onConflictDoUpdate({
              target: pushSentLogs.id,
              set: {
                dateISO: values.dateISO,
                sentAt: values.sentAt,
              },
            });
          return;
        }
        case 'admin_settings':
        case 'public_settings': {
          const docKey = `${col}/${id}`;
          await db
            .insert(appSettings)
            .values({
              docKey,
              data: finalPayload,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: appSettings.docKey,
              set: {
                data: finalPayload,
                updatedAt: new Date(),
              },
            });
          return;
        }
        case 'admin_transactions': {
          await db
            .insert(adminTransactions)
            .values({
              id,
              data: { ...finalPayload, id },
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: adminTransactions.id,
              set: {
                data: { ...finalPayload, id },
                updatedAt: new Date(),
              },
            });
          return;
        }
      }
    }

    if (parts.length === 4 && parts[0] === 'chats' && parts[2] === 'messages') {
      const clientId = parts[1];
      const msgId = parts[3];
      await db
        .insert(chats)
        .values({
          clientId,
          clientName: '',
          lastMessage: String(finalPayload.text || ''),
          lastMessageTimestamp: String(finalPayload.timestamp || new Date().toISOString()),
          lastSender: String(finalPayload.sender || 'client'),
          unreadAdmin: 0,
          unreadClient: 0,
          updatedAt: new Date(),
        })
        .onConflictDoNothing({ target: chats.clientId });

      const msgValues = {
        id: msgId,
        clientId,
        sender: String(finalPayload.sender || 'client'),
        text: String(finalPayload.text || ''),
        timestamp: String(finalPayload.timestamp || new Date().toISOString()),
        read: Boolean(finalPayload.read ?? false),
      };
      await db
        .insert(chatMessages)
        .values(msgValues)
        .onConflictDoUpdate({
          target: chatMessages.id,
          set: {
            sender: msgValues.sender,
            text: msgValues.text,
            timestamp: msgValues.timestamp,
            read: msgValues.read,
          },
        });
      }
    });
  } catch (error) {
    console.error(`PostgreSQL writeSingleDoc failed for ${docPath}:`, error);
    throw new Error('Database write failed. Please try again later.', { cause: error });
  }
}

async function deleteSingleDoc(docPath: string): Promise<void> {
  const parts = docPath.split('/').filter(Boolean);
  try {
    await withPgRetry(`deleteSingleDoc(${docPath})`, async () => {
      if (parts.length === 2) {
        const [col, id] = parts;
        switch (col) {
        case 'produtos':
          await db.delete(produtos).where(eq(produtos.id, id));
          return;
        case 'clients':
          await db.delete(clients).where(eq(clients.id, id));
          return;
        case 'chats':
          await db.delete(chats).where(eq(chats.clientId, id));
          return;
        case 'whatsapp_schedule_logs':
          await db.delete(whatsappScheduleLogs).where(eq(whatsappScheduleLogs.id, id));
          return;
        case 'audit_history':
          await db.delete(auditHistory).where(eq(auditHistory.id, id));
          return;
        case 'push_subscriptions':
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
          return;
        case 'push_sent_logs':
          await db.delete(pushSentLogs).where(eq(pushSentLogs.id, id));
          return;
        case 'admin_settings':
        case 'public_settings':
          await db.delete(appSettings).where(eq(appSettings.docKey, `${col}/${id}`));
          return;
        case 'admin_transactions':
          await db.delete(adminTransactions).where(eq(adminTransactions.id, id));
          return;
      }
    }

    if (parts.length === 4 && parts[0] === 'chats' && parts[2] === 'messages') {
      const msgId = parts[3];
      await db.delete(chatMessages).where(eq(chatMessages.id, msgId));
      }
    });
  } catch (error) {
    console.error(`PostgreSQL deleteSingleDoc failed for ${docPath}:`, error);
    throw new Error('Database delete failed. Please try again later.', { cause: error });
  }
}

function createDocRef(docPath: string) {
  const parts = docPath.split('/').filter(Boolean);
  const id = parts[parts.length - 1] || '';
  const refObj: any = {
    id,
    path: docPath,
    get: async () => {
      const data = await readSingleDoc(docPath);
      return buildDocSnapshot(id, data, refObj);
    },
    set: async (data: Record<string, any>, opts?: { merge?: boolean }) => {
      await writeSingleDoc(docPath, data, opts?.merge ? 'merge' : 'replace');
    },
    update: async (data: Record<string, any>) => {
      await writeSingleDoc(docPath, data, 'update');
    },
    delete: async () => {
      await deleteSingleDoc(docPath);
    },
    collection: (sub: string) => createCollectionRef(`${docPath}/${sub}`),
  };
  return refObj;
}

function createCollectionRef(
  collectionPath: string,
  filters: FilterClause[] = [],
  orders: OrderClause[] = [],
  limitCount: number | null = null,
) {
  return {
    path: collectionPath,
    doc: (id?: string) => createDocRef(`${collectionPath}/${id || crypto.randomUUID()}`),
    where: (field: string, op: string, value: any) =>
      createCollectionRef(
        collectionPath,
        [...filters, { field, op, value }],
        orders,
        limitCount,
      ),
    orderBy: (field: string, dir: string = 'asc') =>
      createCollectionRef(
        collectionPath,
        filters,
        [...orders, { field, dir }],
        limitCount,
      ),
    limit: (n: number) => createCollectionRef(collectionPath, filters, orders, n),
    add: async (data: Record<string, any>) => {
      const newId = crypto.randomUUID();
      const refObj = createDocRef(`${collectionPath}/${newId}`);
      await refObj.set(data);
      return refObj;
    },
    get: async () => {
      const parts = collectionPath.split('/').filter(Boolean);
      const remainingFilters: FilterClause[] = [...filters];
      let rows: Array<{ id: string; data: Record<string, any> }> | null = null;

      // Push down indexed / top-level equality filters directly to PostgreSQL
      if (parts.length === 1 && parts[0] === 'clients' && filters.length > 0) {
        const cpfFilter = filters.find((f) => f.field === 'cpf' && f.op === '==');
        if (cpfFilter) {
          const matched = await withPgRetry('query(clients.cpf)', () =>
            db.select().from(clients).where(eq(clients.cpf, String(cpfFilter.value ?? ''))),
          );
          rows = matched.map((r) => ({ id: r.id, data: mapClientRowToDoc(r) }));
        }
      } else if (parts.length === 1 && parts[0] === 'push_sent_logs' && filters.length > 0) {
        const dateFilter = filters.find((f) => f.field === 'dateISO' && f.op === '==');
        if (dateFilter) {
          const matched = await withPgRetry('query(push_sent_logs.dateISO)', () =>
            db.select().from(pushSentLogs).where(eq(pushSentLogs.dateISO, String(dateFilter.value ?? ''))),
          );
          rows = matched.map((r) => ({
            id: r.id,
            data: { id: r.id, dateISO: r.dateISO, sentAt: r.sentAt },
          }));
        }
      } else if (parts.length === 1 && parts[0] === 'whatsapp_schedule_logs' && filters.length > 0) {
        const dateFilter = filters.find((f) => f.field === 'dateISO' && f.op === '==');
        const statusFilter = filters.find((f) => f.field === 'status' && f.op === '==');
        const conds: any[] = [];
        if (dateFilter) conds.push(eq(whatsappScheduleLogs.dateISO, String(dateFilter.value ?? '')));
        if (statusFilter) conds.push(eq(whatsappScheduleLogs.status, String(statusFilter.value ?? '')));
        if (conds.length > 0) {
          const matched = await withPgRetry('query(whatsapp_schedule_logs)', () =>
            db
              .select()
              .from(whatsappScheduleLogs)
              .where(conds.length === 1 ? conds[0] : and(...conds)),
          );
          rows = matched.map((r) => ({ id: r.id, data: { ...(r.data || {}), id: r.id } }));
        }
      } else if (parts.length === 3 && parts[0] === 'chats' && parts[2] === 'messages') {
        const clientId = parts[1];
        const senderFilter = filters.find((f) => f.field === 'sender' && f.op === '==');
        const readFilter = filters.find((f) => f.field === 'read' && f.op === '==');
        const conds: any[] = [eq(chatMessages.clientId, clientId)];
        if (senderFilter) conds.push(eq(chatMessages.sender, String(senderFilter.value ?? '')));
        if (readFilter) conds.push(eq(chatMessages.read, Boolean(readFilter.value)));
        const matched = await withPgRetry(`query(chats/${clientId}/messages)`, () =>
          db
            .select()
            .from(chatMessages)
            .where(conds.length === 1 ? conds[0] : and(...conds))
            .orderBy(asc(chatMessages.timestamp)),
        );
        rows = matched.map((r) => ({ id: r.id, data: mapChatMessageRowToDoc(r) }));
      }

      if (rows === null) {
        rows = await readAllCollectionDocs(collectionPath);
      }

      if (remainingFilters.length > 0) {
        rows = rows.filter((row) =>
          remainingFilters.every((f) => {
            const val = row.data[f.field];
            if (f.op === '==') return val === f.value;
            if (f.op === '!=') return val !== f.value;
            if (f.op === '>') return val > f.value;
            if (f.op === '>=') return val >= f.value;
            if (f.op === '<') return val < f.value;
            if (f.op === '<=') return val <= f.value;
            if (f.op === 'in' && Array.isArray(f.value)) return f.value.includes(val);
            return true;
          }),
        );
      }

      if (orders.length > 0) {
        rows = [...rows].sort((a, b) => {
          for (const o of orders) {
            const av = a.data[o.field];
            const bv = b.data[o.field];
            if (av === bv) continue;
            const cmp = av < bv ? -1 : 1;
            return o.dir === 'desc' ? -cmp : cmp;
          }
          return 0;
        });
      }

      if (limitCount !== null && limitCount >= 0) {
        rows = rows.slice(0, limitCount);
      }

      return buildQuerySnapshot(
        rows.map((r) => ({
          id: r.id,
          data: r.data,
          ref: createDocRef(`${collectionPath}/${r.id}`),
        })),
      );
    },
  };
}

async function readClientsLightweight(): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const res = await withPgRetry('readClientsLightweight', () =>
    createPool().query(`
    SELECT
      id,
      cpf,
      nome_completo,
      data_cadastro,
      data_atualizacao_dados,
      ficha_visualizada,
      (dados - 'arquivos') AS dados,
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_strip_nulls(
              jsonb_build_object(
                'name', elem->>'name',
                'type', elem->>'type',
                'categoria', elem->>'categoria',
                'category', elem->>'category',
                'hasAttachment', (COALESCE(elem->>'url', '') <> '' OR COALESCE(elem->>'preview', '') <> ''),
                'url', CASE WHEN COALESCE(elem->>'url', '') LIKE 'http%' THEN elem->>'url' ELSE NULL END
              )
            )
          )
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(arquivos) = 'array' THEN arquivos ELSE '[]'::jsonb END
          ) AS elem
        ),
        '[]'::jsonb
      ) AS arquivos_meta
    FROM clients
  `),
  );
  return res.rows.map((r: any) => ({
    id: r.id,
    data: mapClientRowToDoc({
      id: r.id,
      cpf: r.cpf,
      nomeCompleto: r.nome_completo,
      dataCadastro: r.data_cadastro,
      dataAtualizacaoDados: r.data_atualizacao_dados,
      fichaVisualizada: Boolean(r.ficha_visualizada),
      arquivos: Array.isArray(r.arquivos_meta) ? r.arquivos_meta : [],
      dados: r.dados && typeof r.dados === 'object' ? r.dados : {},
    }),
  }));
}

async function readSingleClientLightweight(id: string): Promise<Record<string, any> | null> {
  const res = await withPgRetry(`readSingleClientLightweight(${id})`, () =>
    createPool().query(
    `
    SELECT
      id,
      cpf,
      nome_completo,
      data_cadastro,
      data_atualizacao_dados,
      ficha_visualizada,
      (dados - 'arquivos') AS dados,
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_strip_nulls(
              jsonb_build_object(
                'name', elem->>'name',
                'type', elem->>'type',
                'categoria', elem->>'categoria',
                'category', elem->>'category',
                'hasAttachment', (COALESCE(elem->>'url', '') <> '' OR COALESCE(elem->>'preview', '') <> ''),
                'url', CASE WHEN COALESCE(elem->>'url', '') LIKE 'http%' THEN elem->>'url' ELSE NULL END
              )
            )
          )
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(arquivos) = 'array' THEN arquivos ELSE '[]'::jsonb END
          ) AS elem
        ),
        '[]'::jsonb
      ) AS arquivos_meta
    FROM clients
    WHERE id = $1
    LIMIT 1
    `,
    [id],
  ),
  );
  const r = res.rows[0];
  if (!r) return null;
  return mapClientRowToDoc({
    id: r.id,
    cpf: r.cpf,
    nomeCompleto: r.nome_completo,
    dataCadastro: r.data_cadastro,
    dataAtualizacaoDados: r.data_atualizacao_dados,
    fichaVisualizada: Boolean(r.ficha_visualizada),
    arquivos: Array.isArray(r.arquivos_meta) ? r.arquivos_meta : [],
    dados: r.dados && typeof r.dados === 'object' ? r.dados : {},
  });
}

async function writeClientDocPreserveArquivos(
  id: string,
  payload: Record<string, any>,
): Promise<boolean> {
  const rawDadosObj = normalizeJsonDados(payload.dados);
  const dadosObj = stripArquivosFromDados(rawDadosObj);
  const cpfVal = String(payload.cpf || dadosObj.cpf || '');
  const nomeVal = String(
    payload.nomeCompleto ||
      dadosObj.nomeCompleto ||
      (id === 'admin-transactions' ? 'Admin Transactions' : 'Cliente'),
  );
  const dataCadVal = String(payload.dataCadastro || dadosObj.dataCadastro || '');
  const dataAtuVal = String(
    payload.dataAtualizacaoDados || dadosObj.dataAtualizacaoDados || '',
  );
  const fichaVal = Boolean(
    payload.fichaVisualizada ?? dadosObj.fichaVisualizada ?? false,
  );

  const updated = await withPgRetry(`writeClientDocPreserveArquivos(${id})`, () =>
    db
      .update(clients)
      .set({
        cpf: cpfVal,
        nomeCompleto: nomeVal,
        dataCadastro: dataCadVal,
        dataAtualizacaoDados: dataAtuVal,
        fichaVisualizada: fichaVal,
        dados: dadosObj,
        updatedAt: new Date(),
      })
      .where(eq(clients.id, id))
      .returning({ id: clients.id }),
  );

  return updated.length > 0;
}

async function fastConfirmClientDataUpdateInPg(
  id: string,
  nowISO: string,
): Promise<Record<string, any> | null> {
  const res = await withPgRetry(`fastConfirmClientDataUpdateInPg(${id})`, () =>
    createPool().query(
    `
    UPDATE clients
    SET
      data_atualizacao_dados = $1,
      dados = jsonb_set(COALESCE(dados, '{}'::jsonb) - 'arquivos', '{dataAtualizacaoDados}', to_jsonb($1::text), true),
      updated_at = NOW()
    WHERE id = $2
    RETURNING
      id,
      cpf,
      nome_completo,
      data_cadastro,
      data_atualizacao_dados,
      ficha_visualizada,
      (dados - 'arquivos') AS dados
    `,
    [nowISO, id],
  ),
  );
  const r = res.rows[0];
  if (!r) return null;
  return mapClientRowToDoc({
    id: r.id,
    cpf: r.cpf,
    nomeCompleto: r.nome_completo,
    dataCadastro: r.data_cadastro,
    dataAtualizacaoDados: r.data_atualizacao_dados,
    fichaVisualizada: Boolean(r.ficha_visualizada),
    arquivos: [],
    dados: r.dados && typeof r.dados === 'object' ? r.dados : {},
  });
}

async function fastMarkClientFichaViewedInPg(id: string): Promise<boolean> {
  const updated = await withPgRetry(`fastMarkClientFichaViewedInPg(${id})`, () =>
    db
      .update(clients)
      .set({
        fichaVisualizada: true,
        dados: sql`jsonb_set(COALESCE(${clients.dados}, '{}'::jsonb) - 'arquivos', '{fichaVisualizada}', 'true'::jsonb, true)`,
        updatedAt: new Date(),
      })
      .where(eq(clients.id, id))
      .returning({ id: clients.id }),
  );
  return updated.length > 0;
}

async function runClientDbMaintenance(): Promise<void> {
  try {
    await withPgRetry('runClientDbMaintenance.indexes', () =>
      createPool().query(`
      CREATE INDEX IF NOT EXISTS clients_cpf_idx ON clients (cpf);
      CREATE INDEX IF NOT EXISTS chat_messages_client_id_idx ON chat_messages (client_id);
      CREATE INDEX IF NOT EXISTS whatsapp_schedule_logs_date_idx ON whatsapp_schedule_logs (date_iso);
      CREATE INDEX IF NOT EXISTS push_sent_logs_date_idx ON push_sent_logs (date_iso);
    `),
    );
  } catch {
    // App DB role may not own tables in managed Cloud SQL; ignore index creation errors
  }
  // Remove duplicated arquivos from dados JSONB while preserving arquivos column if empty
  await withPgRetry('runClientDbMaintenance.cleanup', () =>
    createPool().query(`
    UPDATE clients
    SET
      arquivos = CASE
        WHEN jsonb_array_length(COALESCE(arquivos, '[]'::jsonb)) = 0
         AND jsonb_typeof(dados->'arquivos') = 'array'
        THEN dados->'arquivos'
        ELSE arquivos
      END,
      dados = dados - 'arquivos'
    WHERE dados ? 'arquivos';
  `),
  );
}

export function createCloudSqlDbAdapter() {
  return {
    isCloudSql: true,
    readClientsLightweight,
    readSingleClientLightweight,
    writeClientDocPreserveArquivos,
    fastConfirmClientDataUpdate: fastConfirmClientDataUpdateInPg,
    fastMarkClientFichaViewed: fastMarkClientFichaViewedInPg,
    runClientDbMaintenance,
    collection: (pathSegment: string) => createCollectionRef(pathSegment),
    doc: (docPath: string) => createDocRef(docPath),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        set: (docRef: any, data: Record<string, any>, opts?: { merge?: boolean }) => {
          ops.push(() => docRef.set(data, opts));
        },
        update: (docRef: any, data: Record<string, any>) => {
          ops.push(() => docRef.update(data));
        },
        delete: (docRef: any) => {
          ops.push(() => docRef.delete());
        },
        commit: async () => {
          for (const op of ops) {
            await op();
          }
        },
      };
    },
  };
}

export { clients, produtos, appSettings, chats, chatMessages, desc, eq };
