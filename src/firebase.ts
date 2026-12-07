import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

export const ADMIN_GOOGLE_EMAIL = 'gmprestadoradeservicos.10@gmail.com';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDlOItlVJP6hAD4yEKA8ZdDkI4FxV3oNlw',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'gmemprestimo-69965.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'gmemprestimo-69965',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'gmemprestimo-69965.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '200113810439',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:200113810439:web:9a7ab92ac43a8dc05d4ea2',
};

export const firebaseApp = getApps().some((app) => app.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);
export const firestoreDb = getFirestore(firebaseApp);
export const firebaseStorage = getStorage(firebaseApp);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  login_hint: ADMIN_GOOGLE_EMAIL,
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const user = firebaseAuth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isAuthorizedAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.trim().toLowerCase() === ADMIN_GOOGLE_EMAIL.toLowerCase();
}

void getRedirectResult(firebaseAuth)
  .then(async (result) => {
    if (result?.user && !isAuthorizedAdminUser(result.user)) {
      await signOut(firebaseAuth).catch(() => {});
    }
  })
  .catch(() => {});

export async function signInAdminWithGoogle(): Promise<User> {
  try {
    const result = await signInWithPopup(firebaseAuth, googleProvider);
    if (!isAuthorizedAdminUser(result.user)) {
      await signOut(firebaseAuth).catch(() => {});
      throw new Error(
        `A conta ${result.user.email || 'selecionada'} não está autorizada. Entre com ${ADMIN_GOOGLE_EMAIL}.`,
      );
    }
    return result.user;
  } catch (err: any) {
    if (err?.code === 'auth/popup-blocked') {
      await signInWithRedirect(firebaseAuth, googleProvider);
      throw new Error('Redirecionando para login seguro do Google...');
    }
    throw err;
  }
}

export async function signOutAdminFromFirebase(): Promise<void> {
  await signOut(firebaseAuth);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
