import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(__dirname, "../../src/app/globals.css"), "utf8");

function token(name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`hex token --${name} not found`);
  return match[1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("MIGUNG palette", () => {
  it("uses the specified brand colors", () => {
    expect(token("migung-navy").toLowerCase()).toBe("#101827");
    expect(token("migung-navy-2").toLowerCase()).toBe("#202c46");
    expect(token("migung-ivory").toLowerCase()).toBe("#f6f3eb");
    expect(token("migung-gold").toLowerCase()).toBe("#f4ce75");
    expect(token("migung-burgundy").toLowerCase()).toBe("#8a343f");
  });

  // [전경, 배경, 설명] — 모두 WCAG AA 본문 기준 4.5:1 이상
  const pairs: [string, string, string][] = [
    ["migung-ivory", "migung-navy", "본문"],
    ["migung-ivory", "migung-navy-2", "카드 본문"],
    ["migung-ivory-muted", "migung-navy", "보조 텍스트"],
    ["migung-ivory-muted", "migung-navy-2", "카드 보조 텍스트"],
    ["migung-gold", "migung-navy", "강조 텍스트/포커스 링"],
    ["migung-gold", "migung-navy-2", "카드 위 강조 텍스트"],
    ["migung-navy", "migung-gold", "주요 버튼"],
    ["migung-ivory", "migung-burgundy", "위험 버튼"],
    ["migung-rose", "migung-navy", "오류 텍스트"],
  ];

  it.each(pairs)("%s on %s (%s) meets 4.5:1", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it("burgundy is not legible as text on navy (background-only rule)", () => {
    expect(contrast(token("migung-burgundy"), token("migung-navy"))).toBeLessThan(4.5);
  });
});
