import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function hexToLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = hexToLuminance(fg);
  const l2 = hexToLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Warm Charcoal dark theme and token system", () => {
  const css = readFileSync(
    path.resolve(process.cwd(), "app/globals.css"),
    "utf8",
  );
  const layout = readFileSync(
    path.resolve(process.cwd(), "app/layout.tsx"),
    "utf8",
  );
  const providers = readFileSync(
    path.resolve(process.cwd(), "components/providers/app-providers.tsx"),
    "utf8",
  );
  const sonner = readFileSync(
    path.resolve(process.cwd(), "components/ui/sonner.tsx"),
    "utf8",
  );

  it("preserves light theme tokens and defines Warm Charcoal dark tokens", () => {
    expect(css).toContain(":root {");
    expect(css).toContain("--background: #fafaf9;");
    expect(css).toContain(".dark {");
    expect(css).toContain("color-scheme: dark;");
    expect(css).toContain("--background: #171615;");
    expect(css).toContain("--card: #23211f;");
    expect(css).toContain("--popover: #292623;");
    expect(css).toContain("--sidebar: #1c1a18;");
    expect(css).toContain("--sidebar-accent: #382419;");
    expect(css).toContain("--sidebar-accent-foreground: #fdba74;");
    expect(css).toContain("--chart-1: #f97316;");
    expect(css).toContain("--toast-warning-bg: #2d2114;");
  });

  it("meets WCAG AA (>= 4.5:1) contrast across core Warm Charcoal text pairs", () => {
    expect(contrastRatio("#f5f2ed", "#171615")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#f5f2ed", "#23211f")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#f5f2ed", "#292623")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#b5ada3", "#171615")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#b5ada3", "#23211f")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#fff7ed", "#c2410c")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#fdba74", "#382419")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#fcd34d", "#2d2114")).toBeGreaterThanOrEqual(4.5);
  });

  it("wires next-themes ThemeProvider, suppressHydrationWarning, and dynamic Sonner theming", () => {
    expect(layout).toContain("suppressHydrationWarning");
    expect(providers).toContain("ThemeProvider");
    expect(providers).toContain('attribute="class"');
    expect(providers).toContain('defaultTheme="system"');
    expect(providers).toContain("enableSystem");
    expect(providers).not.toContain('theme="light"');
    expect(sonner).toContain("resolvedTheme");
    expect(sonner).toContain("var(--toast-warning-bg)");
  });

  it("keeps print output light-paper regardless of dark mode", () => {
    expect(css).toContain("@media print");
    expect(css).toContain("color-scheme: light !important;");
    expect(css).toContain("background: #ffffff !important;");
    expect(css).toContain("color: #000000 !important;");

    const thermal = readFileSync(
      path.resolve(
        process.cwd(),
        "components/billing/templates/thermal-receipt.tsx",
      ),
      "utf8",
    );
    const a4 = readFileSync(
      path.resolve(
        process.cwd(),
        "components/billing/templates/a4-invoice.tsx",
      ),
      "utf8",
    );
    expect(thermal).toContain("bg-white text-black");
    expect(a4).toContain("bg-white");
    expect(a4).toContain("text-black");
  });
});
