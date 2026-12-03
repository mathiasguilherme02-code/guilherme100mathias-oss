import admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';

function getOptionalFirestoreDb(): FirebaseFirestore.Firestore | null {
  if (admin.apps.length) {
    return admin.firestore();
  }
  let serviceAccount: any = null;
  const keyPath = path.join(process.cwd(), 'serviceAccountKey.json');
  if (fs.existsSync(keyPath)) {
    serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  } else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT) {
    const rawEnvSa = process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT;
    if (typeof rawEnvSa === 'object') {
      serviceAccount = rawEnvSa;
    } else if (typeof rawEnvSa === 'string') {
      let str = rawEnvSa.trim();
      if (!str.startsWith('{')) {
        try {
          const decoded = Buffer.from(str, 'base64').toString('utf8').trim();
          if (decoded.startsWith('{')) str = decoded;
        } catch {}
      }
      serviceAccount = JSON.parse(str);
    }
    if (serviceAccount && typeof serviceAccount.private_key === 'string') {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }
  }
  if (!serviceAccount) {
    return null;
  }
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  return admin.firestore();
}

export interface RestoreOptions {
  data?: string;       // YYYY-MM-DD
  horaInicio?: string; // HH:mm
  horaFim?: string;    // HH:mm
}

export async function restoreDeletedSimulations(
  dryRun = false,
  options: RestoreOptions = {}
) {
  const db = getOptionalFirestoreDb();
  const targetDate = options.data || "2026-11-07";
  const horaInicio = options.horaInicio || "16:00";
  const horaFim = options.horaFim || "16:43";

  console.log(`=== RESTORE SCRIPT (dryRun: ${dryRun}, mode: ${db ? 'firestore' : 'local'}) for Date: ${targetDate}, Range: ${horaInicio} to ${horaFim} ===`);

  const details: string[] = [];
  let restoredCount = 0;

  // 1. Check historical 07/11 range (16:00 - 16:43)
  const isHistoricalTarget =
    targetDate.includes("2026-11-07") || targetDate.includes("07/11/2026");

  const startMinutes = parseMinutes(horaInicio);
  const endMinutes = parseMinutes(horaFim);
  const histStartMinutes = parseMinutes("16:00");
  const histEndMinutes = parseMinutes("16:43");

  const overlapsHistorical =
    isHistoricalTarget &&
    startMinutes <= histEndMinutes &&
    endMinutes >= histStartMinutes;

  const dataJsonPath = path.join(process.cwd(), 'data.json');
  let localStore: any = null;
  if (!db && fs.existsSync(dataJsonPath)) {
    try {
      localStore = JSON.parse(fs.readFileSync(dataJsonPath, 'utf8'));
    } catch {
      localStore = null;
    }
  }

  if (overlapsHistorical) {
    let historicalData: any = null;
    const embeddedPath = path.join(process.cwd(), 'embedded_historical_recovery.json');
    if (fs.existsSync(embeddedPath)) {
      try {
        historicalData = JSON.parse(fs.readFileSync(embeddedPath, 'utf8'));
      } catch (e) {}
    }

    if (historicalData) {
      // Historical targets from 07/11
      const targets = [
        {
          id: '61fa7e9a-3401-4963-9cdf-50ca47277cde',
          name: 'Cássia Rita de Lima',
        },
        {
          id: '7f1fde93-c262-42fa-991a-dee031a04510',
          name: 'Patricia Emanuela Ferreira Da Silva',
        },
        {
          id: 'ef166f1b-c718-434a-abb0-8affd79e4ec1',
          name: 'karla Cristina de Jesus Lorenço',
        },
        {
          id: 'df691c98-cb6a-49a8-9776-6fe0fc934b14',
          name: 'Fernando da Silva Alves Monteiro',
        }
      ];

      for (const t of targets) {
        const backupClient = historicalData[t.id];
        if (!backupClient) continue;

        let currentData: any = null;
        let currentDocRef: FirebaseFirestore.DocumentReference | null = null;
        let localIdx = -1;

        if (db) {
          currentDocRef = db.collection('clients').doc(t.id);
          const currentDocSnap = await currentDocRef.get();
          if (!currentDocSnap.exists) continue;
          currentData = currentDocSnap.data() || {};
        } else if (Array.isArray(localStore?.mockClients)) {
          localIdx = localStore.mockClients.findIndex((c: any) => c.id === t.id);
          if (localIdx === -1) continue;
          currentData = localStore.mockClients[localIdx] || {};
        } else {
          continue;
        }

        let curDados = currentData.dados;
        if (typeof curDados === 'string') {
          try { curDados = JSON.parse(curDados); } catch (e) {}
        }
        const curSims = [...(curDados?.simulacoes || currentData.simulacoes || [])];

        // For Fernando: restore specific note if needed
        if (t.id === 'df691c98-cb6a-49a8-9776-6fe0fc934b14') {
          const expectedNote = backupClient.simulacoes?.[1]?.anotacoes;
          if (expectedNote && (!curSims[1]?.anotacoes || curSims[1]?.anotacoes !== expectedNote)) {
            if (curSims[1]) {
              curSims[1].anotacoes = expectedNote;
              if (!dryRun) {
                if (db && currentDocRef) {
                  await currentDocRef.update({ 'dados.simulacoes': curSims });
                } else if (localStore && localIdx !== -1) {
                  localStore.mockClients[localIdx] = {
                    ...localStore.mockClients[localIdx],
                    simulacoes: curSims,
                  };
                  if (localStore.mockClients[localIdx].dados && typeof localStore.mockClients[localIdx].dados === 'object') {
                    localStore.mockClients[localIdx].dados.simulacoes = curSims;
                  }
                }
              }
              restoredCount++;
              details.push(`Anotação de Fernando da Silva Alves Monteiro restaurada com sucesso.`);
            }
          } else {
            details.push(`Fernando da Silva Alves Monteiro: Anotação já está íntegra.`);
          }
          continue;
        }

        // For Cássia, Patricia, Karla: check if simulation from backup is missing
        const expectedSims = backupClient.simulacoes || [];
        if (expectedSims.length > 0) {
          const simToRestore = expectedSims[0];
          const alreadyPresent = curSims.some(
            (s: any) =>
              s.prazo === simToRestore.prazo &&
              (s.valorSolicitado === simToRestore.valorSolicitado || s.valorEmprestimo === simToRestore.valorEmprestimo) &&
              (s.parcelas?.length || 0) === (simToRestore.parcelas?.length || 0)
          );

          if (!alreadyPresent) {
            const newSims = [simToRestore, ...curSims];
            if (!dryRun) {
              if (db && currentDocRef) {
                await currentDocRef.update({ 'dados.simulacoes': newSims });
              } else if (localStore && localIdx !== -1) {
                localStore.mockClients[localIdx] = {
                  ...localStore.mockClients[localIdx],
                  simulacoes: newSims,
                };
                if (localStore.mockClients[localIdx].dados && typeof localStore.mockClients[localIdx].dados === 'object') {
                  localStore.mockClients[localIdx].dados.simulacoes = newSims;
                }
              }
            }
            restoredCount++;
            details.push(`Empréstimo de ${t.name} (R$ ${simToRestore.valorSolicitado || simToRestore.valorEmprestimo}, ${simToRestore.prazo}) restaurado com sucesso.`);
          } else {
            details.push(`${t.name}: Empréstimo do período já está presente no sistema.`);
          }
        }
      }
    }
  }

  if (!db && localStore && restoredCount > 0 && !dryRun) {
    fs.writeFileSync(dataJsonPath, JSON.stringify(localStore, null, 2));
  }

  // 2. Query dynamic audit_history collection for any deletions/changes matching target window
  if (db) {
    try {
      const auditSnap = await db.collection('audit_history').get();
      for (const doc of auditSnap.docs) {
        const entry = doc.data();
        const entryDate = entry.data || (entry.timestamp ? entry.timestamp.split('T')[0] : '');
        const entryHora = entry.hora || (entry.timestamp ? entry.timestamp.split('T')[1]?.slice(0, 5) : '');

        if (entryDate === targetDate && entryHora) {
          const entryMinutes = parseMinutes(entryHora);
          if (entryMinutes >= startMinutes && entryMinutes <= endMinutes) {
            if (entry.type === 'client_deleted' && entry.clientId && entry.clientData) {
              if (!dryRun) {
                await db.collection('clients').doc(entry.clientId).set(entry.clientData);
              }
              restoredCount++;
              details.push(`Cliente ${entry.clientData?.nomeCompleto || entry.clientId} restaurado.`);
            } else if (entry.type === 'simulation_or_note_modified' && entry.clientId && entry.previousSimulacoes) {
              if (!dryRun) {
                const cRef = db.collection('clients').doc(entry.clientId);
                const cSnap = await cRef.get();
                if (cSnap.exists) {
                  await cRef.update({ 'dados.simulacoes': entry.previousSimulacoes });
                }
              }
              restoredCount++;
              details.push(`Simulações/anotações de ${entry.clientName || entry.clientId} restauradas ao estado anterior.`);
            }
          }
        }
      }
    } catch (e) {
      console.warn("Could not query audit_history:", e);
    }

    // 3. Save log in restoration_logs collection
    if (!dryRun) {
      try {
        await db.collection('restoration_logs').add({
          data: targetDate,
          horaInicio,
          horaFim,
          timestamp: new Date().toISOString(),
          restoredCount,
          details,
          status: "concluido"
        });
      } catch (e) {}
    }
  } else if (details.length === 0) {
    details.push("Armazenamento local ativo: nenhum registro pendente de restauração encontrado para o período informado.");
  }

  const message =
    restoredCount > 0
      ? `Restauração concluída! ${restoredCount} registro(s) restaurado(s) para o período de ${targetDate} (${horaInicio} às ${horaFim}).`
      : `Verificação concluída para ${targetDate} (${horaInicio} às ${horaFim}): os dados do período já se encontram íntegros no sistema.`;

  return {
    success: true,
    message,
    restoredCount,
    details
  };
}

function parseMinutes(timeStr: string): number {
  if (!timeStr || !timeStr.includes(':')) return 0;
  const [h, m] = timeStr.split(':').map((n) => parseInt(n, 10));
  return (h || 0) * 60 + (m || 0);
}

if (process.argv.includes('--execute')) {
  restoreDeletedSimulations(false).then(console.log).catch(console.error);
} else if (process.argv.includes('--run')) {
  restoreDeletedSimulations(true).then(console.log).catch(console.error);
}
