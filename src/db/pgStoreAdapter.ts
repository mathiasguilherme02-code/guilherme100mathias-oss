import crypto from 'crypto';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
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
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, any>;
  }
  return {};
}

function mapClientRowToDoc(row: typeof clients.$inferSelect): Record<string, any> {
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
  } catch (error) {
    console.error(`PostgreSQL readAll failed for ${collectionPath}:`, error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

async function readSingleDoc(docPath: string): Promise<Record<string, any> | null> {
  const parts = docPath.split('/').filter(Boolean);
  try {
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
          const dadosObj = normalizeJsonDados(finalPayload.dados);
          const arquivosArr = Array.isArray(finalPayload.arquivos)
            ? finalPayload.arquivos
            : Array.isArray(dadosObj.arquivos)
              ? dadosObj.arquivos
              : [];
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
  } catch (error) {
    console.error(`PostgreSQL writeSingleDoc failed for ${docPath}:`, error);
    throw new Error('Database write failed. Please try again later.', { cause: error });
  }
}

async function deleteSingleDoc(docPath: string): Promise<void> {
  const parts = docPath.split('/').filter(Boolean);
  try {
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
      let rows = await readAllCollectionDocs(collectionPath);

      if (filters.length > 0) {
        rows = rows.filter((row) =>
          filters.every((f) => {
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

export function createCloudSqlDbAdapter() {
  return {
    isCloudSql: true,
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
