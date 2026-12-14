import { createStore } from "zustand/vanilla";
import {
  maxLines,
  maxQuantity,
  sameSnapshot,
  type LineInput,
  type OrderDetails,
  type OrderMetadata,
  type OrderSnapshot,
  type PriceChange,
} from "./model";

export type CartLine = OrderSnapshot & {
  key: string;
  savedId?: string;
  savedQuantity?: number;
  quantity: number;
  notes: string;
};
type Workspace = {
  order: Pick<OrderDetails, "id" | "orderNumber" | "version"> | null;
  metadata: {
    orderType: OrderMetadata["orderType"];
    customerName: string;
    customerPhone: string;
    notes: string;
  };
  lines: CartLine[];
  dirty: boolean;
};
type Cart = Workspace & {
  add: (snapshot: OrderSnapshot, notes?: string) => void;
  quantity: (key: string, quantity: number) => void;
  notes: (key: string, value: string) => void;
  setMetadata: (values: Partial<Workspace["metadata"]>) => void;
  applyPrices: (changes: PriceChange[]) => void;
  load: (order: OrderDetails) => void;
  reset: () => void;
};

function empty(): Workspace {
  return {
    order: null,
    metadata: {
      orderType: "DINE_IN",
      customerName: "",
      customerPhone: "",
      notes: "",
    },
    lines: [],
    dirty: false,
  };
}

export function orderLineInput(line: CartLine): LineInput {
  const notes = line.notes.trim() || null;
  if (line.savedId)
    return { orderItemId: line.savedId, quantity: line.quantity, notes };
  return {
    menuItemId: line.menuItemId,
    variantId: line.menuItemVariantId,
    quantity: line.quantity,
    notes,
    observed: {
      unitPricePaise: line.unitPricePaise,
      taxRateBps: line.taxRateBps,
      taxInclusive: line.taxInclusive,
    },
  };
}

export function createCart() {
  return createStore<Cart>((set) => ({
    ...empty(),
    add: (snapshot, notes = "") =>
      set((state) => {
        const match = state.lines.find(
          (line) =>
            !line.savedId &&
            line.notes === notes &&
            line.quantity < maxQuantity &&
            sameSnapshot(line, snapshot),
        );
        if (match)
          return {
            dirty: true,
            lines: state.lines.map((line) =>
              line === match ? { ...line, quantity: line.quantity + 1 } : line,
            ),
          };
        if (state.lines.length >= maxLines) return state;
        return {
          dirty: true,
          lines: [
            ...state.lines,
            { ...snapshot, notes, quantity: 1, key: crypto.randomUUID() },
          ],
        };
      }),
    quantity: (key, quantity) =>
      set((state) => ({
        dirty: true,
        lines:
          quantity <= 0
            ? state.lines.filter((line) => line.key !== key)
            : state.lines.map((line) =>
                line.key === key && !line.savedId
                  ? { ...line, quantity: Math.min(maxQuantity, quantity) }
                  : line.key === key
                    ? {
                        ...line,
                        quantity: Math.min(
                          line.savedQuantity ?? line.quantity,
                          quantity,
                        ),
                      }
                    : line,
              ),
      })),
    notes: (key, notes) =>
      set((state) => ({
        dirty: true,
        lines: state.lines.map((line) =>
          line.key === key ? { ...line, notes } : line,
        ),
      })),
    setMetadata: (values) =>
      set((state) => ({
        dirty: true,
        metadata: { ...state.metadata, ...values },
      })),
    applyPrices: (changes) =>
      set((state) => {
        const prices = new Map(
          changes.map(({ index, current }) => [index, current]),
        );
        return {
          lines: state.lines.map((line, index) => {
            const current = prices.get(index);
            return current && !line.savedId ? { ...line, ...current } : line;
          }),
          dirty: true,
        };
      }),
    load: (saved) =>
      set({
        order: {
          id: saved.id,
          orderNumber: saved.orderNumber,
          version: saved.version,
        },
        metadata: {
          orderType: saved.orderType,
          customerName: saved.customerName ?? "",
          customerPhone: saved.customerPhone ?? "",
          notes: saved.notes ?? "",
        },
        lines: saved.items.map((item) => ({
          ...item,
          key: item.id,
          savedId: item.id,
          savedQuantity: item.quantity,
          notes: item.notes ?? "",
        })),
        dirty: false,
      }),
    reset: () => set(empty()),
  }));
}
