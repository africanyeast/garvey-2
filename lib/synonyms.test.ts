import { expect, test } from "bun:test";
import { parseWordOptions } from "./synonyms";

test("reads the reply it asks for, fenced or not", () => {
  expect(parseWordOptions('["glad", "content"]')).toEqual([{ text: "glad" }, { text: "content" }]);
  expect(parseWordOptions('```json\n[{"text": "torn", "note": "pulled two ways"}, {"text": " "}]\n```')).toEqual([{ text: "torn", note: "pulled two ways" }]);
});
test("recovers a plain list", () => {
  expect(parseWordOptions("1. glad\n- content")).toEqual([{ text: "glad" }, { text: "content" }]);
});
