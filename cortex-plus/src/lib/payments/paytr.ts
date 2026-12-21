import crypto from "crypto";
import { resolvePaytrTestMode } from "@/lib/payments/payment-guard";
import { z } from "zod";

export type PaytrTokenInput = {
  merchantOid: string;
  email: string;
  /** Amount in kuruş (1 TRY = 100). */
  amountKurus: number;
  userIp: string;
  userName: string;
  productName: string;
  okUrl: string;
  failUrl: string;
  /** Ödeme başlatılırken doğrulanan kip. */
  testMode?: "0" | "1";
};

export function buildBasket(productName: string, amountKurus: number) {
  return Buffer.from(
    JSON.stringify([[productName, (amountKurus / 100).toFixed(2), 1]]),
  ).toString("base64");
}

/**
 * Boş bir ortam değişkeni TANIMSIZ sayılıyor.
 *
 * Eskiden `process.env.X ?? "0"` yazıyordu ve `??` yalnızca undefined'da
 * devreye giriyor. Vercel'de bir değişkeni oluşturup değerini boş bırakmak
 * ise çok kolay: o durumda varsayılan atlanıyor ve PayTR'ye boş dize
 * gidiyordu. Taksit ve kip alanlarında bu, PayTR'nin isteği reddetmesi ya da
 * sessizce kendi varsayılanını uygulaması demek — ikisi de bizim
 * bilmediğimiz bir davranış.
 */
function envOr(name: string, fallback: string): string {
  const raw = process.env[name];
  return raw && raw.trim() ? raw.trim() : fallback;
}

export function paytrConfig() {
  return {
    merchantId: envOr("PAYTR_MERCHANT_ID", ""),
    merchantKey: envOr("PAYTR_MERCHANT_KEY", ""),
    merchantSalt: envOr("PAYTR_MERCHANT_SALT", ""),
    // Varsayılan TEST. Canlıya geçmek açık bir karar olmalı, kaza olmamalı.
    testMode: resolvePaytrTestMode(process.env.PAYTR_TEST_MODE),
    // Ayrıntılı hata dökümü geliştirmede işe yarıyor, üretimde gereksiz.
    debugOn: envOr(
      "PAYTR_DEBUG_ON",
      process.env.NODE_ENV === "production" ? "0" : "1",
    ),
    noInstallment: envOr("PAYTR_NO_INSTALLMENT", "0"),
    maxInstallment: envOr("PAYTR_MAX_INSTALLMENT", "0"),
  };
}

export function isPaytrConfigured() {
  const config = paytrConfig();
  return Boolean(config.merchantId && config.merchantKey && config.merchantSalt);
}

export type PaytrMode = "unconfigured" | "test" | "live";

/**
 * Ödeme altyapısının GERÇEKTEN hangi kipte olduğu.
 *
 * `isPaytrConfigured()` yalnızca üç anahtarın dolu olup olmadığına bakıyor ve
 * bu, yönetim panelinde yanıltıcı bir yeşil üretiyordu: anahtarlar girildiği
 * anda "PayTR kurulu" yazıyor, fiyat sayfasındaki buton "Yakında"dan "Satın
 * al"a dönüyor — ama `PAYTR_TEST_MODE` varsayılanı "1" olduğu için hiçbir
 * ödemede gerçek para çekilmiyor.
 *
 * Yani kurulumu yapan kişi ödeme almaya başladığını sanıyor. Hata sessiz:
 * akış baştan sona çalışıyor, kredi bile yükleniyor, yalnızca para gelmiyor.
 *
 * Varsayılanın "1" olması doğru — canlıya geçmek açık bir karar olmalı, kaza
 * olmamalı. Eksik olan şey o kararın GÖRÜNMESİYDİ.
 */
export function paytrMode(): PaytrMode {
  if (!isPaytrConfigured()) return "unconfigured";
  return paytrConfig().testMode === "0" ? "live" : "test";
}

/**
 * PayTR iFrame API token: HMAC-SHA256 over the ordered request fields plus the
 * merchant salt, keyed with the merchant key.
 */
export function buildPaytrToken(input: PaytrTokenInput) {
  const config = paytrConfig();
  const testMode = input.testMode ?? config.testMode;
  const basket = buildBasket(input.productName, input.amountKurus);
  const currency = "TL";

  const hashStr = [
    config.merchantId,
    input.userIp,
    input.merchantOid,
    input.email,
    String(input.amountKurus),
    basket,
    config.noInstallment,
    config.maxInstallment,
    currency,
    testMode,
  ].join("");

  const token = crypto
    .createHmac("sha256", config.merchantKey)
    .update(hashStr + config.merchantSalt)
    .digest("base64");

  const params = new URLSearchParams({
    merchant_id: config.merchantId,
    user_ip: input.userIp,
    merchant_oid: input.merchantOid,
    email: input.email,
    payment_amount: String(input.amountKurus),
    paytr_token: token,
    user_basket: basket,
    debug_on: config.debugOn,
    no_installment: config.noInstallment,
    max_installment: config.maxInstallment,
    user_name: input.userName,
    user_address: "Cortex Plus",
    user_phone: "0000000000",
    merchant_ok_url: input.okUrl,
    merchant_fail_url: input.failUrl,
    timeout_limit: "30",
    currency,
    test_mode: testMode,
  });

  return { token, basket, params };
}

export function verifyPaytrCallbackHash(params: {
  merchantOid: string;
  status: string;
  totalAmount: string;
  hash: string;
}): boolean {
  const config = paytrConfig();
  if (!config.merchantKey || !config.merchantSalt) return false;

  const payload =
    params.merchantOid + config.merchantSalt + params.status + params.totalAmount;
  const expected = crypto
    .createHmac("sha256", config.merchantKey)
    .update(payload)
    .digest("base64");

  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(params.hash);
  if (expectedBuffer.length !== providedBuffer.length) return false;

  return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}

export function generateMerchantOid(): string {
  // Alphanumeric only: PayTR rejects separators in merchant_oid.
  return `cp${crypto.randomBytes(14).toString("hex")}`;
}

export const PAYTR_FETCH_TIMEOUT_MS = 20_000;

export function paytrFetchInit(body: URLSearchParams): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(PAYTR_FETCH_TIMEOUT_MS),
  };
}

export type PaytrRefundInput = {
  merchantOid: string;
  /** Amount in TRY (not kuruş). Serialized with two decimals. */
  returnAmountTry: number;
  referenceNo?: string;
};

export type PaytrRefundResult = {
  ok: boolean;
  failure?: "not_sent" | "rejected" | "uncertain";
  status: string;
  errMsg?: string;
  raw: unknown;
};

/**
 * PayTR iade API.
 *
 * Token: Base64(HMAC-SHA256(merchant_id + merchant_oid + return_amount + merchant_salt)).
 * return_amount must use a dot decimal separator (e.g. "299.00").
 */
export async function requestPaytrRefund(
  input: PaytrRefundInput,
): Promise<PaytrRefundResult> {
  if (!isPaytrConfigured()) {
    return {
      ok: false,
      failure: "not_sent",
      status: "error",
      errMsg: "PayTR yapılandırılmamış (merchant kimlik bilgileri eksik).",
      raw: null,
    };
  }

  const config = paytrConfig();
  const returnAmount = Number(input.returnAmountTry).toFixed(2);

  const paytrToken = Buffer.from(
    crypto
      .createHmac("sha256", config.merchantKey)
      .update(config.merchantId + input.merchantOid + returnAmount + config.merchantSalt)
      .digest(),
  ).toString("base64");

  const body = new URLSearchParams({
    merchant_id: config.merchantId,
    merchant_oid: input.merchantOid,
    return_amount: returnAmount,
    paytr_token: paytrToken,
  });
  if (input.referenceNo) {
    body.set("reference_no", input.referenceNo);
  }

  let raw: unknown = null;
  let httpOk: boolean;
  try {
    const response = await fetch(
      "https://www.paytr.com/odeme/iade",
      paytrFetchInit(body),
    );
    httpOk = response.ok;
    const text = await response.text();
    try {
      raw = JSON.parse(text);
    } catch {
      raw = { nonJson: text, httpStatus: response.status };
    }
  } catch (error) {
    return {
      ok: false,
      failure: "uncertain",
      status: "error",
      errMsg:
        error instanceof Error
          ? `PayTR iade isteği başarısız: ${error.message}`
          : "PayTR iade isteği başarısız.",
      raw: null,
    };
  }

  // PayTR bazı yanıtlarda sipariş bilgilerini döndürmez. Dönen hiçbir alan
  // istekle çelişmemeli. Ağ geçidi hataları ve eksik yanıtlar kesin ret sayılmaz.
  const reply = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const amount = reply.return_amount;
  const matches = httpOk &&
    (reply.merchant_oid === undefined || reply.merchant_oid === input.merchantOid) &&
    (reply.reference_no === undefined || reply.reference_no === input.referenceNo) &&
    (amount === undefined || ((typeof amount === "string" || typeof amount === "number") &&
      /^\d+(?:[.,]\d{1,2})?$/.test(String(amount)) &&
      parsePaytrTryToKurus(amount) === parsePaytrTryToKurus(returnAmount)));
  if (matches && reply.status === "success") {
    return { ok: true, status: "success", raw };
  }
  if (matches && reply.status === "error" && typeof reply.err_msg === "string" && reply.err_msg.trim()) {
    return { ok: false, failure: "rejected", status: "error", errMsg: reply.err_msg, raw };
  }
  return {
    ok: false,
    failure: "uncertain",
    status: "error",
    errMsg: "PayTR iade sonucu doğrulanamadı.",
    raw,
  };
}

/**
 * Durum Sorgu yanıtındaki iade satırı (dev.paytr.com/durum-sorgu örnekleri).
 * Alan adları dokümanda tutarsız: mağaza örneğinde return_amount/return_date,
 * pazaryeri tablosunda reference_no ayrı listeleniyor. Emin olunamayanlar opsiyonel.
 */
const paytrReturnItemSchema = z
  .object({
    return_amount: z.union([z.string(), z.number()]).optional(),
    amount: z.union([z.string(), z.number()]).optional(),
    return_date: z.union([z.string(), z.number()]).optional(),
    date: z.union([z.string(), z.number()]).optional(),
    return_type: z.union([z.string(), z.number()]).optional(),
    type: z.union([z.string(), z.number()]).optional(),
    date_completed: z.union([z.string(), z.number()]).optional(),
    return_auth_code: z.union([z.string(), z.number()]).optional(),
    return_ref_num: z.union([z.string(), z.number()]).optional(),
    reference_no: z.union([z.string(), z.number()]).optional(),
    return_source: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough();

const paytrStatusSchema = z
  .object({
    status: z.string(),
    merchant_oid: z.string().optional(),
    test_mode: z.union([z.literal("0"), z.literal("1"), z.literal(0), z.literal(1)]).optional(),
    payment_amount: z.union([z.string(), z.number()]).optional(),
    payment_total: z.union([z.string(), z.number()]).optional(),
    payment_date: z.union([z.string(), z.number()]).optional(),
    currency: z.string().optional(),
    returns: z.array(paytrReturnItemSchema).optional().nullable(),
    err_no: z.union([z.string(), z.number()]).optional(),
    err_msg: z.string().optional(),
  })
  .passthrough();

export type PaytrStatusReturn = {
  returnAmountTry: number;
  returnDate?: string;
  referenceNo?: string;
  raw: Record<string, unknown>;
};

export type PaytrStatusResult = {
  ok: boolean;
  status: string;
  errMsg?: string;
  testMode?: "0" | "1";
  paymentAmount?: string;
  paymentTotal?: string;
  currency?: string;
  returns: PaytrStatusReturn[];
  raw: unknown;
};

/**
 * TL string/number → kuruş.
 * "10,8" / "10.80" / 10.8 / "1.234,56" (TR binlik) kabul.
 */
export function parsePaytrTryToKurus(value: string | number | undefined): number {
  if (typeof value !== "string" && typeof value !== "number") return 0;
  const raw = String(value).trim();
  // Geçersiz rakam grupları, bilimsel gösterim ve kuruş altı değerler yuvarlanmaz.
  if (!/^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{1,2})$/.test(raw)) return 0;
  const amount = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const [whole, fraction = ""] = amount.split(".");
  const kurus = Number(whole + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(kurus) ? kurus : 0;
}

/** Yalnız sağlayıcının canlı, TL cinsinden ve doğru tutarlı olarak doğruladığı ödeme. */
export function isVerifiedPaytrPayment(status: PaytrStatusResult, expectedKurus: number): boolean {
  return status.ok === true && status.status === "success" && status.testMode === "0" &&
    (status.currency === "TRY" || status.currency === "TL") &&
    Number.isSafeInteger(expectedKurus) && expectedKurus > 0 &&
    parsePaytrTryToKurus(status.paymentAmount) === expectedKurus &&
    parsePaytrTryToKurus(status.paymentTotal) >= expectedKurus;
}

export function buildPaytrStatusToken(merchantOid: string): string {
  const config = paytrConfig();
  return Buffer.from(
    crypto
      .createHmac("sha256", config.merchantKey)
      .update(config.merchantId + merchantOid + config.merchantSalt)
      .digest(),
  ).toString("base64");
}

/**
 * PayTR Durum Sorgu.
 *
 * Token: Base64(HMAC-SHA256(merchant_id + merchant_oid + merchant_salt, merchant_key)).
 * POST https://www.paytr.com/odeme/durum-sorgu
 *
 * returns[] alan adları: dokümandaki PHP örneği return_amount / return_date /
 * reference_no kullanıyor. C# örneği Amount/Date/RefNum diyor — parse sırasında
 * her iki biçim de opsiyonel okunuyor; doğrulanamayan alan uydurulmuyor.
 */
export async function queryPaytrStatus(
  merchantOid: string,
): Promise<PaytrStatusResult> {
  if (!isPaytrConfigured()) {
    return {
      ok: false,
      status: "error",
      errMsg: "PayTR yapılandırılmamış (merchant kimlik bilgileri eksik).",
      returns: [],
      raw: null,
    };
  }

  const config = paytrConfig();
  const paytrToken = buildPaytrStatusToken(merchantOid);

  const body = new URLSearchParams({
    merchant_id: config.merchantId,
    merchant_oid: merchantOid,
    paytr_token: paytrToken,
  });

  let raw: unknown = null;
  try {
    const response = await fetch(
      "https://www.paytr.com/odeme/durum-sorgu",
      paytrFetchInit(body),
    );
    if (!response.ok) {
      return { ok: false, status: "error", errMsg: "PayTR durum sorgusu doğrulanamadı.", returns: [], raw: null };
    }
    const text = await response.text();
    try {
      raw = JSON.parse(text);
    } catch {
      raw = { nonJson: text, httpStatus: response.status };
    }
  } catch (error) {
    return {
      ok: false,
      status: "error",
      errMsg:
        error instanceof Error
          ? `PayTR durum sorgu başarısız: ${error.message}`
          : "PayTR durum sorgu başarısız.",
      returns: [],
      raw: null,
    };
  }

  const parsed = paytrStatusSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      status: "error",
      errMsg: "PayTR durum sorgu yanıtı çözümlenemedi.",
      returns: [],
      raw,
    };
  }

  const data = parsed.data;
  if (data.status !== "success") {
    return {
      ok: false,
      status: data.status || "error",
      errMsg: data.err_msg || "PayTR durum sorgu reddedildi.",
      returns: [],
      raw,
    };
  }

  const inconsistent = {
    ok: false, status: "error", errMsg: "PayTR sipariş veya iade bilgileri doğrulanamadı.", returns: [], raw,
  };
  if (data.merchant_oid !== undefined && data.merchant_oid !== merchantOid) return inconsistent;
  const returns: PaytrStatusReturn[] = [];
  const seen = new Set<string>();
  for (const item of data.returns ?? []) {
    if ((item.status !== undefined && item.status !== "success") ||
        (item.return_status !== undefined && item.return_status !== "success")) return inconsistent;
    const amount = parsePaytrTryToKurus(item.return_amount ?? item.amount);
    if (!amount || (item.amount != null && amount !== parsePaytrTryToKurus(item.amount))) return inconsistent;
    const dateRaw = item.return_date ?? item.date;
    // return_ref_num banka alanıdır. İade talebinin kimliği yalnız reference_no.
    const ref = item.reference_no != null ? String(item.reference_no) : undefined;
    if (ref && seen.has(ref)) return inconsistent;
    if (ref) seen.add(ref);
    returns.push({
      returnAmountTry: amount / 100,
      returnDate: dateRaw != null ? String(dateRaw) : undefined,
      referenceNo: ref || undefined,
      raw: item as Record<string, unknown>,
    });
  }
  return {
    ok: true,
    status: "success",
    testMode: data.test_mode == null ? undefined : data.test_mode === 0 || data.test_mode === "0" ? "0" : "1",
    paymentAmount:
      data.payment_amount != null ? String(data.payment_amount) : undefined,
    paymentTotal:
      data.payment_total != null ? String(data.payment_total) : undefined,
    currency: data.currency,
    returns,
    raw,
  };
}

