import React, { useState } from 'react';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { BoxIcon } from './Icons';

const errorMessage = (err: any): string => {
  switch (err?.code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-email':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Email o password non corretti.';
    case 'auth/user-disabled':
      return 'Account disattivato. Contatta un amministratore.';
    case 'auth/network-request-failed':
      return 'Nessuna connessione internet. Riprova.';
    case 'auth/too-many-requests':
      return 'Troppi tentativi. Attendi qualche minuto e riprova.';
    default:
      return err?.message || 'Errore di accesso.';
  }
};

/**
 * Accesso riservato: gli account li crea un amministratore dalla pagina Utenti.
 * Niente registrazione libera (nella vecchia app chiunque poteva crearsi un account).
 */
const Login: React.FC<{ maintenance?: boolean }> = ({ maintenance }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setInfo('');
    if (!email || !password) { setError('Inserisci email e password.'); return; }
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError(''); setInfo('');
    if (!email.trim()) { setError('Scrivi la tua email qui sopra, poi tocca "Password dimenticata".'); return; }
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfo(`Se ${email.trim()} è registrata, riceverai un'email per reimpostare la password.`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="relative min-h-[100dvh] app-bg flex flex-col justify-center items-center p-4 pt-safe overflow-hidden">
      {/* Ruote stilizzate sullo sfondo */}
      <svg aria-hidden className="pointer-events-none absolute -right-24 -top-24 w-[420px] h-[420px] text-[#073b4c]/[0.07]" viewBox="0 0 200 200" fill="none" stroke="currentColor">
        <circle cx="100" cy="100" r="92" strokeWidth="6" /><circle cx="100" cy="100" r="78" strokeWidth="1.5" /><circle cx="100" cy="100" r="9" strokeWidth="4" />
        {Array.from({ length: 16 }).map((_, i) => { const a = (i * Math.PI) / 8; return <line key={i} x1={100 + 9 * Math.cos(a)} y1={100 + 9 * Math.sin(a)} x2={100 + 78 * Math.cos(a + 0.35)} y2={100 + 78 * Math.sin(a + 0.35)} strokeWidth="1.2" />; })}
      </svg>
      <svg aria-hidden className="pointer-events-none absolute -left-32 -bottom-32 w-[460px] h-[460px] text-teal-600/[0.07]" viewBox="0 0 200 200" fill="none" stroke="currentColor">
        <circle cx="100" cy="100" r="92" strokeWidth="6" /><circle cx="100" cy="100" r="78" strokeWidth="1.5" /><circle cx="100" cy="100" r="9" strokeWidth="4" />
        {Array.from({ length: 16 }).map((_, i) => { const a = (i * Math.PI) / 8; return <line key={i} x1={100 + 9 * Math.cos(a)} y1={100 + 9 * Math.sin(a)} x2={100 + 78 * Math.cos(a - 0.35)} y2={100 + 78 * Math.sin(a - 0.35)} strokeWidth="1.2" />; })}
      </svg>

      <div className="relative max-w-sm w-full glass-card border border-white/80 p-7 rounded-[28px] shadow-[0_24px_60px_-24px_rgba(7,59,76,0.35)] animate-fade-in">
        <div className="flex flex-col items-center mb-7">
          <div className="brand-mark p-3.5 rounded-[20px] mb-4">
            <BoxIcon className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-black text-slate-900 tracking-tight uppercase">Cicli Drigani</h1>
          <div className="flex items-center gap-2 mt-1.5">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Gestionale</p>
            <span className="badge-40">4.0</span>
          </div>
          {maintenance && (
            <p className="mt-4 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-center">
              Manutenzione in corso: l'accesso è temporaneamente limitato agli amministratori.
            </p>
          )}
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5" htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input-modern"
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5" htmlFor="password">Password</label>
            <div className="relative">
              <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input-modern pr-16"
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute inset-y-0 right-0 px-3 text-xs font-bold text-slate-500 hover:text-slate-800">
                {showPassword ? 'Nascondi' : 'Mostra'}
              </button>
            </div>
          </div>
          {error && <p className="text-sm font-semibold text-rose-600">{error}</p>}
          {info && <p className="text-sm font-semibold text-emerald-700">{info}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full py-3.5 uppercase text-xs font-black tracking-widest">
            {busy ? 'Accesso…' : 'Accedi'}
          </button>
          <button type="button" onClick={reset} className="w-full text-xs font-bold text-slate-500 hover:text-slate-900 py-1">
            Password dimenticata
          </button>
        </form>
      </div>
      <p className="relative text-[11px] text-slate-400 mt-6 text-center max-w-xs">
        Non hai un account? Chiedilo a un amministratore del negozio.
      </p>
    </div>
  );
};

export default Login;
