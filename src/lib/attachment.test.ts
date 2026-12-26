import { describe, expect, it } from "vitest";
import { attachment } from "./attachment";

describe("attachment", () => {
  it("names the file as written, and plainly for an old browser", () => {
    expect(attachment("Ada’s 50th.zip")).toBe(`attachment; filename="Ada_s 50th.zip"; filename*=UTF-8''Ada%E2%80%99s%2050th.zip`);
  });

  it("lets nothing in a title end the header or name another folder", () => {
    expect(attachment('a"b\r\nX: y/../c.csv')).toBe(`attachment; filename="a b X y .. c.csv"; filename*=UTF-8''a%20b%20X%20y%20..%20c.csv`);
  });
});
