import { describe, expect, test } from "vitest";

import { calculate } from "@/lib/calculator";

describe("calculator recursive-descent parser", () => {
  test("evaluates basic arithmetic and operator precedence", () => {
    expect(calculate("1234 * 5678")).toBe(7_006_652);
    expect(calculate("2 + 3 * 4")).toBe(14);
    expect(calculate("(2 + 3) * 4")).toBe(20);
    expect(calculate("10 - 3 - 2")).toBe(5);
    expect(calculate("20 / 4 / 2")).toBe(2.5);
    expect(calculate("17 % 5")).toBe(2);
    expect(calculate("10 + 17 % 5 * 3")).toBe(16);
  });

  test("evaluates right-associative exponentiation and unary operators", () => {
    expect(calculate("2 ^ 3 ^ 2")).toBe(512);
    expect(calculate("(2 ^ 3) ^ 2")).toBe(64);
    expect(calculate("-5 + 2")).toBe(-3);
    expect(calculate("+5 * -2")).toBe(-10);
    expect(calculate("--7")).toBe(7);
    expect(calculate("-2 ^ 2")).toBe(-4);
    expect(calculate("(-2) ^ 2")).toBe(4);
    expect(calculate("2 ^ -3")).toBe(0.125);
    expect(calculate("-(3 + 4) * 2")).toBe(-14);
  });

  test("supports decimals, scientific notation, and whitespace", () => {
    expect(calculate("  0.5 + .25  ")).toBe(0.75);
    expect(calculate("1e3 + 2.5e-1")).toBe(1000.25);
    expect(calculate("1E+2 / 4")).toBe(25);
    expect(calculate("-0")).toBe(0);
    expect(Object.is(calculate("-0"), -0)).toBe(false);
  });

  test("rejects division or modulo by zero and non-finite results", () => {
    expect(() => calculate("1 / 0")).toThrow(/division by zero/i);
    expect(() => calculate("5 % 0")).toThrow(/modulo by zero/i);
    expect(() => calculate("10 ^ 1000")).toThrow(/finite/i);
    expect(() => calculate("(-1) ^ 0.5")).toThrow(/finite/i);
  });

  test("rejects malformed expressions, invalid tokens, and code injection attempts", () => {
    expect(() => calculate("")).toThrow(/empty/i);
    expect(() => calculate("   ")).toThrow(/empty/i);
    expect(() => calculate("2 +")).toThrow(/unexpected end/i);
    expect(() => calculate("(1 + 2")).toThrow(/closing/i);
    expect(() => calculate("1 + 2)")).toThrow(/unexpected token/i);
    expect(() => calculate("2 3")).toThrow(/unexpected token/i);
    expect(() => calculate("1.2.3")).toThrow();
    expect(() => calculate("1e")).toThrow(/exponent/i);
    expect(() => calculate("process.exit(1)")).toThrow(/unexpected character/i);
    expect(() => calculate("Math.sqrt(4)")).toThrow(/unexpected character/i);
  });
});
