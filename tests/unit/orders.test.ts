import { describe, expect, it } from "vitest";
import { createCart, orderLineInput } from "../../lib/orders/cart";
import {
  cancelOrderInput,
  catalogSnapshot,
  createOrderInput,
  merchandiseSubtotal,
  orderQuery,
  samePrice,
  updateOrderInput,
  type OrderDetails,
  type OrderSnapshot,
} from "../../lib/orders/model";

const id = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const fixed: OrderSnapshot = {
  menuItemId: id(1),
  menuItemVariantId: null,
  categoryId: id(2),
  categoryName: "Breads",
  itemName: "Naan",
  itemCode: "NAAN",
  variantName: null,
  dietaryType: "VEG",
  unitPricePaise: 5000,
  taxRateBps: 0,
  taxInclusive: false,
};
const half = {
  ...fixed,
  menuItemId: id(3),
  menuItemVariantId: id(4),
  itemName: "Dal",
  variantName: "Half",
  unitPricePaise: 18000,
};
const full = {
  ...half,
  menuItemVariantId: id(5),
  variantName: "Full",
  unitPricePaise: 28000,
};

describe("working order cart", () => {
  it("keeps variants, notes, prices and tax snapshots distinct", () => {
    const cart = createCart();
    const state = cart.getState();
    state.add(fixed);
    state.add(fixed);
    state.add(half);
    state.add(full);
    state.add(half, "No butter");
    state.add({ ...half, unitPricePaise: 20000 });
    state.add({ ...half, taxRateBps: null });
    const lines = cart.getState().lines;
    expect(lines.map((line) => [line.variantName, line.quantity])).toEqual([
      [null, 2],
      ["Half", 1],
      ["Full", 1],
      ["Half", 1],
      ["Half", 1],
      ["Half", 1],
    ]);
    expect(merchandiseSubtotal(lines)).toBe(112000);
    state.quantity(lines[0].key, 1);
    state.quantity(lines[1].key, 0);
    expect(cart.getState().lines).toHaveLength(5);
    expect(merchandiseSubtotal(cart.getState().lines)).toBe(89000);
    expect(cart.getState().dirty).toBe(true);
    state.reset();
    expect(cart.getState()).toMatchObject({
      dirty: false,
      lines: [],
      order: null,
      metadata: { orderType: "DINE_IN" },
    });
  });

  it("loads a historical line and adds current prices as a separate working line", () => {
    const cart = createCart();
    const time = "2026-12-14T08:00:00Z";
    const order: OrderDetails = {
      id: id(6),
      orderNumber: "ORD-000001",
      version: 3,
      orderType: "TAKEAWAY",
      status: "OPEN",
      notes: "Pack together",
      customerName: null,
      customerPhone: null,
      subtotalPaise: 10000,
      createdAt: time,
      updatedAt: time,
      completedAt: null,
      cancelledAt: null,
      cancellationReason: null,
      cancelledBy: null,
      createdBy: id(9),
      updatedBy: id(9),
      creatorName: "Cashier",
      updaterName: "Cashier",
      cancellerName: null,
      timezone: "Asia/Kolkata",
      items: [
        {
          ...fixed,
          id: id(7),
          orderId: id(6),
          notes: "No butter",
          quantity: 2,
          lineSubtotalPaise: 10000,
          sortOrder: 0,
          createdAt: time,
          updatedAt: time,
        },
      ],
    };
    cart.getState().load(order);
    expect(cart.getState()).toMatchObject({
      dirty: false,
      order: { id: order.id, version: 3 },
      metadata: { orderType: "TAKEAWAY" },
    });
    cart.getState().quantity(id(7), 1);
    cart.getState().add({ ...fixed, unitPricePaise: 6000 }, "No butter");
    const [original, addition] = cart.getState().lines;
    expect(orderLineInput(original)).toEqual({
      orderItemId: id(7),
      quantity: 1,
      notes: "No butter",
    });
    expect(orderLineInput(addition)).toMatchObject({
      menuItemId: fixed.menuItemId,
      observed: { unitPricePaise: 6000, taxRateBps: 0, taxInclusive: false },
    });
    cart
      .getState()
      .applyPrices([{ index: 1, current: { ...fixed, unitPricePaise: 6500 } }]);
    expect(merchandiseSubtotal(cart.getState().lines)).toBe(11500);
  });
});

describe("order input and snapshot contracts", () => {
  const line = {
    menuItemId: fixed.menuItemId,
    variantId: null,
    notes: null,
    quantity: 1,
    observed: { unitPricePaise: 5000, taxRateBps: 0, taxInclusive: false },
  };
  const input = { orderType: "DINE_IN", createKey: id(10), items: [line] };

  it("normalizes optional customer and notes fields and preserves zero tax", () => {
    expect(
      createOrderInput.parse({
        ...input,
        customerName: "  R. Patel  ",
        customerPhone: "+91 (22) 1234 5678",
        notes: "  ",
      }),
    ).toMatchObject({
      customerName: "R. Patel",
      customerPhone: "+91 (22) 1234 5678",
      notes: null,
      items: [line],
    });
    expect(
      samePrice(line.observed, { ...line.observed, taxRateBps: null }),
    ).toBe(false);
    expect(
      catalogSnapshot(
        { id: fixed.categoryId, name: fixed.categoryName },
        {
          id: fixed.menuItemId,
          name: fixed.itemName,
          code: fixed.itemCode,
          description: null,
          dietaryType: "VEG",
          sortOrder: 0,
          pricingType: "FIXED",
          pricePaise: 0,
          variants: [],
          tax: { rateBps: 0, inclusive: false },
        },
        null,
      ),
    ).toMatchObject({ unitPricePaise: 0, taxRateBps: 0, taxInclusive: false });
  });

  it.each([
    { orderType: "UNKNOWN" },
    { items: [] },
    { status: "COMPLETED" },
    { createdBy: id(11) },
    { customerPhone: "one two three" },
    { subtotalPaise: 0 },
    { items: [{ ...line, unitPricePaise: 0 }] },
    { items: [{ ...line, menuItemId: "bad" }] },
    { items: [{ ...line, variantId: "bad" }] },
    { items: [{ ...line, quantity: 0 }] },
    { items: [{ ...line, quantity: -1 }] },
    { items: [{ ...line, quantity: 1000 }] },
    { items: [{ ...line, quantity: 1.5 }] },
  ])("rejects invalid or disallowed input %j", (change) => {
    expect(createOrderInput.safeParse({ ...input, ...change }).success).toBe(
      false,
    );
  });

  it("validates concurrency, cancellation reason and business-date filters", () => {
    expect(
      cancelOrderInput.safeParse({ version: 0, reason: "   " }).success,
    ).toBe(false);
    expect(
      updateOrderInput.safeParse({
        orderType: "DINE_IN",
        items: [{ orderItemId: id(9), quantity: 1 }],
      }).success,
    ).toBe(false);
    expect(
      updateOrderInput.safeParse({
        orderType: "DINE_IN",
        version: 0,
        items: [{ orderItemId: "bad", quantity: 1 }],
      }).success,
    ).toBe(false);
    expect(
      orderQuery.safeParse({ startDate: "2026-12-15", endDate: "2026-12-14" })
        .success,
    ).toBe(false);
  });
});
