import { describe, expect, it } from "vitest";
import { bestTitleLines, scaledTitleSize } from "@/components/book/useFitTitleFontSize";

// Every letter (and space) 50 wide at the reference size 100.
const width = (s) => s.length * 50;
const cap = (boxH) => (lines) => (boxH / lines) * 0.92;

describe("bestTitleLines", () => {
  it("a wide, short box: the whole title on one line", () => {
    const r = bestTitleLines(["Chax", "Family"], width, 100, 1000, cap(120));
    expect(r.lines).toEqual(["Chax Family"]);
  });

  it("a narrow, tall box: one word per line", () => {
    const r = bestTitleLines(["Our", "Story"], width, 100, 300, cap(600));
    expect(r.lines).toEqual(["Our", "Story"]);
  });

  it("in between: the words grouped the way that writes them biggest", () => {
    const r = bestTitleLines(["Our", "Year", "in", "Pictures"], width, 100, 450, cap(400));
    expect(r.lines.length).toBeGreaterThan(1);
    expect(r.lines.length).toBeLessThan(4);
    expect(r.lines.join(" ")).toBe("Our Year in Pictures"); // words kept in order
  });
});


describe("scaledTitleSize", () => {
  it("the size slider makes a title capped by its box's height bigger, up to its box's width", () => {
    expect(scaledTitleSize(40, 1.5, 100)).toBe(60);
    expect(scaledTitleSize(40, 3, 100)).toBe(100);
  });
  it("a title already as wide as its box isn't made wider (it would be printed cut)", () => {
    expect(scaledTitleSize(80, 1.8, 80)).toBe(80);
  });
  it("making it smaller still works", () => {
    expect(scaledTitleSize(80, 0.5, 80)).toBe(40);
  });
});
