import React, { useState } from 'react';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { LogoIcon } from './Icons';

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
    <div className="min-h-[100dvh] bg-slate-50 flex flex-col justify-center items-center p-4 pt-safe">
      <div className="max-w-sm w-full bg-white border border-slate-200 p-7 rounded-2xl shadow-sm animate-fade-in">
        <div className="flex flex-col items-center mb-7">
          <div className="bg-slate-900 text-white p-3 rounded-2xl shadow-sm mb-4">
            <LogoIcon className="w-10 h-10" strokeWidth={1.2} />
          </div>
          <h1 className="text-xl font-black text-slate-900 tracking-tight uppercase">Cicli Drigani</h1>
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">Gestionale</p>
          {maintenance && (
            <p className="mt-4 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-center">
              Manutenzione in corso: l'accesso è temporaneamente limitato agli amministratori.
            </p>
          )}
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1" htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input-modern"
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1" htmlFor="password">Password</label>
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
          <button type="submit" disabled={busy} className="btn-primary w-full py-3 uppercase text-xs font-black tracking-widest">
            {busy ? 'Accesso…' : 'Accedi'}
          </button>
          <button type="button" onClick={reset} className="w-full text-xs font-bold text-slate-500 hover:text-slate-900 py-1">
            Password dimenticata
          </button>
        </form>
      </div>
      <p className="text-[11px] text-slate-400 mt-6 text-center max-w-xs">
        Non hai un account? Chiedilo a un amministratore del negozio.
      </p>
    </div>
  );
};

export default Login;
