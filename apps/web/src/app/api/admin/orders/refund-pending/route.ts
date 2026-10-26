import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { createAdminClient } from "@/lib/supabase/admin";

/** İade bekleyen (refund_pending) siparişler — admin "İadeler" sekmesi için. */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const { data, error } = await createAdminClient()
    .from("orders")
    .select("id, created_at, total_amount, cancel_reason, recipient_name")
    .eq("refund_pending", true)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ orders: data ?? [] });
}
