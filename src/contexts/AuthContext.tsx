import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { UserProfile, UserRole } from '../lib/types';
import { can as canRole, type Permission } from '../lib/permissions';

interface AuthState {
  user: User | null;
  profile: UserProfile | null;
  role: UserRole | null;
  /** true finché non sappiamo se l'utente è loggato e qual è il suo profilo */
  loading: boolean;
  /** Account esistente ma non (ancora) abilitato da un amministratore */
  pending: boolean;
  displayName: string;
  can: (p: Permission) => boolean;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [claimRole, setClaimRole] = useState<UserRole | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const lastRole = useRef<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    setUser(u);
    setProfile(null);
    setProfileReady(!u);
    if (u) {
      const token = await u.getIdTokenResult();
      setClaimRole((token.claims.role as UserRole) || null);
      lastRole.current = (token.claims.role as string) || null;
    } else {
      setClaimRole(null);
    }
    setAuthReady(true);
  }), []);

  // Profilo in tempo reale: se un admin cambia ruolo, aggiorniamo il token
  // così le regole di sicurezza vedono subito i nuovi permessi.
  useEffect(() => {
    if (!user) return;
    return onSnapshot(doc(db, 'users', user.uid), async (snap) => {
      const data = snap.exists() ? ({ uid: snap.id, ...snap.data() } as UserProfile) : null;
      setProfile(data);
      const nextRole = data?.active ? data.role : null;
      if (nextRole !== lastRole.current) {
        const token = await user.getIdTokenResult(true);
        lastRole.current = (token.claims.role as string) || null;
        setClaimRole((token.claims.role as UserRole) || null);
      }
      setProfileReady(true);
    }, () => setProfileReady(true));
  }, [user]);

  const value = useMemo<AuthState>(() => {
    // Il ruolo effettivo è quello nel token (lo stesso usato dalle regole)
    const role = profile?.active ? claimRole : null;
    return {
      user,
      profile,
      role,
      loading: !authReady || !profileReady,
      pending: !!user && profileReady && !role,
      displayName: profile?.displayName || user?.email?.split('@')[0] || '',
      can: (p) => canRole(role, p),
      logout: () => signOut(auth),
    };
  }, [user, profile, claimRole, authReady, profileReady]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthState => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fuori da AuthProvider');
  return ctx;
};
