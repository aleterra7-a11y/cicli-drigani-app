import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { enablePush, getPushStatus, refreshPushToken, sendTestPush, type PushStatus } from '../lib/push';
import Modal from './Modal';

const IosInstallSteps: React.FC = () => (
  <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-700">
    <li>Apri questa pagina con <strong>Safari</strong>.</li>
    <li>Tocca il pulsante <strong>Condividi</strong> (il quadrato con la freccia verso l'alto).</li>
    <li>Scegli <strong>“Aggiungi alla schermata Home”</strong> e conferma.</li>
    <li>Apri l'app dall'icona <strong>Drigani</strong> sulla Home e tocca di nuovo la campanella “Attiva notifiche”.</li>
  </ol>
);

/** Pulsante di stato delle notifiche push nell'header. */
const NotificationManager: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState<null | 'ios' | 'denied' | 'unsupported'>(null);

  useEffect(() => {
    getPushStatus().then(setStatus);
    if (user) refreshPushToken(user.uid);
  }, [user]);

  if (!status || !user) return null;

  const onClick = async () => {
    if (status === 'ios-install') { setHelp('ios'); return; }
    if (status === 'denied') { setHelp('denied'); return; }
    if (status === 'unsupported') { setHelp('unsupported'); return; }
    setBusy(true);
    try {
      if (status === 'granted') {
        const r = await sendTestPush();
        showToast(r.sent > 0 ? 'Notifica di prova inviata a questo account.' : 'Nessun dispositivo registrato: riattiva le notifiche.', r.sent > 0 ? 'success' : 'error');
      } else {
        const next = await enablePush(user.uid);
        setStatus(next);
        if (next === 'granted') showToast('Notifiche attive su questo dispositivo.', 'success');
        else if (next === 'denied') setHelp('denied');
      }
    } catch (e: any) {
      console.error(e);
      showToast(`Notifiche: ${e?.message || 'errore'}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const active = status === 'granted';
  return (
    <>
      <button
        onClick={onClick}
        disabled={busy}
        title={active ? 'Notifiche attive – tocca per una notifica di prova' : 'Attiva le notifiche su questo dispositivo'}
        className={`hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-wider shadow-sm transition-all active:scale-95 ${
          active ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-800'
        }`}
      >
        <span className={`w-2 h-2 rounded-full ${active ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
        {busy ? '…' : active ? 'Push attive' : 'Attiva notifiche'}
      </button>
      {/* Su telefono: icona compatta */}
      <button
        onClick={onClick}
        disabled={busy}
        aria-label={active ? 'Notifiche attive' : 'Attiva notifiche'}
        className={`sm:hidden w-3 h-3 rounded-full ring-4 ${active ? 'bg-emerald-500 ring-emerald-100' : 'bg-amber-500 ring-amber-100 animate-pulse'}`}
      />

      {help && (
        <Modal title="Notifiche push" onClose={() => setHelp(null)}>
          <div className="p-5 space-y-4">
            {help === 'ios' && (
              <>
                <p className="text-sm text-slate-600">Su iPhone le notifiche funzionano solo dall'app installata sulla schermata Home (iOS 16.4 o successivo).</p>
                <IosInstallSteps />
              </>
            )}
            {help === 'denied' && (
              <p className="text-sm text-slate-600">
                Le notifiche sono bloccate per questo sito. Su iPhone: <strong>Impostazioni → Notifiche → Drigani</strong> e attiva “Consenti notifiche”.
                Su Android/Chrome: tocca il lucchetto accanto all'indirizzo → <strong>Autorizzazioni → Notifiche → Consenti</strong>.
              </p>
            )}
            {help === 'unsupported' && (
              <p className="text-sm text-slate-600">Questo browser non supporta le notifiche push. Usa Chrome su Android o computer, oppure l'app installata su iPhone.</p>
            )}
            <button onClick={() => setHelp(null)} className="btn-primary w-full py-2.5 text-xs font-black uppercase tracking-widest">Ho capito</button>
          </div>
        </Modal>
      )}
    </>
  );
};

export default NotificationManager;
