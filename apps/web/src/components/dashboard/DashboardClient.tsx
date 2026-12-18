"use client";
import { useState, useEffect, useRef } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { getLocaleFromRegion } from "@/lib/region";
import { useTranslations } from "next-intl";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import {
  LayoutDashboard, Package, Upload, Printer,
  Wallet, Settings, LogOut, ChevronRight,
  CheckCircle, Clock, ExternalLink, Trash2,
  Camera, Store, BarChart2, TrendingUp, Star, DollarSign, Pencil
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadAvatar } from "@/lib/storage";
import { formatPrice } from "@/lib/utils";
import { useCartStore } from "@/lib/cart";
import type { User } from "@supabase/supabase-js";

interface Profile {
  full_name?: string;
  username?: string;
  avatar_url?: string;
  bio?: string;
  role: string;
  wallet_balance: number;
  is_partner_approved: boolean;
  city?: string;
  region?: string;
  shop_name?: string;
  shop_description?: string;
  shop_city?: string;
}

interface Order {
  id: string;
  created_at: string;
  status: string;
  total_amount: number;
  order_items: { model_title: string }[] | null;
}

interface Model {
  id: string;
  title: string;
  is_published: boolean;
  base_price: number;
  is_free: boolean;
  print_count: number;
  avg_rating: number;
  rating_count: number;
  thumbnail_url: string | null;
  created_at: string;
  file_format: string;
}

const VALID_TABS = ["overview", "orders", "uploads", "designer", "printjobs", "wallet", "settings"];

export function DashboardClient({ user, profile: initialProfile }: { user: User; profile: Profile | null }) {
  const t        = useTranslations("dashboard");
  const tStatus  = useTranslations("status");
  const searchParams = useSearchParams();
  const router       = useRouter();
  const pathname     = usePathname();

  const locale = pathname.split("/")[1] || "tr";

  const tabFromUrl = searchParams.get("tab") ?? "overview";
  const initialTab = VALID_TABS.includes(tabFromUrl) ? tabFromUrl : "overview";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [profile, setProfile]     = useState<Profile | null>(initialProfile);

  useEffect(() => {
    const tab = searchParams.get("tab") ?? "overview";
    if (VALID_TABS.includes(tab)) setActiveTab(tab);
  }, [searchParams]);

  const [orders,        setOrders]        = useState<Order[]>([]);
  const [models,        setModels]        = useState<Model[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [loadingModels, setLoadingModels] = useState(true);

  const displayName   = profile?.full_name || user.email?.split("@")[0] || t("user");
  const initials      = displayName.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase();
  const walletBalance = profile?.wallet_balance ?? 0;

  const STATUS_LABELS: Record<string, { label: string; color: string }> = {
    pending:   { label: tStatus("pending"),   color: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"     },
    paid:      { label: tStatus("paid"),      color: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"         },
    in_print:  { label: tStatus("in_print"),  color: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400" },
    shipped:   { label: tStatus("shipped"),   color: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400" },
    delivered: { label: tStatus("delivered"), color: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"     },
    cancelled: { label: tStatus("cancelled"), color: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"             },
  };

  const NAV_ITEMS = [
    { id: "overview",  label: t("overview"),      icon: LayoutDashboard },
    { id: "orders",    label: t("orders"),         icon: Package         },
    { id: "uploads",   label: t("myModels"),       icon: Upload          },
    { id: "designer",  label: t("designerStats"),  icon: BarChart2       },
    { id: "printjobs", label: t("printJobs"),      icon: Printer         },
    { id: "wallet",    label: t("wallet"),         icon: Wallet          },
    { id: "settings",  label: t("settings"),       icon: Settings        },
  ];

  useEffect(() => { fetchOrders(); fetchModels(); }, []);

  async function fetchOrders() {
    setLoadingOrders(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("orders")
      .select("id, created_at, status, total_amount, order_items(model_title)")
      .eq("buyer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);
    console.log("[orders] data:", data, "error:", error);
    setOrders((data ?? []) as Order[]);
    setLoadingOrders(false);
  }

  async function fetchModels() {
    setLoadingModels(true);
    const supabase = createClient();
    const { data } = await supabase
      .from("models")
      .select("id, title, is_published, base_price, is_free, print_count, avg_rating, rating_count, thumbnail_url, created_at, file_format")
      .eq("designer_id", user.id)
      .order("created_at", { ascending: false });
    setModels((data ?? []) as Model[]);
    setLoadingModels(false);
  }

  async function deleteModel(modelId: string) {
    if (!confirm(t("confirmDelete"))) return;
    const supabase = createClient();
    await supabase.from("models").delete().eq("id", modelId);
    setModels((prev) => prev.filter((m) => m.id !== modelId));
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    useCartStore.getState().clearCart();
    router.push("/");
    router.refresh();
  }

  function handleTabChange(tabId: string) {
    setActiveTab(tabId);
    const params = new URLSearchParams(searchParams.toString());
    if (tabId === "overview") { params.delete("tab"); } else { params.set("tab", tabId); }
    const query = params.toString();
    router.push(`${pathname}${query ? `?${query}` : ""}`, { scroll: false });
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar user={{ email: user.email!, full_name: profile?.full_name }} />
      <div className="flex-1 flex max-w-7xl mx-auto w-full px-4 sm:px-6 py-8 gap-6">

        {/* Sidebar */}
        <aside className="w-56 shrink-0 hidden md:flex flex-col gap-1">
          <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-4 mb-4">
            <div className="flex items-center gap-3">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} className="w-10 h-10 rounded-full object-cover" alt="" />
              ) : (
                <div className="w-10 h-10 rounded-full bg-[rgba(255,107,53,0.15)] flex items-center justify-center text-[#FF6B35] text-sm font-semibold">
                  {initials}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-medium text-[var(--text-primary)] truncate">{displayName}</div>
                <div className="text-xs text-[var(--text-tertiary)] truncate">{user.email}</div>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[var(--border)] flex items-center justify-between">
              <span className="text-xs text-[var(--text-tertiary)]">{t("walletLabel")}</span>
              <span className="text-sm font-semibold text-[#10B981]">{formatPrice(walletBalance)}</span>
            </div>
          </div>

          {NAV_ITEMS.map((item) => {
            const Icon   = item.icon;
            const active = activeTab === item.id;
            if (item.id === "printjobs" && profile?.role !== "printer_partner") return null;
            return (
              <button key={item.id} onClick={() => handleTabChange(item.id)}
                className={`flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm transition-all text-left ${
                  active
                    ? "bg-[rgba(255,107,53,0.1)] text-[#FF6B35] font-medium"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"
                }`}>
                <Icon size={16} />{item.label}
              </button>
            );
          })}

          <div className="mt-auto pt-4 border-t border-[var(--border)]">
            <button onClick={handleSignOut}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm text-[var(--text-secondary)] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-all">
              <LogOut size={16} />{t("signOut")}
            </button>
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 min-w-0">
          {activeTab === "overview"  && <OverviewTab orders={orders} models={models} walletBalance={walletBalance} loading={loadingOrders} statusLabels={STATUS_LABELS} t={t} locale={locale} />}
          {activeTab === "orders"    && <OrdersTab   orders={orders} loading={loadingOrders} statusLabels={STATUS_LABELS} t={t} locale={locale} />}
          {activeTab === "uploads"   && <UploadsTab  models={models} loading={loadingModels} onDelete={deleteModel} t={t} locale={locale} />}
          {activeTab === "designer"  && <DesignerStatsTab userId={user.id} models={models} locale={locale} />}
          {activeTab === "wallet"    && <WalletTab   balance={walletBalance} userId={user.id} t={t} locale={locale} />}
          {activeTab === "settings"  && (
            <SettingsTab
              user={user}
              profile={profile}
              t={t}
              locale={locale}
              router={router}
              onProfileUpdate={(updated) => setProfile((p) => p ? { ...p, ...updated } : p)}
            />
          )}
        </main>
      </div>
      <Footer />
    </div>
  );
}

/* ── OVERVIEW ── */
function OverviewTab({ orders, models, walletBalance, loading, statusLabels, t, locale }: {
  orders: Order[]; models: Model[]; walletBalance: number; loading: boolean;
  statusLabels: Record<string, { label: string; color: string }>;
  t: ReturnType<typeof useTranslations>; locale: string;
}) {
  const delivered = orders.filter((o) => o.status === "delivered").length;
  const inPrint   = orders.filter((o) => o.status === "in_print" || o.status === "paid").length;
  const stats = [
    { label: t("totalOrders"), value: String(orders.length),     icon: Package,     color: "orange" },
    { label: t("delivered"),   value: String(delivered),          icon: CheckCircle, color: "green"  },
    { label: t("inPrint"),     value: String(inPrint),            icon: Clock,       color: "orange" },
    { label: t("walletLabel"), value: formatPrice(walletBalance), icon: Wallet,      color: "green"  },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">{t("overviewTitle")}</h1>
        <p className="text-sm text-[var(--text-tertiary)] mt-0.5">{t("overviewSub")}</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-3 ${s.color === "orange" ? "bg-[rgba(255,107,53,0.1)] text-[#FF6B35]" : "bg-[rgba(16,185,129,0.1)] text-[#10B981]"}`}>
                <Icon size={16} />
              </div>
              <div className="text-xl font-semibold text-[var(--text-primary)]">{s.value}</div>
              <div className="text-xs text-[var(--text-tertiary)] mt-0.5">{s.label}</div>
            </div>
          );
        })}
      </div>

      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-4">{t("recentOrders")}</h2>
        {loading ? (
          <div className="text-center py-6 text-sm text-[var(--text-tertiary)]">{t("loading")}</div>
        ) : orders.length === 0 ? (
          <div className="text-center py-6 text-sm text-[var(--text-tertiary)]">{t("noOrders")}</div>
        ) : (
          orders.slice(0, 5).map((o) => {
            const st = statusLabels[o.status] ?? { label: o.status, color: "" };
            return (
              <div key={o.id} className="flex items-center gap-3 py-2.5 border-b border-[var(--border)] last:border-0">
                <div className="w-8 h-8 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center shrink-0">
                  <Package size={14} className="text-[var(--text-tertiary)]" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--text-primary)] truncate">{o.order_items?.[0]?.model_title ?? t("model")}</div>
                  <div className="text-xs text-[var(--text-tertiary)]">{new Date(o.created_at).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US")}</div>
                </div>
                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${st.color}`}>{st.label}</span>
                <span className="text-sm font-medium text-[var(--text-primary)] shrink-0">{formatPrice(o.total_amount)}</span>
              </div>
            );
          })
        )}
      </div>

      {models.length > 0 && (
        <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-4">{t("myModelsCount", { count: models.length })}</h2>
          {models.slice(0, 3).map((m) => (
            <div key={m.id} className="flex items-center gap-3 py-2.5 border-b border-[var(--border)] last:border-0">
              <div className="w-8 h-8 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center shrink-0 text-xs font-mono text-[var(--text-tertiary)]">
                {m.file_format.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[var(--text-primary)] truncate">{m.title}</div>
                <div className="text-xs text-[var(--text-tertiary)]">{m.print_count} {t("prints")}</div>
              </div>
              <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${m.is_published ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>
                {m.is_published ? t("published") : t("inReview")}
              </span>
              <span className="text-sm font-medium text-[#FF6B35]">{m.is_free ? formatPrice(0) : formatPrice(m.base_price)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── ORDERS ── */
function OrdersTab({ orders, loading, statusLabels, t, locale }: {
  orders: Order[]; loading: boolean;
  statusLabels: Record<string, { label: string; color: string }>;
  t: ReturnType<typeof useTranslations>; locale: string;
}) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold text-[var(--text-primary)]">{t("ordersTitle")}</h1>
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="text-center py-10 text-sm text-[var(--text-tertiary)]">{t("loading")}</div>
        ) : orders.length === 0 ? (
          <div className="text-center py-10">
            <Package size={32} className="mx-auto mb-3 text-[var(--text-tertiary)] opacity-30" />
            <p className="text-sm text-[var(--text-tertiary)]">{t("noOrdersYet")}</p>
            <a href={`/${locale}/catalog`} className="text-sm text-[#FF6B35] hover:underline mt-2 inline-block">{t("browseModels")}</a>
          </div>
        ) : (
          orders.map((o, i) => {
            const st = statusLabels[o.status] ?? { label: o.status, color: "" };
            return (
              <a key={o.id} href={`/${locale}/orders/${o.id}`}
                className={`flex items-center gap-4 p-4 hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer ${i !== orders.length - 1 ? "border-b border-[var(--border)]" : ""}`}>
                <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center shrink-0">
                  <Package size={18} className="text-[var(--text-tertiary)]" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm text-[var(--text-primary)]">{o.order_items?.[0]?.model_title ?? t("model")}</div>
                  <div className="text-xs text-[var(--text-tertiary)]">{o.id.slice(0, 8).toUpperCase()} · {new Date(o.created_at).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US")}</div>
                </div>
                <span className={`text-[11px] font-medium px-2.5 py-1 rounded-full ${st.color}`}>{st.label}</span>
                <span className="font-semibold text-[var(--text-primary)]">{formatPrice(o.total_amount, locale)}</span>
                <ChevronRight size={14} className="text-[var(--text-tertiary)]" />
              </a>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ── UPLOADS ── */
function UploadsTab({ models, loading, onDelete, t, locale }: {
  models: Model[]; loading: boolean; onDelete: (id: string) => void;
  t: ReturnType<typeof useTranslations>; locale: string;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">{t("myModels")}</h1>
        <a href={`/${locale}/upload`} className="flex items-center gap-1.5 text-sm bg-[#FF6B35] text-white px-4 py-2 rounded-xl hover:bg-[#e85e2a] transition-colors">
          <Upload size={14} /> {t("uploadModel")}
        </a>
      </div>
      {loading ? (
        <div className="text-center py-16 text-sm text-[var(--text-tertiary)]">{t("loading")}</div>
      ) : models.length === 0 ? (
        <div className="bg-[var(--bg-primary)] border border-[var(--border)] border-dashed rounded-2xl p-12 flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-2xl bg-[rgba(255,107,53,0.08)] flex items-center justify-center mb-4">
            <Upload size={24} className="text-[#FF6B35]" />
          </div>
          <h3 className="font-medium text-[var(--text-primary)] mb-2">{t("noModels")}</h3>
          <p className="text-sm text-[var(--text-tertiary)] max-w-xs mb-5">{t("noModelsDesc")}</p>
          <a href={`/${locale}/upload`} className="text-sm text-[#FF6B35] hover:underline">{t("firstUpload")}</a>
        </div>
      ) : (
        <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl overflow-hidden">
          {models.map((m, i) => (
            <div key={m.id} className={`flex items-center gap-4 p-4 ${i !== models.length - 1 ? "border-b border-[var(--border)]" : ""}`}>
              <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center shrink-0 text-xs font-mono font-semibold text-[var(--text-secondary)]">
                {m.file_format.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm text-[var(--text-primary)] truncate">{m.title}</div>
                <div className="text-xs text-[var(--text-tertiary)]">{new Date(m.created_at).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US")} · {m.print_count} {t("prints")}</div>
              </div>
              <span className={`text-[11px] font-medium px-2.5 py-1 rounded-full shrink-0 ${m.is_published ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>
                {m.is_published ? t("published") : t("inReview")}
              </span>
              <span className="text-sm font-semibold text-[#FF6B35] shrink-0">{m.is_free ? formatPrice(0) : formatPrice(m.base_price)}</span>
              <div className="flex gap-1">
                <a href={`/${locale}/models/${m.id}/edit`} className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)] transition-colors" title={t("edit")}>
                  <Pencil size={14} />
                </a>
                <a href={`/${locale}/models/${m.id}`} className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)] transition-colors" title={t("view")}>
                  <ExternalLink size={14} />
                </a>
                <button onClick={() => onDelete(m.id)} className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors" title={t("delete")}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── WALLET ── */
function WalletTab({ balance, userId, t, locale }: {
  balance: number;
  userId: string;
  t: ReturnType<typeof useTranslations>;
  locale: string;
}) {
  const [transactions,  setTransactions]  = useState<{ id: string; type: string; amount: number; description: string; created_at: string }[]>([]);
  const [withdrawals,   setWithdrawals]   = useState<{ id: string; amount: number; iban: string; status: string; created_at: string; admin_note: string | null }[]>([]);
  const [txLoading,     setTxLoading]     = useState(true);
  // Çekim talebi bakiyeyi sunucuda düşürür; sayfayı yenilemeden güncel görünsün
  const [localBalance, setLocalBalance] = useState(balance);

  const [amount,        setAmount]        = useState("");
  const [iban,          setIban]          = useState("");
  const [holderName,    setHolderName]    = useState("");
  const [submitting,    setSubmitting]    = useState(false);
  const [message,       setMessage]       = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase.from("wallet_transactions").select("id, type, amount, description, created_at")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
      supabase.from("withdrawal_requests").select("id, amount, iban, status, created_at, admin_note")
        .eq("user_id", userId).order("created_at", { ascending: false }),
    ]).then(([txRes, wdRes]) => {
      setTransactions(txRes.data ?? []);
      setWithdrawals(wdRes.data ?? []);
      setTxLoading(false);
    });
  }, [userId]);

  async function handleWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt < 50) { setMessage({ type: "error", text: t("withdrawalMin") }); return; }
    if (amt > localBalance)      { setMessage({ type: "error", text: t("withdrawalInsufficient") }); return; }
    if (!iban.trim() || !holderName.trim()) { setMessage({ type: "error", text: "IBAN ve ad soyad zorunlu." }); return; }

    setSubmitting(true);
    setMessage(null);
    // Talep sunucuda oluşturulur: bakiye düşülür, IBAN doğrulanır (tarayıcıdan doğrudan insert artık yok)
    const res = await fetch("/api/wallet/withdraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: amt, iban, fullName: holderName }),
    });
    const data = await res.json().catch(() => ({}));
    setSubmitting(false);
    if (!res.ok) {
      const text =
        data.code === "INSUFFICIENT_BALANCE" ? t("withdrawalInsufficient")
        : data.code === "INVALID_IBAN"       ? t("withdrawalInvalidIban")
        : data.code === "WITHDRAWAL_BELOW_MIN" ? t("withdrawalMin")
        : t("withdrawalError");
      setMessage({ type: "error", text });
      return;
    }

    setMessage({ type: "success", text: t("withdrawalSuccess") });
    setLocalBalance((b) => Math.round((b - amt) * 100) / 100);
    setAmount("");
    setIban("");
    setHolderName("");
    // Listeleri yenile (yeni talep + cüzdan hareketi)
    const supabase = createClient();
    const [txRes, wdRes] = await Promise.all([
      supabase.from("wallet_transactions").select("id, type, amount, description, created_at")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
      supabase.from("withdrawal_requests").select("id, amount, iban, status, created_at, admin_note")
        .eq("user_id", userId).order("created_at", { ascending: false }),
    ]);
    setTransactions(txRes.data ?? []);
    setWithdrawals(wdRes.data ?? []);
  }

  const STATUS_COLORS: Record<string, string> = {
    pending:  "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
    approved: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    rejected: "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400",
    paid:     "bg-[rgba(16,185,129,0.1)] text-[#10B981]",
  };

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold text-[var(--text-primary)]">{t("walletTitle")}</h1>

      {/* Bakiye kartı */}
      <div className="rounded-2xl p-6 text-white" style={{ background: "linear-gradient(135deg, #FF6B35, #e85e2a)" }}>
        <div className="text-sm opacity-80 mb-1">{t("walletBalance")}</div>
        <div className="text-4xl font-semibold">{formatPrice(localBalance, locale)}</div>
        <div className="text-sm opacity-70 mt-2">{t("walletDesc")}</div>
      </div>

      {/* Çekim formu */}
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-4">{t("withdrawal")}</h2>
        <form onSubmit={handleWithdrawal} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("withdrawalAmount")}</label>
              <input
                type="number" min="50" step="0.01"
                value={amount} onChange={(e) => setAmount(e.target.value)}
                placeholder="50.00"
                className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors"
              />
            </div>
            <div>
              <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("withdrawalName")}</label>
              <input
                type="text" value={holderName} onChange={(e) => setHolderName(e.target.value)}
                placeholder="Ad Soyad"
                className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("withdrawalIban")}</label>
            <input
              type="text" value={iban} onChange={(e) => setIban(e.target.value)}
              placeholder="TR00 0000 0000 0000 0000 0000 00"
              className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] font-mono transition-colors"
            />
          </div>

          {message && (
            <div className={`text-sm px-3 py-2 rounded-xl ${
              message.type === "success"
                ? "bg-[rgba(16,185,129,0.1)] text-[#10B981]"
                : "bg-red-50 text-red-600 dark:bg-red-950/20"
            }`}>
              {message.text}
            </div>
          )}

          <button type="submit" disabled={submitting || localBalance < 50}
            className="h-10 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] disabled:opacity-50 transition-colors flex items-center justify-center gap-2">
            {submitting
              ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> {t("withdrawalSubmitting")}</>
              : t("withdrawalSubmit")
            }
          </button>
          <p className="text-xs text-[var(--text-tertiary)]">{t("withdrawalMin")}</p>
        </form>
      </div>

      {/* Çekim geçmişi */}
      {withdrawals.length > 0 && (
        <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-4">{t("withdrawalHistory")}</h2>
          <div className="flex flex-col divide-y divide-[var(--border)]">
            {withdrawals.map((w) => (
              <div key={w.id} className="flex items-center justify-between py-3">
                <div>
                  <div className="text-sm text-[var(--text-primary)] font-medium">{formatPrice(w.amount, locale)}</div>
                  <div className="text-xs text-[var(--text-tertiary)] font-mono mt-0.5">{w.iban}</div>
                  <div className="text-xs text-[var(--text-tertiary)]">{new Date(w.created_at).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US")}</div>
                  {w.admin_note && <div className="text-xs text-red-500 mt-0.5">{w.admin_note}</div>}
                </div>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_COLORS[w.status] ?? ""}`}>
                  {t(`withdrawal${w.status.charAt(0).toUpperCase() + w.status.slice(1)}` as Parameters<typeof t>[0])}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* İşlem geçmişi */}
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-4">{t("transactions")}</h2>
        {txLoading ? (
          <div className="text-center py-8 text-[var(--text-tertiary)] text-sm">{t("loading")}</div>
        ) : transactions.length === 0 ? (
          <div className="text-center py-8 text-[var(--text-tertiary)] text-sm">{t("noTransactions")}</div>
        ) : (
          <div className="flex flex-col divide-y divide-[var(--border)]">
            {transactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between py-3">
                <div>
                  <div className="text-sm text-[var(--text-primary)]">{tx.description}</div>
                  <div className="text-xs text-[var(--text-tertiary)]">
                    {new Date(tx.created_at).toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US")}
                  </div>
                </div>
                <span className={`text-sm font-semibold ${tx.type === "earn" || tx.type === "refund" ? "text-[#10B981]" : "text-red-500"}`}>
                  {tx.type === "earn" || tx.type === "refund" ? "+" : "-"}{formatPrice(tx.amount, locale)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── SETTINGS ── */
function SettingsTab({ user, profile, t, locale, router, onProfileUpdate }: {
  user: User;
  profile: Profile | null;
  t: ReturnType<typeof useTranslations>;
  locale: string;
  router: ReturnType<typeof useRouter>;
  onProfileUpdate: (updated: Partial<Profile>) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [saving,       setSaving]       = useState(false);
  const [saved,        setSaved]        = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarPreview,   setAvatarPreview]   = useState<string | null>(profile?.avatar_url ?? null);

  const [fullName,       setFullName]       = useState(profile?.full_name ?? "");
  const [username,       setUsername]       = useState(profile?.username ?? "");
  const [city,           setCity]           = useState(profile?.city ?? "");
  const [region,         setRegion]         = useState(profile?.region ?? "TR");
  const [bio,            setBio]            = useState(profile?.bio ?? "");
  const [shopName,       setShopName]       = useState(profile?.shop_name ?? "");
  const [shopDesc,       setShopDesc]       = useState(profile?.shop_description ?? "");
  const [shopCity,       setShopCity]       = useState(profile?.shop_city ?? "");

  const isPartner = profile?.is_partner_approved === true;

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Önizleme
    const preview = URL.createObjectURL(file);
    setAvatarPreview(preview);

    setAvatarUploading(true);
    try {
      const publicUrl = await uploadAvatar(file, user.id);
      const supabase  = createClient();
      await supabase.from("profiles").update({ avatar_url: publicUrl }).eq("id", user.id);
      onProfileUpdate({ avatar_url: publicUrl });
    } catch (err) {
      console.error("Avatar upload failed:", err);
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    const supabase = createClient();

    // username unique constraint'e takılmaması için
    // sadece profile'dan farklıysa ekle
    const updates: Record<string, string> = {
      full_name: fullName,
      city,
      region,
      bio,
    };

    // username değiştiyse ekle, değişmediyse gönderme
    if (username !== (profile?.username ?? "")) {
      updates.username = username;
    }

    if (isPartner) {
      updates.shop_name        = shopName;
      updates.shop_description = shopDesc;
      updates.shop_city        = shopCity;
    }

    const { error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", user.id);

    if (error) {
      console.error("Profile update error:", error);
      if (error.code === "23505") {
        alert(t("usernameTaken"));
      } else {
        alert(t("saveError", { message: error.message }));
      }
      setSaving(false);
      return;
    }

    onProfileUpdate({ ...updates, username: username } as Partial<Profile>);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);

    // Region değiştiyse doğru locale'e yönlendir
    const targetLocale = getLocaleFromRegion(region);
    if (targetLocale !== locale) {
      router.push(`/${targetLocale}/dashboard?tab=settings`);
    }
  }

  const initials = (profile?.full_name || user.email || "?")
    .split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold text-[var(--text-primary)]">{t("settingsTitle")}</h1>

      {/* Avatar */}
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5 flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t("profilePhoto")}</h2>
        <div className="flex items-center gap-5">
          {/* Avatar preview */}
          <div className="relative shrink-0">
            {avatarPreview ? (
              <img src={avatarPreview} alt="" className="w-20 h-20 rounded-full object-cover border-2 border-[var(--border)]" />
            ) : (
              <div className="w-20 h-20 rounded-full bg-[rgba(255,107,53,0.15)] flex items-center justify-center text-[#FF6B35] text-xl font-semibold border-2 border-[var(--border)]">
                {initials}
              </div>
            )}
            {avatarUploading && (
              <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center">
                <div className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarUploading}
              className="flex items-center gap-2 text-sm px-4 py-2 rounded-xl border border-[var(--border)] hover:bg-[var(--bg-secondary)] transition-colors disabled:opacity-50"
            >
              <Camera size={14} />
              {t("changePhoto")}
            </button>
            <p className="text-xs text-[var(--text-tertiary)]">JPG, PNG veya WebP · Maks. 2 MB</p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleAvatarChange}
          />
        </div>
      </div>

      {/* Profil bilgileri */}
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-5 flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t("profileInfo")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { label: t("fullName"), value: fullName, setter: setFullName, placeholder: locale === "en" ? "John Doe"        : "Ahmet Yılmaz",    type: "text" },
            { label: t("username"), value: username, setter: setUsername, placeholder: "@username",                                               type: "text" },
            { label: t("cityLabel"),value: city,     setter: setCity,     placeholder: locale === "en" ? "Istanbul"         : "İstanbul",         type: "text" },
          ].map((f) => (
            <div key={f.label}>
              <label className="text-xs text-[var(--text-tertiary)] block mb-1">{f.label}</label>
              <input
                type={f.type}
                value={f.value}
                onChange={(e) => f.setter(e.target.value)}
                placeholder={f.placeholder}
                className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors"
              />
            </div>
          ))}
          <div>
            <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("email")}</label>
            <input value={user.email ?? ""} disabled
              className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-tertiary)] text-[var(--text-tertiary)] outline-none cursor-not-allowed" />
          </div>
        </div>

        {/* Region seçimi */}
        <div>
          <label className="text-xs text-[var(--text-tertiary)] block mb-1">🌍 Bölge / Region</label>
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors cursor-pointer"
          >
            {[
              { code: "TR",    label: "🇹🇷 Türkiye"        },
              { code: "US",    label: "🇺🇸 United States"  },
              { code: "GB",    label: "🇬🇧 United Kingdom" },
              { code: "DE",    label: "🇩🇪 Germany"        },
              { code: "FR",    label: "🇫🇷 France"         },
              { code: "NL",    label: "🇳🇱 Netherlands"    },
              { code: "AE",    label: "🇦🇪 UAE"            },
              { code: "SA",    label: "🇸🇦 Saudi Arabia"   },
              { code: "OTHER", label: "🌍 Other"           },
            ].map((r) => (
              <option key={r.code} value={r.code}>{r.label}</option>
            ))}
          </select>
          <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
            {t("regionNote")}
          </p>
        </div>

        {/* Bio */}
        <div>
          <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("bio")}</label>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder={t("bioPlaceholder")}
            rows={3}
            maxLength={300}
            className="w-full px-3 py-2.5 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors resize-none placeholder:text-[var(--text-tertiary)]"
          />
          <div className="text-right text-[10px] text-[var(--text-tertiary)] mt-1">{bio.length}/300</div>
        </div>

        <button onClick={handleSave} disabled={saving}
          className="self-start text-sm bg-[#FF6B35] text-white px-4 py-2 rounded-xl hover:bg-[#e85e2a] transition-colors disabled:opacity-50">
          {saved ? t("saved") : saving ? t("saving") : t("save")}
        </button>
      </div>

      {/* Yazıcı ortağı dükkan bilgileri */}
      {isPartner && (
        <div className="bg-[var(--bg-primary)] border border-[#10B981]/30 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Store size={16} className="text-[#10B981]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t("shopInfo")}</h2>
            <span className="text-[10px] bg-[rgba(16,185,129,0.1)] text-[#10B981] px-2 py-0.5 rounded-full ml-auto">
              {t("partnerBadge")}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("shopName")}</label>
              <input
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder={t("shopNamePlaceholder")}
                className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#10B981] transition-colors"
              />
            </div>
            <div>
              <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("shopCity")}</label>
              <input
                value={shopCity}
                onChange={(e) => setShopCity(e.target.value)}
                placeholder={t("shopCityPlaceholder")}
                className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#10B981] transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("shopDescription")}</label>
            <textarea
              value={shopDesc}
              onChange={(e) => setShopDesc(e.target.value)}
              placeholder={t("shopDescPlaceholder")}
              rows={3}
              maxLength={500}
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#10B981] transition-colors resize-none placeholder:text-[var(--text-tertiary)]"
            />
            <div className="text-right text-[10px] text-[var(--text-tertiary)] mt-1">{shopDesc.length}/500</div>
          </div>

          <button onClick={handleSave} disabled={saving}
            className="self-start text-sm bg-[#10B981] text-white px-4 py-2 rounded-xl hover:bg-[#0ea572] transition-colors disabled:opacity-50">
            {saved ? t("saved") : saving ? t("saving") : t("save")}
          </button>
        </div>
      )}

      {/* Yazıcı ortağı başvurusu — onaylı değilse göster */}
      {!isPartner && (
        <div className="bg-[var(--bg-primary)] border border-[#10B981]/30 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-1">{t("becomePartner")}</h2>
          <p className="text-sm text-[var(--text-secondary)] mb-4">{t("becomePartnerDesc")}</p>
          <a href={`/${locale}/become-partner`}
            className="inline-block text-sm bg-[rgba(16,185,129,0.1)] text-[#10B981] border border-[#10B981]/30 px-4 py-2 rounded-xl hover:bg-[rgba(16,185,129,0.2)] transition-colors">
            {t("apply")}
          </a>
        </div>
      )}

      {/* Hesabı sil — herkese açık /account/delete sayfasına gider */}
      <div className="text-center pt-2">
        <a href={`/${locale}/account/delete`} className="text-xs text-[var(--text-tertiary)] hover:text-red-500 transition-colors underline">
          {t("deleteAccountLink")}
        </a>
      </div>
    </div>
  );
}
/* ── Designer Stats Tab ─────────────────────────────── */
function DesignerStatsTab({ userId, models, locale }: {
  userId: string;
  models: Model[];
  locale: string;
}) {
  const t = useTranslations("designerDashboard");
  const [totalEarnings, setTotalEarnings] = useState(0);
  const [monthlySales,  setMonthlySales]  = useState(0);
  const [loading,       setLoading]       = useState(true);

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("wallet_transactions")
      .select("amount, created_at")
      .eq("user_id", userId)
      .eq("type", "earn")
      .then(({ data }) => {
        if (data) {
          setTotalEarnings(data.reduce((s, r) => s + Number(r.amount), 0));
          const monthAgo = new Date();
          monthAgo.setMonth(monthAgo.getMonth() - 1);
          setMonthlySales(data.filter(r => new Date(r.created_at) > monthAgo).reduce((s, r) => s + Number(r.amount), 0));
        }
        setLoading(false);
      });
  }, [userId]);

  const totalPrints = models.reduce((s, m) => s + (m.print_count ?? 0), 0);
  const avgRating = models.filter(m => m.rating_count > 0).length > 0
    ? models.filter(m => m.rating_count > 0).reduce((s, m) => s + m.avg_rating, 0) / models.filter(m => m.rating_count > 0).length
    : 0;
  const topModels = [...models].sort((a, b) => b.print_count - a.print_count).slice(0, 5);

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <div className="w-6 h-6 border-2 border-[#FF6B35]/30 border-t-[#FF6B35] rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-[var(--text-primary)]">{t("title")}</h1>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: t("totalModels"),   value: models.length,                              icon: Upload,     color: "orange" },
          { label: t("totalPrints"),   value: totalPrints,                                icon: TrendingUp, color: "green"  },
          { label: t("avgRating"),     value: avgRating > 0 ? avgRating.toFixed(1) : "—", icon: Star,       color: "amber"  },
          { label: t("totalEarnings"), value: formatPrice(totalEarnings, locale),         icon: DollarSign, color: "green"  },
        ].map((s) => (
          <div key={s.label} className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl p-4">
            <s.icon size={16} className={`mb-2 ${s.color === "orange" ? "text-[#FF6B35]" : s.color === "amber" ? "text-amber-400" : "text-[#10B981]"}`} />
            <div className="text-xl font-semibold text-[var(--text-primary)]">{s.value}</div>
            <div className="text-xs text-[var(--text-tertiary)] mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="bg-[rgba(255,107,53,0.05)] border border-[rgba(255,107,53,0.15)] rounded-2xl p-4 flex items-center justify-between">
        <div>
          <div className="text-xs text-[var(--text-tertiary)] mb-1">{t("thisMonth")}</div>
          <div className="text-2xl font-semibold text-[#FF6B35]">{formatPrice(monthlySales, locale)}</div>
        </div>
        <TrendingUp size={32} className="text-[#FF6B35] opacity-30" />
      </div>

      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-[var(--border)]">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t("topModels")}</h2>
        </div>
        {topModels.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-tertiary)]">{t("noModels")}</div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {topModels.map((m, i) => (
              <div key={m.id} className="flex items-center gap-3 p-4">
                <div className="w-7 h-7 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-xs font-bold text-[var(--text-tertiary)]">{i + 1}</div>
                <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] overflow-hidden shrink-0">
                  {m.thumbnail_url ? <img src={m.thumbnail_url} alt={m.title} className="w-full h-full object-cover" /> : <div className="w-full h-full" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--text-primary)] truncate">{m.title}</div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-[var(--text-tertiary)]">{m.print_count} {t("prints")}</span>
                    {m.rating_count > 0 && (
                      <span className="flex items-center gap-0.5 text-xs text-amber-400">
                        <Star size={9} fill="currentColor" /> {Number(m.avg_rating).toFixed(1)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-sm font-semibold text-[#FF6B35]">{m.is_free ? "—" : formatPrice(m.base_price, locale)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}