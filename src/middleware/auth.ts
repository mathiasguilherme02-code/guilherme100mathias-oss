import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { verifyAnyFirebaseIdToken } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const verifyFirebaseAuthToken = async (
  token: string,
): Promise<DecodedIdToken | null> => {
  if (!token || typeof token !== 'string') return null;
  try {
    const decoded = await verifyAnyFirebaseIdToken(token);
    if (decoded?.uid) {
      void getOrCreateUser(decoded.uid, decoded.email || '').catch((err) => {
        console.error('Error syncing authenticated user:', err);
      });
    }
    return decoded;
  } catch {
    return null;
  }
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await verifyAnyFirebaseIdToken(token);
    req.user = decodedToken;
    if (decodedToken?.uid) {
      void getOrCreateUser(decodedToken.uid, decodedToken.email || '').catch(() => {});
    }
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
