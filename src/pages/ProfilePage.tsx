import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { updateMyProfile } from '../lib/ops';
import { enablePush, getPushStatus, isIOS, sendTestPush, type PushStatus } from '../lib/push';
import { FEATURES } from '../lib/features';
import { NOTIFY_CATEGORY_LABELS, ROLE_LABELS, type NotifyCategory } from '../lib/types';

const CATEGORIES = (Object.keys(NOTIFY_CATEGORY_LABELS) as NotifyCategory[]).filter((c) =>
  !(c === 'QUOTE' && !FEATURES.quotes) && !(c === 'ASSEMBLY' && !FEATURES.assemblies) && !(c === 'INVENTORY' && !FEATURES.inventory));

const STATUS_TEXT: Record<PushStatus, string> = {
  granted: 'Attive su questo dispositivo',
  default: 'Non ancora attivate su questo dispositivo',
  denied: 'Bloccate nelle impostazioni del dispositivo',
  'ios-install': "Su iPhone serve prima l'app installata sulla Home",
  unsupported: 'Non supportate da questo browser',
};

const ProfilePage: React.FC = () => {
  const { user, profile, role, displayName, logout } = useAuth();
  const { showToast } = useToast();
  const [name, setName] = useState(displayName);
  const [push, setPush] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const muted = new Set(profile?.notifyMuted || []);

  useEffect(() => { getPushStatus().then(setPush); }, []);
  useEffect(() => setName(displayName), [displayName]);
  if (!user) return null;

  const toggle = async (c: NotifyCategory) => {
    const next = new Set(muted);
    next.has(c) ? next.delete(c) : next.add(c);
    try { await updateMyProfile(user.uid, { notifyMuted: Array.from(next) }); }
    catch { showToast('Errore salvataggio preferenze.', 'error'); }
  };

  return (
    <div className="max-w-xl mx-auto pb-12 space-y-5 animate-fade-in">
      <h1 className="text-2xl font-black tracking-tighter uppercase">Profilo</h1>

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
        <p className="text-xs text-slate-500">{user.email} · {role ? ROLE_LABELS[role] : ''}</p>
        <label className="block text-xs font-bold text-slate-500 uppercase">Nome visualizzato</label>
        <div className="flex gap-2">
          <input className="input-modern" value={name} onChange={(e) => setName(e.target.value)} />
          <button
            className="btn-primary shrink-0"
            disabled={!name.trim() || name.trim() === displayName}
            onClick={async () => {
              try { await updateMyProfile(user.uid, { displayName: name.trim() }); showToast('Nome aggiornato.', 'success'); }
              catch { showToast('Errore.', 'error'); }
            }}
          >Salva</button>
        </div>
      </section>

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div>
          <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Notifiche push</h2>
          <p className={`text-sm font-bold ${push === 'granted' ? 'text-emerald-700' : 'text-amber-700'}`}>{push ? STATUS_TEXT[push] : '…'}</p>
        </div>

        {push === 'ios-install' && (
          <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-700 bg-slate-50 rounded-xl p-4 border border-slate-100">
            <li>Apri questa pagina in <strong>Safari</strong>.</li>
            <li>Tocca <strong>Condividi</strong> → <strong>“Aggiungi alla schermata Home”</strong>.</li>
            <li>Apri l'app <strong>Drigani</strong> dalla Home e torna qui per attivarle.</li>
          </ol>
        )}

        <div className="flex flex-col sm:flex-row gap-2">
          {(push === 'default' || push === 'denied') && (
            <button className="btn-primary" disabled={busy} onClick={async () => {
              setBusy(true);
              try { setPush(await enablePush(user.uid)); } catch (e: any) { showToast(e?.message || 'Errore', 'error'); }
              setBusy(false);
            }}>Attiva notifiche</button>
          )}
          {push === 'granted' && (
            <button className="btn-secondary" disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                const r = await sendTestPush();
                showToast(r.sent ? `Notifica di prova inviata (${r.sent} dispositivi).` : 'Nessun dispositivo registrato.', r.sent ? 'success' : 'error');
              } catch (e: any) { showToast(e?.message || 'Errore', 'error'); }
              setBusy(false);
            }}>Invia notifica di prova</button>
          )}
        </div>
        {push === 'denied' && (
          <p className="text-xs text-slate-500">
            {isIOS() ? 'Impostazioni → Notifiche → Drigani → Consenti notifiche.' : 'Tocca il lucchetto accanto all\'indirizzo → Notifiche → Consenti.'}
          </p>
        )}

        <div>
          <p className="text-xs font-bold text-slate-500 uppercase mb-2">Ricevi notifiche per</p>
          <div className="space-y-1">
            {CATEGORIES.map((c) => (
              <label key={c} className="flex items-center justify-between py-2 px-1 border-b border-slate-100 last:border-0 cursor-pointer select-none">
                <span className="text-sm font-semibold text-slate-700">{NOTIFY_CATEGORY_LABELS[c]}</span>
                <input type="checkbox" className="w-5 h-5 rounded border-slate-300" checked={!muted.has(c)} onChange={() => toggle(c)} />
              </label>
            ))}
          </div>
          <p className="text-[11px] text-slate-400 mt-2">Non ricevi mai notifiche delle azioni fatte da te.</p>
        </div>
      </section>

      <button onClick={logout} className="w-full py-3 rounded-xl border border-red-200 text-red-600 text-xs font-black uppercase tracking-widest bg-white">Esci</button>
      <p className="text-center text-[11px] text-slate-400">Versione {__APP_VERSION__}</p>
    </div>
  );
};

export default ProfilePage;
