"use client";
import { useState, useEffect, useCallback } from "react";
import { PrinterMachinesPanel } from "@/components/partner/PrinterMachinesPanel";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { formatPrice } from "@/lib/utils";
import {
  Package, CheckCircle, Printer, ChevronDown, ChevronUp,
  Clock, Truck, AlertTriangle, User, MapPin, Box, Download, Layers
} from "lucide-react";
import { PRINT_PHOTO_MIN, evaluatePrintPhotoGate, calcItemEarnings, type PrintPhotoGate } from "@shapebazaar/shared";
import { PrintPhotoUploader, type PartnerPhoto } from "@/components/partner/PrintPhotoUploader";

interface OrderItem {
  id: string;
  order_id: string;
  model_id: string | null;
  model_title: string;
  material: string;
  color_name: string | null;
  color_hex: string | null;
  scale_percent: number | null;
  infill: string | null;
  model_price?: number | null;
  print_cost?: number | null;
  item_total: number;
  /** bu işte basılacak adet (parti işinde partinin adedi) */
  quantity?: number | null;
  /** sipariş satırının toplam adedi */
  line_quantity?: number | null;
  photos?: PartnerPhoto[];
}

interface PrintJob {
  id: string;
  status: string;
  claimed_at: string | null;
  printed_at: string | null;
  deadline: string | null;
  created_at: string;
  printer_id: string | null;
  printer_notes: string | null;
  photos_required?: boolean;
  batch_no?: number | null;
  order_item_id?: string | null;
  quantity?: number | null;
  plates?: number | null;
  offer_expires_at?: string | null;
  ship_by?: string | null;
  tracking_number?: string | null;
  printer_full_name: string | null;
  printer_username: string | null;
  order: {
    id: string;
    total_amount: number;
    shipping_cost: number;
    parcels?: number | null;
    city: string | null;
    district: string | null;
    recipient_name: string | null;
    address_line1: string | null;
    phone: string | null;
  } | null;
  items: OrderItem[];
}

/**
 * Yazıcının bu işten tahmini kazancı (TL): satırın baskı kısmı − %10 komisyon − %30 KDV (earnings.ts, teslim onayında
 * yazılan tutarla aynı formül), parti işinde parti adedi oranında; + kargo iadesinin bu koliye düşen payı.
 */
function jobEarning(job: PrintJob): number {
  const printK = job.items.reduce((sum, it) => {
    const lineQty = Number(it.line_quantity ?? it.quantity) || 1;
    const e = calcItemEarnings({ model_price: it.model_price ?? null, print_cost: it.print_cost ?? null, item_total: it.item_total, quantity: lineQty });
    const q = job.order_item_id ? Math.min(Number(it.quantity) || lineQty, lineQty) : lineQty;
    return sum + Math.floor((e.printerK * q) / lineQty);
  }, 0);
  const shipK = Math.round((Number(job.order?.shipping_cost) || 0) * 100 / Math.max(1, Number(job.order?.parcels) || 1));
  return (printK + shipK) / 100;
}

/** Teklifin kabul süresine kalan dakika */
function minutesUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / 60000));
}

function getTimeLeft(deadline: string | null, t: ReturnType<typeof useTranslations>): { text: string; urgent: boolean } | null {
  if (!deadline) return null;
  const diff = new Date(deadline).getTime() - Date.now();
  if (diff <= 0) return { text: t("expired"), urgent: true };
  const hours = Math.floor(diff / 3600000);
  if (hours < 24) return { text: t("hoursLeft", { hours }), urgent: hours < 6 };
  const days = Math.floor(hours / 24);
  return { text: t("daysLeft", { days, hours: hours % 24 }), urgent: days < 1 };
}

function ShippingModal({ onSubmit, onClose, loading, t }: {
  onSubmit: (trackingNumber: string, cargoCompany: string) => void;
  onClose: () => void;
  loading: boolean;
  t: ReturnType<typeof useTranslations>;
}) {
  const [trackingNumber, setTrackingNumber] = useState("");
  const [cargoCompany,   setCargoCompany]   = useState("");
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-6 w-full max-w-sm flex flex-col gap-4">
        <div>
          <h2 className="font-semibold text-[var(--text-primary)] mb-1">{t("cargoTitle")}</h2>
          <p className="text-xs text-[var(--text-tertiary)]">{t("cargoSub")}</p>
        </div>
        <div>
          <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("cargoCompany")}</label>
          <input type="text" placeholder={t("cargoCompanyPlaceholder")} value={cargoCompany}
            onChange={(e) => setCargoCompany(e.target.value)}
            className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]" />
        </div>
        <div>
          <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("trackingNumber")} *</label>
          <input type="text" placeholder="1234567890" value={trackingNumber}
            onChange={(e) => setTrackingNumber(e.target.value)}
            className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]" />
        </div>
        <div className="flex gap-2 pt-1">
          <button onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-[var(--border)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors">
            {t("cancel")}
          </button>
          <button onClick={() => onSubmit(trackingNumber, cargoCompany)}
            disabled={!trackingNumber || loading}
            className="flex-1 h-10 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] disabled:opacity-40 transition-colors flex items-center justify-center gap-2">
            {loading
              ? <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />{t("saving")}</>
              : <><Truck size={14} />{t("shipped")}</>}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PartnerDashboardClient({ userId }: { userId: string }) {
  const t        = useTranslations("partner");
  const tp = useTranslations("printPhotos");
  const pathname = usePathname();
  const locale   = pathname.split("/")[1] || "tr";

  const JOB_STATUS: Record<string, { label: string; color: string }> = {
    available: { label: t("available"),  color: "bg-[rgba(16,185,129,0.1)] text-[#10B981]"                              },
    claimed:   { label: t("claimed"),    color: "bg-[rgba(255,107,53,0.1)] text-[#FF6B35]"                              },
    printing:  { label: t("startPrint"), color: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400" },
    done:      { label: t("completed"),  color: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"   },
    failed:    { label: "—",             color: "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400"           },
  };

  const [tab,             setTab]             = useState<"pool" | "mine" | "history" | "machines">("pool");
  const [poolJobs,        setPoolJobs]        = useState<PrintJob[]>([]);
  const [myJobs,          setMyJobs]          = useState<PrintJob[]>([]);
  const [offers,          setOffers]          = useState<PrintJob[]>([]);
  const [offerBusy,       setOfferBusy]       = useState<string | null>(null);
  const [offerMsg,        setOfferMsg]        = useState<string>("");
  const [earnings,        setEarnings]        = useState(0);
  const [loading,         setLoading]         = useState(true);
  const [claiming,        setClaiming]        = useState<string | null>(null);
  const [starting,        setStarting]        = useState<string | null>(null);
  const [jobMsg,          setJobMsg]          = useState<string>("");
  const [expanded,        setExpanded]        = useState<Set<string>>(new Set());
  const [shippingJobId,   setShippingJobId]   = useState<string | null>(null);
  const [photoWarningJobId, setPhotoWarningJobId] = useState<string | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);
  const [partnerRegion,   setPartnerRegion]   = useState<string>("TR");

  const [downloading,   setDownloading]   = useState<string | null>(null);
  const [downloadFiles, setDownloadFiles] = useState<Record<string, { modelId: string; title: string; filename: string; url: string }[]>>({});
  const [downloadError, setDownloadError] = useState<Record<string, string>>({});

  async function fetchDownloadLinks(jobId: string) {
    if (downloadFiles[jobId]) return; // zaten çekilmiş
    setDownloading(jobId);
    setDownloadError((prev) => ({ ...prev, [jobId]: "" }));
    try {
      const res  = await fetch(`/api/partner/download?jobId=${jobId}`);
      const data = await res.json();
      if (!res.ok) {
        setDownloadError((prev) => ({ ...prev, [jobId]: data.error ?? t("downloadError") }));
        return;
      }
      setDownloadFiles((prev) => ({ ...prev, [jobId]: data.files ?? [] }));
    } catch {
      setDownloadError((prev) => ({ ...prev, [jobId]: t("downloadLinksError") }));
    } finally {
      setDownloading(null);
    }
  }

  function triggerDownload(url: string, filename: string) {
    const a = document.createElement("a");
    a.href     = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true); // sessiz yenilemede (admin onayı bekleme) liste yanıp sönmesin
    const res = await fetch("/api/partner/jobs/list");
    if (!res.ok) {
      console.error("fetchAll error:", await res.json().catch(() => ({})));
      if (!silent) setLoading(false);
      return;
    }
    const data = await res.json();
    setPartnerRegion(data.partnerRegion ?? "TR");
    setPoolJobs(data.poolJobs ?? []);
    setMyJobs(data.myJobs ?? []);
    setOffers(data.offers ?? []);
    setEarnings(data.earnings ?? 0);
    if (!silent) setLoading(false);
  }, [userId]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  /** Sunucu yanıt koduna göre kullanıcıya gösterilecek mesaj (iş alınmış, bölge dışı, süre dolmuş…) */
  function jobErrorMessage(code: string | undefined): string {
    switch (code) {
      case "JOB_TAKEN":       return t("jobErrors.taken");
      case "REGION_MISMATCH": return t("jobErrors.region");
      case "ORDER_CLOSED":    return t("jobErrors.orderClosed");
      case "CLAIM_EXPIRED":   return t("jobErrors.expired");
      default:                return t("jobErrors.failed");
    }
  }

  /** Yazıcı işi eylemi (üstlen / baskıya al): süre, bölge ve durum kontrolü sunucuda (`/api/partner/jobs/*`) */
  async function postJobAction(path: "claim" | "start-printing", jobId: string): Promise<boolean> {
    setJobMsg("");
    const res = await fetch(`/api/partner/jobs/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    }).catch(() => null);
    if (res?.ok) return true;
    const body = res ? await res.json().catch(() => ({})) : {};
    setJobMsg(jobErrorMessage(body.code));
    return false;
  }

  async function claimJob(jobId: string) {
    setClaiming(jobId);
    const ok = await postJobAction("claim", jobId);
    await fetchAll(!ok);
    setClaiming(null);
    if (ok) setTab("mine");
  }

  /** Parti teklifini kabul et / reddet (sunucu API'si; teklif başka yazıcıya geçebilir) */
  async function respondOffer(jobId: string, action: "accept" | "decline") {
    setOfferBusy(jobId);
    setOfferMsg("");
    const res = await fetch("/api/partner/jobs/offer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId, action }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) {
      setOfferMsg(body.code === "OFFER_EXPIRED" ? t("offers.expired") : body.code === "OFFER_GONE" ? t("offers.gone") : t("offers.failed"));
    }
    await fetchAll(true);
    setOfferBusy(null);
    if (res?.ok && action === "accept") setTab("mine");
  }

  async function startPrinting(jobId: string) {
    setStarting(jobId);
    await postJobAction("start-printing", jobId);
    await fetchAll(true);
    setStarting(null);
  }

  async function completeJob(jobId: string, trackingNumber: string, cargoCompany: string) {
    // Kargo bilgisi zorunlu
    if (!trackingNumber.trim()) {
      alert(locale === "tr" ? "Lütfen kargo takip numarası girin." : "Please enter a tracking number.");
      return;
    }
    setShippingLoading(true);

    const res = await fetch("/api/partner/jobs/ship", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId, trackingNumber: trackingNumber.trim(), cargoCompany: cargoCompany.trim() }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      alert(body.error ?? (locale === "tr" ? "Bir hata oluştu." : "Something went wrong."));
      setShippingLoading(false);
      return;
    }

    const { orderId } = await res.json();

    // Kargo email gönder — kazanç artık burada DEĞİL, müşteri "Teslim Aldım"
    // dediğinde /api/orders/confirm-delivery içinde dağıtılıyor.
    if (orderId) {
      await fetch("/api/email/order-shipped", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, trackingNumber: trackingNumber.trim(), cargoCompany: cargoCompany.trim() }),
      }).catch(() => {});
    }
    setShippingLoading(false);
    setShippingJobId(null);
    await fetchAll();
  }

  function setItemPhotos(jobId: string, itemId: string, photos: PartnerPhoto[]) {
    setMyJobs((prev) => prev.map((j) =>
      j.id !== jobId ? j : { ...j, items: j.items.map((it) => (it.id === itemId ? { ...it, photos } : it)) }
    ));
  }

  /** Kargo kapısı: her ürün için ≥PRINT_PHOTO_MIN fotoğraf yüklenmiş VE admin onaylamış olmalı (sunucuyla aynı kural) */
  function photoGate(job: PrintJob): PrintPhotoGate {
    if (!job.photos_required) return { ok: true };
    const itemIds = job.items.map((it) => it.id);
    const photos = job.items.flatMap((it) => (it.photos ?? []).map((ph) => ({ order_item_id: it.id, status: ph.status })));
    return evaluatePrintPhotoGate(itemIds, photos, PRINT_PHOTO_MIN);
  }

  // Fotoğraflar admin onayını beklerken paneli arka planda yenile: onay gelince kargo bilgisi açılır
  const awaitingApproval = myJobs.some((j) => {
    const g = photoGate(j);
    return ["claimed", "printing"].includes(j.status) && !g.ok && g.reason === "AWAITING_APPROVAL";
  });
  useEffect(() => {
    if (!awaitingApproval) return;
    const id = setInterval(() => fetchAll(true), 20000);
    return () => clearInterval(id);
  }, [awaitingApproval, fetchAll]);

  /** Kargolama: fotoğraflar eksikse panelde uyarı göster, yeterliyse kargo penceresini aç */
  function requestShip(job: PrintJob) {
    if (photoGate(job).ok) { setPhotoWarningJobId(null); setShippingJobId(job.id); return; }
    setPhotoWarningJobId(job.id);
  }

  function toggleExpand(job: PrintJob) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(job.id) ? next.delete(job.id) : next.add(job.id);
      return next;
    });
    if (job.printer_id === userId && ["claimed", "printing", "done"].includes(job.status)) {
      fetchDownloadLinks(job.id);
    }
  }

  const activeJobs    = myJobs.filter((j) => ["claimed", "printing"].includes(j.status));
  const completedJobs = myJobs.filter((j) => j.status === "done");
  const displayJobs   =
    tab === "pool"    ? poolJobs :
    tab === "mine"    ? activeJobs :
                        completedJobs;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">{t("orderPanel")}</h1>
          <p className="text-sm text-[var(--text-tertiary)] mt-0.5">{t("orderPanelSub")}</p>
        </div>
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl px-5 py-3 text-center">
          <div className="text-xs text-[var(--text-tertiary)] mb-0.5">{t("totalEarning")}</div>
          <div className="text-lg font-semibold text-[#10B981]">{formatPrice(earnings)}</div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: t("availableOrders"), value: poolJobs.filter(j => j.status === "available").length, icon: Package,     color: "orange" },
          { label: t("activePrints"),    value: activeJobs.length,                                      icon: Printer,     color: "purple" },
          { label: t("completed"),       value: completedJobs.length,                                    icon: CheckCircle, color: "green"  },
        ].map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2 ${
                s.color === "orange" ? "bg-[rgba(255,107,53,0.1)] text-[#FF6B35]" :
                s.color === "purple" ? "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400" :
                "bg-[rgba(16,185,129,0.1)] text-[#10B981]"
              }`}>
                <Icon size={16} />
              </div>
              <div className="text-xl font-semibold text-[var(--text-primary)]">{s.value}</div>
              <div className="text-xs text-[var(--text-tertiary)]">{s.label}</div>
            </div>
          );
        })}
      </div>

      {/* Teklifler (teslim tarihli siparişlerin partileri) */}
      {(offers.length > 0 || offerMsg) && (
        <div className="bg-[rgba(255,107,53,0.05)] border border-[#FF6B35]/30 rounded-2xl p-4 flex flex-col gap-3">
          <div>
            <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text-primary)]">
              <Layers size={15} className="text-[#FF6B35]" /> {t("offers.title")} {offers.length > 0 && `(${offers.length})`}
            </div>
            <p className="text-xs text-[var(--text-tertiary)] mt-0.5">{t("offers.subtitle")}</p>
          </div>
          {offerMsg && <div className="text-xs text-amber-600">{offerMsg}</div>}
          {offers.map((job) => {
            const item = job.items[0];
            const minutesLeft = minutesUntil(job.offer_expires_at);
            return (
              <div key={job.id} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl p-3 flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[180px]">
                  <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                    {item?.model_title ?? `#${job.order?.id?.slice(0, 8) ?? "—"}`}
                  </div>
                  <div className="flex items-center gap-3 mt-0.5 flex-wrap text-xs text-[var(--text-tertiary)]">
                    <span className="font-medium text-[var(--text-secondary)]">{t("batchQty", { qty: job.quantity ?? item?.quantity ?? 1 })}</span>
                    {job.plates ? <span>{t("offers.plates", { count: job.plates })}</span> : null}
                    {item && <span>{item.material}{item.color_name ? ` · ${item.color_name}` : ""}{item.scale_percent ? ` · %${item.scale_percent}` : ""}</span>}
                    {job.order?.city && <span className="flex items-center gap-1"><MapPin size={10} /> {job.order.city}</span>}
                  </div>
                  <div className="flex items-center gap-3 mt-1 flex-wrap text-xs">
                    {job.ship_by && (
                      <span className="flex items-center gap-1 text-amber-600 font-medium">
                        <Truck size={10} /> {t("shipBy", { date: new Date(job.ship_by).toLocaleString(locale === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}
                      </span>
                    )}
                    {minutesLeft !== null && (
                      <span className={`flex items-center gap-1 ${minutesLeft < 30 ? "text-red-500" : "text-[var(--text-tertiary)]"}`}>
                        <Clock size={10} /> {t("offers.expiresIn", { minutes: minutesLeft })}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold text-[#10B981]">+{formatPrice(jobEarning(job))}</div>
                  <div className="text-[10px] text-[var(--text-tertiary)]">{t("earning")}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => respondOffer(job.id, "decline")} disabled={offerBusy === job.id}
                    className="text-xs px-3 py-1.5 border border-[var(--border)] text-[var(--text-secondary)] rounded-lg hover:bg-[var(--bg-secondary)] disabled:opacity-50 transition-colors">
                    {t("offers.decline")}
                  </button>
                  <button onClick={() => respondOffer(job.id, "accept")} disabled={offerBusy === job.id}
                    className="text-xs px-3 py-1.5 bg-[#10B981] text-white rounded-lg hover:bg-[#0da572] disabled:opacity-50 transition-colors">
                    {offerBusy === job.id ? "…" : t("offers.accept")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border border-[var(--border)] rounded-xl p-1 w-fit">
        {[
          { id: "pool",    label: `${t("orderPool")} (${poolJobs.length})`     },
          { id: "mine",    label: `${t("activeJobs")} (${activeJobs.length})`  },
          { id: "history", label: `${t("history")} (${completedJobs.length})`  },
          { id: "machines", label: t("machinesTab") },
        ].map((tb) => (
          <button key={tb.id} onClick={() => setTab(tb.id as typeof tab)}
            className={`px-4 py-2 rounded-lg text-sm transition-all ${
              tab === tb.id
                ? "bg-[rgba(255,107,53,0.1)] text-[#FF6B35] font-medium"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
            }`}>
            {tb.label}
          </button>
        ))}
      </div>

      {jobMsg && tab !== "machines" && (
        <div role="alert" className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
          {jobMsg}
        </div>
      )}

      {/* Liste */}
      {tab === "machines" ? (
        <PrinterMachinesPanel userId={userId} />
      ) : loading ? (
        <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">{t("loading")}</div>
      ) : displayJobs.length === 0 ? (
        <div className="text-center py-16">
          <Package size={36} className="mx-auto mb-3 text-[var(--text-tertiary)] opacity-20" />
          <p className="text-sm text-[var(--text-tertiary)]">
            {tab === "pool" ? t("noJobs") : t("noRecords")}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {displayJobs.map((job) => {
            const st             = JOB_STATUS[job.status] ?? { label: job.status, color: "" };
            const order          = job.order;
            const items          = job.items;
            const isExpanded     = expanded.has(job.id);
            const earning        = jobEarning(job);
            const isMine         = job.printer_id === userId;
            const isClaimed      = job.status === "claimed";
            const claimedByOther = isClaimed && !isMine;
            const timeLeft       = getTimeLeft(job.deadline, t);

            return (
              <div key={job.id} className={`bg-[var(--bg-primary)] border rounded-2xl overflow-hidden transition-all ${
                claimedByOther      ? "border-[var(--border)] opacity-60" :
                isClaimed && isMine ? "border-[#FF6B35]/40"               :
                "border-[var(--border)]"
              }`}>
                <div className="flex items-center gap-4 p-4">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm text-[var(--text-primary)] truncate">
                      {items.length > 0
                        ? items.map((i) => i.model_title).join(", ")
                        : `#${order?.id?.slice(0, 8) ?? "—"}`}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                      {order?.city && (
                        <span className="flex items-center gap-1 text-xs text-[var(--text-tertiary)]">
                          <MapPin size={10} /> {order.city}{order.district ? `, ${order.district}` : ""}
                        </span>
                      )}
                      {job.order_item_id ? (
                        <span className="flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)]">
                          <Layers size={10} /> {t("batchLabel", { no: job.batch_no ?? 1 })} · {t("batchQty", { qty: job.quantity ?? 1 })}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs text-[var(--text-tertiary)]">
                          <Box size={10} /> {items.length} {t("products2")}
                        </span>
                      )}
                      {job.ship_by && job.status !== "done" && (
                        <span className="flex items-center gap-1 text-xs text-amber-600">
                          <Truck size={10} /> {t("shipBy", { date: new Date(job.ship_by).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "short" }) })}
                        </span>
                      )}
                      <span className="text-xs text-[var(--text-tertiary)]">
                        {new Date(job.created_at).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US")}
                      </span>
                    </div>
                    {isClaimed && (
                      <div className="mt-1.5 flex items-center gap-3 flex-wrap">
                        {claimedByOther && (
                          <span className="flex items-center gap-1 text-xs text-[var(--text-tertiary)]">
                            <User size={10} />
                            {t("onPartner", {
                              name: job.printer_username
                                ? `@${job.printer_username}`
                                : job.printer_full_name ?? "—"
                            })}
                          </span>
                        )}
                        {isMine && <span className="text-xs text-[#FF6B35] font-medium">{t("onMe")}</span>}
                        {timeLeft && (
                          <span className={`flex items-center gap-1 text-xs font-medium ${timeLeft.urgent ? "text-red-500" : "text-amber-500"}`}>
                            {timeLeft.urgent && <AlertTriangle size={10} />}
                            <Clock size={10} /> {timeLeft.text}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-semibold text-[#10B981]">+{formatPrice(earning)}</div>
                      <div className="text-[10px] text-[var(--text-tertiary)]">{t("earning")}</div>
                    </div>
                    <span className={`text-[11px] font-medium px-2.5 py-1 rounded-full ${st.color}`}>{st.label}</span>

                    {job.status === "available" && (
                      <button onClick={() => claimJob(job.id)} disabled={claiming === job.id}
                        className="text-xs px-3 py-1.5 bg-[#10B981] text-white rounded-lg hover:bg-[#0da572] disabled:opacity-50 transition-colors">
                        {claiming === job.id ? "…" : t("claim")}
                      </button>
                    )}
                    {isMine && job.status === "claimed" && (
                      <button onClick={() => startPrinting(job.id)} disabled={starting === job.id}
                        className="text-xs px-3 py-1.5 bg-purple-500 text-white rounded-lg hover:bg-purple-600 disabled:opacity-50 transition-colors">
                        {starting === job.id ? "…" : t("startPrint")}
                      </button>
                    )}
                    {isMine && job.status === "printing" && (
                      <button onClick={() => requestShip(job)}
                        className={`text-xs px-3 py-1.5 bg-[#FF6B35] text-white rounded-lg hover:bg-[#e85e2a] transition-colors flex items-center gap-1 ${photoGate(job).ok ? "" : "opacity-50"}`}>
                        <Truck size={12} /> {t("completeBtn")}
                      </button>
                    )}
                    <button onClick={() => toggleExpand(job)}
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)] transition-colors">
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                </div>

                {/* Baskı fotoğrafları: üstlenilen işte kartın üstünde her zaman görünür (açılır detay gerekmez) */}
                {isMine && ["claimed", "printing"].includes(job.status) && items.length > 0 && (
                  <div className="mx-4 mb-4 -mt-1 bg-[var(--bg-secondary)] rounded-xl px-3 py-3">
                    {(() => {
                      const gate = photoGate(job);
                      if (gate.ok) return null;
                      // Onay beklerken her zaman bilgi göster; eksik fotoğraf uyarısı sadece "Kargola"ya basılınca
                      if (gate.reason === "AWAITING_APPROVAL") {
                        return (
                          <div className="flex items-center gap-2 text-xs text-blue-700 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg px-3 py-2 mb-3">
                            <Clock size={13} className="shrink-0" />
                            {tp("awaitingApprovalBanner")}
                          </div>
                        );
                      }
                      return photoWarningJobId === job.id ? (
                        <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2 mb-3">
                          <AlertTriangle size={13} className="shrink-0" />
                          {tp("required", { min: PRINT_PHOTO_MIN })}
                        </div>
                      ) : null;
                    })()}
                    <div className="flex flex-col gap-3">
                      {items.map((item, idx) => (
                        <div key={item.id} className={idx > 0 ? "pt-3 border-t border-[var(--border)]" : ""}>
                          <PrintPhotoUploader
                            jobId={job.id}
                            orderItemId={item.id}
                            title={items.length > 1 ? item.model_title : undefined}
                            photos={item.photos ?? []}
                            editable
                            required={!!job.photos_required}
                            onChange={(photos) => setItemPhotos(job.id, item.id, photos)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {isMine && order && ["claimed", "printing"].includes(job.status) && (
                  <div className="mx-4 mb-4 -mt-1 bg-[var(--bg-secondary)] rounded-xl px-3 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1.5">{t("deliveryAddress")}</div>
                    <div className="text-sm font-medium text-[var(--text-primary)]">{order.recipient_name ?? "—"}</div>
                    <div className="text-xs text-[var(--text-tertiary)] mt-0.5">
                      {[order.address_line1, order.district, order.city].filter(Boolean).join(", ")}
                    </div>
                    {order.phone && <div className="text-xs text-[var(--text-tertiary)] mt-0.5">{order.phone}</div>}
                  </div>
                )}

                {isExpanded && (
                  <div className="border-t border-[var(--border)] px-4 pb-4 pt-3 flex flex-col gap-3">
                    {items.length > 0 && (
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">{t("products")}</div>
                        <div className="flex flex-col gap-2">
                          {items.map((item) => {
                            const canDownload = isMine && ["claimed", "printing", "done"].includes(job.status);
                            const file = item.model_id
                              ? downloadFiles[job.id]?.find((f) => f.modelId === item.model_id)
                              : undefined;
                            return (
                              <div key={item.id} className="bg-[var(--bg-secondary)] rounded-xl px-3 py-2.5">
                              <div className="flex items-center gap-3">
                                <div className="w-4 h-4 rounded-full shrink-0 border border-[var(--border)]" style={{ background: item.color_hex ?? "#ccc" }} />
                                <div className="flex-1 min-w-0">
                                  <div className="text-sm font-medium text-[var(--text-primary)] truncate">{item.model_title}</div>
                                  <div className="text-xs text-[var(--text-tertiary)]">
                                    {item.material}
                                    {item.scale_percent ? ` · %${item.scale_percent}` : ""}
                                    {item.infill ? ` · ${item.infill}` : ""}
                                    {item.color_name ? ` · ${item.color_name}` : ""}
                                  </div>
                                </div>
                                <div className="text-sm font-medium text-[var(--text-primary)] shrink-0">{formatPrice(item.item_total)}</div>
                                {canDownload && (
                                  file ? (
                                    <button
                                      onClick={() => triggerDownload(file.url, file.filename)}
                                      className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg bg-[var(--bg-tertiary)] text-[var(--text-primary)] hover:opacity-80 transition-colors"
                                      title={t("downloadTitle", { filename: file.filename })}
                                    >
                                      <Download size={13} />
                                    </button>
                                  ) : downloading === job.id ? (
                                    <div className="shrink-0 w-7 h-7 flex items-center justify-center">
                                      <div className="w-3 h-3 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                                    </div>
                                  ) : null
                                )}
                              </div>
                              {isMine && job.status === "done" && (item.photos?.length ?? 0) > 0 && (
                                <PrintPhotoUploader
                                  jobId={job.id}
                                  orderItemId={item.id}
                                  photos={item.photos ?? []}
                                  editable={false}
                                  onChange={() => {}}
                                />
                              )}
                              </div>
                            );
                          })}
                        </div>
                        {downloadError[job.id] && (
                          <p className="text-xs text-red-500 mt-2">{downloadError[job.id]}</p>
                        )}
                      </div>
                    )}

                    {isMine && order && job.status === "done" && (
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">{t("deliveryAddress")}</div>
                        <div className="bg-[var(--bg-secondary)] rounded-xl px-3 py-2.5">
                          <div className="text-sm font-medium text-[var(--text-primary)]">{order.recipient_name ?? "—"}</div>
                          <div className="text-xs text-[var(--text-tertiary)] mt-0.5">
                            {[order.address_line1, order.district, order.city].filter(Boolean).join(", ")}
                          </div>
                          {order.phone && <div className="text-xs text-[var(--text-tertiary)] mt-0.5">{order.phone}</div>}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col gap-1 pt-1 border-t border-[var(--border)]">
                      <div className="flex justify-between text-sm">
                        <span className="text-[var(--text-tertiary)]">{t("orderTotal")}</span>
                        <span className="font-medium text-[var(--text-primary)]">{formatPrice(order?.total_amount ?? 0)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-[var(--text-tertiary)]">{t("myEarningNet")}</span>
                        <span className="font-semibold text-[#10B981]">+{formatPrice(earning)}</span>
                      </div>
                    </div>

                    {isMine && isClaimed && timeLeft?.urgent && (
                      <div className="flex items-center gap-2 text-xs text-red-500 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2.5">
                        <AlertTriangle size={13} className="shrink-0" />
                        {t("deadlineWarning")}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {shippingJobId && (
        <ShippingModal
          loading={shippingLoading}
          onClose={() => setShippingJobId(null)}
          onSubmit={(trackingNumber, cargoCompany) => completeJob(shippingJobId, trackingNumber, cargoCompany)}
          t={t}
        />
      )}
    </div>
  );
}