/**
 * Model dosyaları (`model-files` bucket'ı) ÖZELDİR: lisanslı/ücretli orijinal dosya herkese açık bir
 * adresle verilmez. `models.file_url` tam URL değil, storage path'idir ("designerId/modelId.stl").
 *
 * - Görüntüleyici (web/mobil) dosyayı sunucudan aldığı kısa süreli imzalı adresle yükler:
 *   `GET /api/models/view-url?id=<modelId>` → `fetchModelViewUrl()`.
 * - Yazıcı, baskı için `api/partner/download` üzerinden ayrı bir imzalı adres alır.
 * - Kim görebilir kuralı tek yerde: `canViewModelFile()`.
 */

/** Görüntüleyici adresinin geçerlilik süresi (saniye). Kısa tutulur; sayfa yenilenince yenisi alınır. */
export const MODEL_VIEW_URL_TTL_SECONDS = 600;

export interface ModelFileAccessInput {
  isPublished: boolean;
  designerId: string | null;
  userId: string | null;
  isAdmin: boolean;
}

/** Yayındaki model herkes için görüntülenebilir; yayında olmayanı yalnız sahibi ve admin görür. */
export function canViewModelFile(input: ModelFileAccessInput): boolean {
  if (input.isPublished) return true;
  if (input.isAdmin) return true;
  return !!input.userId && !!input.designerId && input.userId === input.designerId;
}

/**
 * Görüntüleyici için imzalı adres ister. `baseUrl` web'de boş (aynı kaynak), mobilde site adresi.
 * `accessToken` verilirse (mobil) yayında olmayan kendi modelini de görebilir.
 */
export async function fetchModelViewUrl(
  modelId: string,
  opts: { baseUrl?: string; accessToken?: string; signal?: AbortSignal } = {}
): Promise<string> {
  const headers: Record<string, string> = {};
  if (opts.accessToken) headers.Authorization = `Bearer ${opts.accessToken}`;
  const res = await fetch(`${opts.baseUrl ?? ""}/api/models/view-url?id=${encodeURIComponent(modelId)}`, {
    headers,
    signal: opts.signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`view-url ${res.status}`);
  const data = (await res.json()) as { url?: string };
  if (!data.url) throw new Error("view-url: empty");
  return data.url;
}
