import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { AdminPortalView } from './components/AdminPortalView';
import { CashierCounterView } from './components/CashierCounterView';
import { GuestMenuView } from './components/GuestMenuView';
import { KitchenKdsView } from './components/KitchenKdsView';
import { LandingHub } from './components/LandingHub';
import { StaffAuthModal } from './components/StaffAuthModal';
import { WaiterPortalView } from './components/WaiterPortalView';
import { api } from './lib/api';
import { useAppStore } from './store/useAppStore';
import type { StaffRole } from './types/pos';

type RouteView =
  | { kind: 'hub' }
  | { kind: 'guest'; code: string; token: string }
  | { kind: 'kitchen' }
  | { kind: 'waiter' }
  | { kind: 'cashier' }
  | { kind: 'admin' };

function parseLocation(): RouteView {
  const pathname = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  if (pathname.startsWith('/menu')) {
    const code = params.get('code');
    const token = params.get('token');
    if (code && token) {
      return { kind: 'guest', code, token };
    }
  }
  if (pathname === '/kitchen') return { kind: 'kitchen' };
  if (pathname === '/waiter') return { kind: 'waiter' };
  if (pathname === '/cashier') return { kind: 'cashier' };
  if (pathname === '/admin') return { kind: 'admin' };
  return { kind: 'hub' };
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

const STATION_ROLE_MAP: Record<'kitchen' | 'waiter' | 'cashier' | 'admin', StaffRole> = {
  kitchen: 'KITCHEN',
  waiter: 'WAITER',
  cashier: 'CASHIER',
  admin: 'ADMIN',
};

function AppShell() {
  const [route, setRoute] = useState<RouteView>(() => parseLocation());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const { staffUser, clearStaffSession, clearCart } = useAppStore();

  useEffect(() => {
    const onPop = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (path: string, nextRoute: RouteView) => {
    window.history.pushState({}, '', path);
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const directoryQuery = useQuery({
    queryKey: ['public-directory'],
    queryFn: api.getDirectory,
  });

  const handleLaunchQr = (code: string, token: string) => {
    clearCart();
    navigate(
      `/menu?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`,
      { kind: 'guest', code, token }
    );
  };

  const handleNavigateStaff = (station: 'kitchen' | 'waiter' | 'cashier' | 'admin') => {
    navigate(`/${station}`, { kind: station });
  };

  const isDarkKds = route.kind === 'kitchen' && Boolean(staffUser);

  const renderStaffProtected = (
    station: 'kitchen' | 'waiter' | 'cashier' | 'admin'
  ) => {
    const requiredRole = STATION_ROLE_MAP[station];

    if (!staffUser) {
      return (
        <StaffAuthModal
          embedded
          preferredRole={requiredRole}
          onSuccess={() => {
            // Stay on requested station now that auth is established
          }}
        />
      );
    }

    const isPermitted =
      staffUser.role === 'ADMIN' || staffUser.role === requiredRole;

    if (!isPermitted) {
      return (
        <main className="mx-auto max-w-lg px-4 py-16 text-center">
          <div className="rounded-2xl border border-neutral-200 bg-white p-8">
            <p className="text-xs font-semibold text-red-700">
              Role-Based Access Restricted
            </p>
            <h1 className="mt-1.5 font-display text-xl font-bold text-neutral-950">
              Signed in as {staffUser.role}
            </h1>
            <p className="mt-2 text-sm text-neutral-600">
              {staffUser.name} ({staffUser.email}) does not have permission to open
              the {station.toUpperCase()} station. Switch staff accounts to continue.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => clearStaffSession()}
                className="rounded-lg bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800"
              >
                Switch Staff Account
              </button>
              <button
                type="button"
                onClick={() => navigate('/', { kind: 'hub' })}
                className="rounded-lg border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-50"
              >
                Back to Hub
              </button>
            </div>
          </div>
        </main>
      );
    }

    if (station === 'kitchen') return <KitchenKdsView />;
    if (station === 'waiter') return <WaiterPortalView />;
    if (station === 'cashier') return <CashierCounterView />;
    return <AdminPortalView onLaunchQr={handleLaunchQr} />;
  };

  return (
    <div
      className={`min-h-screen ${
        isDarkKds ? 'bg-[#0F1419] text-neutral-100' : 'bg-[#F8F9FA] text-neutral-900'
      }`}
    >
      {/* Top Bar Contract: Exactly 3 Zones separated by gap-8 */}
      <header
        className={`sticky top-0 z-30 border-b no-print ${
          isDarkKds
            ? 'border-[#27313D] bg-[#0F1419]/95 backdrop-blur-md'
            : 'border-neutral-200 bg-white/95 backdrop-blur-md'
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/', { kind: 'hub' });
            }}
            className={`font-display text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0 ${
              isDarkKds ? 'text-white' : 'text-neutral-950'
            }`}
          >
            Aurelia
          </a>

          {/* Zone 2: 5 Concise Single-Line Text Navigation Links */}
          <nav
            aria-label="Primary station navigation"
            className="hidden items-center gap-6 text-sm font-medium md:flex"
          >
            {[
              { label: 'Scan QR', active: route.kind === 'hub' || route.kind === 'guest', onClick: () => navigate('/', { kind: 'hub' }) },
              { label: 'Kitchen', active: route.kind === 'kitchen', onClick: () => handleNavigateStaff('kitchen') },
              { label: 'Waiter', active: route.kind === 'waiter', onClick: () => handleNavigateStaff('waiter') },
              { label: 'Cashier', active: route.kind === 'cashier', onClick: () => handleNavigateStaff('cashier') },
              { label: 'Admin', active: route.kind === 'admin', onClick: () => handleNavigateStaff('admin') },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                  item.active
                    ? 'border-[#D95D24] font-semibold ' +
                      (isDarkKds ? 'text-white' : 'text-neutral-950')
                    : 'border-transparent ' +
                      (isDarkKds
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-neutral-600 hover:text-neutral-950')
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {staffUser ? (
              <button
                type="button"
                onClick={() => clearStaffSession()}
                className={`min-h-[40px] rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isDarkKds
                    ? 'border-[#27313D] bg-[#161D24] text-neutral-100 hover:border-neutral-500'
                    : 'border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50'
                }`}
              >
                Sign Out ({staffUser.role})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[40px] rounded-lg bg-neutral-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 whitespace-nowrap shrink-0"
              >
                Staff Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Route Views */}
      {route.kind === 'hub' && (
        <LandingHub
          locations={directoryQuery.data?.locations || []}
          isLoading={directoryQuery.isLoading}
          onLaunchQr={handleLaunchQr}
          onNavigateStaff={handleNavigateStaff}
        />
      )}

      {route.kind === 'guest' && (
        <GuestMenuView
          code={route.code}
          qrToken={route.token}
          onExitToHub={() => navigate('/', { kind: 'hub' })}
        />
      )}

      {route.kind === 'kitchen' && renderStaffProtected('kitchen')}
      {route.kind === 'waiter' && renderStaffProtected('waiter')}
      {route.kind === 'cashier' && renderStaffProtected('cashier')}
      {route.kind === 'admin' && renderStaffProtected('admin')}

      {authModalOpen && (
        <StaffAuthModal
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(user) => {
            setAuthModalOpen(false);
            const target =
              user.role === 'KITCHEN'
                ? 'kitchen'
                : user.role === 'WAITER'
                  ? 'waiter'
                  : user.role === 'CASHIER'
                    ? 'cashier'
                    : 'admin';
            handleNavigateStaff(target);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  );
}
