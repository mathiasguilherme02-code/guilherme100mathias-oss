import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const parseServiceAccountFromEnv = () => {
  const raw =
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT || '';
  if (!raw.trim()) return null;
  try {
    let str = raw.trim();
    if ((str.startsWith("'") && str.endsWith("'")) || (str.startsWith('"') && str.endsWith('"'))) {
      try {
        const unwrapped = JSON.parse(str);
        if (typeof unwrapped === 'object' && unwrapped !== null) return unwrapped;
        if (typeof unwrapped === 'string') str = unwrapped.trim();
      } catch {
        str = str.slice(1, -1).trim();
      }
    }
    const parsed = JSON.parse(str);
    if (parsed && typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed?.project_id && parsed?.client_email && parsed?.private_key ? parsed : null;
  } catch {
    return null;
  }
};

const adminApp = getApps().some((app) => app.name === 'cloudsql-auth')
  ? getApp('cloudsql-auth')
  : initializeApp(
      {
        projectId: firebaseConfig.projectId,
      },
      'cloudsql-auth',
    );

export const adminAuth = getAuth(adminApp);

let secondaryAuth: ReturnType<typeof getAuth> | null = null;
try {
  const sa = parseServiceAccountFromEnv();
  if (sa && sa.project_id && sa.project_id !== firebaseConfig.projectId) {
    const secApp = getApps().some((app) => app.name === 'service-account-auth')
      ? getApp('service-account-auth')
      : initializeApp(
          {
            credential: cert(sa),
            projectId: sa.project_id,
          },
          'service-account-auth',
        );
    secondaryAuth = getAuth(secApp);
  }
} catch {
  secondaryAuth = null;
}

export const verifyAnyFirebaseIdToken = async (token: string): Promise<DecodedIdToken> => {
  try {
    return await adminAuth.verifyIdToken(token);
  } catch (primaryErr) {
    if (secondaryAuth) {
      return await secondaryAuth.verifyIdToken(token);
    }
    throw primaryErr;
  }
};

