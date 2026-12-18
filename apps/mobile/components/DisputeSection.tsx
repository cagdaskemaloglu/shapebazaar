import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as ImagePicker from "expo-image-picker";
import { AlertTriangle, X } from "lucide-react-native";
import {
  DISPUTE_MAX_PHOTOS, DISPUTE_MAX_PHOTO_BYTES, DISPUTE_PHOTO_TYPES, DISPUTE_REASONS, type DisputeReason,
} from "@shapebazaar/shared";
import { apiGet, apiPostForm, ApiError } from "../lib/api";

interface Dispute { id: string; reason: DisputeReason; status: "open" | "resolved" | "rejected"; admin_note: string | null; created_at: string }
type Photo = { uri: string; type: string; size: number | null };

const KNOWN_ERRORS = [
  "INVALID_REASON", "INVALID_DESCRIPTION", "TOO_MANY_PHOTOS", "INVALID_PHOTO_TYPE", "PHOTO_TOO_LARGE",
  "DISPUTE_EXISTS", "NOT_ALLOWED", "RATE_LIMITED",
];

/**
 * Sipariş detayında "Sorun bildir" (024) — web'deki `DisputeSection` ile aynı kurallar, tek sayfa form:
 * neden + açıklama + en çok 4 fotoğraf. Açık bildirim varken sipariş otomatik teslim alınmaz.
 * Kurallar ve sınırlar sunucuda da denetlenir (`/api/orders/dispute`); buradaki kontroller yalnız kolaylık.
 */
export function DisputeSection({ orderId, canReport, locale }: { orderId: string; canReport: boolean; locale: "tr" | "en" }) {
  const { t } = useTranslation();
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<DisputeReason>("damaged");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<{ disputes: Dispute[] }>(`/api/orders/dispute?orderId=${orderId}`);
      setDisputes(res.disputes ?? []);
    } catch (e) {
      console.warn("[dispute] load", e);
    }
  }, [orderId]);
  useEffect(() => { load(); }, [load]);

  const active = disputes.find((d) => d.status === "open");
  const last = disputes[0];

  async function pickPhotos() {
    const remaining = DISPUTE_MAX_PHOTOS - photos.length;
    if (remaining <= 0) return setError(t("dispute.errors.TOO_MANY_PHOTOS"));
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.6, // JPEG'e sıkıştırır → 5 MB sınırının çok altında kalır
    });
    if (res.canceled) return;
    const picked: Photo[] = res.assets.map((a) => ({ uri: a.uri, type: a.mimeType ?? "image/jpeg", size: a.fileSize ?? null }));
    if (photos.length + picked.length > DISPUTE_MAX_PHOTOS) return setError(t("dispute.errors.TOO_MANY_PHOTOS"));
    if (picked.some((p) => !DISPUTE_PHOTO_TYPES[p.type])) return setError(t("dispute.errors.INVALID_PHOTO_TYPE"));
    if (picked.some((p) => p.size != null && p.size > DISPUTE_MAX_PHOTO_BYTES)) return setError(t("dispute.errors.PHOTO_TOO_LARGE"));
    setError(null);
    setPhotos((cur) => [...cur, ...picked]);
  }

  async function submit() {
    if (description.trim().length < 10) return setError(t("dispute.errors.INVALID_DESCRIPTION"));
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("orderId", orderId);
    fd.append("reason", reason);
    fd.append("description", description);
    photos.forEach((p, i) => {
      const ext = DISPUTE_PHOTO_TYPES[p.type] ?? "jpg";
      // React Native FormData dosyayı { uri, name, type } nesnesiyle alır
      fd.append("photos", { uri: p.uri, name: `photo-${i + 1}.${ext}`, type: p.type } as unknown as Blob);
    });
    try {
      await apiPostForm("/api/orders/dispute", fd);
      setOpen(false);
      setDescription("");
      setPhotos([]);
      await load();
    } catch (e) {
      console.warn("[dispute] submit", e);
      const code = e instanceof ApiError ? e.data?.code : null;
      setError(t(`dispute.errors.${KNOWN_ERRORS.includes(code) ? code : "generic"}`));
    }
    setBusy(false);
  }

  if (!canReport && !last) return null;

  return (
    <View className="bg-white rounded-2xl border border-slate-100 p-4 mb-5">
      <View className="flex-row items-center mb-2">
        <AlertTriangle size={14} color="#F59E0B" />
        <Text className="text-sm font-medium text-brand-dark ml-2">{t("dispute.title")}</Text>
      </View>

      {last && (
        <View className="mb-3">
          <Text className="text-xs text-slate-600">
            <Text className="font-medium">{t(`dispute.statusLabels.${last.status}`)}</Text>
            {` · ${t(`dispute.reasons.${last.reason}`)} · ${new Date(last.created_at).toLocaleDateString(locale === "en" ? "en-GB" : "tr-TR")}`}
          </Text>
          {last.admin_note ? <Text className="text-xs text-slate-400 mt-1">{t("dispute.adminNote")}: {last.admin_note}</Text> : null}
          {active ? <Text className="text-xs text-slate-400 mt-1">{t("dispute.openHint")}</Text> : null}
        </View>
      )}

      {canReport && !active && !open && (
        <>
          <Text className="text-xs text-slate-500 mb-3">{t("dispute.desc")}</Text>
          <Pressable onPress={() => setOpen(true)} className="h-10 rounded-xl border border-slate-200 items-center justify-center">
            <Text className="text-sm font-medium text-brand-dark">{t("dispute.open")}</Text>
          </Pressable>
        </>
      )}

      {canReport && !active && open && (
        <View>
          <Text className="text-xs text-slate-500 mb-1.5">{t("dispute.reason")}</Text>
          <View className="flex-row flex-wrap mb-3">
            {DISPUTE_REASONS.map((r) => (
              <Pressable
                key={r}
                onPress={() => setReason(r)}
                className={`px-3 h-8 rounded-full border mr-2 mb-2 items-center justify-center ${
                  reason === r ? "bg-brand-orange border-brand-orange" : "bg-white border-slate-200"
                }`}
              >
                <Text className={`text-xs ${reason === r ? "text-white font-medium" : "text-brand-dark"}`}>{t(`dispute.reasons.${r}`)}</Text>
              </Pressable>
            ))}
          </View>

          <Text className="text-xs text-slate-500 mb-1.5">{t("dispute.description")}</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={2000}
            placeholder={t("dispute.descriptionPlaceholder")}
            placeholderTextColor="#94A3B8"
            textAlignVertical="top"
            className="min-h-[96px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-brand-dark mb-3"
          />

          <Text className="text-xs text-slate-500 mb-1.5">{t("dispute.photos", { max: DISPUTE_MAX_PHOTOS })}</Text>
          <View className="flex-row flex-wrap mb-3">
            {photos.map((p, i) => (
              <View key={p.uri} className="mr-2 mb-2">
                <Image source={{ uri: p.uri }} className="w-16 h-16 rounded-lg bg-slate-100" />
                <Pressable
                  onPress={() => setPhotos((cur) => cur.filter((_, j) => j !== i))}
                  hitSlop={8}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-brand-dark items-center justify-center"
                >
                  <X size={11} color="#fff" />
                </Pressable>
              </View>
            ))}
            {photos.length < DISPUTE_MAX_PHOTOS && (
              <Pressable onPress={pickPhotos} className="w-16 h-16 rounded-lg border border-dashed border-slate-300 items-center justify-center">
                <Text className="text-xl text-slate-400">+</Text>
              </Pressable>
            )}
          </View>

          {error ? <Text className="text-xs text-red-600 mb-2">{error}</Text> : null}

          <View className="flex-row">
            <Pressable
              onPress={submit}
              disabled={busy}
              className={`flex-1 h-11 rounded-xl bg-brand-orange items-center justify-center mr-2 ${busy ? "opacity-60" : ""}`}
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text className="text-sm font-medium text-white">{t("dispute.submit")}</Text>}
            </Pressable>
            <Pressable
              onPress={() => { setOpen(false); setError(null); }}
              disabled={busy}
              className="h-11 px-4 rounded-xl border border-slate-200 items-center justify-center"
            >
              <Text className="text-sm text-slate-600">{t("dispute.cancel")}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}
