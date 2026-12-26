import { describe, expect, it } from "vitest";
import { isSetupToken, setupToken } from "./setup-link";

const SECRET = "a-secret-of-at-least-thirty-two-characters";

describe("the setup link's token", () => {
  it("is the same after a restart, and another instance's is another", () => {
    expect(setupToken(SECRET)).toBe(setupToken(SECRET));
    expect(setupToken(SECRET)).toMatch(/^[\w-]{32}$/);
    expect(setupToken(`${SECRET}!`)).not.toBe(setupToken(SECRET));
  });

  it("is known from anything else", () => {
    expect(isSetupToken(setupToken(SECRET), SECRET)).toBe(true);
    for (const other of [null, undefined, "", "abc", setupToken(`${SECRET}!`), `${setupToken(SECRET)}x`, "é".repeat(16)]) expect(isSetupToken(other, SECRET)).toBe(false);
  });
});
