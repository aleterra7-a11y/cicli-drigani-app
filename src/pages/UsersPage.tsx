import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type UserProfile, type UserRole } from '../lib/types';
import { adminCreateUser, adminResetLink, adminUpdateUser } from '../lib/admin';
import Modal from '../components/Modal';
import { PlusIcon, CopyIcon } from '../components/Icons';

const ROLES: UserRole[] = ['admin', 'magazzino', 'banco'];

const LinkBox: React.FC<{ email: string; link: string; onClose: () => void }> = ({ email, link, onClose }) => {
  const { showToast } = useToast();
  const text = `Ciao! Ecco il tuo accesso al gestionale Cicli Drigani.\n\n1) Imposta la password: ${link}\n2) Poi accedi con ${email} da ${window.location.origin}\n\nSu iPhone: aprilo con Safari → Condividi → "Aggiungi alla schermata Home", poi attiva le notifiche dall'app.`;
  return (
    <Modal title="Invia l'accesso" onClose={onClose}>
      <div className="p-5 space-y-4">
        <p className="text-sm text-slate-600">Manda questo messaggio a <strong>{email}</strong> (WhatsApp, email…). Il link per impostare la password scade dopo qualche ora.</p>
        <textarea readOnly className="input-modern min-h-[160px] text-xs" value={text} />
        <div className="flex flex-col sm:flex-row gap-2 justify-end">
          <a className="btn-secondary text-center" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">WhatsApp</a>
          <button className="btn-primary flex items-center justify-center gap-2" onClick={() => { navigator.clipboard.writeText(text); showToast('Messaggio copiato.', 'success'); }}>
            <CopyIcon className="w-4 h-4" /> Copia
          </button>
        </div>
      </div>
    </Modal>
  );
};

const UsersPage: React.FC = () => {
  const { can, user } = useAuth();
  const { showToast } = useToast();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ email: '', displayName: '', role: 'magazzino' as UserRole });
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState<{ email: string; link: string } | null>(null);

  useEffect(() => {
    if (!can('users.manage')) return;
    return onSnapshot(query(collection(db, 'users'), orderBy('displayName')), (s) =>
      setUsers(s.docs.map((d) => ({ uid: d.id, ...d.data() }) as UserProfile)));
  }, [can]);

  if (!can('users.manage')) return <Navigate to="/" replace />;

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); showToast(ok, 'success'); }
    catch (e: any) { showToast(e?.message || 'Operazione non riuscita.', 'error'); }
    finally { setBusy(null); }
  };

  return (
    <div className="max-w-4xl mx-auto pb-12 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-5">
        <h1 className="text-2xl sm:text-3xl font-black tracking-tighter uppercase">Utenti e ruoli</h1>
        <button onClick={() => setCreating(true)} className="btn-primary w-full sm:w-auto flex items-center justify-center gap-2 py-2.5 px-6 text-xs font-black tracking-widest uppercase">
          <PlusIcon className="w-4 h-4" /> Nuovo utente
        </button>
      </div>

      <div className="grid sm:grid-cols-3 gap-2 mb-5">
        {ROLES.map((r) => (
          <div key={r} className="bg-white border border-slate-200 rounded-xl p-3">
            <p className="text-xs font-black uppercase tracking-wider">{ROLE_LABELS[r]}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">{ROLE_DESCRIPTIONS[r]}</p>
          </div>
        ))}
      </div>

      <ul className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100">
        {users.map((u) => {
          const me = u.uid === user?.uid;
          return (
            <li key={u.uid} className={`p-4 flex flex-col sm:flex-row sm:items-center gap-3 ${u.active ? '' : 'opacity-60'}`}>
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">{u.displayName} {me && <span className="text-[10px] font-black text-slate-400 uppercase ml-1">(tu)</span>}</p>
                <p className="text-xs text-slate-500 truncate">{u.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={u.role}
                  disabled={me || busy === u.uid}
                  onChange={(e) => run(u.uid, () => adminUpdateUser({ uid: u.uid, role: e.target.value as UserRole }), 'Ruolo aggiornato.')}
                  className="py-2 px-3 text-xs border border-slate-200 bg-slate-50 rounded-xl font-bold"
                >
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
                <button
                  disabled={me || busy === u.uid}
                  onClick={() => run(u.uid, () => adminUpdateUser({ uid: u.uid, active: !u.active }), u.active ? 'Utente disattivato.' : 'Utente riattivato.')}
                  className={`px-3 py-2 rounded-xl text-xs font-black uppercase border ${u.active ? 'border-slate-200 text-slate-600' : 'border-emerald-200 bg-emerald-50 text-emerald-700'} disabled:opacity-40`}
                >{u.active ? 'Disattiva' : 'Riattiva'}</button>
                <button
                  disabled={busy === u.uid}
                  onClick={async () => {
                    setBusy(u.uid);
                    try { const r = await adminResetLink({ uid: u.uid }); setLink({ email: u.email, link: r.resetLink }); }
                    catch (e: any) { showToast(e?.message || 'Errore', 'error'); }
                    finally { setBusy(null); }
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-black uppercase border border-slate-200 text-slate-600"
                >Link password</button>
              </div>
            </li>
          );
        })}
      </ul>

      {creating && (
        <Modal title="Nuovo utente" onClose={() => setCreating(false)}>
          <form
            className="p-5 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy('new');
              try {
                const r = await adminCreateUser({ ...form, email: form.email.trim().toLowerCase(), displayName: form.displayName.trim() });
                setCreating(false);
                setLink({ email: form.email.trim(), link: r.resetLink });
                setForm({ email: '', displayName: '', role: 'magazzino' });
              } catch (err: any) {
                showToast(err?.message || 'Creazione non riuscita.', 'error');
              } finally { setBusy(null); }
            }}
          >
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Nome</label>
              <input required className="input-modern" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder="Marco" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Email</label>
              <input required type="email" inputMode="email" className="input-modern" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Ruolo</label>
              <div className="space-y-2">
                {ROLES.map((r) => (
                  <label key={r} className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${form.role === r ? 'border-slate-900 bg-slate-50' : 'border-slate-200'}`}>
                    <input type="radio" name="role" checked={form.role === r} onChange={() => setForm({ ...form, role: r })} className="mt-1" />
                    <span><span className="block text-sm font-bold">{ROLE_LABELS[r]}</span><span className="block text-xs text-slate-500">{ROLE_DESCRIPTIONS[r]}</span></span>
                  </label>
                ))}
              </div>
            </div>
            <button type="submit" disabled={busy === 'new'} className="btn-primary w-full py-3 text-xs font-black uppercase tracking-widest">
              {busy === 'new' ? 'Creazione…' : 'Crea e genera link di accesso'}
            </button>
          </form>
        </Modal>
      )}

      {link && <LinkBox email={link.email} link={link.link} onClose={() => setLink(null)} />}
    </div>
  );
};

export default UsersPage;
