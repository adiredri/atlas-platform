import { useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { loginRequest, recoverRequest, signupRequest, type AuthResult } from '../api';
import { supabase } from '../client';
import { flushNow, startProgressSync } from '../progress/controller';
import { queue, setProgressOwner, notifyProgress } from '../progress/store';
import type { Profile } from '../types';

export interface AuthState {
  status: 'loading' | 'anon' | 'authed';
  userId: string | null;
  profile: Profile | null;
}

let state: AuthState = { status: 'loading', userId: null, profile: null };
const listeners = new Set<() => void>();
function set(next: AuthState) {
  state = next;
  listeners.forEach((l) => l());
}

export const getAuth = () => state;
export function useAuth(): AuthState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

async function loadProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase.from('profiles').select('id, username, display_name, avatar').eq('id', userId).maybeSingle();
  return (data as Profile | null) ?? null;
}

async function apply(session: Session | null) {
  if (!session) {
    setProgressOwner(null);
    set({ status: 'anon', userId: null, profile: null });
    return;
  }
  const userId = session.user.id;
  setProgressOwner(userId);
  // progress made before signing in belongs to this person from now on
  if (queue.adopt(userId)) notifyProgress();
  set({ status: 'authed', userId, profile: state.userId === userId ? state.profile : null });
  const profile = await loadProfile(userId);
  if (getAuth().userId === userId) set({ status: 'authed', userId, profile });
}

let started = false;
/** Called once from main.tsx. Restores the stored session and starts the progress sync. */
export function initAuth(): void {
  if (started) return;
  started = true;
  startProgressSync(() => state.userId);
  supabase.auth.onAuthStateChange((_event, session) => {
    // never await supabase calls inside this callback (deadlock risk): hand over to a microtask
    queueMicrotask(() => void apply(session));
  });
  void supabase.auth.getSession().then(({ data }) => apply(data.session));
}

async function adoptSession(res: AuthResult): Promise<boolean> {
  if (!res.session) return false;
  const { error } = await supabase.auth.setSession({ access_token: res.session.access_token, refresh_token: res.session.refresh_token });
  if (error) return false;
  const userId = (await supabase.auth.getUser()).data.user?.id;
  if (userId) void flushNow(userId);
  return true;
}

export async function login(username: string, password: string): Promise<void> {
  const res = await loginRequest({ username, password });
  await adoptSession(res);
}

/** Returns the recovery code, which the person must be shown exactly once. */
export async function signup(input: { username: string; password: string; invite_code: string; display_name?: string }): Promise<string> {
  const res = await signupRequest(input);
  await adoptSession(res);
  return res.recovery_code;
}

/** Resets the password with a recovery code; returns the NEW recovery code. */
export async function recover(username: string, recoveryCode: string, newPassword: string): Promise<string> {
  const res = await recoverRequest({ username, recovery_code: recoveryCode, new_password: newPassword });
  return res.recovery_code;
}

export async function logout(): Promise<void> {
  await supabase.auth.signOut();
}
