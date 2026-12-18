"use client";
import { useState, useEffect } from "react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { createClient } from "@/lib/supabase/client";
import { formatPrice } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import {
  Package, Users, Upload, CheckCircle, XCircle,
  Eye, FlaskConical, ChevronDown, ChevronUp, Plus
} from "lucide-react";
import { PrintPhotosAdmin } from "@/components/admin/PrintPhotosAdmin";
import { CatalogAdmin } from "@/components/admin/CatalogAdmin";
import { RefundsAdmin } from "@/components/admin/RefundsAdmin";
import { TakedownsAdmin } from "@/components/admin/TakedownsAdmin";
import { DisputesAdmin } from "@/components/admin/DisputesAdmin";
import { MarketplaceMetrics, type MarketplaceMetricsData } from "@/components/admin/MarketplaceMetrics";
import { missingCompanyFields } from "@shapebazaar/shared";

interface OrderItem {
  id: string;
  model_title: string;
  material: string;
  color_name: string | null;
  scale_percent: number | null;
  item_total: number;
  quantity?: number | null; // 013: adet (yoksa 1)
}

interface PendingModel {
  id: string;
  title: string;
  title_en?: string | null;
  created_at: string;
  file_format: string;
  base_price: number;
  is_free: boolean;
  source_type?: string | null;    // 019
  source_url?: string | null;
  source_license?: string | null;
  designer: { full_name: string | null } | null;
}

interface PendingPartner {
  id: string;
  full_name: string | null;
  city: string | null;
  bio: string | null;
  partner_requested_at: string | null;
}

interface OrderRow {
  id: string;
  status: string;
  total_amount: number;
  created_at: string;
  city: string | null;
  recipient_name: string | null;
  billing_type?: string | null;
  billing_company?: string | null;
  billing_tax_id?: string | null;
  billing_tax_office?: string | null;
  buyer: { full_name: string | null } | null;
  items: OrderItem[];
  print_job_status?: string | null;
}

interface ModelOption {
  id: string;
  title: string;
  base_price: number;
  is_free: boolean;
  weight_grams: number | null;
}

const STATUS_COLORS: Record<string, string> = {
  pending:   "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  paid:      "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  in_print:  "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
  printed:   "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400",
  shipped:   "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
  delivered: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  cancelled: "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "pending", paid: "paid", in_print: "inPrint",
  printed: "printed", shipped: "shipped", delivered: "delivered", cancelled: "cancelled",
};

const MATERIALS = ["PLA", "PETG", "ABS", "TPU", "Resin"];
const COLORS = [
  { name: "Turuncu", hex: "#FF6B35" },
  { name: "Lacivert", hex: "#1E293B" },
  { name: "Yeşil",   hex: "#10B981" },
  { name: "Beyaz",   hex: "#F8FAFC" },
  { name: "Kırmızı", hex: "#E24B4A" },
];

/** Özet metrikler: sunucuda TÜM siparişlerden (`admin_order_stats()`). GMV = ödenmiş, iptal/iade edilmemiş siparişler. */
interface AdminStats {
  available: boolean;
  totalUsers: number;
  totalOrders: number;
  revenue: number;
  avgOrder: number;
  gmv30d: number;
  orders30d: number;
  payingBuyers: number;
  repeatBuyers: number;
  refundedAmount: number;
  allOrders: number;
  statusCounts: Record<string, number>;
}
const EMPTY_STATS: AdminStats = {
  available: false, totalUsers: 0, totalOrders: 0, revenue: 0, avgOrder: 0, gmv30d: 0, orders30d: 0,
  payingBuyers: 0, repeatBuyers: 0, refundedAmount: 0, allOrders: 0, statusCounts: {},
};

export function AdminDashboardClient() {
  const t     = useTranslations("admin");
  const locale = useLocale();
  const tFree = useTranslations("modelsPage");
  const tPhotos = useTranslations("printPhotos");
  const tRefunds = useTranslations("refunds");
  const tUpload = useTranslations("upload");
  const [tab,             setTab]             = useState<"models" | "partners" | "orders" | "reports" | "withdrawals" | "photos" | "catalog" | "refunds" | "takedowns" | "disputes" | "test">("models");
  const [pendingPhotoCount, setPendingPhotoCount] = useState(0);
  const [pendingModels,   setPendingModels]   = useState<PendingModel[]>([]);
  const [pendingPartners, setPendingPartners] = useState<PendingPartner[]>([]);
  const [orders,          setOrders]          = useState<OrderRow[]>([]);
  const [withdrawals,     setWithdrawals]     = useState<{
    id: string; amount: number; iban: string; full_name: string;
    status: string; created_at: string; admin_note: string | null;
    user: { full_name: string | null; email?: string } | null;
  }[]>([]);
  const [stats,           setStats]           = useState<AdminStats>(EMPTY_STATS);
  const [marketplace,     setMarketplace]     = useState<MarketplaceMetricsData | null>(null);
  const [ordersPage,      setOrdersPage]      = useState(0);
  const [ordersHasMore,   setOrdersHasMore]   = useState(false);
  const [ordersTotal,     setOrdersTotal]     = useState(0);
  const [loadingMore,     setLoadingMore]     = useState(false);
  const [loading,         setLoading]         = useState(true);
  const [expanded,        setExpanded]        = useState<Set<string>>(new Set());

  // Filtreleme & arama
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [orderSearch,       setOrderSearch]       = useState("");
  const [modelSearch,       setModelSearch]       = useState("");

  // Toplu seçim
  const [selectedModels,   setSelectedModels]   = useState<Set<string>>(new Set());
  const [bulkLoading,      setBulkLoading]      = useState(false);

  // Test sipariş formu
  const [testModels,    setTestModels]    = useState<ModelOption[]>([]);
  const [testLoading,   setTestLoading]   = useState(false);
  const [testSuccess,   setTestSuccess]   = useState(false);
  const [testForm,      setTestForm]      = useState({
    modelId:       "",
    material:      "PLA",
    colorName:     "Turuncu",
    colorHex:      "#FF6B35",
    scale:         "100%",
    infill:        "25% (Standart)",
    recipientName: "Test Kullanıcı",
    city:          "İstanbul",
    district:      "Kadıköy",
    address:       "Test Mah. Test Sok. No:1",
    phone:         "+90 555 000 0000",
  });

  useEffect(() => { fetchAll(); }, []);

  async function fetchAll() {
    setLoading(true);
    const res = await fetch("/api/admin/dashboard-data");
    if (!res.ok) {
      console.error("fetchAll error:", await res.json().catch(() => ({})));
      setLoading(false);
      return;
    }
    const data = await res.json();
    setPendingModels(data.pendingModels ?? []);
    setPendingPartners(data.pendingPartners ?? []);
    setOrders(data.orders ?? []);
    setOrdersPage(0);
    setOrdersHasMore(!!data.ordersHasMore);
    setOrdersTotal(data.ordersTotal ?? 0);
    setWithdrawals(data.withdrawals ?? []);
    setTestModels(data.testModels ?? []);
    setStats({ ...EMPTY_STATS, ...(data.stats ?? {}) });
    setMarketplace(data.marketplace ?? null);
    setPendingPhotoCount(data.pendingPhotoCount ?? 0);
    setLoading(false);
  }

  async function loadMoreOrders() {
    setLoadingMore(true);
    const next = ordersPage + 1;
    const res = await fetch(`/api/admin/dashboard-data?ordersOnly=1&ordersPage=${next}`);
    if (res.ok) {
      const data = await res.json();
      setOrders((cur) => [...cur, ...(data.orders ?? [])]);
      setOrdersPage(next);
      setOrdersHasMore(!!data.ordersHasMore);
      setOrdersTotal(data.ordersTotal ?? 0);
    }
    setLoadingMore(false);
  }

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function approveModel(modelId: string) {
    const res = await fetch("/api/admin/models/approve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelIds: [modelId] }),
    });
    if (!res.ok) { alert(t("modelApproveFailed")); return; }
    await fetch("/api/email/model-approved", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId, modelTitle: pendingModels.find((m) => m.id === modelId)?.title }),
    }).catch(() => {});
    setPendingModels((prev) => prev.filter((m) => m.id !== modelId));
    setSelectedModels((prev) => { const n = new Set(prev); n.delete(modelId); return n; });
  }

  async function bulkApproveModels() {
    if (selectedModels.size === 0) return;
    setBulkLoading(true);
    const ids = Array.from(selectedModels);
    const res = await fetch("/api/admin/models/approve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelIds: ids }),
    });
    if (!res.ok) { alert(t("modelsApproveFailed")); setBulkLoading(false); return; }
    for (const id of ids) {
      await fetch("/api/email/model-approved", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId: id, modelTitle: pendingModels.find((m) => m.id === id)?.title }),
      }).catch(() => {});
    }
    setPendingModels((prev) => prev.filter((m) => !selectedModels.has(m.id)));
    setSelectedModels(new Set());
    setBulkLoading(false);
  }

  async function bulkRejectModels() {
    if (selectedModels.size === 0) return;
    if (!confirm(t("confirmBulkReject", { count: selectedModels.size }))) return;
    setBulkLoading(true);
    const ids = Array.from(selectedModels);
    const res = await fetch("/api/admin/models/reject", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelIds: ids }),
    });
    if (!res.ok) { alert(t("modelsRejectFailed")); setBulkLoading(false); return; }
    setPendingModels((prev) => prev.filter((m) => !selectedModels.has(m.id)));
    setSelectedModels(new Set());
    setBulkLoading(false);
  }

  async function rejectModel(modelId: string) {
    const res = await fetch("/api/admin/models/reject", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelIds: [modelId] }),
    });
    if (!res.ok) { alert(t("modelRejectFailed")); return; }
    setPendingModels((prev) => prev.filter((m) => m.id !== modelId));
  }

  async function approvePartner(userId: string) {
    const res = await fetch("/api/admin/partners/approve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) { alert(t("partnerApproveFailed")); return; }
    await fetch("/api/email/partner-approved", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    }).catch(() => {});
    setPendingPartners((prev) => prev.filter((p) => p.id !== userId));
  }

  async function rejectPartner(userId: string) {
    const res = await fetch("/api/admin/partners/reject", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) { alert(t("partnerRejectFailed")); return; }
    setPendingPartners((prev) => prev.filter((p) => p.id !== userId));
  }

  async function updateOrderStatus(orderId: string, status: string) {
    let trackingNumber = "";
    let cargoCompany = "";
    if (status === "shipped") {
      trackingNumber = prompt(t("trackingPrompt")) ?? "";
      cargoCompany   = prompt(t("cargoCompanyPrompt")) ?? "";
    }
    const res = await fetch("/api/admin/orders/status", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, status, trackingNumber, cargoCompany }),
    });
    if (!res.ok) { alert(t("orderStatusFailed")); return; }
    if (status === "shipped") {
      await fetch("/api/email/order-shipped", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, trackingNumber, cargoCompany }),
      }).catch(() => {});
    }
    setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status } : o));
  }

  /* ── TEST SİPARİŞ OLUŞTUR ── */
  async function createTestOrder() {
    if (!testForm.modelId) { alert("Lütfen bir model seçin."); return; }
    setTestLoading(true);
    setTestSuccess(false);

    const res = await fetch("/api/admin/orders/test", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId:       testForm.modelId,
        recipientName: testForm.recipientName,
        address:       testForm.address,
        city:          testForm.city,
        district:      testForm.district,
        phone:         testForm.phone,
        material:      testForm.material,
        colorName:     testForm.colorName,
        colorHex:      testForm.colorHex,
        scale:         testForm.scale,
        infill:        testForm.infill,
      }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      console.error(body);
      alert(body.error ?? "Sipariş oluşturulamadı.");
      setTestLoading(false);
      return;
    }

    setTestSuccess(true);
    setTestLoading(false);
    await fetchAll();
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 flex-1">
        <h1 className="text-2xl font-semibold text-[var(--text-primary)] mb-6">{t("title")}</h1>

        {/* Yasal metinlerde satıcı bilgisi eksikse (packages/shared/src/company.ts) hatırlat */}
        {missingCompanyFields().length > 0 && (
          <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
            {t("companyInfoMissing", { fields: missingCompanyFields().map((f) => t(`companyFields.${f}`)).join(", ") })}
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
          {[
            { label: t("totalUsers"),    value: stats.totalUsers,           icon: Users,   color: "orange" },
            { label: t("pendingModels"), value: pendingModels.length,        icon: Upload,  color: "orange" },
            { label: t("totalOrders"),   value: stats.totalOrders,           icon: Package, color: "green"  },
            { label: t("totalRevenue"),  value: formatPrice(stats.revenue),  icon: Package, color: "green"  },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2 ${s.color === "orange" ? "bg-[rgba(255,107,53,0.1)] text-[#FF6B35]" : "bg-[rgba(16,185,129,0.1)] text-[#10B981]"}`}>
                  <Icon size={16} />
                </div>
                <div className="text-lg font-semibold text-[var(--text-primary)]">{s.value}</div>
                <div className="text-xs text-[var(--text-tertiary)]">{s.label}</div>
              </div>
            );
          })}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border border-[var(--border)] rounded-xl p-1 mb-6 w-fit flex-wrap">
          {[
            { id: "models",      label: `${t("modelApproval")} (${pendingModels.length})`        },
            { id: "partners",    label: `${t("partnerApps")} (${pendingPartners.length})` },
            { id: "orders",      label: `${t("orders")} (${ordersTotal || orders.length})`                },
            { id: "withdrawals", label: `${t("withdrawalRequests")} (${withdrawals.filter(w => w.status === "pending").length})` },
            { id: "photos",      label: `${tPhotos("tabPhotos")} (${pendingPhotoCount})`    },
            { id: "catalog",     label: tPhotos("tabCatalog")                            },
            { id: "refunds",     label: tRefunds("tab")                                  },
            { id: "takedowns",   label: t("takedownsTab")                                },
            { id: "disputes",    label: t("disputesTab")                                 },
            { id: "reports",     label: t("reportsTab")                                  },
            { id: "test",        label: "🧪 Test Siparişi", highlight: true            },
          ].map((t) => (
            <button key={t.id} onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 rounded-lg text-sm transition-all ${
                tab === t.id
                  ? t.highlight
                    ? "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 font-medium"
                    : "bg-[rgba(255,107,53,0.1)] text-[#FF6B35] font-medium"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
              }`}>
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">{t("loading")}</div>
        ) : (
          <>
            {/* MODEL ONAYI */}
            {tab === "models" && (
              <div className="flex flex-col gap-3">
                {/* Toolbar */}
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder={t("searchModels")}
                    className="h-9 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] flex-1 min-w-[200px]"
                  />
                  <button
                    onClick={() => setSelectedModels(new Set(pendingModels.filter(m =>
                      !modelSearch || m.title.toLowerCase().includes(modelSearch.toLowerCase()) ||
                      (m.designer?.full_name ?? "").toLowerCase().includes(modelSearch.toLowerCase())
                    ).map(m => m.id)))}
                    className="h-9 px-3 text-xs rounded-xl border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors whitespace-nowrap"
                  >
                    {t("selectAll")}
                  </button>
                  {selectedModels.size > 0 && (
                    <>
                      <span className="text-xs text-[var(--text-tertiary)] whitespace-nowrap">{t("selected", { count: selectedModels.size })}</span>
                      <button onClick={bulkApproveModels} disabled={bulkLoading}
                        className="h-9 px-3 text-xs rounded-xl bg-[rgba(16,185,129,0.1)] text-[#10B981] hover:bg-[rgba(16,185,129,0.2)] disabled:opacity-50 transition-colors font-medium whitespace-nowrap">
                        {bulkLoading ? t("processing") : t("approveAll")}
                      </button>
                      <button onClick={bulkRejectModels} disabled={bulkLoading}
                        className="h-9 px-3 text-xs rounded-xl bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 hover:opacity-80 disabled:opacity-50 transition-colors font-medium whitespace-nowrap">
                        {t("rejectAll")}
                      </button>
                    </>
                  )}
                </div>

                {pendingModels.length > 0 && (
                  <div className="text-xs text-[var(--text-secondary)] bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl px-4 py-3 leading-relaxed">
                    <span className="font-semibold text-[var(--text-primary)]">{t("reviewChecklistTitle")}</span>{" "}
                    {t.rich("reviewChecklist", {
                      link: (chunks) => <a href={`/${locale}/legal/prohibited`} target="_blank" rel="noreferrer" className="text-[#FF6B35] underline">{chunks}</a>,
                    })}
                  </div>
                )}
                {pendingModels.length === 0 ? (
                  <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">{t("noModels")}</div>
                ) : pendingModels
                    .filter((m) => !modelSearch ||
                      m.title.toLowerCase().includes(modelSearch.toLowerCase()) ||
                      (m.designer?.full_name ?? "").toLowerCase().includes(modelSearch.toLowerCase())
                    )
                    .map((m) => (
                  <div key={m.id} className={`bg-[var(--bg-primary)] border rounded-2xl p-4 flex items-center gap-3 transition-colors ${
                    selectedModels.has(m.id) ? "border-[#FF6B35] bg-[rgba(255,107,53,0.02)]" : "border-[var(--border)]"
                  }`}>
                    <input type="checkbox"
                      checked={selectedModels.has(m.id)}
                      onChange={(e) => {
                        setSelectedModels((prev) => {
                          const n = new Set(prev);
                          e.target.checked ? n.add(m.id) : n.delete(m.id);
                          return n;
                        });
                      }}
                      className="w-4 h-4 rounded accent-[#FF6B35] cursor-pointer shrink-0"
                    />
                    <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center text-xs font-mono font-semibold text-[var(--text-secondary)] shrink-0">
                      {m.file_format.toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm text-[var(--text-primary)] truncate">{m.title}</div>
                      {m.title_en && (
                        <div className="text-xs text-[var(--text-tertiary)] truncate italic">EN: {m.title_en}</div>
                      )}
                      <div className="text-xs text-[var(--text-tertiary)]">
                        {m.designer?.full_name ?? "—"} · {new Date(m.created_at).toLocaleDateString("tr-TR")}
                      </div>
                      <div className="text-xs text-[var(--text-tertiary)] truncate">
                        {m.source_type ? tUpload(`source.${m.source_type}`) : t("sourceMissing")}
                        {m.source_license && ` · ${tUpload(`sourceLicenses.${m.source_license}`)}`}
                        {m.source_url && (
                          <> · <a href={m.source_url} target="_blank" rel="noreferrer nofollow" className="text-[#FF6B35] hover:underline">{t("sourceLink")}</a></>
                        )}
                      </div>
                    </div>
                    <div className="text-sm font-semibold text-[#FF6B35] shrink-0">{m.is_free ? tFree("free") : formatPrice(m.base_price)}</div>
                    <div className="flex gap-2 shrink-0">
                      <a href={`/tr/models/${m.id}`} target="_blank"
                        className="w-8 h-8 flex items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)] transition-colors">
                        <Eye size={14} />
                      </a>
                      <button onClick={() => approveModel(m.id)}
                        className="w-8 h-8 flex items-center justify-center rounded-lg bg-[rgba(16,185,129,0.1)] text-[#10B981] hover:bg-[rgba(16,185,129,0.2)] transition-colors">
                        <CheckCircle size={14} />
                      </button>
                      <button onClick={() => rejectModel(m.id)}
                        className="w-8 h-8 flex items-center justify-center rounded-lg bg-red-50 text-red-500 hover:bg-red-100 dark:bg-red-950/20 transition-colors">
                        <XCircle size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ORTAK BAŞVURULARI */}
            {tab === "partners" && (
              <div className="flex flex-col gap-3">
                {pendingPartners.length === 0 ? (
                  <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">{t("noPartners")}</div>
                ) : pendingPartners.map((p) => (
                  <div key={p.id} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4 flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-[rgba(255,107,53,0.1)] flex items-center justify-center text-[#FF6B35] font-semibold shrink-0">
                      {(p.full_name ?? "?")[0].toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm text-[var(--text-primary)]">{p.full_name ?? "—"}</div>
                      <div className="text-xs text-[var(--text-tertiary)]">
                        {p.city ?? "—"} · {p.partner_requested_at ? new Date(p.partner_requested_at).toLocaleDateString("tr-TR") : "—"}
                      </div>
                      {p.bio && <div className="text-xs text-[var(--text-secondary)] mt-1 truncate">{p.bio}</div>}
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button onClick={() => approvePartner(p.id)}
                        className="px-3 py-1.5 text-xs rounded-lg bg-[rgba(16,185,129,0.1)] text-[#10B981] hover:bg-[rgba(16,185,129,0.2)] transition-colors">
                        {t("approve")}
                      </button>
                      <button onClick={() => rejectPartner(p.id)}
                        className="px-3 py-1.5 text-xs rounded-lg bg-red-50 text-red-500 hover:bg-red-100 dark:bg-red-950/20 transition-colors">
                        {t("reject")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* SİPARİŞLER */}
            {tab === "orders" && (
              <div className="flex flex-col gap-3">
                {/* Toolbar */}
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder={t("searchOrders")}
                    className="h-9 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] flex-1 min-w-[200px]"
                  />
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="h-9 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] cursor-pointer"
                  >
                    {["all","pending","paid","in_print","shipped","delivered","cancelled"].map((s) => (
                      <option key={s} value={s}>
                        {s === "all" ? t("allStatuses") : t(`status.${STATUS_LABELS[s]}`)}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-[var(--text-tertiary)]">
                    {t("results", { count: orders.filter(o =>
                      (orderStatusFilter === "all" || o.status === orderStatusFilter) &&
                      (!orderSearch || o.recipient_name?.toLowerCase().includes(orderSearch.toLowerCase()) ||
                       o.id.slice(0,8).toLowerCase().includes(orderSearch.toLowerCase()))
                    ).length })}
                  </span>
                </div>

                {orders.filter(o =>
                  (orderStatusFilter === "all" || o.status === orderStatusFilter) &&
                  (!orderSearch || o.recipient_name?.toLowerCase().includes(orderSearch.toLowerCase()) ||
                   o.id.slice(0,8).toLowerCase().includes(orderSearch.toLowerCase()))
                ).length === 0 ? (
                  <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">{t("noOrders")}</div>
                ) : orders
                    .filter(o =>
                      (orderStatusFilter === "all" || o.status === orderStatusFilter) &&
                      (!orderSearch || o.recipient_name?.toLowerCase().includes(orderSearch.toLowerCase()) ||
                       o.id.slice(0,8).toLowerCase().includes(orderSearch.toLowerCase()))
                    )
                    .map((o) => {
                  const isExp = expanded.has(o.id);
                  return (
                    <div key={o.id} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl overflow-hidden">
                      <div className="flex items-center gap-4 p-4">
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm text-[var(--text-primary)] truncate">
                            {o.items.length > 0
                              ? o.items.map((i) => i.model_title).join(", ")
                              : t("orderNumber", { id: o.id.slice(0, 8) })
                            }
                          </div>
                          <div className="text-xs text-[var(--text-tertiary)]">
                            {o.buyer?.full_name ?? "—"} · {new Date(o.created_at).toLocaleDateString("tr-TR")}
                            {o.city ? ` · ${o.city}` : ""}
                            {o.items.length > 0 ? ` · ${t("items", { count: o.items.length })}` : ""}
                          </div>
                          {o.billing_type === "corporate" && (
                            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                              {t("billingCorporate")}: {o.billing_company} · {o.billing_tax_id} · {o.billing_tax_office}
                            </div>
                          )}
                        </div>

                        <div className="text-sm font-semibold text-[#FF6B35] shrink-0">{formatPrice(o.total_amount)}</div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[11px] font-medium px-2.5 py-1 rounded-full ${STATUS_COLORS[o.status] ?? "bg-gray-100 text-gray-600"}`}>
                            {STATUS_LABELS[o.status] ? t(`status.${STATUS_LABELS[o.status]}`) : o.status}
                          </span>

                          {/* Print job durumu */}
                          {o.print_job_status && (
                            <span className="text-[11px] text-[var(--text-tertiary)] border border-[var(--border)] px-2 py-0.5 rounded-full">
                              🖨 {o.print_job_status}
                            </span>
                          )}

                          {["paid", "printed"].includes(o.status) && (
                            <select
                              onChange={(e) => e.target.value && updateOrderStatus(o.id, e.target.value)}
                              defaultValue=""
                              className="text-xs h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none cursor-pointer shrink-0"
                            >
                              <option value="">{t("update")}</option>
                              <option value="shipped">{t("ship")}</option>
                              <option value="delivered">{t("deliver")}</option>
                              <option value="cancelled">{t("cancel")}</option>
                            </select>
                          )}

                          <button onClick={() => toggleExpand(o.id)}
                            className="w-7 h-7 flex items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)] transition-colors">
                            {isExp ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        </div>
                      </div>

                      {/* Genişletilmiş detay */}
                      {isExp && o.items.length > 0 && (
                        <div className="border-t border-[var(--border)] px-4 pb-4 pt-3 flex flex-col gap-2">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">{t("orderItems")}</div>
                          {o.items.map((item) => (
                            <div key={item.id} className="flex items-center gap-3 bg-[var(--bg-secondary)] rounded-xl px-3 py-2.5">
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-medium text-[var(--text-primary)] truncate">{item.model_title}{(item.quantity ?? 1) > 1 && (
                                  <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded-md bg-[#FF6B35]/15 text-[#FF6B35] text-xs font-bold align-middle">×{item.quantity}</span>
                                )}</div>
                                <div className="text-xs text-[var(--text-tertiary)]">
                                  {item.material}
                                  {item.color_name ? ` · ${item.color_name}` : ""}
                                  {item.scale_percent ? ` · %${item.scale_percent}` : ""}
                                </div>
                              </div>
                              <div className="text-sm font-medium text-[var(--text-primary)] shrink-0">{formatPrice(item.item_total)}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-3 pt-2 text-xs text-[var(--text-tertiary)]">
                  <span>{t("ordersLoaded", { loaded: orders.length, total: ordersTotal })}</span>
                  {ordersHasMore && (
                    <button
                      onClick={loadMoreOrders}
                      disabled={loadingMore}
                      className="h-9 px-4 rounded-xl border border-[var(--border)] text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] disabled:opacity-50"
                    >
                      {loadingMore ? t("loadingMore") : t("loadMore")}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ÇEKİM TALEPLERİ */}
            {tab === "withdrawals" && (
              <div className="flex flex-col gap-3">
                {withdrawals.length === 0 ? (
                  <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">{t("noWithdrawals")}</div>
                ) : withdrawals.map((w) => {
                  const STATUS_COLORS: Record<string, string> = {
                    pending:  "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
                    approved: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
                    rejected: "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400",
                    paid:     "bg-[rgba(16,185,129,0.1)] text-[#10B981]",
                  };
                  return (
                    <div key={w.id} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4">
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-semibold text-[#FF6B35]">{formatPrice(w.amount)}</span>
                            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[w.status]}`}>
                              {t(`wStatus.${w.status}`)}
                            </span>
                          </div>
                          <div className="text-sm text-[var(--text-secondary)]">{w.full_name}</div>
                          <div className="text-xs font-mono text-[var(--text-tertiary)] mt-0.5">{w.iban}</div>
                          <div className="text-xs text-[var(--text-tertiary)]">
                            {w.user?.full_name} · {new Date(w.created_at).toLocaleDateString("tr-TR")}
                          </div>
                          {w.admin_note && (
                            <div className="text-xs text-red-500 mt-1">{t("note", { note: w.admin_note })}</div>
                          )}
                        </div>

                        {w.status === "pending" && (
                          <div className="flex gap-2 shrink-0">
                            <button
                              onClick={async () => {
                                const res = await fetch("/api/admin/withdrawals/update", {
                                  method: "POST", headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ id: w.id, status: "paid" }),
                                });
                                if (!res.ok) { alert(t("updateFailed")); return; }
                                setWithdrawals((prev) => prev.map((x) => x.id === w.id ? { ...x, status: "paid" } : x));
                              }}
                              className="h-8 px-3 text-xs rounded-xl bg-[rgba(16,185,129,0.1)] text-[#10B981] hover:bg-[rgba(16,185,129,0.2)] transition-colors font-medium"
                            >
                              {t("markPaid")}
                            </button>
                            <button
                              onClick={async () => {
                                const note = prompt(t("rejectionReasonPrompt"));
                                const res = await fetch("/api/admin/withdrawals/update", {
                                  method: "POST", headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ id: w.id, status: "rejected", adminNote: note ?? null }),
                                });
                                if (!res.ok) { alert(t("updateFailed")); return; }
                                setWithdrawals((prev) => prev.map((x) => x.id === w.id ? { ...x, status: "rejected", admin_note: note ?? null } : x));
                              }}
                              className="h-8 px-3 text-xs rounded-xl bg-red-50 text-red-600 dark:bg-red-950/20 hover:opacity-80 transition-colors font-medium"
                            >
                              ✕ {t("reject")}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* RAPORLAR */}
            {tab === "reports" && (
              <div className="flex flex-col gap-6">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">{t("reportsTitle")}</h2>

                {/* Gelir özeti */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: t("totalRevenue"), value: formatPrice(stats.revenue),           color: "orange" },
                    { label: t("totalOrders"),  value: stats.totalOrders,                    color: "green"  },
                    { label: t("totalUsers"),   value: stats.totalUsers,                     color: "blue"   },
                    { label: t("avgOrder"),     value: stats.totalOrders > 0 ? formatPrice(stats.avgOrder) : "—", color: "purple" },
                    { label: t("gmv30d"),       value: formatPrice(stats.gmv30d),            color: "orange" },
                    { label: t("orders30d"),    value: stats.orders30d,                      color: "green"  },
                    { label: t("repeatBuyers"), value: `${stats.repeatBuyers} / ${stats.payingBuyers}`, color: "blue" },
                    { label: t("refundedAmount"), value: formatPrice(stats.refundedAmount),  color: "purple" },
                  ].map((s) => (
                    <div key={s.label} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4">
                      <div className={`text-xl font-semibold mb-1 ${
                        s.color === "orange" ? "text-[#FF6B35]" :
                        s.color === "green"  ? "text-[#10B981]" :
                        s.color === "blue"   ? "text-blue-500"  : "text-purple-500"
                      }`}>{s.value}</div>
                      <div className="text-xs text-[var(--text-tertiary)]">{s.label}</div>
                    </div>
                  ))}
                </div>

                {/* Pazaryeri metrikleri (son 90 gün, migration 026) */}
                <MarketplaceMetrics data={marketplace} />

                {/* Sipariş durumu dağılımı */}
                <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5">
                  <h3 className="text-sm font-medium text-[var(--text-primary)] mb-4">{t("orderStatusDistribution")}</h3>
                  <div className="flex flex-col gap-2">
                    {[
                      { status: "pending",   labelKey: "pending",   color: "bg-gray-400"    },
                      { status: "paid",      labelKey: "paid",      color: "bg-blue-400"    },
                      { status: "in_print",  labelKey: "inPrint",   color: "bg-purple-400"  },
                      { status: "shipped",   labelKey: "shipped",   color: "bg-yellow-400"  },
                      { status: "delivered", labelKey: "delivered", color: "bg-[#10B981]"   },
                      { status: "cancelled", labelKey: "cancelled", color: "bg-red-400"     },
                    ].map(({ status, labelKey, color }) => {
                      const count = stats.statusCounts[status] ?? 0;
                      const pct   = stats.allOrders > 0 ? Math.round((count / stats.allOrders) * 100) : 0;
                      return (
                        <div key={status} className="flex items-center gap-3">
                          <div className="w-24 text-xs text-[var(--text-tertiary)] shrink-0">{t(`status.${labelKey}`)}</div>
                          <div className="flex-1 h-2 bg-[var(--bg-secondary)] rounded-full overflow-hidden">
                            <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                          </div>
                          <div className="w-12 text-xs text-[var(--text-tertiary)] text-right shrink-0">{count} (%{pct})</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Son siparişler özeti */}
                <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5">
                  <h3 className="text-sm font-medium text-[var(--text-primary)] mb-4">{t("last5Orders")}</h3>
                  <div className="flex flex-col divide-y divide-[var(--border)]">
                    {orders.slice(0, 5).map((o) => (
                      <div key={o.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <div className="text-sm text-[var(--text-primary)]">#{o.id.slice(0,8).toUpperCase()}</div>
                          <div className="text-xs text-[var(--text-tertiary)]">{o.recipient_name} · {new Date(o.created_at).toLocaleDateString("tr-TR")}</div>
                        </div>
                        <div className="text-sm font-semibold text-[#FF6B35]">{formatPrice(o.total_amount)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TEST SİPARİŞİ */}
            {tab === "photos"  && <PrintPhotosAdmin onPendingCount={setPendingPhotoCount} />}
            {tab === "catalog" && <CatalogAdmin />}
            {tab === "refunds" && <RefundsAdmin />}
            {tab === "takedowns" && <TakedownsAdmin locale={locale} />}
            {tab === "disputes" && <DisputesAdmin locale={locale} />}

            {tab === "test" && (
              <div className="max-w-xl">
                <div className="bg-purple-50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900 rounded-2xl p-4 mb-5 flex gap-3">
                  <FlaskConical size={16} className="text-purple-500 shrink-0 mt-0.5" />
                  <div className="text-sm text-purple-700 dark:text-purple-400">
                    Bu araç gerçek bir ödeme olmaksızın test siparişi oluşturur. Sipariş direkt “Ödendi” statüsünde açılır ve yazıcı ortağı havuzuna düşer.
                  </div>
                </div>

                <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5 flex flex-col gap-4">
                  <h2 className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <Plus size={16} className="text-[#FF6B35]" /> Test Siparişi Oluştur
                  </h2>

                  {/* Model seç */}
                  <div>
                    <label className="text-xs text-[var(--text-tertiary)] block mb-1">Model *</label>
                    <select
                      value={testForm.modelId}
                      onChange={(e) => setTestForm((f) => ({ ...f, modelId: e.target.value }))}
                      className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors"
                    >
                      <option value="">Model seç...</option>
                      {testModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.title} {m.is_free ? "(Ücretsiz)" : `(${formatPrice(m.base_price)})`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Malzeme + Renk */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-[var(--text-tertiary)] block mb-1">Malzeme</label>
                      <select
                        value={testForm.material}
                        onChange={(e) => setTestForm((f) => ({ ...f, material: e.target.value }))}
                        className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors"
                      >
                        {MATERIALS.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-[var(--text-tertiary)] block mb-1">Renk</label>
                      <select
                        value={testForm.colorName}
                        onChange={(e) => {
                          const c = COLORS.find((c) => c.name === e.target.value);
                          setTestForm((f) => ({ ...f, colorName: e.target.value, colorHex: c?.hex ?? "#FF6B35" }));
                        }}
                        className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors"
                      >
                        {COLORS.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                      </select>
                    </div>
                  </div>

                  {/* Alıcı bilgileri */}
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: "Ad Soyad",  key: "recipientName", placeholder: "Test Kullanıcı" },
                      { label: "Telefon",   key: "phone",         placeholder: "+90 555 000 0000" },
                      { label: "İl",        key: "city",          placeholder: "İstanbul"         },
                      { label: "İlçe",      key: "district",      placeholder: "Kadıköy"          },
                    ].map((f) => (
                      <div key={f.key}>
                        <label className="text-xs text-[var(--text-tertiary)] block mb-1">{f.label}</label>
                        <input
                          type="text"
                          placeholder={f.placeholder}
                          value={String(testForm[f.key as keyof typeof testForm] ?? "")}
                          onChange={(e) => setTestForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]"
                        />
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="text-xs text-[var(--text-tertiary)] block mb-1">Adres</label>
                    <input
                      type="text"
                      value={testForm.address}
                      onChange={(e) => setTestForm((f) => ({ ...f, address: e.target.value }))}
                      className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors"
                    />
                  </div>

                  {testSuccess && (
                    <div className="flex items-center gap-2 text-sm text-[#10B981] bg-[rgba(16,185,129,0.08)] border border-[rgba(16,185,129,0.2)] rounded-xl px-4 py-3">
                      <CheckCircle size={15} /> Test siparişi oluşturuldu! Yazıcı ortağı panelinde görünür.
                    </div>
                  )}

                  <button
                    onClick={createTestOrder}
                    disabled={testLoading || !testForm.modelId}
                    className="w-full h-11 bg-[#FF6B35] text-white rounded-xl text-sm font-medium hover:bg-[#e85e2a] disabled:opacity-40 transition-colors flex items-center justify-center gap-2"
                  >
                    {testLoading ? (
                      <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Oluşturuluyor…</>
                    ) : (
                      <><Plus size={16} /> Test Siparişi Oluştur</>
                    )}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <Footer />
    </div>
  );
}