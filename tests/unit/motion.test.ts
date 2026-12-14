import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  layoutSpring,
  motionDurations,
  snappySpring,
  successSpring,
} from "../../lib/motion";
import { createCart } from "../../lib/orders/cart";
import {
  merchandiseSubtotal,
  type OrderDetails,
  type OrderSnapshot,
} from "../../lib/orders/model";

const id = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

const sampleSnapshot = (n: number, pricePaise: number): OrderSnapshot => ({
  menuItemId: id(n),
  menuItemVariantId: null,
  categoryId: id(10),
  categoryName: "Starters",
  itemName: `Item ${n}`,
  itemCode: `CODE-${n}`,
  variantName: null,
  dietaryType: "VEG",
  unitPricePaise: pricePaise,
  taxRateBps: 500,
  taxInclusive: true,
});

describe("motion conventions and POS cart responsiveness", () => {
  it("keeps centralized motion timings concise and responsive", () => {
    expect(motionDurations.press).toBeLessThanOrEqual(0.12);
    expect(motionDurations.hover).toBeLessThanOrEqual(0.16);
    expect(motionDurations.micro).toBeLessThanOrEqual(0.2);
    expect(motionDurations.enterExit).toBeLessThanOrEqual(0.25);
    expect(motionDurations.dialog).toBeLessThanOrEqual(0.25);
    expect(motionDurations.success).toBeGreaterThanOrEqual(0.25);
    expect(motionDurations.success).toBeLessThanOrEqual(0.4);

    for (const spring of [snappySpring, layoutSpring, successSpring]) {
      expect(spring).toMatchObject({ type: "spring" });
    }
  });

  it("handles rapid POS additions, increments, decrements and removals without stale totals", () => {
    const cart = createCart();
    const paneer = sampleSnapshot(1, 25_000);
    const naan = sampleSnapshot(2, 5_000);

    for (let i = 0; i < 10; i++) cart.getState().add(paneer);
    for (let i = 0; i < 6; i++) cart.getState().add(naan);

    expect(cart.getState().lines).toHaveLength(2);
    expect(cart.getState().lines[0].quantity).toBe(10);
    expect(cart.getState().lines[1].quantity).toBe(6);
    expect(merchandiseSubtotal(cart.getState().lines)).toBe(
      10 * 25_000 + 6 * 5_000,
    );

    const paneerKey = cart.getState().lines[0].key;
    cart.getState().quantity(paneerKey, 4);
    expect(cart.getState().lines[0].quantity).toBe(4);
    expect(merchandiseSubtotal(cart.getState().lines)).toBe(
      4 * 25_000 + 6 * 5_000,
    );

    cart.getState().quantity(paneerKey, 0);
    expect(cart.getState().lines).toHaveLength(1);
    expect(merchandiseSubtotal(cart.getState().lines)).toBe(6 * 5_000);
  });

  it("tags resumed persisted order lines with savedId so initial entrance animations are skipped", () => {
    const cart = createCart();
    const time = "2026-12-14T10:00:00.000Z";
    const snap = sampleSnapshot(1, 25_000);
    const persisted: OrderDetails = {
      id: id(100),
      orderNumber: "ORD-000100",
      orderType: "DINE_IN",
      status: "OPEN",
      version: 2,
      customerName: null,
      customerPhone: null,
      notes: null,
      subtotalPaise: 25_000,
      timezone: "Asia/Kolkata",
      createdBy: id(9),
      updatedBy: id(9),
      creatorName: "Admin",
      updaterName: "Admin",
      cancellerName: null,
      cancellationReason: null,
      cancelledBy: null,
      completedAt: null,
      cancelledAt: null,
      createdAt: time,
      updatedAt: time,
      items: [
        {
          id: id(201),
          orderId: id(100),
          ...snap,
          quantity: 1,
          lineSubtotalPaise: 25_000,
          sortOrder: 0,
          notes: null,
          createdAt: time,
          updatedAt: time,
        },
      ],
    };

    cart.getState().load(persisted);
    expect(cart.getState().dirty).toBe(false);
    expect(cart.getState().lines[0].savedId).toBe(persisted.items[0].id);
  });

  it("defines reduced-motion and print animation safety rules in globals.css", () => {
    const css = readFileSync(
      path.resolve(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain("@media print");
    expect(css).toContain("animation: none !important;");
    expect(css).toContain("transition: none !important;");
  });
});
