// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HeartAtlas } from "@/components/chat/realtime/heart-atlas";
import { heartLabFor } from "@/lib/lab/heart-atlas";

afterEach(cleanup);

it("ders bağlamını ayırır ve sol karıncığı seçer",()=>{
  expect(heartLabFor("Kalp kırıklığı nedir?")).toBe(false);
  expect(heartLabFor("Kalbin yapısı")).toBe(true);
  const point=vi.fn();
  render(<HeartAtlas topic="Sol karıncığın görevi" onPoint={point}/>);
  expect(screen.getByRole("button",{name:"Sol karıncık"}).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText(/aort yoluyla/)).toBeTruthy();
  expect(point).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Terim dili"),{target:{value:"2"}});
  fireEvent.click(screen.getByRole("button",{name:"Ventriculus dexter"}));
  expect(point.mock.lastCall![0]).toContain("Sağ karıncık");
  expect(point.mock.lastCall![0]).toContain("akciğerlere");
  fireEvent.change(screen.getByLabelText("Terim dili"),{target:{value:"1"}});
  expect(screen.getByRole("button",{name:"Right ventricle"}).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByText("Kan akışı"));
  expect(screen.queryByText("Akciğer")).toBeNull();
  fireEvent.click(screen.getByText("Yakınlaştır"));
  expect(screen.getByText("Tümü")).toBeTruthy();
});
