import { arrayUnion, doc, setDoc } from 'firebase/firestore';
import { getToken, onMessage } from 'firebase/messaging';
import { httpsCallable } from 'firebase/functions';
import { db, functions, getMessagingInstance, VAPID_KEY } from './firebase';

export type PushStatus =
  | 'granted'          // attive su questo dispositivo
  | 'default'          // da attivare (serve un tocco dell'utente)
  | 'denied'           // bloccate nelle impostazioni
  | 'ios-install'      // iPhone/iPad: va prima aggiunta alla schermata Home
  | 'unsupported';

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export const getPushStatus = async (): Promise<PushStatus> => {
  if (isIOS() && !isStandalone()) return 'ios-install';
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  if (!(await getMessagingInstance())) return 'unsupported';
  return Notification.permission as PushStatus;
};

/** Ottiene il token di questo dispositivo e lo salva sul profilo dell'utente. */
const registerToken = async (uid: string): Promise<boolean> => {
  const messaging = await getMessagingInstance();
  if (!messaging || !VAPID_KEY) return false;
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
  if (!token) return false;
  await setDoc(doc(db, 'fcmTokens', uid), { tokens: arrayUnion(token), updatedAt: new Date().toISOString() }, { merge: true });
  return true;
};

/** Da chiamare dentro un tocco dell'utente (obbligatorio su iPhone). */
export const enablePush = async (uid: string): Promise<PushStatus> => {
  const status = await getPushStatus();
  if (status === 'ios-install' || status === 'unsupported') return status;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission as PushStatus;
  await registerToken(uid);
  return 'granted';
};

/** All'avvio: se il permesso c'è già, rinnova il token (può cambiare nel tempo). */
export const refreshPushToken = async (uid: string) => {
  try {
    if ((await getPushStatus()) === 'granted') await registerToken(uid);
  } catch (e) {
    console.warn('[push] rinnovo token non riuscito', e);
  }
};

/** Con l'app aperta le notifiche non compaiono nel sistema: le giriamo a un callback. */
export const listenForeground = async (cb: (title: string, body: string, link?: string) => void) => {
  const messaging = await getMessagingInstance();
  if (!messaging) return () => {};
  return onMessage(messaging, (p) => cb(p.notification?.title || '', p.notification?.body || '', p.data?.link));
};

export const sendTestPush = () =>
  httpsCallable<void, { sent: number; failed: number }>(functions, 'sendTestPush')().then((r) => r.data);
