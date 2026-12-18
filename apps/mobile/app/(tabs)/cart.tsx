import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, FlatList, Image, Pressable, TextInput, Alert, ActivityIndicator, Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { Trash2, ShoppingCart, AlertTriangle, ShieldCheck, Camera, Check } from "lucide-react-native";
import { router } from "expo-router";
import { MAX_QUANTITY, rushSurchargeRate, cartItemQuantity, DISTANCE_SALES_PATH } from "@shapebazaar/shared";
import { useCartStore, cartPayload, type CartItem } from "../../lib/cart";
import { useAuth } from "../../lib/auth/AuthProvider";
import { WEB_BASE_URL } from "../../lib/api";
import { Eyebrow, QuantityStepper, formatTL } from "../../components/ui";

/** Web sepetiyle aynı seçenekler; null = standart (uygun ilk yazıcı, tek kargo). */
const DELIVERY_OPTIONS: (number | null)[] = [null, 3, 5, 7, 10, 14, 21];

interface QuoteOk {
  ok: true; deliveryDays: number; rushRate: number; parcels: number;
  items: { modelId: string; quantity: number; unitTotal: number; itemTotal: number }[];
  subtotal: number; shipping: number; grandTotal: number;
}
type QuoteState =
  | { state: "idle" }
  | { state: "loading"; days: number }
  | { state: "ok"; quote: QuoteOk; dueAt: number }
  | { state: "error"; days: number; code: string; earliest: number | null };

export default function CartScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "en" ? "en" : "tr";
  const { user } = useAuth();
  const { items, address, removeItem, setQuantity, setAddress, subtotal, shipping, grandTotal } = useCartStore();

  const [name, setName]         = useState(address.name);
  const [phone, setPhone]       = useState(address.phone);
  const [city, setCity]         = useState(address.city);
  const [district, setDistrict] = useState(address.district);
  const [line1, setLine1]       = useState(address.line1);

  const [deliveryDays, setDeliveryDays] = useState<number | null>(null);
  const [quote, setQuote] = useState<QuoteState>({ state: "idle" });
  const requestSeq = useRef(0);

  const payload = useMemo(() => cartPayload(items), [items]);
  const payloadKey = JSON.stringify(payload);

  // Teslim tarihli siparişte fiyat ve kargo sunucuda planlanır (tek doğruluk kaynağı).
  // Sepet, süre veya şehir değişince yeniden sorulur; geç gelen eski yanıtlar yok sayılır.
  useEffect(() => {
    const seq = ++requestSeq.current;
    if (deliveryDays === null || items.length === 0) { setQuote({ state: "idle" }); return; }
    const days = deliveryDays;
    setQuote({ state: "loading", days });
    (async () => {
      try {
        const res = await fetch(`${WEB_BASE_URL}/api/cart/quote`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: payload, deliveryDays: days, city: address.city || null }),
        });
        const data = await res.json().catch(() => ({}));
        if (seq !== requestSeq.current) return;
        setQuote(res.ok && data.ok
          ? { state: "ok", quote: data as QuoteOk, dueAt: Date.now() + days * 86400_000 }
          : { state: "error", days, code: data.code ?? "FAILED", earliest: data.earliestDeliveryDays ?? null });
      } catch {
        if (seq === requestSeq.current) setQuote({ state: "error", days, code: "FAILED", earliest: null });
      }
    })();
    // payloadKey: içerik değişimi (adet vb.); payload nesnesi her render'da aynı kalmayabilir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payloadKey, deliveryDays, address.city]);

  const scheduled = deliveryDays !== null;
  const scheduledQuote = scheduled && quote.state === "ok" ? quote.quote : null;
  const lineTotal = (idx: number, fallback: number) => scheduledQuote?.items[idx]?.itemTotal ?? fallback;
  const payTotal = scheduledQuote ? scheduledQuote.grandTotal : grandTotal();
  const shippingTotal = scheduledQuote ? scheduledQuote.shipping : shipping();
  const canPay = !scheduled || scheduledQuote !== null;
  // Mesafeli satış onayı (web sepetiyle aynı): işaretlenmeden ödemeye geçilmez; sunucu da zorunlu tutar
  const [legalAccepted, setLegalAccepted] = useState(false);
  const dueDate = quote.state === "ok"
    ? new Date(quote.dueAt).toLocaleDateString(locale === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "long", weekday: "short" })
    : null;

  function saveAddress() {
    setAddress({ name, phone, city, district, line1 });
  }

  function handleCheckout() {
    if (!user) {
      Alert.alert(t("cart.loginRequiredTitle"), t("cart.loginRequiredDesc"), [
        { text: t("cart.cancel"), style: "cancel" },
        { text: t("auth.loginBtn"), onPress: () => router.push("/auth/login") },
      ]);
      return;
    }
    // Web'deki CartDrawer ile aynı zorunlu alanlar: ad, şehir, adres
    if (!name.trim() || !city.trim() || !line1.trim()) {
      Alert.alert(t("cart.address"), t("cart.requiredFields"));
      return;
    }
    if (!legalAccepted) {
      Alert.alert(t("cart.checkout"), t("cart.legal.required"));
      return;
    }
    if (!canPay) return;
    saveAddress();
    // Sunucu tutarı yeniden hesaplar; buradaki toplam yalnızca "kullanıcının gördüğü tutar" kontrolü içindir.
    router.push({
      pathname: "/checkout",
      params: { deliveryDays: deliveryDays === null ? "" : String(deliveryDays), total: String(payTotal), legal: "1" },
    });
  }

  function renderItem({ item, index }: { item: CartItem; index: number }) {
    const qty = cartItemQuantity(item);
    return (
      <View className="flex-row bg-white border border-slate-200 rounded-2xl p-3 mb-2.5">
        <View className="w-16 h-16 rounded-xl bg-slate-100 overflow-hidden">
          {item.thumbnailUrl ? (
            <Image source={{ uri: item.thumbnailUrl }} className="w-full h-full" resizeMode="cover" />
          ) : null}
        </View>
        <View className="flex-1 ml-3">
          <View className="flex-row items-start">
            <Text numberOfLines={1} className="flex-1 text-sm font-medium text-brand-dark">{item.modelTitle}</Text>
            <Pressable onPress={() => removeItem(item.cartItemId)} hitSlop={10} className="pl-2">
              <Trash2 size={15} color="#94A3B8" />
            </Pressable>
          </View>
          <View className="flex-row items-center mt-0.5">
            <View style={{ backgroundColor: item.colorHex }} className="w-2.5 h-2.5 rounded-full border border-slate-300 mr-1.5" />
            <Text numberOfLines={1} className="flex-1 text-xs text-slate-500">
              {item.material} · {t(`modelDetail.colors.${item.colorName}`, { defaultValue: item.colorName })} · {item.scale}
            </Text>
          </View>
          <View className="flex-row items-center justify-between mt-2">
            <QuantityStepper
              size="sm"
              value={qty}
              max={MAX_QUANTITY}
              onChange={(q) => setQuantity(item.cartItemId, q)}
              labels={{ decrease: t("modelDetail.decrease"), increase: t("modelDetail.increase") }}
            />
            <Text className="text-sm font-semibold text-brand-dark">{formatTL(lineTotal(index, item.itemTotal), locale)}</Text>
          </View>
        </View>
      </View>
    );
  }

  if (items.length === 0) {
    return (
      <View className="flex-1 bg-brand-light items-center justify-center px-6">
        <ShoppingCart color="#94A3B8" size={32} />
        <Text className="text-lg font-medium text-brand-dark mt-3 mb-1">{t("cart.emptyTitle")}</Text>
        <Text className="text-sm text-slate-500 text-center">{t("cart.emptyDesc")}</Text>
      </View>
    );
  }

  const input = "h-11 px-3 rounded-xl border border-slate-200 bg-white text-brand-dark";

  return (
    <View className="flex-1 bg-brand-light pt-14">
      <View className="flex-row items-center gap-2 px-4 mb-3">
        <Text className="text-2xl font-semibold tracking-tight text-brand-dark">{t("tabs.cart")}</Text>
        <View className="px-2 py-0.5 rounded-full bg-slate-200">
          <Text className="text-xs text-slate-600">{t("cart.itemsCount", { count: items.length })}</Text>
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.cartItemId}
        renderItem={renderItem}
        contentContainerClassName="px-4"
        keyboardShouldPersistTaps="handled"
        ListFooterComponent={
          <View className="mt-3">
            {/* Teslim süresi */}
            <Eyebrow className="mb-2">{t("cart.delivery.title")}</Eyebrow>
            <View className="flex-row flex-wrap gap-2">
              {DELIVERY_OPTIONS.map((d) => {
                const active = deliveryDays === d;
                const rush = d === null ? 0 : rushSurchargeRate(d);
                return (
                  <Pressable
                    key={d ?? "std"}
                    onPress={() => setDeliveryDays(d)}
                    style={{ width: d === null ? "48%" : "23%" }}
                    className={`min-h-[48px] rounded-xl border items-center justify-center px-1 py-2 ${
                      active ? "border-brand-orange bg-orange-50" : "border-slate-200 bg-white"
                    }`}
                  >
                    <Text className={`text-xs ${active ? "text-brand-dark font-semibold" : "text-slate-600"}`}>
                      {d === null ? t("cart.delivery.standard") : t("cart.delivery.days", { days: d })}
                    </Text>
                    {rush > 0 && (
                      <Text className="text-[10px] text-brand-orange mt-0.5">
                        {t("cart.delivery.rush", { percent: Math.round(rush * 100) })}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
            <Text className="text-xs text-slate-500 mt-2">
              {scheduled ? t("cart.delivery.scheduledHint") : t("cart.delivery.standardHint")}
            </Text>
            {quote.state === "loading" && (
              <View className="flex-row items-center gap-2 mt-2">
                <ActivityIndicator size="small" color="#FF6B35" />
                <Text className="text-xs text-slate-500">{t("cart.delivery.quoting")}</Text>
              </View>
            )}
            {scheduledQuote && (
              <View className="mt-2">
                {dueDate && <Text className="text-xs text-brand-green">{t("cart.delivery.due", { date: dueDate })}</Text>}
                {scheduledQuote.rushRate > 0 && (
                  <Text className="text-xs text-slate-500 mt-0.5">
                    {t("cart.delivery.rushLine", { percent: Math.round(scheduledQuote.rushRate * 100) })}
                  </Text>
                )}
              </View>
            )}
            {quote.state === "error" && (
              <View className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
                <View className="flex-row gap-1.5">
                  <AlertTriangle size={14} color="#D97706" />
                  <Text className="flex-1 text-xs text-amber-700">
                    {quote.code === "DELIVERY_NOT_FEASIBLE" && quote.earliest
                      ? t("cart.delivery.notFeasible", { days: quote.days, earliest: quote.earliest })
                      : quote.code === "NO_ELIGIBLE_PRINTER" || quote.code === "DELIVERY_NOT_FEASIBLE" ? t("cart.delivery.noPrinter")
                      : quote.code === "GEOMETRY_MISSING" ? t("cart.delivery.geometryMissing")
                      : t("cart.delivery.failed")}
                  </Text>
                </View>
                {quote.earliest && quote.earliest !== quote.days ? (
                  <Pressable onPress={() => setDeliveryDays(quote.earliest)} className="self-start mt-1.5 ml-5" hitSlop={6}>
                    <Text className="text-xs font-semibold text-brand-orange">
                      {t("cart.delivery.useEarliest", { days: quote.earliest })}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            )}

            {/* Teslimat adresi */}
            <Eyebrow className="mb-2 mt-6">{t("cart.address")}</Eyebrow>
            <TextInput
              value={name} onChangeText={setName} onBlur={saveAddress}
              placeholder={t("cart.fullName")} placeholderTextColor="#94A3B8"
              className={`${input} mb-2`}
            />
            <TextInput
              value={phone} onChangeText={setPhone} onBlur={saveAddress}
              placeholder={t("cart.phone")} placeholderTextColor="#94A3B8" keyboardType="phone-pad"
              className={`${input} mb-2`}
            />
            <View className="flex-row gap-2 mb-2">
              <TextInput
                value={city} onChangeText={setCity} onBlur={saveAddress}
                placeholder={t("cart.city")} placeholderTextColor="#94A3B8"
                className={`flex-1 ${input}`}
              />
              <TextInput
                value={district} onChangeText={setDistrict} onBlur={saveAddress}
                placeholder={t("cart.district")} placeholderTextColor="#94A3B8"
                className={`flex-1 ${input}`}
              />
            </View>
            <TextInput
              value={line1} onChangeText={setLine1} onBlur={saveAddress}
              placeholder={t("cart.addressLine")} placeholderTextColor="#94A3B8"
              multiline
              className="min-h-[64px] px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-brand-dark mb-5"
            />

            {/* Özet */}
            <View className="bg-white border border-slate-200 rounded-2xl p-4 mb-3">
              <View className="flex-row justify-between mb-1.5">
                <Text className="text-sm text-slate-500">{t("cart.subtotal")}</Text>
                <Text className="text-sm text-brand-dark">{formatTL(scheduledQuote ? scheduledQuote.subtotal : subtotal(), locale)}</Text>
              </View>
              <View className="flex-row justify-between mb-2">
                <Text className="text-sm text-slate-500">
                  {scheduledQuote && scheduledQuote.parcels > 1
                    ? t("cart.parcelsShipping", { count: scheduledQuote.parcels })
                    : t("cart.shipping")}
                </Text>
                <Text className="text-sm text-brand-dark">{formatTL(shippingTotal, locale)}</Text>
              </View>
              <View className="flex-row justify-between items-baseline border-t border-slate-100 pt-2.5">
                <Text className="text-sm font-semibold text-brand-dark">{t("cart.total")}</Text>
                <Text className="text-xl font-semibold tracking-tight text-brand-dark">{formatTL(payTotal, locale)}</Text>
              </View>
            </View>

            <View className="flex-row items-center gap-4 mb-3 px-1">
              <View className="flex-row items-center gap-1.5">
                <ShieldCheck size={13} color="#10B981" />
                <Text className="text-[11px] text-slate-500">{t("modelDetail.safePayment")}</Text>
              </View>
              <View className="flex-row items-center gap-1.5">
                <Camera size={13} color="#10B981" />
                <Text className="text-[11px] text-slate-500">{t("modelDetail.photoQc")}</Text>
              </View>
            </View>

            <View className="flex-row items-start gap-2.5 mb-3 px-1">
              <Pressable
                onPress={() => setLegalAccepted((v) => !v)}
                hitSlop={8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: legalAccepted }}
                className={`w-5 h-5 mt-0.5 rounded border items-center justify-center ${legalAccepted ? "bg-brand-orange border-brand-orange" : "bg-white border-slate-300"}`}
              >
                {legalAccepted ? <Check size={14} color="#fff" /> : null}
              </Pressable>
              <View className="flex-1">
                <Text className="text-xs leading-5 text-slate-600" onPress={() => setLegalAccepted((v) => !v)}>
                  {t("cart.legal.accept")}
                </Text>
                <Pressable onPress={() => Linking.openURL(`${WEB_BASE_URL}/${locale}${DISTANCE_SALES_PATH}`)} hitSlop={6} className="self-start mt-0.5">
                  <Text className="text-xs font-semibold text-brand-orange">{t("cart.legal.read")}</Text>
                </Pressable>
              </View>
            </View>

            <Pressable
              onPress={handleCheckout}
              disabled={!canPay || !legalAccepted}
              className={`h-12 rounded-xl bg-brand-orange items-center justify-center mb-8 ${canPay && legalAccepted ? "" : "opacity-40"}`}
            >
              <Text className="text-sm font-semibold text-white">
                {t("cart.checkout")} · {formatTL(payTotal, locale)}
              </Text>
            </Pressable>
          </View>
        }
      />
    </View>
  );
}
