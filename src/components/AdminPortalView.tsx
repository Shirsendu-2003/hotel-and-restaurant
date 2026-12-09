import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeCanvas } from 'qrcode.react';
import {
  BarChart3,
  Download,
  ExternalLink,
  Plus,
  Printer,
  QrCode,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../lib/api';
import { useRealtime } from '../lib/useRealtime';
import type {
  DietaryType,
  MenuItemDTO,
  StaffRole,
  TableRoomDTO,
  TableRoomType,
} from '../types/pos';
import { formatCurrency } from '../utils/posLogic';

interface AdminPortalViewProps {
  onLaunchQr: (code: string, token: string) => void;
}

type AdminTab = 'analytics' | 'menu' | 'qr' | 'staff';

const STATUS_STYLE: Record<string, { label: string; color: string }> = {
  AVAILABLE: { label: 'Available', color: 'text-emerald-700' },
  OCCUPIED: { label: 'Occupied', color: 'text-amber-700' },
  BILL_REQUESTED: { label: 'Bill Requested', color: 'text-red-700' },
};

export function AdminPortalView({ onLaunchQr }: AdminPortalViewProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Menu form state
  const [editingItemId, setEditingItemId] = useState<number | undefined>(undefined);
  const [dishName, setDishName] = useState('');
  const [dishDesc, setDishDesc] = useState('');
  const [dishPrice, setDishPrice] = useState('18.00');
  const [dishPrep, setDishPrep] = useState('15');
  const [dishCategoryId, setDishCategoryId] = useState<number>(0);
  const [dishDietary, setDishDietary] = useState<DietaryType>('VEG');

  // Location / QR form state
  const [locCode, setLocCode] = useState('');
  const [locType, setLocType] = useState<TableRoomType>('TABLE');
  const [locLabel, setLocLabel] = useState('');
  const [locCapacity, setLocCapacity] = useState('4');
  const [selectedQrLoc, setSelectedQrLoc] = useState<TableRoomDTO | null>(null);
  const qrCanvasContainerRef = useRef<HTMLDivElement | null>(null);

  // Staff form state
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('WAITER');

  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    queryFn: api.getAdminOverview,
    refetchInterval: 20000,
  });

  useRealtime(['/topic/admin'], () => {
    queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
  });

  const stockMutation = useMutation({
    mutationFn: ({ id, isAvailable }: { id: number; isAvailable: boolean }) =>
      api.toggleMenuItemStock(id, isAvailable),
    onSuccess: (item) => {
      setFeedback(
        `${item.name} marked ${item.isAvailable ? 'Available' : 'Sold Out'}. Guest menus updated live.`
      );
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['public-menu'] });
    },
  });

  const saveMenuMutation = useMutation({
    mutationFn: api.saveMenuItem,
    onSuccess: (item) => {
      setErrorBanner(null);
      setFeedback(`Saved menu item "${item.name}".`);
      setEditingItemId(undefined);
      setDishName('');
      setDishDesc('');
      setDishPrice('18.00');
      setDishPrep('15');
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['public-menu'] });
    },
    onError: (err) => {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save dish.');
    },
  });

  const createLocMutation = useMutation({
    mutationFn: api.createLocation,
    onSuccess: (created) => {
      setErrorBanner(null);
      setFeedback(`Created ${created.code} (${created.label}) with printable QR card.`);
      setLocCode('');
      setLocLabel('');
      setSelectedQrLoc(created);
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['public-directory'] });
    },
    onError: (err) => {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create location.');
    },
  });

  const createStaffMutation = useMutation({
    mutationFn: api.createStaff,
    onSuccess: (user) => {
      setErrorBanner(null);
      setFeedback(`Added ${user.name} (${user.role}).`);
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    },
    onError: (err) => {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to add staff.');
    },
  });

  const toggleStaffMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      api.toggleStaffActive(id, isActive),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    },
  });

  const data = overviewQuery.data;
  const analytics = data?.analytics;
  const locations = data?.locations || [];
  const categories = data?.categories || [];
  const menuItems = data?.menuItems || [];
  const staff = data?.staff || [];

  const activeQrLoc = selectedQrLoc || locations[0] || null;
  const getQrUrl = (loc: TableRoomDTO) =>
    `${window.location.origin}/menu?code=${encodeURIComponent(loc.code)}&token=${encodeURIComponent(loc.qrToken)}`;

  const handleDownloadQrCard = (loc: TableRoomDTO) => {
    const sourceCanvas = qrCanvasContainerRef.current?.querySelector('canvas');
    if (!sourceCanvas) return;

    const card = document.createElement('canvas');
    card.width = 720;
    card.height = 960;
    const ctx = card.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, card.width, card.height);
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, card.width - 48, card.height - 48);

    ctx.fillStyle = '#111827';
    ctx.font = '700 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AURELIA GRAND HOTEL & BISTRO', card.width / 2, 110);

    ctx.fillStyle = '#D95D24';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(
      loc.type === 'ROOM' ? 'IN-ROOM DINING · SCAN TO ORDER' : 'TABLE DINING · SCAN TO ORDER',
      card.width / 2,
      155
    );

    ctx.drawImage(sourceCanvas, 150, 210, 420, 420);

    ctx.fillStyle = '#111827';
    ctx.font = '700 52px monospace';
    ctx.fillText(loc.code, card.width / 2, 720);

    ctx.fillStyle = '#4B5563';
    ctx.font = '500 26px sans-serif';
    ctx.fillText(loc.label, card.width / 2, 768);

    ctx.fillStyle = '#6B7280';
    ctx.font = '400 20px sans-serif';
    ctx.fillText(
      'Zero app download · Zero login · Live kitchen timer',
      card.width / 2,
      850
    );

    const link = document.createElement('a');
    link.download = `aurelia-qr-${loc.code.toLowerCase()}.png`;
    link.href = card.toDataURL('image/png');
    link.click();
  };

  const handleEditDish = (item: MenuItemDTO) => {
    setEditingItemId(item.id);
    setDishName(item.name);
    setDishDesc(item.description);
    setDishPrice(item.price.toFixed(2));
    setDishPrep(String(item.prepTimeMinutes));
    setDishCategoryId(item.categoryId);
    setDishDietary(item.dietaryType);
  };

  const handleSaveDish = (e: React.FormEvent) => {
    e.preventDefault();
    const catId = dishCategoryId || categories[0]?.id;
    if (!catId) return;
    saveMenuMutation.mutate({
      id: editingItemId,
      categoryId: catId,
      name: dishName,
      description: dishDesc,
      price: Number(dishPrice),
      prepTimeMinutes: Number(dishPrep),
      dietaryType: dishDietary,
      isAvailable: true,
    });
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Header & Section Tabs */}
      <div className="flex flex-col justify-between gap-4 border-b border-neutral-200 pb-5 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-medium text-[#D95D24]">
            Super Admin &amp; Operations Manager
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-neutral-950">
            Hospitality Command Center
          </h1>
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-neutral-200/70 p-1"
          role="tablist"
          aria-label="Admin sections"
        >
          {(
            [
              { id: 'analytics', label: 'Floor & Analytics', icon: BarChart3 },
              { id: 'menu', label: 'Menu & Prep Times', icon: UtensilsCrossed },
              { id: 'qr', label: 'QR Generator', icon: QrCode },
              { id: 'staff', label: 'Staff RBAC', icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
        >
          {feedback}
        </div>
      )}
      {errorBanner && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
        >
          {errorBanner}
        </div>
      )}

      {/* TAB 1: LIVE FLOOR GRID & REVENUE ANALYTICS */}
      {activeTab === 'analytics' && analytics && (
        <div className="mt-6 space-y-8">
          {/* 4-Column KPI Strip */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <p className="text-xs font-medium text-neutral-500">
                Total Settled Revenue
              </p>
              <p className="mt-2 font-mono-num text-2xl font-bold text-neutral-950">
                {formatCurrency(analytics.totalRevenue)}
              </p>
              <p className="mt-1.5 text-xs text-neutral-500">
                Online {formatCurrency(analytics.onlineRevenue)} · Offline{' '}
                {formatCurrency(analytics.offlineRevenue + analytics.roomChargeRevenue)}
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <p className="text-xs font-medium text-neutral-500">
                Order Volume
              </p>
              <p className="mt-2 font-mono-num text-2xl font-bold text-neutral-950">
                {analytics.totalOrders}
              </p>
              <p className="mt-1.5 text-xs text-neutral-500">
                {analytics.activeOrders} active in kitchen / pass right now
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <p className="text-xs font-medium text-neutral-500">
                Average Prep Time
              </p>
              <p className="mt-2 font-mono-num text-2xl font-bold text-neutral-950">
                {analytics.avgPrepTimeMinutes} min
              </p>
              <p className="mt-1.5 text-xs text-neutral-500">
                Across all active kitchen items
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <p className="text-xs font-medium text-neutral-500">
                Live Floor Occupancy
              </p>
              <p className="mt-2 font-mono-num text-2xl font-bold text-neutral-950">
                {analytics.occupiedCount} / {analytics.totalLocations}
              </p>
              <p className="mt-1.5 text-xs text-neutral-500">
                Active dining tables &amp; hotel suites
              </p>
            </div>
          </section>

          {/* Revenue Channel Split + Top-Selling Dishes */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-neutral-200 bg-white p-5 lg:col-span-5">
              <h2 className="font-display text-base font-bold text-neutral-950">
                Revenue Breakdown by Mode
              </h2>
              <p className="mt-0.5 text-xs text-neutral-500">
                Online instant payments vs. table-side cash/card and hotel room folios.
              </p>

              <div className="mt-5 space-y-4">
                {[
                  {
                    label: 'Online Checkout (UPI / Card / Wallet)',
                    amount: analytics.onlineRevenue,
                    barColor: 'bg-[#D95D24]',
                  },
                  {
                    label: 'Offline Cash & Table Card Terminal',
                    amount: analytics.offlineRevenue,
                    barColor: 'bg-neutral-900',
                  },
                  {
                    label: 'Hotel Room Folio Charges',
                    amount: analytics.roomChargeRevenue,
                    barColor: 'bg-emerald-700',
                  },
                ].map((channel) => {
                  const pct =
                    analytics.totalRevenue > 0
                      ? Math.round((channel.amount / analytics.totalRevenue) * 100)
                      : 0;
                  return (
                    <div key={channel.label}>
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-medium text-neutral-700">
                          {channel.label}
                        </span>
                        <span className="font-mono-num font-semibold text-neutral-950">
                          {formatCurrency(channel.amount)} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-neutral-100">
                        <div
                          className={`h-full rounded-full ${channel.barColor}`}
                          style={{ width: `${Math.max(pct, channel.amount > 0 ? 4 : 0)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-5 lg:col-span-7">
              <h2 className="font-display text-base font-bold text-neutral-950">
                Top-Selling Menu Items
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 text-neutral-500">
                    <tr>
                      <th className="py-2.5 font-semibold">Dish</th>
                      <th className="py-2.5 text-right font-semibold">Qty Sold</th>
                      <th className="py-2.5 text-right font-semibold">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {analytics.topSellingItems.map((item) => (
                      <tr key={item.menuItemId}>
                        <td className="py-2.5 font-medium text-neutral-900">
                          {item.name}
                        </td>
                        <td className="py-2.5 text-right font-mono-num text-neutral-700">
                          {item.quantitySold}
                        </td>
                        <td className="py-2.5 text-right font-mono-num font-semibold text-neutral-950">
                          {formatCurrency(item.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Live Floor Grid */}
          <section>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-neutral-950">
                  Live Table &amp; Hotel Room Floor Grid
                </h2>
                <p className="text-xs text-neutral-500">
                  Click any location to open its live guest QR menu or inspect status.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {locations.map((loc) => {
                const st = STATUS_STYLE[loc.status] || STATUS_STYLE.AVAILABLE;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => onLaunchQr(loc.code, loc.qrToken)}
                    className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-4 text-left transition-colors hover:border-[#D95D24]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-base font-bold text-neutral-950">
                        {loc.code}
                      </span>
                      <span className={`text-[11px] font-semibold ${st.color}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-xs font-medium text-neutral-700">
                      {loc.label}
                    </p>
                    <p className="mt-2 font-mono-num text-xs text-neutral-500">
                      {loc.activeOrderCount && loc.activeOrderCount > 0
                        ? `${loc.activeOrderCount} order(s) · ${formatCurrency(loc.activeTotalAmount || 0)}`
                        : loc.type === 'ROOM'
                          ? 'Hotel Suite'
                          : `${loc.capacity} seats`}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: MENU & PREP-TIME MANAGER */}
      {activeTab === 'menu' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Add / Edit Dish Form */}
          <section className="rounded-xl border border-neutral-200 bg-white p-5 lg:col-span-4">
            <h2 className="font-display text-base font-bold text-neutral-950">
              {editingItemId ? 'Edit Menu Item' : 'Add New Menu Item'}
            </h2>
            <form onSubmit={handleSaveDish} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="dish-name"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Dish Name
                </label>
                <input
                  id="dish-name"
                  type="text"
                  required
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  placeholder="Saffron Malai Kofta"
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="dish-desc"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Description
                </label>
                <textarea
                  id="dish-desc"
                  rows={2}
                  required
                  value={dishDesc}
                  onChange={(e) => setDishDesc(e.target.value)}
                  placeholder="House-made paneer dumplings in velvety saffron cashew gravy."
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="dish-price"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Price (USD)
                  </label>
                  <input
                    id="dish-price"
                    type="number"
                    step="0.50"
                    min="1"
                    required
                    value={dishPrice}
                    onChange={(e) => setDishPrice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 font-mono-num text-sm focus:border-neutral-950 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dish-prep"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Prep Time (min)
                  </label>
                  <input
                    id="dish-prep"
                    type="number"
                    min="2"
                    max="90"
                    required
                    value={dishPrep}
                    onChange={(e) => setDishPrep(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 font-mono-num text-sm focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="dish-category"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Category
                  </label>
                  <select
                    id="dish-category"
                    value={dishCategoryId || categories[0]?.id || ''}
                    onChange={(e) => setDishCategoryId(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dish-diet"
                    className="block text-xs font-medium text-neutral-700"
                  >
                    Dietary Type
                  </label>
                  <select
                    id="dish-diet"
                    value={dishDietary}
                    onChange={(e) =>
                      setDishDietary(e.target.value as DietaryType)
                    }
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                  >
                    <option value="VEG">Vegetarian</option>
                    <option value="NON_VEG">Non-Veg</option>
                    <option value="VEGAN">Vegan</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={saveMenuMutation.isPending}
                  className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-neutral-950 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {editingItemId ? 'Update Dish' : 'Add Dish to Menu'}
                </button>
                {editingItemId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItemId(undefined);
                      setDishName('');
                      setDishDesc('');
                    }}
                    className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Live Menu Inventory & One-Click Stock Toggles */}
          <section className="rounded-xl border border-neutral-200 bg-white lg:col-span-8">
            <div className="border-b border-neutral-200 px-5 py-4">
              <h2 className="font-display text-base font-bold text-neutral-950">
                Active Menu Catalog ({menuItems.length} items)
              </h2>
              <p className="text-xs text-neutral-500">
                Toggling stock immediately broadcasts Sold Out badges to all connected
                table and room QR menus.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Dish</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 text-right font-semibold">Prep</th>
                    <th className="px-4 py-3 text-right font-semibold">Price</th>
                    <th className="px-4 py-3 text-right font-semibold">Stock &amp; Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {menuItems.map((item) => (
                    <tr key={item.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-neutral-950">{item.name}</p>
                        <p className="text-[11px] text-neutral-500">
                          {item.dietaryType.replace('_', '-')}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-neutral-600">
                        {item.categoryName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-neutral-700">
                        {item.prepTimeMinutes}m
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-neutral-950">
                        {formatCurrency(item.price)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditDish(item)}
                            className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              stockMutation.mutate({
                                id: item.id,
                                isAvailable: !item.isAvailable,
                              })
                            }
                            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                              item.isAvailable
                                ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'bg-red-50 text-red-700 hover:bg-red-100'
                            }`}
                          >
                            {item.isAvailable ? 'In Stock' : 'Sold Out'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: PRINTABLE QR GENERATOR */}
      {activeTab === 'qr' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Create Table / Room + Selector */}
          <section className="space-y-5 lg:col-span-5">
            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <h2 className="font-display text-base font-bold text-neutral-950">
                Create Table or Hotel Room QR
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createLocMutation.mutate({
                    code: locCode,
                    type: locType,
                    label: locLabel,
                    capacity: Number(locCapacity),
                  });
                }}
                className="mt-4 space-y-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="qr-code"
                      className="block text-xs font-medium text-neutral-700"
                    >
                      Code (e.g. T-11, R-204)
                    </label>
                    <input
                      id="qr-code"
                      type="text"
                      required
                      value={locCode}
                      onChange={(e) => setLocCode(e.target.value)}
                      placeholder="R-204"
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 font-mono-num text-sm uppercase focus:border-neutral-950 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="qr-type"
                      className="block text-xs font-medium text-neutral-700"
                    >
                      Type
                    </label>
                    <select
                      id="qr-type"
                      value={locType}
                      onChange={(e) => setLocType(e.target.value as TableRoomType)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                    >
                      <option value="TABLE">Restaurant Table</option>
                      <option value="ROOM">Hotel Room</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label
                      htmlFor="qr-label"
                      className="block text-xs font-medium text-neutral-700"
                    >
                      Display Name
                    </label>
                    <input
                      id="qr-label"
                      type="text"
                      required
                      value={locLabel}
                      onChange={(e) => setLocLabel(e.target.value)}
                      placeholder="Corner Balcony Suite 204"
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="qr-cap"
                      className="block text-xs font-medium text-neutral-700"
                    >
                      Guests
                    </label>
                    <input
                      id="qr-cap"
                      type="number"
                      min="1"
                      max="20"
                      value={locCapacity}
                      onChange={(e) => setLocCapacity(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 font-mono-num text-sm focus:border-neutral-950 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={createLocMutation.isPending}
                  className="min-h-[42px] w-full rounded-lg bg-[#D95D24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#bf4e1c] disabled:opacity-60"
                >
                  Generate New QR Location
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <p className="mb-2.5 text-xs font-semibold text-neutral-700">
                Select Location to Preview QR Tent Card ({locations.length})
              </p>
              <div className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto pr-1">
                {locations.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setSelectedQrLoc(loc)}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      activeQrLoc?.id === loc.id
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-400'
                    }`}
                  >
                    <p className="font-mono-num text-xs font-bold">{loc.code}</p>
                    <p
                      className={`truncate text-[10px] ${
                        activeQrLoc?.id === loc.id
                          ? 'text-neutral-300'
                          : 'text-neutral-500'
                      }`}
                    >
                      {loc.type}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* High-Resolution Printable QR Card Preview */}
          <section className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white p-8 lg:col-span-7">
            {activeQrLoc ? (
              <div className="w-full max-w-sm text-center">
                <div className="rounded-2xl border border-neutral-300 bg-white p-7">
                  <p className="font-display text-sm font-bold tracking-wide text-neutral-950">
                    AURELIA GRAND HOTEL &amp; BISTRO
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#D95D24]">
                    {activeQrLoc.type === 'ROOM'
                      ? 'In-Room Dining · Scan to Order'
                      : 'Table Dining · Scan to Order'}
                  </p>

                  <div
                    ref={qrCanvasContainerRef}
                    className="my-6 flex justify-center"
                  >
                    <QRCodeCanvas
                      value={getQrUrl(activeQrLoc)}
                      size={220}
                      level="H"
                      includeMargin
                    />
                  </div>

                  <p className="font-mono-num text-2xl font-bold text-neutral-950">
                    {activeQrLoc.code}
                  </p>
                  <p className="mt-0.5 text-sm text-neutral-600">
                    {activeQrLoc.label}
                  </p>
                  <p className="mt-3 text-[11px] text-neutral-400">
                    Instant menu access · No login required
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 no-print">
                  <button
                    type="button"
                    onClick={() => handleDownloadQrCard(activeQrLoc)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-neutral-950 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
                  >
                    <Download className="h-4 w-4" />
                    Download PNG Card
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                  >
                    <Printer className="h-4 w-4" />
                    Print Card
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchQr(activeQrLoc.code, activeQrLoc.qrToken)
                    }
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Test Scan
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-neutral-500">Select a table or room.</p>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: STAFF RBAC MANAGEMENT */}
      {activeTab === 'staff' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-neutral-200 bg-white p-5 lg:col-span-4">
            <h2 className="font-display text-base font-bold text-neutral-950">
              Add Staff Account
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createStaffMutation.mutate({
                  name: staffName,
                  email: staffEmail,
                  password: staffPassword,
                  role: staffRole,
                });
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label
                  htmlFor="new-staff-name"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Full Name
                </label>
                <input
                  id="new-staff-name"
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Rohan Kulkarni"
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="new-staff-email"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Email
                </label>
                <input
                  id="new-staff-email"
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="rohan@aurelia.hotel"
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="new-staff-password"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Temporary Password (min 8 chars)
                </label>
                <input
                  id="new-staff-password"
                  type="password"
                  required
                  minLength={8}
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="new-staff-role"
                  className="block text-xs font-medium text-neutral-700"
                >
                  RBAC Role
                </label>
                <select
                  id="new-staff-role"
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-neutral-950 focus:outline-none"
                >
                  <option value="ADMIN">ADMIN (Manager)</option>
                  <option value="KITCHEN">KITCHEN (Chef KDS)</option>
                  <option value="WAITER">WAITER (Floor &amp; Room Service)</option>
                  <option value="CASHIER">CASHIER (Billing Counter)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={createStaffMutation.isPending}
                className="min-h-[42px] w-full rounded-lg bg-neutral-950 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
              >
                Create Staff User
              </button>
            </form>
          </section>

          <section className="rounded-xl border border-neutral-200 bg-white lg:col-span-8">
            <div className="border-b border-neutral-200 px-5 py-4">
              <h2 className="font-display text-base font-bold text-neutral-950">
                Registered Staff &amp; Role Assignments ({staff.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Staff Member</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {staff.map((member) => (
                    <tr key={member.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-neutral-950">
                          {member.name}
                        </p>
                        <p className="text-[11px] text-neutral-500">
                          {member.email}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono-num font-semibold text-neutral-800">
                        {member.role}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            member.isActive
                              ? 'font-semibold text-emerald-700'
                              : 'font-semibold text-neutral-400'
                          }
                        >
                          {member.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            toggleStaffMutation.mutate({
                              id: member.id,
                              isActive: !member.isActive,
                            })
                          }
                          className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          {member.isActive ? 'Suspend' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
