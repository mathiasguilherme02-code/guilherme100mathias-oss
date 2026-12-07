import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const authApp = getApps().some((app) => app.name === 'cloudsql-client-auth')
  ? getApp('cloudsql-client-auth')
  : initializeApp(firebaseConfig, 'cloudsql-client-auth');

export const auth = getAuth(authApp);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({
  login_hint: 'gmprestadoradeservicos.10@gmail.com',
  prompt: 'select_account',
});
