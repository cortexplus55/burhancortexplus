// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PlanetLab } from "@/components/chat/realtime/planet-lab";
import { comparedRadius, daylight, earthTilt, eclipse, initialLab, orbit, planetLabFor, planets, scene } from "@/lib/lab/planet-lab";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const change = (label:string, value:string) => fireEvent.change(screen.getByLabelText(label),{target:{value}});
const run = () => fireEvent.click(screen.getByRole("button",{name:"Zamanı başlat"}));
const pause = () => fireEvent.click(screen.getByRole("button",{name:"Zamanı durdur"}));
const tick = (ms:number) => act(()=>{vi.advanceTimersByTime(ms);});

describe("7.8 · Güneş sistemi", () => {
  it("dersi tanır, konu olmayan ve ipucu istenen derste açılmaz", () => {
    expect(planetLabFor("Güneş sistemi")).toBe(true);
    expect(planetLabFor("Dünya tarihi")).toBe(false);
    expect(planetLabFor("Mars'ta sadece ipucu ver")).toBe(false);
    expect(initialLab("Satürn ile Mars’ı karşılaştır")).toMatchObject({mode:"compare",first:5,second:3});
    expect(initialLab("Ay tutulması")).toMatchObject({mode:"eclipse",lunar:true});
  });

  it("tüm yörüngelerde süre ve gerçek oranı korur, yakınlaştırma odağı kaybetmez", () => {
    expect(planets).toHaveLength(8);
    planets.forEach((planet,i)=>{
      const position = orbit(i,0,true);
      const after = orbit(i,365.25*planet.years,true);
      expect(position.x).toBeCloseTo(after.x,8);
      expect(position.y).toBeCloseTo(after.y,8);
      expect(position.radius/position.distance).toBeCloseTo(planet.radius/(planet.au*149597870.7),12);
      for (const real of [false,true]) {
        const selected = scene(i,100,real,100).bodies[i];
        expect(selected.radius).toBeCloseTo(46);
        expect(Math.abs(selected.x-160)).toBeLessThan(32);
      }
    });
    expect(comparedRadius(planets[2],planets[4].radius,true)/39).toBeCloseTo(6371.0084/69911);
  });

  it("gezegen ve ölçek değişir. Zaman durur. Bilge yalnız açık seçimde kısa gözlem alır", () => {
    vi.useFakeTimers();
    const point = vi.fn();
    render(<PlanetLab topic="Mars. Özel metin." onPoint={point}/>);
    expect((screen.getByLabelText("Gezegen") as HTMLSelectElement).value).toBe("3");
    change("Gezegen","5"); change("Ölçek","real");change("Yakınlaştırma","100");
    change("Zaman ölçeği","30"); run();tick(1000);pause();
    expect(screen.getByText("30 gün")).toBeTruthy();
    tick(1000);
    expect(screen.getByText("30 gün")).toBeTruthy();
    expect(point).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Bilge’ye göster"));
    expect(point).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/Gerçek ölçek.*Satürn/));
    expect(point.mock.calls[0][0]).not.toContain("Özel");
    expect(point.mock.calls[0][0].length).toBeLessThan(160);
    change("Deney","compare"); change("İkinci gezegen","2");
    expect(screen.getByText(/Ortalama çap.*Satürn.*Dünya/)).toBeTruthy();
  });

  it("sıfır eğiklikte gündüz iki gündönümünde de 12 saattir", () => {
    expect(daylight(0,true)).toBe(720);
    expect(daylight(0,false)).toBe(720);
    expect(daylight(earthTilt,false)).toBeGreaterThan(daylight(earthTilt,true));
    render(<PlanetLab topic="Eksen eğikliği" onPoint={vi.fn()}/>);
    change("Eksen eğikliği","0"); change("Gündönümü","dec");
    expect(screen.getByText(/Aralık.*12 sa 0 dk/)).toBeTruthy();
  });

  it.each([false,true])("hizalanma gölge oluşturur, konumla gölge dışına çıkar. Ay tutulması %s", lunar=>{
    expect(eclipse(lunar,0).shadow).toBe("Tam gölge");
    expect(eclipse(lunar,56).shadow).toBe("Gölge dışı");
    vi.useFakeTimers();
    render(<PlanetLab topic={lunar?"Ay tutulması":"Güneş tutulması"} onPoint={vi.fn()}/>);
    change("Ay’ın konumu","-56");
    expect(screen.getByText(/Gölge dışı/)).toBeTruthy();
    run();tick(2800);pause();
    expect(screen.getByText(/Tam gölge/)).toBeTruthy();
    change("Deney","orbit");
    expect(screen.getByText("0 gün")).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
