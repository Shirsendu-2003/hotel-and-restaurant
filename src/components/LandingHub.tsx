import { useState } from 'react';
import { ArrowRight, BedDouble, QrCode, Utensils } from 'lucide-react';
import type { TableRoomDTO } from '../types/pos';

interface LandingHubProps {
  locations: TableRoomDTO[];
  isLoading: boolean;
  onLaunchQr: (code: string, token: string) => void;
  onNavigateStaff: (station: 'kitchen' | 'waiter' | 'cashier' | 'admin') => void;
}

const STATUS_TEXT: Record<string, { label: string; className: string }> = {
  AVAILABLE: { label: 'Available', className: 'text-emerald-700' },
  OCCUPIED: { label: 'Occupied', className: 'text-amber-700' },
  BILL_REQUESTED: { label: 'Bill Requested', className: 'text-red-700' },
};

export function LandingHub({
  locations,
  isLoading,
  onLaunchQr,
  onNavigateStaff,
}: LandingHubProps) {
  const [filterType, setFilterType] = useState<'ALL' | 'TABLE' | 'ROOM'>('ALL');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const tables = locations.filter((l) => l.type === 'TABLE');
  const rooms = locations.filter((l) => l.type === 'ROOM');
  const visibleLocations =
    filterType === 'ALL'
      ? locations
      : locations.filter((l) => l.type === filterType);

  const defaultTable = tables[0];
  const defaultRoom = rooms[0];

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Split Architectural Hero */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-7 sm:p-9 lg:col-span-6">
          <div>
            <p className="text-xs font-medium text-neutral-500">
              Aurelia Grand Hotel &amp; Bistro · Table &amp; In-Room Dining
            </p>
            <h1 className="mt-3 max-w-xl font-display text-3xl font-bold tracking-tight text-neutral-950 [text-wrap:balance] sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
              Instant QR table ordering, live kitchen pacing, and unified room billing.
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-neutral-600">
              Guests scan their table or suite QR code to browse menus, track live
              cooking timers, summon service, and pay online or to their hotel folio
              without creating an account.
            </p>
          </div>

          <div className="mt-8 space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              {defaultTable && (
                <button
                  type="button"
                  onClick={() => onLaunchQr(defaultTable.code, defaultTable.qrToken)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#D95D24] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#bf4e1c] whitespace-nowrap"
                >
                  <QrCode className="h-4 w-4" />
                  Scan Table {defaultTable.code}
                </button>
              )}
              {defaultRoom && (
                <button
                  type="button"
                  onClick={() => onLaunchQr(defaultRoom.code, defaultRoom.qrToken)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 whitespace-nowrap"
                >
                  <BedDouble className="h-4 w-4" />
                  Scan Room {defaultRoom.code}
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-neutral-200 pt-5 text-xs">
              <div>
                <p className="font-mono-num text-lg font-bold text-neutral-950">
                  {tables.length}
                </p>
                <p className="text-neutral-500">Dining Tables</p>
              </div>
              <div>
                <p className="font-mono-num text-lg font-bold text-neutral-950">
                  {rooms.length}
                </p>
                <p className="text-neutral-500">Hotel Suites</p>
              </div>
              <div>
                <p className="font-mono-num text-lg font-bold text-neutral-950">
                  0 sec
                </p>
                <p className="text-neutral-500">Guest Login Friction</p>
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-900 lg:col-span-6">
          {!heroImgFailed ? (
            <img
              src="/src/assets/images/hero_dining_bistro_1796812247440.jpg"
              alt="Aurelia Grand Hotel modern dining room with marble tables and warm evening lighting"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="h-64 w-full object-cover sm:h-80 lg:h-full"
            />
          ) : (
            <div className="flex h-64 w-full flex-col items-center justify-center bg-neutral-900 p-8 text-center text-white lg:h-full">
              <Utensils className="h-8 w-8 text-[#D95D24]" />
              <p className="mt-3 font-display text-lg font-semibold">
                Aurelia Grand Hotel &amp; Bistro
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Staff Operational Stations */}
      <section className="mt-10 border-t border-neutral-200 pt-8">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-xl font-bold text-neutral-950">
              Staff Operational Stations
            </h2>
            <p className="mt-1 text-sm text-neutral-600">
              Role-restricted consoles synchronized in real time across dining floor,
              kitchen pass, and front desk.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              id: 'kitchen' as const,
              title: 'Kitchen Display (KDS)',
              role: 'Chef & Line',
              desc: 'Live order tickets, batch item counters, and one-tap cooking status updates.',
            },
            {
              id: 'waiter' as const,
              title: 'Waiter & Room Service',
              role: 'Floor Stewards',
              desc: 'Ready-to-serve pickups, Call Waiter alerts, and table-side payment collection.',
            },
            {
              id: 'cashier' as const,
              title: 'Cashier & Front Desk',
              role: 'Billing Counter',
              desc: 'Settle cash and card checks, post hotel room charges, and issue GST receipts.',
            },
            {
              id: 'admin' as const,
              title: 'Admin & Operations',
              role: 'General Manager',
              desc: 'Floor grid, daily revenue analytics, menu stock toggles, and printable QR cards.',
            },
          ].map((station) => (
            <button
              key={station.id}
              type="button"
              onClick={() => onNavigateStaff(station.id)}
              className="group flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 text-left transition-colors hover:border-neutral-400"
            >
              <div>
                <p className="text-xs font-medium text-neutral-500">{station.role}</p>
                <h3 className="mt-1.5 font-display text-base font-semibold text-neutral-950">
                  {station.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                  {station.desc}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#D95D24]">
                Open Station
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Instant QR Code Table & Room Directory */}
      <section className="mt-10 border-t border-neutral-200 pt-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-xl font-bold text-neutral-950">
              Simulate a Table or Room QR Scan
            </h2>
            <p className="mt-1 text-sm text-neutral-600">
              Select any dining table or hotel room to launch an instant zero-login
              guest session.
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1 rounded-lg bg-neutral-200/70 p-1"
            role="tablist"
            aria-label="Filter locations by type"
          >
            {(
              [
                { key: 'ALL', label: `All (${locations.length})` },
                { key: 'TABLE', label: `Tables (${tables.length})` },
                { key: 'ROOM', label: `Hotel Rooms (${rooms.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filterType === tab.key}
                onClick={() => setFilterType(tab.key)}
                className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  filterType === tab.key
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100"
              />
            ))}
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {visibleLocations.map((loc) => {
              const statusInfo = STATUS_TEXT[loc.status] || STATUS_TEXT.AVAILABLE;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => onLaunchQr(loc.code, loc.qrToken)}
                  className="group flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-4 text-left transition-colors hover:border-[#D95D24]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono-num text-base font-bold text-neutral-950">
                      {loc.code}
                    </span>
                    <span className={`text-xs font-medium ${statusInfo.className}`}>
                      {statusInfo.label}
                    </span>
                  </div>
                  <div className="mt-2">
                    <p className="truncate text-sm font-medium text-neutral-800">
                      {loc.label}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      {loc.type === 'ROOM' ? 'Room Service' : `${loc.capacity} seats`} ·
                      Tap to scan
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
