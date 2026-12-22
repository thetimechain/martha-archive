import { describe, it, expect } from "vitest";
import { decorateShorthand } from "../../src/lib/shorthand.js";

describe("decorateShorthand", () => {
  it('escapes markup that contains class="shorthand"', () => {
    const payload = '<img src=x onerror=alert(1) class="shorthand">';
    const out = decorateShorthand(payload);
    expect(out).not.toContain("<img");
    expect(out).toBe(
      "&lt;img src=x onerror=alert(1) class=&quot;shorthand&quot;&gt;",
    );
  });

  it("still decorates normal shorthand text", () => {
    const out = decorateShorthand("Today: COW, then a GT before the TOW.");
    expect(out).toBe(
      'Today: <abbr class="shorthand" title="Cookie of the Week">COW</abbr>, ' +
        'then a <abbr class="shorthand" title="Good Thing">GT</abbr> before the ' +
        '<abbr class="shorthand" title="Tool of the Week">TOW</abbr>.',
    );
  });

  it("leaves a code of unconfirmed meaning as plain text", () => {
    expect(decorateShorthand("HTC - Fried Eggs")).toBe("HTC - Fried Eggs");
  });

  it("HTML-escapes plain text with no shorthand and no HTML in it", () => {
    expect(decorateShorthand("Snoop & Martha say hi.")).toBe(
      "Snoop &amp; Martha say hi.",
    );
  });

  it("returns empty string for empty/falsy input", () => {
    expect(decorateShorthand("")).toBe("");
  });

  it("escapes a raw class=\"shorthand\" substring AND still decorates other tokens in the same string", () => {
    const out = decorateShorthand('COW class="shorthand"');
    expect(out).toBe(
      '<abbr class="shorthand" title="Cookie of the Week">COW</abbr> class=&quot;shorthand&quot;',
    );
  });
});
