import { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { api } from '../lib/api';
import { auth, googleAuthProvider } from '../lib/firebase';
import { useAppStore } from '../store/useAppStore';
import type { StaffRole, StaffUserDTO } from '../types/pos';

interface StaffAuthModalProps {
  preferredRole?: StaffRole;
  onSuccess: (user: StaffUserDTO) => void;
  onClose?: () => void;
  embedded?: boolean;
}

const ROLE_LABELS: Record<StaffRole, string> = {
  ADMIN: 'Super Admin / Manager',
  KITCHEN: 'Kitchen Staff (Chef)',
  WAITER: 'Waiter / Room Service',
  CASHIER: 'Cashier / Front Desk',
};

export function StaffAuthModal({
  preferredRole,
  onSuccess,
  onClose,
  embedded = false,
}: StaffAuthModalProps) {
  const setStaffSession = useAppStore((s) => s.setStaffSession);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [seededAccounts, setSeededAccounts] = useState<
    Array<{ name: string; email: string; role: StaffRole }>
  >([]);

  const [email, setEmail] = useState('admin@aurelia.hotel');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getAuthStatus()
      .then((res) => {
        if (!active) return;
        setNeedsSetup(res.needsInitialSetup);
        setSeededAccounts(res.seededAccounts);
        if (preferredRole) {
          const match = res.seededAccounts.find((a) => a.role === preferredRole);
          if (match) setEmail(match.email);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to check auth status.');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [preferredRole]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid staff email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const result = needsSetup
        ? await api.setupStaffPasscode({ passcode: password, email: email.trim() })
        : await api.loginStaff({ email: email.trim(), password });

      setStaffSession(result.token, result.user);
      onSuccess(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      const result = await api.loginWithFirebaseToken(idToken);
      setStaffSession(result.token, result.user);
      onSuccess(result.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In was cancelled or failed.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const content = (
    <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#D95D24]">
            Internal Staff Portal · Role-Based Access
          </p>
          <h2 className="mt-1 font-display text-xl font-bold text-neutral-950">
            {needsSetup ? 'Initialize Staff Passcode' : 'Staff Sign In'}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-600">
            {needsSetup
              ? 'First-time setup: choose a staff passcode (minimum 8 characters) to activate your seeded Admin, Kitchen, Waiter, and Cashier accounts.'
              : 'Authenticate with your staff email and password or Google Workspace account.'}
          </p>
        </div>
        {onClose && !embedded && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {loadingStatus ? (
        <div className="mt-6 space-y-3">
          <div className="h-10 animate-pulse rounded-lg bg-neutral-100" />
          <div className="h-10 animate-pulse rounded-lg bg-neutral-100" />
        </div>
      ) : (
        <>
          {seededAccounts.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-xs font-medium text-neutral-500">
                Select Staff Station Account
              </p>
              <div className="grid grid-cols-2 gap-2">
                {seededAccounts.slice(0, 4).map((acc) => {
                  const active = email.toLowerCase() === acc.email.toLowerCase();
                  return (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => setEmail(acc.email)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-neutral-950 bg-neutral-950 text-white'
                          : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-300'
                      }`}
                    >
                      <p className="text-xs font-semibold">{acc.role}</p>
                      <p
                        className={`truncate text-[11px] ${
                          active ? 'text-neutral-300' : 'text-neutral-500'
                        }`}
                      >
                        {acc.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="staff-email"
                className="block text-xs font-medium text-neutral-700"
              >
                Staff Email
              </label>
              <input
                id="staff-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@aurelia.hotel"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="staff-password"
                className="block text-xs font-medium text-neutral-700"
              >
                {needsSetup ? 'Create Workspace Staff Passcode' : 'Password'}
              </label>
              <input
                id="staff-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-neutral-950 focus:outline-none"
              />
              {needsSetup && (
                <p className="mt-1.5 text-[11px] text-neutral-500">
                  Hashed securely on the server with scrypt and applies to all 4
                  seeded role accounts.
                </p>
              )}
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-60"
            >
              {needsSetup ? (
                <>
                  <KeyRound className="h-4 w-4" />
                  {submitting ? 'Initializing...' : 'Set Passcode & Enter Station'}
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  {submitting ? 'Signing in...' : 'Sign In with Email'}
                </>
              )}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-neutral-400">
            <div className="h-px flex-1 bg-neutral-200" />
            <span>or</span>
            <div className="h-px flex-1 bg-neutral-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4 text-neutral-700" />
            {googleLoading ? 'Connecting Google...' : 'Continue with Google Sign-In'}
          </button>

          {preferredRole && (
            <p className="mt-4 text-center text-xs text-neutral-500">
              Requested station: {ROLE_LABELS[preferredRole]}
            </p>
          )}
        </>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-7xl items-center justify-center px-4 py-10">
        {content}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      {content}
    </div>
  );
}
