// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BirimCemberLab } from "@/components/lab/tools/birim-cember";
import { IntegralHesaplayici } from "@/components/lab/tools/integral-hesaplayici";

afterEach(cleanup);

describe("Araçlarda sınır değerleri", () => {
  it("eksenleri bölge saymaz, 360° sürgüsünü sıfıra döndürmez", () => {
    render(<BirimCemberLab />);
    const slider = screen.getByRole("slider", { name: "Açı" });
    for (const deg of [0, 90, 180, 270, 360]) {
      fireEvent.change(slider, { target: { value: String(deg) } });
      expect(screen.getByText(deg % 180 === 0 ? "x ekseni" : "y ekseni")).toBeTruthy();
      expect(screen.queryByText(/\d\. bölge/)).toBeNull();
      expect(screen.queryByText(/^[+-]0\.000$/)).toBeNull();
      expect(!!screen.queryByText("tanımsız")).toBe(deg % 180 !== 0);
      expect((slider as HTMLInputElement).value).toBe(String(deg));
    }
    fireEvent.change(slider, { target: { value: "91" } });
    expect(screen.getByText("2. bölge")).toBeTruthy();
  });

  it("ters sınırlarda integral işaret değiştirirken ortalama aynı kalır", () => {
    render(<IntegralHesaplayici />);
    fireEvent.change(screen.getByLabelText("Alt sınır a"), { target: { value: "2" } });
    expect(screen.getByRole("img", { name: "İntegral -2.33333" })).toBeTruthy();
    expect(screen.getByText("Ortalama değer").nextElementSibling?.textContent).toBe("2.33333");
  });

  it("güvenilir olmayan integrali, alanı ve grafiği kaldırıp geçerli aralıkta yeniden gösterir", () => {
    const { container } = render(<IntegralHesaplayici />);
    const lower = screen.getByLabelText("Alt sınır a");
    const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
    expect(screen.getByRole("img", { name: "İntegral 0.33333" })).toBeTruthy();
    change(lower, "-1");
    change(screen.getByLabelText("Üst sınır b"), "2");
    change(screen.getByLabelText("Fonksiyon"), "1/x");
    expect(screen.getByText("Güvenilir sonuç yok")).toBeTruthy();
    expect(screen.queryByText("Gerçek alan (|f|)")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.textContent).not.toMatch(/NaN|Infinity|2\.32985/);
    change(lower, "1");
    expect(screen.getByRole("img", { name: "İntegral 0.69315" })).toBeTruthy();
    expect(screen.getByText("Gerçek alan (|f|)")).toBeTruthy();
  });
});
