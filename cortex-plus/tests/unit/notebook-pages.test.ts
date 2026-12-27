import { expect, it } from "vitest";
import { notebookPages } from "@/lib/tutor/realtime/notebook-pages";

it("tam sığan adımı bölmez, önceki sonucun yerini yeni sayfada ayırır", () => {
  expect(notebookPages([60,60,60],200,10)).toEqual([0]);
  expect(notebookPages([70,70,70,70],210,10)).toEqual([0,2,3]);
});
it("büyük metni korur, ölçüm gelmeden boş sayfa oluşturmaz", () => {
  expect(notebookPages([260,60,40],190,10)).toEqual([0,1,2]);
  expect(notebookPages([0,60,40],70,10)).toEqual([0]);
});
