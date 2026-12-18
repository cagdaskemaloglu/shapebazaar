import { useState, useEffect, useCallback } from "react";
import { View, Text, ScrollView, ActivityIndicator, Pressable, TextInput } from "react-native";
import { useLocalSearchParams, useFocusEffect, router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Star, ChevronLeft, Check, ChevronDown, ChevronUp, ShoppingCart, ShieldCheck, Camera, Truck } from "lucide-react-native";
import {
  fetchModel, canRateModel, fetchRatings, submitRating,
  calcPrintCost, priceLine, normalizeQuantity, SCALE_FACTOR, INFILL_FACTOR,
  VOLUME_DISCOUNT_TIERS, MAX_QUANTITY, SHIPPING_COST_TL,
  MATERIALS, COLORS, SCALES, INFILLS, INFILL_LABEL_KEY,
  fetchModelViewUrl, fetchModelPrintPhotos,
  type Model, type ModelRating, type PrintPhoto,
  resolveWeightGrams,
} from "@shapebazaar/shared";
import { supabase } from "../../../lib/supabase";
import { WEB_BASE_URL } from "../../../lib/api";
import { useAuth } from "../../../lib/auth/AuthProvider";
import { useCartStore, buildCartItem } from "../../../lib/cart";
import { ModelViewer3D } from "../../../components/ModelViewer3D";
import { PrintPhotoStrip } from "../../../components/PrintPhotoStrip";
import { Eyebrow, OptionPill, QuantityStepper, MONO, formatTL } from "../../../components/ui";


// Detay ekranı artık (tabs) içinde gizli bir sekme: alt sekme çubuğu görünür kalır.
// Sekme ekranları unmount olmadığı için:
//  - `key={id}`: başka ürüne geçilince malzeme/renk/ölçek state'i sıfırlanır
//  - odak kaybedilince içerik unmount edilir: 3D viewer (GL context) arka planda yaşamaz
export default function ModelDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );
  if (!focused || !id) return null;
  return <ModelDetailScreen key={id} id={id} />;
}

function ModelDetailScreen({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const addItem = useCartStore((s) => s.addItem);
  const locale = i18n.language === "en" ? "en" : "tr";

  const [material, setMaterial] = useState<string>(MATERIALS[0]);
  const [colorIdx, setColorIdx] = useState(0);
  const [scale, setScale]       = useState<string>("100%");
  const [infill, setInfill]     = useState<string>(INFILLS[1]);
  const [quantity, setQuantity] = useState(1);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const [model, setModel]     = useState<Model | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [ratings, setRatings]       = useState<ModelRating[]>([]);
  const [canRate, setCanRate]       = useState(false);
  const [userRating, setUserRating] = useState(0);
  const [comment, setComment]       = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted]   = useState(false);
  const [ratingError, setRatingError] = useState("");
  const [viewerActive, setViewerActive] = useState(false);
  const [printPhotos, setPrintPhotos] = useState<PrintPhoto[]>([]);
  /** Görüntüleyici için kısa süreli imzalı adres (model dosyaları özel bucket'ta). */
  const [viewUrl, setViewUrl] = useState<string | null>(null);
  const [viewUrlFailed, setViewUrlFailed] = useState(false);

  const loadRatings = useCallback(async () => {
    if (!id) return;
    setRatings(await fetchRatings(supabase, id));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const data = await fetchModel(supabase, id);
        setModel(data as unknown as Model);
      } catch {
        setNotFound(true);
      }
      setLoading(false);
    })();
    loadRatings();
    // Yazıcı ortaklarının bastığı gerçek ürün fotoğrafları (sadece admin onaylıları; hata olursa bölüm gizli kalır)
    fetchModelPrintPhotos(supabase, id).then(setPrintPhotos).catch((e) => console.warn("[print photos]", e));
  }, [id, loadRatings]);

  useEffect(() => {
    if (!model?.file_url) return;
    const ctrl = new AbortController();
    setViewUrl(null);
    setViewUrlFailed(false);
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      try {
        const url = await fetchModelViewUrl(id, { baseUrl: WEB_BASE_URL, accessToken: session?.access_token, signal: ctrl.signal });
        setViewUrl(url);
      } catch (e) {
        if (!ctrl.signal.aborted) { console.warn("[viewer] dosya adresi alınamadı", e); setViewUrlFailed(true); }
      }
    })();
    return () => ctrl.abort();
  }, [id, model?.file_url]);

  useEffect(() => {
    if (!id || !user) return;
    (async () => {
      setCanRate(await canRateModel(supabase, id, user.id));
    })();
  }, [id, user, ratings.length]);

  async function handleSubmitRating() {
    if (!user || userRating === 0 || !id) return;
    setSubmitting(true);
    setRatingError("");
    const { error } = await submitRating(supabase, {
      modelId: id, userId: user.id, rating: userRating, comment,
    });
    if (error) setRatingError(t("rating.purchaseRequired"));
    else { setSubmitted(true); loadRatings(); }
    setSubmitting(false);
  }

  if (loading) {
    return (
      <View className="flex-1 bg-brand-light items-center justify-center">
        <ActivityIndicator color="#FF6B35" />
      </View>
    );
  }

  if (notFound || !model) {
    return (
      <View className="flex-1 bg-brand-light items-center justify-center px-6">
        <Text className="text-sm text-slate-500">{t("modelDetail.notFound")}</Text>
      </View>
    );
  }

  const title       = locale === "en" && model.title_en ? model.title_en : model.title;
  const description = locale === "en" && model.description_en ? model.description_en : model.description;
  const designerName = model.designer?.username
    ? `@${model.designer.username}`
    : model.designer?.full_name ?? t("modelDetail.designer");

  // Fiyat: web, sepet ve sunucuyla aynı fonksiyon (kuruş hassasiyeti, adet indirimi dahil)
  const designPrice = model.is_free ? 0 : model.base_price;
  const printCost = calcPrintCost(
    material, resolveWeightGrams(model.weight_grams),
    SCALE_FACTOR[scale] ?? 1, INFILL_FACTOR[infill] ?? 1
  );
  const line      = priceLine(designPrice, printCost, quantity);
  const unitTotal = line.unitTotalK / 100;
  const lineTotal = line.lineTotalK / 100;
  const tiersAsc  = [...VOLUME_DISCOUNT_TIERS].sort((a, b) => a.minQty - b.minQty);
  const nextTier  = tiersAsc.find((tier) => tier.minQty > quantity);
  const changeQuantity = (q: number) =>
    setQuantity(normalizeQuantity(Math.min(MAX_QUANTITY, Math.max(1, Math.floor(q) || 1))) ?? 1);

  function handleAddToCart() {
    if (!model) return;
    addItem(buildCartItem({
      modelId: model.id,
      modelTitle: model.title,
      thumbnailUrl: model.thumbnail_url ?? undefined,
      material,
      colorName: COLORS[colorIdx].name,
      colorHex: COLORS[colorIdx].hex,
      scale,
      infill,
      weightGrams: resolveWeightGrams(model.weight_grams),
      isFree: model.is_free,
      basePrice: model.base_price,
      quantity,
    }));
    router.navigate("/(tabs)/cart");
  }

  return (
    <View className="flex-1 bg-brand-light">
      <ScrollView contentContainerClassName="pb-10" scrollEnabled={!viewerActive}>
        <View className="pt-14 px-4 pb-3 flex-row items-center">
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} className="w-9 h-9 items-center justify-center -ml-2">
            <ChevronLeft size={22} color="#1E293B" />
          </Pressable>
        </View>

        <View className="px-4">
          {viewUrl ? (
          <ModelViewer3D
            fileUrl={viewUrl}
            fileFormat={model.file_format}
            rotation={{
              x: model.rotation_x ?? 0,
              y: model.rotation_y ?? 0,
              z: model.rotation_z ?? 0,
            }}
            colorHex={COLORS[colorIdx].hex}
            onInteractionChange={setViewerActive}
          />
          ) : (
            <View className="w-full aspect-square bg-brand-light rounded-2xl items-center justify-center px-6">
              {viewUrlFailed || !model.file_url ? (
                <Text className="text-sm text-slate-500 text-center">{t("modelDetail.viewerError")}</Text>
              ) : (
                <>
                  <ActivityIndicator color="#FF6B35" />
                  <Text className="text-xs text-slate-400 mt-2">{t("modelDetail.loadingModel")}</Text>
                </>
              )}
            </View>
          )}
        </View>

        <View className="px-4 mt-5">
          {model.category ? (
            <Eyebrow accent className="mb-2">
              {locale === "en" && model.category.name_en ? model.category.name_en : model.category.name_tr}
            </Eyebrow>
          ) : null}
          <Text className="text-2xl font-semibold tracking-tight text-brand-dark mb-1">{title}</Text>
          <Text className="text-sm text-slate-500 mb-5">{designerName}</Text>

          {/* Adet başı fiyat */}
          <View className="flex-row items-end justify-between pb-5 mb-5 border-b border-slate-200">
            <View>
              <Text className="text-3xl font-semibold tracking-tight text-brand-dark">{formatTL(unitTotal, locale)}</Text>
              <Text className="text-xs text-slate-500 mt-0.5">{t("modelDetail.perUnitNote")}</Text>
            </View>
            {line.discountRate > 0 && (
              <View className="px-2.5 py-1 rounded-full bg-emerald-50">
                <Text className="text-xs font-medium text-brand-green">
                  {t("modelDetail.discountBadge", { percent: Math.round(line.discountRate * 100) })}
                </Text>
              </View>
            )}
          </View>

          {/* Adet: toplu sipariş önce */}
          <View className="mb-5">
            <Eyebrow className="mb-2">{t("modelDetail.quantity")}</Eyebrow>
            <View className="flex-row flex-wrap items-center gap-2">
              <QuantityStepper
                value={quantity}
                onChange={changeQuantity}
                max={MAX_QUANTITY}
                labels={{ decrease: t("modelDetail.decrease"), increase: t("modelDetail.increase") }}
              />
              {tiersAsc.map((tier) => (
                <OptionPill key={tier.minQty} active={quantity === tier.minQty} onPress={() => changeQuantity(tier.minQty)}>
                  <Text style={{ fontFamily: MONO }} className={`text-xs ${quantity === tier.minQty ? "text-brand-dark font-semibold" : "text-slate-600"}`}>
                    {tier.minQty} <Text className="text-brand-green">−%{Math.round(tier.rate * 100)}</Text>
                  </Text>
                </OptionPill>
              ))}
            </View>
            <Text className="text-xs text-slate-500 mt-2">
              {nextTier
                ? t("modelDetail.nextTier", { more: nextTier.minQty - quantity, percent: Math.round(nextTier.rate * 100) })
                : t("modelDetail.maxTier")}
            </Text>
          </View>

          <View className="mb-5">
            <Eyebrow className="mb-2">{t("modelDetail.material")}</Eyebrow>
            <View className="flex-row flex-wrap gap-2">
              {MATERIALS.map((m) => (
                <OptionPill key={m} active={material === m} onPress={() => setMaterial(m)}>{m}</OptionPill>
              ))}
            </View>
          </View>

          <View className="mb-5">
            <Eyebrow className="mb-2">{t("modelDetail.color")} · {t(`modelDetail.colors.${COLORS[colorIdx].name}`)}</Eyebrow>
            <View className="flex-row gap-2.5">
              {COLORS.map((c, i) => (
                <Pressable
                  key={c.hex}
                  onPress={() => setColorIdx(i)}
                  className={`w-9 h-9 rounded-full items-center justify-center ${colorIdx === i ? "border-2 border-brand-orange" : ""}`}
                >
                  <View
                    style={{ backgroundColor: c.hex }}
                    className={`w-7 h-7 rounded-full items-center justify-center ${c.border ? "border border-slate-300" : ""}`}
                  >
                    {colorIdx === i && <Check size={13} color={c.name === "Beyaz" ? "#1E293B" : "white"} />}
                  </View>
                </Pressable>
              ))}
            </View>
          </View>

          <View className="mb-5">
            <Eyebrow className="mb-2">{t("modelDetail.size")}</Eyebrow>
            <View className="flex-row flex-wrap gap-2">
              {SCALES.map((s) => (
                <OptionPill key={s} active={scale === s} onPress={() => setScale(s)}>
                  {s === "Özel" ? t("modelDetail.custom") : s}
                </OptionPill>
              ))}
            </View>
          </View>

          <View className="mb-6">
            <Eyebrow className="mb-2">
              {t("modelDetail.infill")} · {t(`modelDetail.infills.${INFILL_LABEL_KEY[infill]}`)}
            </Eyebrow>
            <View className="flex-row flex-wrap gap-2">
              {INFILLS.map((inf) => (
                <OptionPill key={inf} active={infill === inf} onPress={() => setInfill(inf)}>{inf.split(" ")[0]}</OptionPill>
              ))}
            </View>
          </View>

          {/* Toplam + açılır fiyat dökümü */}
          <View className="bg-white border border-slate-200 rounded-2xl p-4 mb-3">
            <View className="flex-row items-baseline justify-between">
              <Text className="text-sm text-slate-500">
                {t("modelDetail.total")}
                {quantity > 1 ? <Text style={{ fontFamily: MONO }} className="text-slate-400">{`  ×${quantity}`}</Text> : null}
              </Text>
              <Text className="text-2xl font-semibold tracking-tight text-brand-dark">{formatTL(lineTotal, locale)}</Text>
            </View>
            <Pressable onPress={() => setShowBreakdown((v) => !v)} className="flex-row items-center gap-1 mt-2 self-start" hitSlop={8}>
              <Text className="text-xs text-slate-400">{t("modelDetail.priceDetails")}</Text>
              {showBreakdown ? <ChevronUp size={12} color="#94A3B8" /> : <ChevronDown size={12} color="#94A3B8" />}
            </Pressable>
            {showBreakdown && (
              <View className="mt-3 gap-1.5">
                <View className="flex-row justify-between">
                  <Text className="text-sm text-slate-500">{t("modelDetail.designPrice")}</Text>
                  <Text className="text-sm text-brand-dark">{model.is_free ? t("modelDetail.free") : formatTL(designPrice, locale)}</Text>
                </View>
                <View className="flex-row justify-between">
                  <Text className="text-sm text-slate-500 flex-1 mr-2" numberOfLines={1}>
                    {t("modelDetail.printCost")} ({material} · {scale} · {infill.split(" ")[0]})
                  </Text>
                  <Text className="text-sm text-brand-dark">
                    {line.discountRate > 0 ? <Text className="text-slate-400 line-through">{formatTL(printCost, locale)}  </Text> : null}
                    {formatTL(line.unitPrintK / 100, locale)}
                  </Text>
                </View>
                <View className="flex-row justify-between">
                  <Text className="text-sm text-slate-500">{t("modelDetail.platformFee")}</Text>
                  <Text className="text-sm text-brand-dark">{formatTL(line.unitFeeK / 100, locale)}</Text>
                </View>
                <View className="flex-row justify-between border-t border-slate-100 pt-1.5">
                  <Text className="text-sm text-brand-dark">{t("modelDetail.unitTotal")}</Text>
                  <Text className="text-sm text-brand-dark">{formatTL(unitTotal, locale)}</Text>
                </View>
                {line.discountRate > 0 && (
                  <Text className="text-xs text-brand-green">
                    {t("modelDetail.volumeDiscount", { percent: Math.round(line.discountRate * 100) })}
                  </Text>
                )}
              </View>
            )}
            <View className="flex-row justify-between mt-3 pt-3 border-t border-slate-100">
              <Text className="text-xs text-slate-400">{t("modelDetail.shippingNote")}</Text>
              <Text className="text-xs text-slate-400">+{formatTL(SHIPPING_COST_TL, locale)}</Text>
            </View>
          </View>

          <Pressable
            onPress={handleAddToCart}
            className="h-12 rounded-xl bg-brand-orange flex-row items-center justify-center gap-2 mb-3"
          >
            <ShoppingCart size={17} color="white" />
            <Text className="text-sm font-semibold text-white">
              {`${t("modelDetail.addToCart")} · ${formatTL(lineTotal, locale)}`}
            </Text>
          </Pressable>

          <View className="flex-row gap-2 mb-8">
            {[
              { Icon: ShieldCheck, label: t("modelDetail.safePayment") },
              { Icon: Camera, label: t("modelDetail.photoQc") },
              { Icon: Truck, label: t("modelDetail.datedDelivery") },
            ].map(({ Icon, label }) => (
              <View key={label} className="flex-1 items-center rounded-xl border border-slate-200 bg-white px-1.5 py-2.5">
                <Icon size={15} color="#10B981" />
                <Text className="text-[10px] text-slate-500 text-center mt-1" numberOfLines={2}>{label}</Text>
              </View>
            ))}
          </View>

          {description ? (
            <View className="mb-6">
              <Eyebrow className="mb-2">{t("modelDetail.description")}</Eyebrow>
              <Text className="text-sm text-slate-600 leading-relaxed">{description}</Text>
            </View>
          ) : null}

          <PrintPhotoStrip
            photos={printPhotos}
            title={t("printPhotos.galleryTitle")}
            description={t("printPhotos.galleryDesc")}
          />

          {/* Değerlendirmeler */}
          <View className="border-t border-slate-200 pt-6">
            <Text className="text-base font-semibold text-brand-dark mb-4">{t("rating.title")}</Text>

            {user && canRate && !submitted && (
              <View className="bg-white border border-slate-200 rounded-2xl p-4 mb-5">
                <Text className="text-sm font-medium text-brand-dark mb-2">{t("rating.rateThis")}</Text>
                <View className="flex-row gap-1 mb-3">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Pressable key={s} onPress={() => setUserRating(s)}>
                      <Star size={24} color="#FBBF24" fill={userRating >= s ? "#FBBF24" : "none"} />
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  value={comment}
                  onChangeText={setComment}
                  placeholder={t("rating.commentPlaceholder")}
                  multiline
                  className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-brand-dark mb-3 min-h-[60px]"
                />
                {ratingError ? (
                  <Text className="text-xs text-red-500 bg-red-50 rounded-lg px-3 py-2 mb-3">{ratingError}</Text>
                ) : null}
                <Pressable
                  onPress={handleSubmitRating}
                  disabled={submitting || userRating === 0}
                  className="h-10 rounded-xl bg-brand-orange items-center justify-center"
                >
                  <Text className="text-sm font-medium text-white">
                    {submitting ? t("rating.submitting") : t("rating.submit")}
                  </Text>
                </Pressable>
              </View>
            )}

            {user && !canRate && !submitted && (
              <View className="bg-white border border-slate-200 rounded-xl px-4 py-3 mb-5">
                <Text className="text-sm text-slate-500">{t("rating.purchaseRequired")}</Text>
              </View>
            )}

            {submitted && (
              <View className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-4 py-3 mb-5">
                <Text className="text-sm text-[#10B981]">{t("rating.success")}</Text>
              </View>
            )}

            {ratings.length === 0 ? (
              <Text className="text-sm text-slate-400">{t("rating.noRatings")}</Text>
            ) : (
              <View className="gap-4">
                {ratings.map((r) => (
                  <View key={r.id} className="flex-row gap-3">
                    <View className="w-8 h-8 rounded-full bg-orange-50 items-center justify-center">
                      <Text className="text-xs font-semibold text-brand-orange">
                        {(r.user?.full_name ?? r.user?.username ?? "?")[0]?.toUpperCase()}
                      </Text>
                    </View>
                    <View className="flex-1">
                      <View className="flex-row items-center gap-2 mb-1">
                        <Text className="text-sm font-medium text-brand-dark">
                          {r.user?.username ? `@${r.user.username}` : r.user?.full_name ?? t("rating.user")}
                        </Text>
                        <View className="flex-row gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star key={s} size={11} color="#FBBF24" fill={r.rating >= s ? "#FBBF24" : "none"} />
                          ))}
                        </View>
                      </View>
                      {r.comment ? (
                        <Text className="text-sm text-slate-600 leading-relaxed">{r.comment}</Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
