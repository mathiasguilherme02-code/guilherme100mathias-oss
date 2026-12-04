import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadString } from 'firebase/storage';
import {
  firebaseAuth,
  firebaseStorage,
  firestoreDb,
  handleFirestoreError,
  isAuthorizedAdminUser,
  OperationType,
} from '../firebase';
import {
  DEFAULT_AUTO_SCHEDULE_CONFIG,
  DEFAULT_WHATSAPP_TEMPLATES,
  evaluateAutoScheduleNotifications,
  getBrazilTimeHHMM,
  getBrazilTodayISO,
  normalizeAutoScheduleConfig,
} from './whatsappReminders';
import { DEFAULT_FERIADOS_CONFIG, normalizeFeriadosConfig } from './holidays';
import {
  DEFAULT_NEW_CLIENT_ALERT_CONFIG,
  DEFAULT_PUSH_CONFIG,
  DEFAULT_QUIET_HOURS_CONFIG,
  normalizeNewClientAlertConfig,
  normalizePushConfig,
  normalizeQuietHoursConfig,
} from './pushNotifications';
import { DEFAULT_DATA_UPDATE_TEMPLATE } from './clientDataUpdateReminders';
import {
  DEFAULT_BUSINESS_HOURS_CONFIG,
  normalizeBusinessHoursConfig,
} from './businessHours';
import {
  DEFAULT_PROMISE_REMINDER_TEMPLATE,
  normalizePaymentPromiseReminders,
} from './paymentPromiseReminders';

let bridgeInstalled = false;
let cachedHasServerDb: boolean | null = null;
let lastSysinfoCheckAt = 0;
const SYSINFO_TTL_MS = 15000;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sanitizeForFirestore(obj: any): any {
  if (obj === undefined) return null;
  if (obj === null) return null;
  if (Array.isArray(obj)) return obj.map(sanitizeForFirestore);
  if (typeof obj === 'object') {
    const out: Record<string, any> = {};
    for (const key of Object.keys(obj)) {
      if (obj[key] !== undefined) {
        out[key] = sanitizeForFirestore(obj[key]);
      }
    }
    return out;
  }
  return obj;
}

function normalizeCpfDigits(value: any): string {
  return String(value || '').replace(/\D/g, '');
}

function mergeClientDocData(id: string, data: any): any {
  let dadosObj: any = {};
  if (data?.dados) {
    if (typeof data.dados === 'string') {
      try {
        dadosObj = JSON.parse(data.dados);
      } catch {
        dadosObj = {};
      }
    } else if (typeof data.dados === 'object') {
      dadosObj = data.dados;
    }
  }
  const merged = { ...dadosObj, ...data, id };
  delete merged.dados;
  return merged;
}

function sanitizeClientForList(c: any): any {
  const shallow = { ...c };
  if (Array.isArray(shallow.arquivos)) {
    shallow.arquivos = shallow.arquivos.map((a: any) => {
      if (typeof a === 'string') {
        return a.startsWith('data:') ? { name: 'Comprovante', type: 'image/jpeg' } : a;
      }
      if (a && typeof a === 'object') {
        const { url, preview, ...rest } = a;
        return {
          ...rest,
          url: typeof url === 'string' && url.startsWith('http') ? url : undefined,
          hasAttachment: !!(url || preview),
        };
      }
      return a;
    });
  }
  return shallow;
}

function buildDefaultSettings() {
  return {
    taxaJuros: '40',
    taxaAtrasoDia: '8',
    tipoTaxa: 'mensal',
    diasLembreteAntecipado: '3',
    msgLembreteAVencer: DEFAULT_WHATSAPP_TEMPLATES.msgLembreteAVencer,
    msgLembretePreVencimento: DEFAULT_WHATSAPP_TEMPLATES.msgLembretePreVencimento,
    msgLembreteVenceHoje: DEFAULT_WHATSAPP_TEMPLATES.msgLembreteVenceHoje,
    msgLembreteCongelado: DEFAULT_WHATSAPP_TEMPLATES.msgLembreteCongelado,
    msgLembreteConfirmacao: DEFAULT_WHATSAPP_TEMPLATES.msgLembreteConfirmacao,
    msgLembreteVencido: DEFAULT_WHATSAPP_TEMPLATES.msgLembreteVencido,
    msgLembreteRecadastro: DEFAULT_DATA_UPDATE_TEMPLATE,
    msgLembretePromessaPagamento: DEFAULT_PROMISE_REMINDER_TEMPLATE,
    paymentPromiseReminders: [] as any[],
    msgTelefones: {} as Record<string, string>,
    customWhatsAppTemplates: [] as any[],
    whatsappAppMode: 'auto',
    autoScheduleConfig: { ...DEFAULT_AUTO_SCHEDULE_CONFIG },
    feriadosConfig: { ...DEFAULT_FERIADOS_CONFIG },
    businessHoursConfig: { ...DEFAULT_BUSINESS_HOURS_CONFIG },
    pushConfig: { ...DEFAULT_PUSH_CONFIG },
    newClientAlertConfig: { ...DEFAULT_NEW_CLIENT_ALERT_CONFIG },
    quietHoursConfig: { ...DEFAULT_QUIET_HOURS_CONFIG },
  };
}

function normalizeLoadedSettings(raw: any) {
  const defaults = buildDefaultSettings();
  const data = raw || {};
  return {
    ...defaults,
    ...data,
    autoScheduleConfig: normalizeAutoScheduleConfig(data.autoScheduleConfig),
    feriadosConfig: normalizeFeriadosConfig(data.feriadosConfig),
    businessHoursConfig: normalizeBusinessHoursConfig(data.businessHoursConfig),
    pushConfig: normalizePushConfig(data.pushConfig),
    newClientAlertConfig: normalizeNewClientAlertConfig(data.newClientAlertConfig),
    quietHoursConfig: normalizeQuietHoursConfig(data.quietHoursConfig),
    paymentPromiseReminders: normalizePaymentPromiseReminders(data.paymentPromiseReminders),
  };
}

function pickPublicSettings(data: any) {
  return {
    taxaJuros: data?.taxaJuros ?? '40',
    taxaAtrasoDia: data?.taxaAtrasoDia ?? '8',
    tipoTaxa: data?.tipoTaxa ?? 'mensal',
    diasLembreteAntecipado: data?.diasLembreteAntecipado ?? '3',
    feriadosConfig: normalizeFeriadosConfig(data?.feriadosConfig),
  };
}

async function uploadDataUrlIfNeeded(dataUrl: string, storagePath: string): Promise<string> {
  if (!dataUrl.startsWith('data:')) return dataUrl;
  try {
    const fileRef = storageRef(firebaseStorage, storagePath);
    await uploadString(fileRef, dataUrl, 'data_url');
    return await getDownloadURL(fileRef);
  } catch (e) {
    console.warn('Storage upload skipped/failed, keeping inline payload if within limit:', e);
    return dataUrl;
  }
}

async function processClientFilesClientSide(client: any): Promise<any> {
  const copy = { ...client };
  if (Array.isArray(copy.arquivos)) {
    for (let i = 0; i < copy.arquivos.length; i++) {
      const f = copy.arquivos[i];
      if (f && typeof f === 'object' && typeof f.url === 'string' && f.url.startsWith('data:')) {
        const safeName = String(f.name || `arquivo_${i}`).replace(/[^a-zA-Z0-9._-]/g, '_');
        f.url = await uploadDataUrlIfNeeded(
          f.url,
          `clientes/${copy.cpf || 'sem_cpf'}/${Date.now()}_${i}_${safeName}`,
        );
      }
    }
  }
  return copy;
}

function isAdminAuthenticated(): boolean {
  return isAuthorizedAdminUser(firebaseAuth.currentUser);
}

function parseJsonBody(init?: RequestInit): any {
  if (!init?.body || typeof init.body !== 'string') return {};
  try {
    return JSON.parse(init.body);
  } catch {
    return {};
  }
}

async function handleFirestoreApiRequest(
  rawUrl: string,
  init: RequestInit | undefined,
): Promise<Response> {
  const method = String(init?.method || 'GET').toUpperCase();
  const parsedUrl = new URL(rawUrl, window.location.origin);
  const pathname = parsedUrl.pathname;

  // --- ADMIN AUTH ---
  if (pathname === '/api/admin/auth-status' && method === 'GET') {
    return jsonResponse({
      needsSetup: false,
      clientSdkMode: true,
      firebaseAdminSignedIn: isAdminAuthenticated(),
      firebaseAdminEmail: firebaseAuth.currentUser?.email || null,
    });
  }

  if (pathname === '/api/admin/login' && method === 'POST') {
    if (isAdminAuthenticated()) {
      return jsonResponse({ token: '__FIREBASE_ADMIN__' });
    }
    return jsonResponse(
      {
        error:
          'No link publicado, clique no botão "Entrar com Google (Admin)" para acessar o banco de dados com segurança.',
      },
      401,
    );
  }

  if (pathname === '/api/sse-ticket' && method === 'GET') {
    return jsonResponse({ ticket: null, disabled: true });
  }

  // --- PRODUTOS ---
  if (pathname === '/api/produtos' && method === 'GET') {
    try {
      const snap = await getDocs(collection(firestoreDb, 'produtos'));
      const produtos = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      return jsonResponse(produtos);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'produtos');
    }
  }

  if (pathname === '/api/produtos' && method === 'POST') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const body = parseJsonBody(init);
    let imagemUrl = typeof body.imagemUrl === 'string' ? body.imagemUrl : '';
    if (imagemUrl.startsWith('data:')) {
      imagemUrl = await uploadDataUrlIfNeeded(imagemUrl, `produtos/${Date.now()}_imagem`);
    }
    const produtoPayload: Record<string, string> = {
      nome: String(body.nome || '').trim() || 'Produto',
    };
    if (body.descricao != null) produtoPayload.descricao = String(body.descricao);
    if (body.preco != null && String(body.preco) !== '') produtoPayload.preco = String(body.preco);
    if (body.precoOferta != null && String(body.precoOferta) !== '') {
      produtoPayload.precoOferta = String(body.precoOferta);
    }
    if (imagemUrl) produtoPayload.imagemUrl = imagemUrl;
    try {
      const docRef = await addDoc(collection(firestoreDb, 'produtos'), produtoPayload);
      return jsonResponse({ id: docRef.id, ...produtoPayload });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'produtos');
    }
  }

  if (pathname.startsWith('/api/produtos/') && (method === 'PUT' || method === 'DELETE')) {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const id = decodeURIComponent(pathname.slice('/api/produtos/'.length));
    if (method === 'DELETE') {
      try {
        await deleteDoc(doc(firestoreDb, 'produtos', id));
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `produtos/${id}`);
      }
    }
    const body = parseJsonBody(init);
    let imagemUrl = typeof body.imagemUrl === 'string' ? body.imagemUrl : '';
    if (imagemUrl.startsWith('data:')) {
      imagemUrl = await uploadDataUrlIfNeeded(imagemUrl, `produtos/${Date.now()}_imagem`);
    }
    const produtoPayload: Record<string, string> = {
      id,
      nome: String(body.nome || '').trim() || 'Produto',
    };
    if (body.descricao != null) produtoPayload.descricao = String(body.descricao);
    if (body.preco != null && String(body.preco) !== '') produtoPayload.preco = String(body.preco);
    if (body.precoOferta != null && String(body.precoOferta) !== '') {
      produtoPayload.precoOferta = String(body.precoOferta);
    }
    if (imagemUrl) produtoPayload.imagemUrl = imagemUrl;
    try {
      await setDoc(doc(firestoreDb, 'produtos', id), produtoPayload, { merge: true });
      return jsonResponse(produtoPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `produtos/${id}`);
    }
  }

  // --- SETTINGS ---
  if (pathname === '/api/settings' && method === 'GET') {
    if (isAdminAuthenticated()) {
      try {
        const snap = await getDoc(doc(firestoreDb, 'admin_settings', '1'));
        return jsonResponse(normalizeLoadedSettings(snap.exists() ? snap.data() : null));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'admin_settings/1');
      }
    }
    try {
      const pubSnap = await getDoc(doc(firestoreDb, 'public_settings', '1'));
      return jsonResponse(pickPublicSettings(pubSnap.exists() ? pubSnap.data() : null));
    } catch {
      return jsonResponse(pickPublicSettings(null));
    }
  }

  if (pathname === '/api/settings' && method === 'PUT') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const body = parseJsonBody(init);
    try {
      const currentSnap = await getDoc(doc(firestoreDb, 'admin_settings', '1'));
      const current = normalizeLoadedSettings(currentSnap.exists() ? currentSnap.data() : null);
      const merged = normalizeLoadedSettings({ ...current, ...body });
      const { adminCredential: _ignore, ...safePayload } = merged as any;
      await setDoc(
        doc(firestoreDb, 'admin_settings', '1'),
        sanitizeForFirestore(safePayload),
        { merge: true },
      );
      await setDoc(
        doc(firestoreDb, 'public_settings', '1'),
        sanitizeForFirestore({
          ...pickPublicSettings(merged),
          updatedAt: new Date().toISOString(),
        }),
        { merge: true },
      );
      return jsonResponse({ success: true, refreshedQueueCount: 0 });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'admin_settings/1');
    }
  }

  // --- CLIENTS ---
  if (pathname === '/api/clients' && method === 'GET') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    try {
      const snap = await getDocs(collection(firestoreDb, 'clients'));
      const parsed = snap.docs
        .map((d) => sanitizeClientForList(mergeClientDocData(d.id, d.data())))
        .sort(
          (a: any, b: any) =>
            new Date(b.dataCadastro || 0).getTime() - new Date(a.dataCadastro || 0).getTime(),
        );
      return jsonResponse(parsed);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'clients');
    }
  }

  if (pathname === '/api/clients' && method === 'POST') {
    const isAdminUser = isAdminAuthenticated();
    const body = parseJsonBody(init);
    const cpfDigits = normalizeCpfDigits(body.cpf);
    if (!cpfDigits || !body.nomeCompleto) {
      return jsonResponse({ error: 'Nome e CPF são obrigatórios' }, 400);
    }
    const safeId =
      isAdminUser && typeof body.id === 'string' && body.id.trim()
        ? body.id.trim().replace(/[^a-zA-Z0-9_-]/g, '')
        : `${cpfDigits}_${Date.now()}`;
    let dataCadastro = typeof body.dataCadastro === 'string' && body.dataCadastro.trim()
      ? body.dataCadastro.trim()
      : new Date().toISOString();
    if (dataCadastro.includes('/')) {
      const p = dataCadastro.split('/');
      if (p.length === 3) dataCadastro = `${p[2]}-${p[1]}-${p[0]}`;
    }

    const sanitizedBody = { ...body, cpf: cpfDigits, id: safeId };
    if (!isAdminUser && Array.isArray(sanitizedBody.simulacoes)) {
      sanitizedBody.simulacoes = sanitizedBody.simulacoes.map((sim: any) => {
        if (!sim || typeof sim !== 'object') return sim;
        const copySim = { ...sim };
        if (copySim.status === 'aprovado') copySim.status = 'pendente';
        delete copySim.clientAccepted;
        return copySim;
      });
    }

    const processed = isAdminUser
      ? await processClientFilesClientSide(sanitizedBody)
      : sanitizedBody;
    const topFields = new Set(['id', 'nomeCompleto', 'cpf', 'dataCadastro', 'dataAtualizacaoDados', 'fichaVisualizada', 'arquivos']);
    const dados: Record<string, any> = {};
    const finalDoc: Record<string, any> = {
      id: safeId,
      nomeCompleto: String(processed.nomeCompleto).trim().slice(0, 300),
      cpf: cpfDigits,
      dataCadastro: String(dataCadastro).slice(0, 64),
    };
    for (const k of Object.keys(processed)) {
      const val = processed[k];
      if (val === undefined || val === null) continue;
      if (topFields.has(k)) {
        if (k === 'fichaVisualizada') {
          if (isAdminUser && typeof val === 'boolean') finalDoc[k] = val;
        } else if (k === 'arquivos') {
          if (Array.isArray(val)) finalDoc[k] = val;
        } else if (k === 'dataAtualizacaoDados') {
          if (typeof val === 'string' && val.trim()) finalDoc[k] = val.trim().slice(0, 64);
        }
      } else {
        dados[k] = val;
      }
    }
    finalDoc.dados = dados;
    try {
      await setDoc(doc(firestoreDb, 'clients', safeId), sanitizeForFirestore(finalDoc));
      return jsonResponse({ success: true, id: safeId }, 201);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `clients/${safeId}`);
    }
  }

  if (pathname === '/api/clients/login' && method === 'POST') {
    return jsonResponse(
      {
        error:
          'Portal do cliente requer conexão do servidor ao banco de dados (configure FIREBASE_SERVICE_ACCOUNT ou IAM no projeto).',
      },
      503,
    );
  }

  if (pathname.startsWith('/api/clients/')) {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const rest = pathname.slice('/api/clients/'.length);

    if (rest.endsWith('/confirm-data-update') && method === 'POST') {
      const id = decodeURIComponent(rest.slice(0, -'/confirm-data-update'.length));
      const nowISO = new Date().toISOString();
      try {
        const snap = await getDoc(doc(firestoreDb, 'clients', id));
        if (!snap.exists()) return jsonResponse({ error: 'Cliente não encontrado' }, 404);
        const merged = mergeClientDocData(snap.id, snap.data());
        const topFields = new Set(['id', 'nomeCompleto', 'cpf', 'dataCadastro', 'dataAtualizacaoDados', 'fichaVisualizada', 'arquivos']);
        const dados: Record<string, any> = {};
        const finalDoc: Record<string, any> = {
          id,
          nomeCompleto: String(merged.nomeCompleto || 'Cliente').slice(0, 300),
          cpf: normalizeCpfDigits(merged.cpf) || id,
          dataAtualizacaoDados: nowISO,
        };
        for (const k of Object.keys(merged)) {
          if (k === 'dataAtualizacaoDados') continue;
          const val = merged[k];
          if (val === undefined || val === null) continue;
          if (topFields.has(k)) {
            if (k === 'fichaVisualizada' && typeof val !== 'boolean') continue;
            if (k === 'arquivos' && !Array.isArray(val)) continue;
            if (k === 'dataCadastro' && (typeof val !== 'string' || !val.trim())) continue;
            finalDoc[k] = val;
          } else {
            dados[k] = val;
          }
        }
        dados.dataAtualizacaoDados = nowISO;
        finalDoc.dados = dados;
        await setDoc(doc(firestoreDb, 'clients', id), sanitizeForFirestore(finalDoc));
        return jsonResponse({ success: true, dataAtualizacaoDados: nowISO });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `clients/${id}`);
      }
    }

    if (rest.endsWith('/view-ficha') && method === 'POST') {
      const id = decodeURIComponent(rest.slice(0, -'/view-ficha'.length));
      try {
        const snap = await getDoc(doc(firestoreDb, 'clients', id));
        if (!snap.exists()) return jsonResponse({ error: 'Cliente não encontrado' }, 404);
        const raw = snap.data();
        await setDoc(
          doc(firestoreDb, 'clients', id),
          {
            ...raw,
            fichaVisualizada: true,
          },
          { merge: true },
        );
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `clients/${id}`);
      }
    }

    if (rest.endsWith('/restore') && method === 'POST') {
      const id = decodeURIComponent(rest.slice(0, -'/restore'.length));
      const body = parseJsonBody(init);
      const topFields = new Set(['id', 'nomeCompleto', 'cpf', 'dataCadastro', 'dataAtualizacaoDados', 'fichaVisualizada', 'arquivos']);
      const dados: Record<string, any> = {};
      const finalDoc: Record<string, any> = {
        id,
        nomeCompleto: String(body.nomeCompleto || 'Cliente').slice(0, 300),
        cpf: normalizeCpfDigits(body.cpf) || id,
      };
      for (const k of Object.keys(body)) {
        const val = body[k];
        if (val === undefined || val === null) continue;
        if (topFields.has(k)) {
          if (k === 'fichaVisualizada' && typeof val !== 'boolean') continue;
          if (k === 'arquivos' && !Array.isArray(val)) continue;
          if ((k === 'dataCadastro' || k === 'dataAtualizacaoDados') && (typeof val !== 'string' || !val.trim())) continue;
          finalDoc[k] = val;
        } else {
          dados[k] = val;
        }
      }
      finalDoc.dados = dados;
      try {
        await setDoc(doc(firestoreDb, 'clients', id), sanitizeForFirestore(finalDoc));
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `clients/${id}`);
      }
    }

    const id = decodeURIComponent(rest);
    if (method === 'GET') {
      try {
        const snap = await getDoc(doc(firestoreDb, 'clients', id));
        if (!snap.exists()) return jsonResponse({ error: 'Cliente não encontrado' }, 404);
        return jsonResponse(mergeClientDocData(snap.id, snap.data()));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `clients/${id}`);
      }
    }

    if (method === 'PUT') {
      const body = parseJsonBody(init);
      try {
        const docRef = doc(firestoreDb, 'clients', id);
        const existingSnap = await getDoc(docRef);
        const existingMerged = existingSnap.exists()
          ? mergeClientDocData(existingSnap.id, existingSnap.data())
          : {};
        let client = { ...body };
        if (client.cpf) client.cpf = normalizeCpfDigits(client.cpf);
        const existingArquivos = Array.isArray(existingMerged.arquivos)
          ? existingMerged.arquivos
          : [];
        if (!Array.isArray(client.arquivos) || client.arquivos.length === 0) {
          if (existingArquivos.length > 0) client.arquivos = existingArquivos;
        } else if (existingArquivos.length > 0) {
          client.arquivos = client.arquivos.map((item: any, idx: number) => {
            if (item && typeof item === 'object' && item.hasAttachment && !item.url && !item.preview) {
              const matched =
                existingArquivos.find((ex: any) => ex && typeof ex === 'object' && ex.name && ex.name === item.name) ||
                existingArquivos[idx];
              if (matched) return matched;
            }
            return item;
          });
        }
        client = await processClientFilesClientSide(client);
        if (typeof client.dataCadastro === 'string' && client.dataCadastro.includes('/')) {
          const p = client.dataCadastro.split('/');
          if (p.length === 3) client.dataCadastro = `${p[2]}-${p[1]}-${p[0]}`;
        }
        const topFields = new Set(['id', 'nomeCompleto', 'cpf', 'dataCadastro', 'dataAtualizacaoDados', 'fichaVisualizada', 'arquivos']);
        const dados: Record<string, any> = {};
        const finalDoc: Record<string, any> = {
          id,
          nomeCompleto: String(client.nomeCompleto || existingMerged.nomeCompleto || 'Cliente').slice(0, 300),
          cpf: normalizeCpfDigits(client.cpf || existingMerged.cpf || id) || id,
        };
        for (const k of Object.keys(client)) {
          const val = client[k];
          if (val === undefined || val === null) continue;
          if (topFields.has(k)) {
            if (k === 'fichaVisualizada' && typeof val !== 'boolean') continue;
            if (k === 'arquivos' && !Array.isArray(val)) continue;
            if ((k === 'dataCadastro' || k === 'dataAtualizacaoDados') && (typeof val !== 'string' || !val.trim())) continue;
            finalDoc[k] = val;
          } else {
            dados[k] = val;
          }
        }
        finalDoc.dados = dados;
        await setDoc(docRef, sanitizeForFirestore(finalDoc));
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `clients/${id}`);
      }
    }

    if (method === 'DELETE') {
      try {
        await deleteDoc(doc(firestoreDb, 'clients', id));
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `clients/${id}`);
      }
    }
  }

  // --- CHATS ---
  if (pathname === '/api/chats' && method === 'GET') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    try {
      const snap = await getDocs(collection(firestoreDb, 'chats'));
      const chats = snap.docs
        .map((d) => ({ id: d.id, clientId: d.id, ...d.data() }))
        .sort((a: any, b: any) =>
          String(b.lastMessageTimestamp || '').localeCompare(String(a.lastMessageTimestamp || '')),
        );
      return jsonResponse(chats);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'chats');
    }
  }

  if (pathname.startsWith('/api/chat/')) {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const rest = pathname.slice('/api/chat/'.length);

    if (rest.endsWith('/read') && method === 'PUT') {
      const clientId = decodeURIComponent(rest.slice(0, -'/read'.length));
      try {
        await setDoc(doc(firestoreDb, 'chats', clientId), { unreadAdmin: 0 }, { merge: true });
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `chats/${clientId}`);
      }
    }

    const msgMatch = rest.match(/^([^/]+)\/messages\/([^/]+)(\/restore)?$/);
    if (msgMatch) {
      const clientId = decodeURIComponent(msgMatch[1]);
      const messageId = decodeURIComponent(msgMatch[2]);
      const isRestore = Boolean(msgMatch[3]);
      if (method === 'DELETE') {
        try {
          await deleteDoc(doc(firestoreDb, 'chats', clientId, 'messages', messageId));
          return jsonResponse({ success: true });
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `chats/${clientId}/messages/${messageId}`);
        }
      }
      if (isRestore && method === 'POST') {
        const body = parseJsonBody(init);
        try {
          await setDoc(
            doc(firestoreDb, 'chats', clientId, 'messages', messageId),
            sanitizeForFirestore(body),
          );
          return jsonResponse({ success: true });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `chats/${clientId}/messages/${messageId}`);
        }
      }
    }

    if (rest.endsWith('/restore') && method === 'POST') {
      const clientId = decodeURIComponent(rest.slice(0, -'/restore'.length));
      const body = parseJsonBody(init);
      try {
        const { messages, ...chatMeta } = body || {};
        await setDoc(doc(firestoreDb, 'chats', clientId), sanitizeForFirestore(chatMeta));
        if (Array.isArray(messages)) {
          for (const msg of messages) {
            if (msg?.id) {
              const { id: msgId, ...msgData } = msg;
              await setDoc(
                doc(firestoreDb, 'chats', clientId, 'messages', String(msgId)),
                sanitizeForFirestore(msgData),
              );
            }
          }
        }
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `chats/${clientId}`);
      }
    }

    const clientId = decodeURIComponent(rest);
    if (method === 'GET') {
      try {
        const q = query(
          collection(firestoreDb, 'chats', clientId, 'messages'),
          orderBy('timestamp', 'asc'),
        );
        const snap = await getDocs(q);
        return jsonResponse(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `chats/${clientId}/messages`);
      }
    }

    if (method === 'POST') {
      const body = parseJsonBody(init);
      const timestamp = new Date().toISOString();
      const message = {
        sender: 'admin',
        text: String(body.text || ''),
        timestamp,
        read: false,
      };
      try {
        const msgRef = await addDoc(collection(firestoreDb, 'chats', clientId, 'messages'), message);
        await setDoc(
          doc(firestoreDb, 'chats', clientId),
          sanitizeForFirestore({
            ...(body.clientName ? { clientName: String(body.clientName) } : {}),
            lastMessage: message.text,
            lastMessageTimestamp: timestamp,
            lastSender: 'admin',
            unreadClient: 1,
          }),
          { merge: true },
        );
        return jsonResponse({ ...message, id: msgRef.id });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `chats/${clientId}/messages`);
      }
    }

    if (method === 'DELETE') {
      try {
        const msgsSnap = await getDocs(collection(firestoreDb, 'chats', clientId, 'messages'));
        for (const m of msgsSnap.docs) {
          await deleteDoc(m.ref);
        }
        await deleteDoc(doc(firestoreDb, 'chats', clientId));
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `chats/${clientId}`);
      }
    }
  }

  // --- WHATSAPP SCHEDULE ---
  if (pathname === '/api/whatsapp-schedule' && method === 'GET') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    try {
      const [logsSnap, settingsSnap] = await Promise.all([
        getDocs(collection(firestoreDb, 'whatsapp_schedule_logs')),
        getDoc(doc(firestoreDb, 'admin_settings', '1')),
      ]);
      const logs = logsSnap.docs
        .map((d) => ({ ...d.data(), id: d.id }))
        .sort((a: any, b: any) =>
          String(b.dateISO || '').localeCompare(String(a.dateISO || '')),
        );
      const settings = normalizeLoadedSettings(settingsSnap.exists() ? settingsSnap.data() : null);
      return jsonResponse({
        logs,
        config: settings.autoScheduleConfig,
        todayISO: getBrazilTodayISO(),
        currentBrazilTime: getBrazilTimeHHMM(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'whatsapp_schedule_logs');
    }
  }

  if (pathname === '/api/whatsapp-schedule/run' && method === 'POST') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    try {
      const [clientsSnap, settingsSnap, logsSnap] = await Promise.all([
        getDocs(collection(firestoreDb, 'clients')),
        getDoc(doc(firestoreDb, 'admin_settings', '1')),
        getDocs(collection(firestoreDb, 'whatsapp_schedule_logs')),
      ]);
      const clients = clientsSnap.docs.map((d) => mergeClientDocData(d.id, d.data()));
      const settings = normalizeLoadedSettings(settingsSnap.exists() ? settingsSnap.data() : null);
      const existingLogs = logsSnap.docs.map((d) => ({ ...d.data(), id: d.id })) as any[];
      const existingMap = new Map(existingLogs.map((l) => [l.id, l]));
      const todayISO = getBrazilTodayISO();
      const candidates = evaluateAutoScheduleNotifications(clients, settings, todayISO);
      const savedItems: any[] = [];
      for (const item of candidates) {
        const existing = existingMap.get(item.id);
        if (existing && (existing.status === 'enviado' || existing.status === 'ignorado')) {
          continue;
        }
        const itemToSave = existing
          ? {
              ...existing,
              phone: item.phone,
              phoneDigits: item.phoneDigits,
              hasCustomPhone: item.hasCustomPhone,
              valor: item.valor,
              valorDivida: item.valorDivida,
              dias: item.dias,
              message: item.message,
            }
          : item;
        await setDoc(
          doc(firestoreDb, 'whatsapp_schedule_logs', item.id),
          sanitizeForFirestore(itemToSave),
          { merge: true },
        );
        savedItems.push(itemToSave);
      }
      return jsonResponse({ success: true, total: savedItems.length, logs: savedItems });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'whatsapp_schedule_logs');
    }
  }

  if (pathname === '/api/whatsapp-schedule/bulk-mark-sent' && method === 'POST') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const body = parseJsonBody(init);
    const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
    try {
      const nowISO = new Date().toISOString();
      for (const id of ids) {
        await setDoc(
          doc(firestoreDb, 'whatsapp_schedule_logs', String(id)),
          { status: 'enviado', sentAt: nowISO },
          { merge: true },
        );
      }
      return jsonResponse({ success: true, count: ids.length });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'whatsapp_schedule_logs');
    }
  }

  if (pathname === '/api/whatsapp-schedule/bulk-retry-errors' && method === 'POST') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const body = parseJsonBody(init);
    const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
    try {
      for (const id of ids) {
        await setDoc(
          doc(firestoreDb, 'whatsapp_schedule_logs', String(id)),
          { status: 'pendente', errorMessage: '' },
          { merge: true },
        );
      }
      return jsonResponse({ success: true, count: ids.length });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'whatsapp_schedule_logs');
    }
  }

  if (pathname.startsWith('/api/whatsapp-schedule/')) {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const rest = pathname.slice('/api/whatsapp-schedule/'.length);
    if (rest.endsWith('/resend') && method === 'POST') {
      const id = decodeURIComponent(rest.slice(0, -'/resend'.length));
      try {
        await setDoc(
          doc(firestoreDb, 'whatsapp_schedule_logs', id),
          { status: 'pendente', errorMessage: '' },
          { merge: true },
        );
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `whatsapp_schedule_logs/${id}`);
      }
    }
    const id = decodeURIComponent(rest);
    if (method === 'DELETE') {
      try {
        await deleteDoc(doc(firestoreDb, 'whatsapp_schedule_logs', id));
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `whatsapp_schedule_logs/${id}`);
      }
    }
    if (method === 'PUT') {
      const body = parseJsonBody(init);
      try {
        await setDoc(
          doc(firestoreDb, 'whatsapp_schedule_logs', id),
          sanitizeForFirestore(body),
          { merge: true },
        );
        return jsonResponse({ success: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `whatsapp_schedule_logs/${id}`);
      }
    }
  }

  // --- PUSH & BACKUP ---
  if (pathname === '/api/push/status' && method === 'GET') {
    return jsonResponse({
      supported: false,
      enabled: false,
      clientSdkMode: true,
      subscriptionsCount: 0,
    });
  }

  if (pathname === '/api/push/config' && method === 'PUT') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    const body = parseJsonBody(init);
    try {
      await setDoc(
        doc(firestoreDb, 'admin_settings', '1'),
        sanitizeForFirestore(body),
        { merge: true },
      );
      return jsonResponse({ success: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'admin_settings/1');
    }
  }

  if (pathname === '/api/backup' && method === 'GET') {
    if (!isAdminAuthenticated()) return jsonResponse({ error: 'Não autorizado' }, 403);
    try {
      const [clientsSnap, produtosSnap, settingsSnap] = await Promise.all([
        getDocs(collection(firestoreDb, 'clients')),
        getDocs(collection(firestoreDb, 'produtos')),
        getDoc(doc(firestoreDb, 'admin_settings', '1')),
      ]);
      const backupPayload = {
        exportedAt: new Date().toISOString(),
        projectId: 'gmemprestimo-69965',
        produtos: produtosSnap.docs.map((d) => ({ ...d.data(), id: d.id })),
        clients: clientsSnap.docs.map((d) => mergeClientDocData(d.id, d.data())),
        settings: settingsSnap.exists() ? settingsSnap.data() : {},
      };
      return new Response(JSON.stringify(backupPayload, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="backup-gm-${getBrazilTodayISO()}.json"`,
        },
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'backup');
    }
  }

  return jsonResponse({ error: 'Operação indisponível no modo cliente sem servidor conectado.' }, 501);
}

let capturedNativeFetch: typeof window.fetch | null = null;

function getNativeFetch(): typeof window.fetch {
  if (!capturedNativeFetch) {
    capturedNativeFetch = window.fetch.bind(window);
  }
  return capturedNativeFetch;
}

async function checkHasServerDb(): Promise<boolean> {
  const now = Date.now();
  if (cachedHasServerDb !== null && now - lastSysinfoCheckAt < SYSINFO_TTL_MS) {
    return cachedHasServerDb;
  }
  try {
    const res = await getNativeFetch()('/api/sysinfo', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      cachedHasServerDb = Boolean(data?.hasDb);
      lastSysinfoCheckAt = now;
      return cachedHasServerDb;
    }
  } catch {
    // ignore and fall back to client Firestore
  }
  cachedHasServerDb = false;
  lastSysinfoCheckAt = now;
  return false;
}

export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const native = getNativeFetch();
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const isLocalApi =
    rawUrl.startsWith('/api/') ||
    (typeof window !== 'undefined' && rawUrl.startsWith(`${window.location.origin}/api/`));

  if (!isLocalApi || rawUrl.includes('/api/sysinfo')) {
    return native(input, init);
  }

  const hasServerDb = await checkHasServerDb();
  if (hasServerDb) {
    return native(input, init);
  }

  return handleFirestoreApiRequest(rawUrl, init);
}

export function installFirestoreApiBridge() {
  if (bridgeInstalled || typeof window === 'undefined') return;
  bridgeInstalled = true;
  getNativeFetch();

  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!ownDesc || ownDesc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: apiFetch,
        writable: true,
        configurable: true,
        enumerable: ownDesc ? ownDesc.enumerable : true,
      });
      return;
    }
    if (ownDesc.writable) {
      window.fetch = apiFetch;
      return;
    }
  } catch {
    // Non-configurable window.fetch in AI Studio iframe is handled via direct apiFetch calls
  }
}
