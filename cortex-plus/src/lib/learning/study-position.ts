export async function studyPosition<T>(account:string, input:object):Promise<T> {
  const response = await fetch("/api/learning/study-position",{
    method:"POST", cache:"no-store", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({account,input}),
  });
  const data = await response.json();
  if (!response.ok || !data) throw new Error(data?.code ?? "position_unavailable");
  return data;
}

export function positionFailure(error:unknown) {
  const code = error instanceof Error && error.message;
  if (code==="position_changed") return "Kayıt değişti. Açık çalışman burada duruyor. Diğer cihazdaki kaydın üzerine yazmadım.";
  if (code==="session_unconfirmed") return "Cihaz oturumunu doğrulayamadım. Yeniden giriş yap.";
  if (code==="delivery_unconfirmed") return "İşlemin durumunu doğrulayamadım. Yeniden üretim başlatmadım.";
  return "Hesaptaki kaydı doğrulayamadım. Açık çalışmanı kapatmadan bağlantını kontrol et.";
}
