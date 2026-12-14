import { describe, expect, it } from "vitest";
import {
  categoryInput,
  categoryQuery,
  effectiveTax,
  formatPrice,
  formatPriceRange,
  itemInput,
  itemQuery,
  parseHundredths,
} from "../../lib/menu/model";

const categoryId = "00000000-0000-4000-8000-000000000001";
const fixed = {
  name: " Butter Naan ",
  categoryId,
  code: " naan_1 ",
  description: "",
  dietaryType: "VEG",
  pricePaise: 5000,
  pricingType: "FIXED",
  taxRateBps: null,
  taxInclusive: null,
  isAvailable: true,
  sortOrder: 0,
  variants: [],
};
const half = {
  name: "Half",
  pricePaise: 18_000,
  isAvailable: true,
  sortOrder: 0,
};

describe("menu input", () => {
  it("trims names and requires a nonempty category and non-negative order", () => {
    expect(
      categoryInput.parse({ name: " Breads ", description: "", sortOrder: 0 }),
    ).toEqual({ name: "Breads", description: null, sortOrder: 0 });
    expect(
      categoryInput.safeParse({ name: "  ", description: null, sortOrder: -1 })
        .success,
    ).toBe(false);
  });

  it("normalizes codes and accepts an omitted code for automatic generation", () => {
    expect(itemInput.parse(fixed)).toMatchObject({
      name: "Butter Naan",
      code: "NAAN_1",
      description: null,
    });
    expect(itemInput.parse({ ...fixed, code: undefined }).code).toBe("");
  });

  it.each([
    { dietaryType: "FISH" },
    { pricePaise: -1 },
    { pricePaise: 1.5 },
    { pricePaise: null },
    { taxRateBps: 10001 },
    { taxRateBps: -1 },
    { categoryId: "missing" },
    { variants: [half] },
  ])("rejects invalid fixed item input %j", (overrides) => {
    expect(itemInput.safeParse({ ...fixed, ...overrides }).success).toBe(false);
  });

  it("requires named, non-duplicate portions and preserves their absolute selling prices", () => {
    const variable = { ...fixed, pricingType: "VARIANT", pricePaise: null };
    expect(itemInput.safeParse(variable).success).toBe(false);
    expect(
      itemInput.safeParse({
        ...variable,
        variants: [half, { ...half, name: " half " }],
      }).success,
    ).toBe(false);
    expect(
      itemInput.safeParse({ ...variable, pricePaise: 100, variants: [half] })
        .success,
    ).toBe(false);
    expect(
      itemInput.parse({ ...variable, variants: [half] }).variants[0].pricePaise,
    ).toBe(18_000);
  });

  it("validates pagination bounds and whitelisted sorts", () => {
    expect(itemQuery.parse({ page: "2", pageSize: "5" })).toMatchObject({
      page: 2,
      pageSize: 5,
    });
    expect(
      itemQuery.safeParse({ sortBy: "price;drop", sortOrder: "sideways" })
        .success,
    ).toBe(false);
    expect(categoryQuery.safeParse({ pageSize: "101" }).success).toBe(false);
  });
});

describe("menu money and tax", () => {
  it.each([
    ["50", 5000],
    ["250.50", 25_050],
    ["1000.00", 100_000],
    ["0.05", 5],
    ["0", 0],
    ["10.1", 1010],
  ])("converts %s using decimal digits", (input, paise) => {
    expect(parseHundredths(input)).toBe(paise);
  });

  it.each(["1e2", "-5", "1.001", "21474836.48", "100.01"])(
    "rejects malformed or out-of-range values %s",
    (value) => {
      expect(parseHundredths(value, 10_000)).toBeNull();
    },
  );

  it("formats INR and derives the display range from its actual endpoints", () => {
    expect(formatPrice(100_000)).toBe("₹1,000.00");
    expect(formatPriceRange(18_000, 32_000)).toBe("₹180.00–₹320.00");
    expect(formatPriceRange(0, 0)).toBe("₹0.00");
    expect(formatPriceRange(null, null)).toBe("—");
  });

  it("preserves explicit zero tax and false inclusivity independently of inheritance", () => {
    const defaults = { rateBps: 500, inclusive: true };
    expect(effectiveTax(null, null, defaults)).toEqual(defaults);
    expect(effectiveTax(0, false, defaults)).toEqual({
      rateBps: 0,
      inclusive: false,
    });
    expect(effectiveTax(null, false, defaults)).toEqual({
      rateBps: 500,
      inclusive: false,
    });
  });
});
