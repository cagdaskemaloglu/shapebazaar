"use client";
import { useState, useEffect } from "react";
import {
  Star, Heart, Share2, Flag,
  ChevronRight, Shield, Truck, Award,
  AlertCircle, User, Box, Image as ImageIcon,
  ShoppingCart, CheckCircle2, Camera, ChevronDown
} from "lucide-react";
import { formatPrice } from "@/lib/utils";
import { ModelViewer } from "@/components/viewer/ModelViewer";
import { createClient } from "@/lib/supabase/client";
import { RatingSection } from "@/components/models/RatingSection";
import { PrintPhotoGallery } from "@/components/models/PrintPhotoGallery";
import { getModelViewUrl } from "@/lib/storage";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  calcPrintCost,
  priceLine,
  resolveWeightGrams,
  normalizeQuantity,
  MAX_QUANTITY,
  SHIPPING_COST_TL,
  VOLUME_DISCOUNT_TIERS,
  SCALE_FACTOR,
  INFILL_FACTOR,
} from "@shapebazaar/shared";
import { DeliveryCheck } from "@/components/models/DeliveryCheck";
import { useCartStore, buildCartItem } from "@/lib/cart";
import { useCartDrawer } from "@/components/cart/CartDrawerContext";

const MATERIALS = ["PLA", "PETG", "ABS", "TPU", "Resin"];
const COLORS = [
  { name: "Lacivert", hex: "#1E293B" },
  { name: "Turuncu",  hex: "#FF6B35" },
  { name: "Yeşil",    hex: "#10B981" },
  { name: "Beyaz",    hex: "#F8FAFC", border: true },
  { name: "Kırmızı",  hex: "#E24B4A" },
  { name: "Sarı",     hex: "#FBBF24" },
];
const SCALES  = ["50%", "75%", "100%", "150%", "Özel"];
const INFILLS = ["15% (Hafif)", "25% (Standart)", "40% (Sağlam)", "80% (Masif)"];
// INFILLS değerleri hesaplama/cart için sabit kalır — sadece görünen etiket çevrilir
const INFILL_LABEL_KEY: Record<string, string> = {
  "15% (Hafif)":    "light",
  "25% (Standart)": "standard",
  "40% (Sağlam)":   "solid",
  "80% (Masif)":    "dense",
};

type ViewerTab = "3d" | "photos";

interface ModelImage {
  id: string;
  url: string;
  order_index: number;
}

interface DBModel {
  id: string;
  title: string;
  title_en: string | null;
  description: string | null;
  description_en: string | null;
  base_price: number;
  is_free: boolean;
  file_url: string;
  file_format: string;
  avg_rating: number;
  rating_count: number;
  print_count: number;
  view_count: number;
  license: string;
  created_at: string;
  weight_grams: number | null;
  dimension_x: number | null;
  dimension_y: number | null;
  dimension_z: number | null;
  rotation_x: number | null;
  rotation_y: number | null;
  rotation_z: number | null;
  thumbnail_url: string | null;
  designer: {
    id: string;
    full_name: string | null;
    username: string | null;
    avatar_url: string | null;
    bio: string | null;
  } | null;
  category: { name_tr: string; name_en: string } | null;
}

export function ModelDetailClient({ modelId }: { modelId: string }) {
  const pathname = usePathname();
  const locale   = pathname.split("/")[1] || "tr";
  const t        = useTranslations("modelDetail");
  const tFree    = useTranslations("modelsPage");

  const [model,    setModel]    = useState<DBModel | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [modelUrl, setModelUrl] = useState<string | undefined>();
  const [images,   setImages]   = useState<ModelImage[]>([]);

  const [material,    setMaterial]    = useState("PLA");
  const [colorIdx,    setColorIdx]    = useState(1);
  const [scale,       setScale]       = useState("100%");
  const [infill,      setInfill]      = useState("25% (Standart)");
  const [liked,       setLiked]       = useState(false);
  const [viewerTab,   setViewerTab]   = useState<ViewerTab>("3d");
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [addedToCart, setAddedToCart] = useState(false);
  const [quantity,    setQuantity]    = useState(1);

  const addItem        = useCartStore((s) => s.addItem);
  const { open: openCart } = useCartDrawer();

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();

      const { data, error } = await supabase
        .from("models")
        .select(`
          id, title, title_en, description, description_en, base_price, is_free,
          file_url, file_format, avg_rating, rating_count,
          print_count, view_count, license, created_at,
          weight_grams, dimension_x, dimension_y, dimension_z,
          rotation_x, rotation_y, rotation_z, thumbnail_url,
          designer:profiles(id, full_name, username, avatar_url, bio),
          category:categories(name_tr, name_en)
        `)
        .eq("id", modelId)
        .single();

      if (error || !data) { setNotFound(true); setLoading(false); return; }
      setModel(data as unknown as DBModel);
      await supabase.rpc("increment_model_views", { model_id: modelId });
      getModelViewUrl(modelId).then(setModelUrl).catch((e) => console.error("[viewer] dosya adresi alınamadı:", e));

      const { data: imgs } = await supabase
        .from("model_images")
        .select("id, url, order_index")
        .eq("model_id", modelId)
        .order("order_index");
      setImages((imgs as ModelImage[]) ?? []);

      setLoading(false);
    }
    load();
  }, [modelId]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 animate-pulse">
          <div className="h-[380px] bg-[var(--bg-secondary)] rounded-2xl" />
          <div className="flex flex-col gap-4">
            <div className="h-8 bg-[var(--bg-secondary)] rounded-xl w-3/4" />
            <div className="h-4 bg-[var(--bg-secondary)] rounded w-1/2" />
            <div className="h-32 bg-[var(--bg-secondary)] rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 text-center">
        <AlertCircle size={40} className="mx-auto mb-4 text-[var(--text-tertiary)] opacity-40" />
        <h2 className="text-lg font-medium text-[var(--text-primary)] mb-2">{t("notFound")}</h2>
        <p className="text-sm text-[var(--text-tertiary)] mb-4">{t("notFoundDesc")}</p>
        <a href={`/${locale}/catalog`} className="text-sm text-[#FF6B35] hover:underline">{t("backToModels")}</a>
      </div>
    );
  }

  if (!model) return null;

  // ── Fiyat hesaplama ──
  const designPrice = model.is_free ? 0 : model.base_price;
  const weightGrams = resolveWeightGrams(model.weight_grams);
  const printCost   = calcPrintCost(
    material, weightGrams,
    SCALE_FACTOR[scale]   ?? 1,
    INFILL_FACTOR[infill] ?? 1,
  );
  // Sepet ve sunucuyla aynı fonksiyon (kuruş hassasiyeti, adet indirimi dahil)
  const line        = priceLine(designPrice, printCost, quantity);
  const unitPrint   = line.unitPrintK / 100;
  const platformFee = line.unitFeeK / 100;
  const unitTotal   = line.unitTotalK / 100;
  const totalPrice  = line.lineTotalK / 100;
  // Bir sonraki adet indirimi kademesi (toplu siparişe yönlendiren ipucu)
  const tiersAsc   = [...VOLUME_DISCOUNT_TIERS].sort((a, b) => a.minQty - b.minQty);
  const nextTier   = tiersAsc.find((tier) => tier.minQty > quantity);
  const changeQuantity = (q: number) => setQuantity(normalizeQuantity(Math.min(MAX_QUANTITY, Math.max(1, Math.floor(q) || 1))) ?? 1);

  const designer     = model.designer;
  const designerName = designer?.username
    ? `@${designer.username}`
    : designer?.full_name ?? t("designer");

  const displayTitle       = locale === "en" && model.title_en ? model.title_en : model.title;
  const displayDescription = locale === "en" && model.description_en ? model.description_en : model.description;

  const modelRotation =
    model.rotation_x || model.rotation_y || model.rotation_z
      ? { x: model.rotation_x ?? 0, y: model.rotation_y ?? 0, z: model.rotation_z ?? 0 }
      : undefined;

  function handleAddToCart() {
    if (!model) return;
    addItem(buildCartItem({
      modelId:      model.id,
      modelTitle:   model.title,
      thumbnailUrl: model.thumbnail_url ?? undefined,
      material,
      colorName:    COLORS[colorIdx].name,
      colorHex:     COLORS[colorIdx].hex,
      scale,
      infill,
      weightGrams:  weightGrams,
      isFree:       model.is_free,
      basePrice:    model.base_price,
      quantity,
    }));
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 2000);
    openCart();
  }

  const specs = [
    { label: t("format"),  value: model.file_format.toUpperCase() },
    { label: t("prints"),  value: `${model.print_count}+` },
    { label: t("license"), value: model.license === "standard" ? t("standard") : model.license === "open" ? t("open") : t("multi") },
    ...(model.weight_grams ? [{ label: t("weight"), value: `~${model.weight_grams} g` }] : []),
    ...(model.dimension_x && model.dimension_y && model.dimension_z
      ? [{ label: t("dimensions"), value: `${model.dimension_x}×${model.dimension_y}×${model.dimension_z} mm` }]
      : []),
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-16">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-xs text-[var(--text-tertiary)] mb-6">
        <a href={`/${locale}`} className="hover:text-[#FF6B35]">{t("home")}</a>
        <ChevronRight size={12} />
        <a href={`/${locale}/catalog`} className="hover:text-[#FF6B35]">{t("models")}</a>
        <ChevronRight size={12} />
        <span className="text-[var(--text-secondary)] truncate max-w-[220px]">{displayTitle}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-8 lg:gap-12 items-start">
        {/* SOL — görsel + bilgiler */}
        <div className="min-w-0">
          <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
            {/* Sekmeler */}
            <div className="absolute top-3 left-3 z-10 flex gap-1 rounded-xl bg-[var(--bg-primary)]/80 backdrop-blur p-1 border border-[var(--border)]">
              {([
                { id: "3d" as const,     icon: Box,       label: "3D", disabled: false },
                { id: "photos" as const, icon: ImageIcon, label: t("photos"), disabled: images.length === 0 },
              ]).map((tab) => (
                <button key={tab.id} onClick={() => setViewerTab(tab.id)} disabled={tab.disabled}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    viewerTab === tab.id ? "bg-[#FF6B35] text-white" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}>
                  <tab.icon size={12} /> {tab.label}
                  {tab.id === "photos" && images.length > 0 && <span className="font-mono text-[10px] opacity-80">{images.length}</span>}
                </button>
              ))}
            </div>

            {viewerTab === "3d" && (
              <div className="h-[360px] sm:h-[480px]">
                <ModelViewer
                  url={modelUrl}
                  color={COLORS[colorIdx].hex}
                  format={model.file_format as "stl" | "obj" | "3mf"}
                  toolbar
                  rotation={modelRotation}
                />
              </div>
            )}

            {viewerTab === "photos" && (
              <div className="h-[360px] sm:h-[480px]">
                {images.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-[var(--text-tertiary)]">
                    <ImageIcon size={32} className="opacity-30 mb-2" />
                    <p className="text-sm">{t("noPhotos")}</p>
                  </div>
                ) : (
                  <div className="h-full flex flex-col">
                    <div className="flex-1 relative cursor-zoom-in overflow-hidden" onClick={() => setLightboxIdx(0)}>
                      <img src={images[0].url} alt={displayTitle} className="w-full h-full object-contain p-2" />
                    </div>
                    {images.length > 1 && (
                      <div className="flex gap-2 p-2 border-t border-[var(--border)] overflow-x-auto">
                        {images.map((img, i) => (
                          <button key={img.id} onClick={() => setLightboxIdx(i)}
                            className="w-14 h-14 shrink-0 rounded-lg overflow-hidden border-2 border-transparent hover:border-[#FF6B35] transition-all">
                            <img src={img.url} alt="" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Teknik bilgiler */}
          <dl className="mt-4 rounded-2xl border border-[var(--border)] divide-y divide-[var(--border)]">
            {specs.map((sp) => (
              <div key={sp.label} className="flex items-center justify-between px-4 py-3">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-tertiary)]">{sp.label}</dt>
                <dd className="text-sm font-medium text-[var(--text-primary)]">{sp.value}</dd>
              </div>
            ))}
          </dl>

          {displayDescription && (
            <div className="mt-8">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-tertiary)] mb-3">{t("description")}</h2>
              <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed max-w-prose">{displayDescription}</p>
            </div>
          )}
          <PrintPhotoGallery modelId={modelId} />
        </div>

        {/* SAĞ — sipariş paneli */}
        <div className="lg:sticky lg:top-20">
          {model.category && (
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#FF6B35] mb-3">
              {locale === "en" && model.category.name_en ? model.category.name_en : model.category.name_tr}
            </div>
          )}
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] leading-tight">{displayTitle}</h1>

          <div className="mt-3 flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              {designer?.avatar_url ? (
                <img src={designer.avatar_url} className="w-6 h-6 rounded-full object-cover" alt="" />
              ) : (
                <span className="w-6 h-6 rounded-full bg-[rgba(255,107,53,0.12)] flex items-center justify-center text-[#FF6B35]"><User size={12} /></span>
              )}
              {designer?.id ? (
                <a href={`/${locale}/designers/${designer.id}`} className="text-sm text-[var(--text-secondary)] hover:text-[#FF6B35]">{designerName}</a>
              ) : (
                <span className="text-sm text-[var(--text-secondary)]">{designerName}</span>
              )}
            </div>
            <span className="w-px h-4 bg-[var(--border-strong)]" />
            {model.rating_count > 0 ? (
              <span className="flex items-center gap-1.5 text-sm text-[var(--text-secondary)]">
                <Star size={13} fill="#FBBF24" className="text-amber-400" />
                {Number(model.avg_rating).toFixed(1)} <span className="text-[var(--text-tertiary)]">({model.rating_count})</span>
              </span>
            ) : (
              <span className="text-sm text-[var(--text-tertiary)]">{t("noRating")}</span>
            )}
            <div className="ml-auto flex gap-1.5">
              <button onClick={() => setLiked(!liked)} aria-label="like"
                className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                  liked ? "border-red-300 text-red-400 bg-red-50 dark:bg-red-950/20" : "border-[var(--border)] text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)]"}`}>
                <Heart size={14} fill={liked ? "currentColor" : "none"} />
              </button>
              <button onClick={() => navigator.share?.({ title: displayTitle, url: window.location.href })} aria-label="share"
                className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)] transition-colors">
                <Share2 size={14} />
              </button>
              <a href={`/${locale}/report?model=${modelId}`} aria-label={t("report")} title={t("report")}
                className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)] transition-colors">
                <Flag size={14} />
              </a>
            </div>
          </div>

          {/* Fiyat başlığı */}
          <div className="mt-6 flex items-end justify-between gap-4 pb-6 border-b border-[var(--border)]">
            <div>
              <div className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">{formatPrice(unitTotal, locale)}</div>
              <div className="mt-1 text-xs text-[var(--text-tertiary)]">{t("perUnitNote")}</div>
            </div>
            {line.discountRate > 0 && (
              <span className="rounded-full bg-[rgba(16,185,129,0.12)] text-[#10B981] text-xs font-medium px-2.5 py-1">
                {t("discountBadge", { percent: Math.round(line.discountRate * 100) })}
              </span>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-5">
            {/* Adet — toplu sipariş odağı */}
            <ConfigRow label={t("quantity")}>
              <div className="flex items-center rounded-xl border border-[var(--border-strong)] overflow-hidden">
                <button type="button" aria-label="-" disabled={quantity <= 1} onClick={() => changeQuantity(quantity - 1)}
                  className="w-10 h-10 text-lg text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] disabled:opacity-30">−</button>
                <input
                  type="number" inputMode="numeric" min={1} max={MAX_QUANTITY} value={quantity}
                  aria-label={t("quantity")}
                  onChange={(e) => changeQuantity(Number(e.target.value))}
                  className="w-20 h-10 text-center text-base font-semibold font-mono bg-transparent text-[var(--text-primary)] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button type="button" aria-label="+" disabled={quantity >= MAX_QUANTITY} onClick={() => changeQuantity(quantity + 1)}
                  className="w-10 h-10 text-lg text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] disabled:opacity-30">+</button>
              </div>
              {tiersAsc.map((tier) => (
                <OptionBtn key={tier.minQty} active={quantity === tier.minQty} onClick={() => changeQuantity(tier.minQty)}>
                  <span className="font-mono">{tier.minQty}</span>
                  <span className="ml-1 text-[#10B981]">−%{Math.round(tier.rate * 100)}</span>
                </OptionBtn>
              ))}
            </ConfigRow>
            <p className="-mt-2 text-xs text-[var(--text-tertiary)]">
              {nextTier
                ? t("nextTier", { more: nextTier.minQty - quantity, percent: Math.round(nextTier.rate * 100) })
                : t("maxTier")}
            </p>

            <ConfigRow label={t("material")}>
              {MATERIALS.map((m) => (
                <OptionBtn key={m} active={material === m} onClick={() => setMaterial(m)}>{m}</OptionBtn>
              ))}
            </ConfigRow>

            <ConfigRow label={`${t("color")} · ${t(`colors.${COLORS[colorIdx].name}`)}`}>
              <div className="flex gap-2.5">
                {COLORS.map((c, i) => (
                  <button
                    key={c.hex}
                    onClick={() => setColorIdx(i)}
                    title={t(`colors.${c.name}`)}
                    aria-label={t(`colors.${c.name}`)}
                    className={`w-8 h-8 rounded-full transition-all ${
                      colorIdx === i ? "ring-2 ring-[#FF6B35] ring-offset-2 ring-offset-[var(--bg-primary)]" : "hover:scale-110"
                    } ${c.border ? "border border-[var(--border-strong)]" : ""}`}
                    style={{ background: c.hex }}
                  />
                ))}
              </div>
            </ConfigRow>

            <ConfigRow label={t("size")}>
              {SCALES.map((sc) => (
                <OptionBtn key={sc} active={scale === sc} onClick={() => setScale(sc)}>{sc === "Özel" ? t("custom") : sc}</OptionBtn>
              ))}
            </ConfigRow>

            <ConfigRow label={`${t("infill")} · ${t(`infills.${INFILL_LABEL_KEY[infill]}`)}`}>
              {INFILLS.map((inf) => (
                <OptionBtn key={inf} active={infill === inf} onClick={() => setInfill(inf)}>
                  {inf.split(" ")[0]}
                </OptionBtn>
              ))}
            </ConfigRow>

            <DeliveryCheck modelId={model.id} material={material} scale={scale} infill={infill} quantity={quantity} />

            {/* Toplam + döküm */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-5">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-[var(--text-secondary)]">
                  {t("total")} {quantity > 1 && <span className="font-mono text-[var(--text-tertiary)]">· ×{quantity}</span>}
                </span>
                <span className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">{formatPrice(totalPrice, locale)}</span>
              </div>
              <details className="group mt-3">
                <summary className="flex items-center gap-1 text-xs text-[var(--text-tertiary)] cursor-pointer select-none list-none hover:text-[var(--text-secondary)]">
                  {t("priceDetails")} <ChevronDown size={12} className="transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-3 flex flex-col gap-1.5 text-sm tabular-nums">
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>{t("designPrice")}</span>
                    {model.is_free
                      ? <span className="text-[#10B981]">{tFree("free")}</span>
                      : <span>{formatPrice(designPrice, locale)}</span>}
                  </div>
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>{t("printCost")} ({material} · {scale} · {infill.split(" ")[0]})</span>
                    <span>
                      {line.discountRate > 0 && <s className="mr-1.5 text-[var(--text-tertiary)]">{formatPrice(printCost, locale)}</s>}
                      {formatPrice(unitPrint, locale)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>{t("platformFee")}</span>
                    <span>{formatPrice(platformFee, locale)}</span>
                  </div>
                  <div className="flex justify-between text-[var(--text-primary)] border-t border-[var(--border)] pt-1.5">
                    <span>{t("unitTotal")}</span>
                    <span>{formatPrice(unitTotal, locale)}</span>
                  </div>
                  {line.discountRate > 0 && (
                    <div className="text-xs text-[#10B981]">{t("volumeDiscount", { percent: Math.round(line.discountRate * 100) })}</div>
                  )}
                </div>
              </details>
              <div className="mt-3 pt-3 border-t border-[var(--border)] text-xs text-[var(--text-tertiary)] flex justify-between">
                <span>{t("shippingNote")}</span>
                <span className="tabular-nums">+{formatPrice(SHIPPING_COST_TL, locale)}</span>
              </div>
            </div>

            <button
              onClick={handleAddToCart}
              className="w-full h-12 flex items-center justify-center gap-2 bg-[#FF6B35] text-white rounded-xl font-medium text-sm hover:bg-[#e85e2a] transition-colors active:scale-[0.99] shadow-[0_8px_30px_-10px_rgba(255,107,53,0.6)]"
            >
              {addedToCart ? (
                <><CheckCircle2 size={16} /> {t("addedToCart")}</>
              ) : (
                <><ShoppingCart size={16} /> {t("addToCart")} <span className="opacity-60">·</span> <span className="tabular-nums">{formatPrice(totalPrice, locale)}</span></>
              )}
            </button>

            <div className="grid grid-cols-3 gap-2">
              {[
                { icon: Shield, text: t("safePayment") },
                { icon: Camera, text: t("photoQc") },
                { icon: Truck,  text: t("datedDelivery") },
              ].map((b) => (
                <div key={b.text} className="flex flex-col items-center gap-1.5 text-center rounded-xl border border-[var(--border)] px-2 py-3 text-[11px] leading-tight text-[var(--text-tertiary)]">
                  <b.icon size={15} className="text-[#10B981]" /> {b.text}
                </div>
              ))}
            </div>
            {designer?.bio && (
              <p className="text-xs text-[var(--text-tertiary)]"><span className="text-[var(--text-secondary)]">{designerName}</span> — {designer.bio}</p>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox */}
      {lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxIdx(null)}
        >
          <div className="relative max-w-3xl w-full" onClick={(e) => e.stopPropagation()}>
            <img
              src={images[lightboxIdx].url}
              alt=""
              className="w-full max-h-[80vh] object-contain rounded-2xl"
            />
            {images.length > 1 && (
              <div className="absolute inset-y-0 left-0 right-0 flex items-center justify-between px-3 pointer-events-none">
                <button
                  onClick={(e) => { e.stopPropagation(); setLightboxIdx((i) => (i! - 1 + images.length) % images.length); }}
                  className="w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center pointer-events-auto hover:bg-black/70 transition-colors"
                >‹</button>
                <button
                  onClick={(e) => { e.stopPropagation(); setLightboxIdx((i) => (i! + 1) % images.length); }}
                  className="w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center pointer-events-auto hover:bg-black/70 transition-colors"
                >›</button>
              </div>
            )}
            <button
              onClick={() => setLightboxIdx(null)}
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70 transition-colors"
            >✕</button>
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-xs text-white/70 bg-black/40 px-2 py-1 rounded-full">
              {lightboxIdx + 1} / {images.length}
            </div>
          </div>
        </div>
      )}

      <RatingSection modelId={modelId} />
    </div>
  );
}

function ConfigRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-tertiary)] mb-2.5">{label}</div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function OptionBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`text-xs h-9 px-3.5 rounded-xl border transition-colors ${
        active
          ? "border-[#FF6B35] bg-[rgba(255,107,53,0.08)] text-[var(--text-primary)] font-medium"
          : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
      }`}
    >
      {children}
    </button>
  );
}