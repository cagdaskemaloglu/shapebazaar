import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Admin dashboard'un fetchAll'u artık burada, service-role ile çalışıyor.
 * NEDEN: orders/order_items/models(is_published=false) tablolarında
 * "sadece kendi kaydı" tipi RLS policy'leri var — admin ne buyer ne
 * designer olduğu için tarayıcı client'ıyla bu sorgular sessizce boş
 * dönüyordu (sipariş listesi ve bekleyen model onayları eksik geliyordu).
 *
 * Özet metrikler TÜM siparişlerden veritabanında hesaplanır (`admin_order_stats()`, migration 017);
 * pazaryeri metrikleri (platform payı, zamanında kargo, sorun oranı, yazıcı performansı) son 90 günden
 * `admin_marketplace_metrics()` ile (migration 026) gelir; fonksiyon yoksa `marketplace: null`.
 * Sipariş listesi sayfalıdır (`?ordersPage=N`, 50'şer). `?ordersOnly=1` yalnız o sayfanın siparişlerini döndürür.
 */
const ORDERS_PAGE_SIZE = 50;

export async function GET(req: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const admin = createAdminClient();
  const page = Math.max(0, Math.min(10_000, Number(req.nextUrl.searchParams.get("ordersPage")) || 0));
  const ordersOnly = req.nextUrl.searchParams.get("ordersOnly") === "1";

  if (ordersOnly) {
    const { orders, ordersTotal } = await loadOrdersPage(admin, page);
    return NextResponse.json({ orders, ordersTotal, ordersPage: page, ordersHasMore: (page + 1) * ORDERS_PAGE_SIZE < ordersTotal });
  }

  const [modelsRes, partnersRes, ordersRes, usersRes, modelsForTest] = await Promise.all([
    admin.from("models")
      .select("id,title,title_en,created_at,file_format,base_price,is_free,source_type,source_url,source_license,designer:profiles(full_name)")
      .eq("is_published", false)
      .order("created_at", { ascending: false }),

    admin.from("profiles")
      .select("id,full_name,city,bio,partner_requested_at")
      .not("partner_requested_at", "is", null)
      .eq("is_partner_approved", false),

    loadOrdersPage(admin, page),

    admin.from("profiles").select("id", { count: "exact", head: true }),

    admin.from("models")
      .select("id,title,base_price,is_free,weight_grams")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const { count: pendingPhotoCount } = await admin
    .from("print_photos")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");

  const { data: orderStats, error: statsErr } = await admin.rpc("admin_order_stats");
  if (statsErr) console.error("[admin] admin_order_stats (migration 017 uygulandı mı?):", statsErr.message);
  const st = (orderStats ?? {}) as Partial<Record<string, unknown>>;
  const num = (k: string) => Number(st[k] ?? 0);

  const { data: marketplace, error: mpErr } = await admin.rpc("admin_marketplace_metrics", { p_days: 90 });
  if (mpErr) console.error("[admin] admin_marketplace_metrics (migration 026 uygulandı mı?):", mpErr.message);

  const { data: wdData } = await admin
    .from("withdrawal_requests")
    .select("id, amount, iban, full_name, status, created_at, admin_note, user:profiles(full_name)")
    .order("created_at", { ascending: false });

  return NextResponse.json({
    pendingModels:   modelsRes.data ?? [],
    pendingPartners: partnersRes.data ?? [],
    orders:          ordersRes.orders,
    ordersTotal:     ordersRes.ordersTotal,
    ordersPage:      page,
    ordersHasMore:   (page + 1) * ORDERS_PAGE_SIZE < ordersRes.ordersTotal,
    withdrawals:     wdData ?? [],
    testModels:      modelsForTest.data ?? [],
    pendingPhotoCount: pendingPhotoCount ?? 0,
    marketplace:     mpErr ? null : marketplace ?? null,
    stats: {
      available:    !statsErr,
      totalUsers:   usersRes.count ?? 0,
      totalOrders:  num("paid_orders"),
      revenue:      num("gmv"),
      avgOrder:     num("avg_order"),
      gmv30d:       num("gmv_30d"),
      orders30d:    num("paid_orders_30d"),
      payingBuyers: num("paying_buyers"),
      repeatBuyers: num("repeat_buyers"),
      refundedAmount: num("refunded_amount"),
      allOrders:    num("all_orders"),
      statusCounts: (st.status_counts ?? {}) as Record<string, number>,
    },
  });
}

type Admin = ReturnType<typeof createAdminClient>;

interface OrderItemRow {
  id: string; order_id: string; model_title: string | null; material: string | null; color_name: string | null;
  scale_percent: number | null; item_total: number; quantity: number | null;
}

/** Bir sayfa sipariş + kalemleri + yazıcı işi durumu. */
async function loadOrdersPage(admin: Admin, page: number) {
  const from = page * ORDERS_PAGE_SIZE;
  const { data, count } = await admin.from("orders")
    .select("id,status,total_amount,created_at,city,recipient_name,billing_type,billing_company,billing_tax_id,billing_tax_office,buyer:profiles(full_name)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + ORDERS_PAGE_SIZE - 1);

  const orderIds = (data ?? []).map((o) => o.id as string);

  const itemsMap: Record<string, OrderItemRow[]> = {};
  if (orderIds.length > 0) {
    const { data: items } = await admin
      .from("order_items")
      .select("id,order_id,model_title,material,color_name,scale_percent,item_total,quantity")
      .in("order_id", orderIds);
    for (const item of (items ?? []) as OrderItemRow[]) (itemsMap[item.order_id] ??= []).push(item);
  }

  const jobMap: Record<string, string> = {};
  if (orderIds.length > 0) {
    const { data: jobs } = await admin
      .from("print_jobs")
      .select("order_id,status")
      .in("order_id", orderIds);
    // Toplu siparişte birden çok parti işi olabilir (015) → durumlar birleşik gösterilir
    const statuses: Record<string, string[]> = {};
    for (const job of jobs ?? []) (statuses[job.order_id] ??= []).push(job.status);
    for (const [id, list] of Object.entries(statuses)) {
      jobMap[id] = list.length === 1 ? list[0] : [...new Set(list)].map((st) => `${st}×${list.filter((x) => x === st).length}`).join(", ");
    }
  }

  const enrichedOrders = (data ?? []).map((o) => ({
    ...o,
    items:            itemsMap[o.id] ?? [],
    print_job_status: jobMap[o.id] ?? null,
  }));

  return { orders: enrichedOrders, ordersTotal: count ?? 0 };
}
