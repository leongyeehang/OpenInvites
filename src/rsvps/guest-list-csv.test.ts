import { describe, expect, it } from "vitest";
import { csv } from "./guest-list-csv";

const body = (rows: (string | number)[][]) => csv(rows).slice(1);

describe("csv", () => {
  it("starts with the mark Excel reads names in any script by", () => {
    expect(csv([["陈美玲"]])).toBe("\ufeff陈美玲\r\n");
  });

  it("quotes what holds a comma, a quote or a line break", () => {
    expect(body([["Ada, and Bea", 'the "big" one', "two\nlines", 3]])).toBe('"Ada, and Bea","the ""big"" one","two\nlines",3\r\n');
  });

  it("keeps a phone number a spreadsheet would add up as text", () => {
    expect(body([["+65-9123-4567", "+6591234567", "(65) 9123-4567"]])).toBe("'+65-9123-4567,+6591234567,(65) 9123-4567\r\n");
  });

  it("lets nothing a guest wrote run as a formula, and leaves a phone number alone", () => {
    expect(body([['=HYPERLINK("http://x")', "@SUM(A1)", "-1+A1", "\t=1", "+65 9123-4567"]])).toBe(`"'=HYPERLINK(""http://x"")",'@SUM(A1),'-1+A1,'\t=1,+65 9123-4567\r\n`);
  });
});
