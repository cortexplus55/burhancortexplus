import { expect, it, vi } from "vitest";
import { uniqueSelection } from "@/lib/documents/upload-batch";

it("K009 · ad değişse de aynı seçimde bir kopya kalır, aynı boyutlu farklı dosya ve sıra korunur", async () => {
  const page = new Uint8Array(512 * 1024 + 1);
  const first = new File([page], "not.pdf");
  const copy = new File([page], "yedek.PDF");
  page[page.length - 1] = 1;
  const revision = new File([page], "not.pdf");
  const photo = new File(["abc"], "a.jpg", { type: "image/jpeg" });
  const second = new File(["abc"], "b.jpg", { type: "image/jpeg" });
  const result = await uniqueSelection([first, photo, copy, revision, second]);
  expect(result).toHaveLength(3);
  expect(result[0]).toBe(first);
  expect(result[1]).toBe(photo);
  expect(result[2]).toBe(revision);
  expect(await uniqueSelection([copy])).toHaveLength(1);
});

it("K009 · dosya okunamazsa veya farklı bir türdeyse kopya varsayılmaz", async () => {
  const a = new File(["123"], "a.pdf");
  const b = new File(["123"], "b.pdf");
  vi.spyOn(b, "slice").mockImplementation(() => { throw new Error("unavailable"); });
  expect(await uniqueSelection([a, b, new File(["123"], "a.pptx")])).toHaveLength(3);
});
