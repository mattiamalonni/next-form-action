import { describe, expect, it } from "vitest";
import { parseFormData, readValues } from "../src/form-data.js";

function formDataOf(...entries: [string, string | File][]) {
  const formData = new FormData();
  for (const [name, value] of entries) formData.append(name, value);
  return formData;
}

const blankFile = new File([], "");
const photo = new File(["pixels"], "photo.png");

describe("parseFormData", () => {
  it("keeps single values, empty ones included", () => {
    expect(parseFormData(formDataOf(["name", "Ada"], ["bio", ""]))).toEqual({
      name: "Ada",
      bio: "",
    });
  });

  it("builds nested objects and arrays from dotted names", () => {
    const formData = formDataOf(
      ["address.city", "Rome"],
      ["address.geo.lat", "41"],
      ["items.1.name", "second"],
      ["items.0.name", "first"],
    );
    expect(parseFormData(formData)).toEqual({
      address: { city: "Rome", geo: { lat: "41" } },
      items: [{ name: "first" }, { name: "second" }],
    });
  });

  it("makes an array from repeated names, and from a single `[]` name", () => {
    expect(parseFormData(formDataOf(["a", "1"], ["a", "2"], ["b[]", "1"]))).toEqual({
      a: ["1", "2"],
      b: ["1"],
    });
  });

  it("keeps files and omits blank file inputs", () => {
    const formData = formDataOf(["avatar", blankFile], ["cover", photo], ["gallery[]", blankFile]);
    const { cover, ...rest } = parseFormData(formData);
    expect(cover).toBeInstanceOf(File);
    expect(rest).toEqual({ gallery: [] });
  });

  it("does not allocate an array for indexes with gaps", () => {
    expect(parseFormData(formDataOf(["items.0", "a"], ["items.999999999", "b"]))).toEqual({
      items: { 0: "a", 999999999: "b" },
    });
  });

  it("cannot pollute prototypes", () => {
    const parsed = parseFormData(
      formDataOf(["__proto__.polluted", "1"], ["constructor.prototype.polluted", "1"]),
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
  });

  it("ignores the hidden fields that React adds", () => {
    expect(parseFormData(formDataOf(["$ACTION_REF_1", ""], ["name", "Ada"]))).toEqual({
      name: "Ada",
    });
  });
});

describe("readValues", () => {
  it("returns text by field name, without files", () => {
    const formData = formDataOf(["address.city", "Rome"], ["tags[]", "a"], ["photo", photo]);
    expect(readValues(formData)).toEqual({ "address.city": "Rome", tags: ["a"] });
  });

  it("leaves out password-like and sensitive fields", () => {
    const formData = formDataOf(
      ["confirmPassword", "x"],
      ["user.passwd", "x"],
      ["card.number", "x"],
      ["cardholder", "Ada"],
    );
    expect(readValues(formData, ["card"])).toEqual({ cardholder: "Ada" });
  });
});
