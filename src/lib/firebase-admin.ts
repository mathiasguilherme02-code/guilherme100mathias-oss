import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const adminApp = getApps().some((app) => app.name === 'cloudsql-auth')
  ? getApp('cloudsql-auth')
  : initializeApp(
      {
        projectId: firebaseConfig.projectId,
      },
      'cloudsql-auth',
    );

export const adminAuth = getAuth(adminApp);
