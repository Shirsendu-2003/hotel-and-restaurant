import { create } from 'zustand';
import type { MenuItemDTO, StaffUserDTO } from '../types/pos';

export interface CartItem {
  menuItem: MenuItemDTO;
  quantity: number;
  specialInstructions: string;
}

interface AppState {
  // Staff auth held strictly in JS memory (never persisted to localStorage)
  staffToken: string | null;
  staffUser: StaffUserDTO | null;
  setStaffSession: (token: string, user: StaffUserDTO) => void;
  clearStaffSession: () => void;

  // Guest cart (scoped to active table/room)
  cart: CartItem[];
  addToCart: (item: MenuItemDTO, note?: string) => void;
  updateCartQty: (menuItemId: number, delta: number) => void;
  updateCartNote: (menuItemId: number, note: string) => void;
  removeFromCart: (menuItemId: number) => void;
  clearCart: () => void;

  // KDS audio chime toggle
  chimeEnabled: boolean;
  toggleChime: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  staffToken: null,
  staffUser: null,
  setStaffSession: (token, user) => set({ staffToken: token, staffUser: user }),
  clearStaffSession: () => set({ staffToken: null, staffUser: null }),

  cart: [],
  addToCart: (item, note = '') =>
    set((state) => {
      const existing = state.cart.find((c) => c.menuItem.id === item.id);
      if (existing) {
        return {
          cart: state.cart.map((c) =>
            c.menuItem.id === item.id
              ? {
                  ...c,
                  quantity: Math.min(30, c.quantity + 1),
                  specialInstructions: note || c.specialInstructions,
                }
              : c
          ),
        };
      }
      return {
        cart: [
          ...state.cart,
          { menuItem: item, quantity: 1, specialInstructions: note },
        ],
      };
    }),
  updateCartQty: (menuItemId, delta) =>
    set((state) => ({
      cart: state.cart
        .map((c) =>
          c.menuItem.id === menuItemId
            ? { ...c, quantity: c.quantity + delta }
            : c
        )
        .filter((c) => c.quantity > 0),
    })),
  updateCartNote: (menuItemId, note) =>
    set((state) => ({
      cart: state.cart.map((c) =>
        c.menuItem.id === menuItemId ? { ...c, specialInstructions: note } : c
      ),
    })),
  removeFromCart: (menuItemId) =>
    set((state) => ({
      cart: state.cart.filter((c) => c.menuItem.id !== menuItemId),
    })),
  clearCart: () => set({ cart: [] }),

  chimeEnabled: true,
  toggleChime: () => set((state) => ({ chimeEnabled: !state.chimeEnabled })),
}));
