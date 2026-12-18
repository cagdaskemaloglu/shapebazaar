/* eslint-disable @typescript-eslint/no-explicit-any -- sahte Supabase sorgu zinciri; tip güvenliği burada amaç değil */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * `POST /api/partner/jobs/claim` ve `start-printing` route'larının kuralları (yetki, bölge, durum, sunucu süresi,
 * yarış). Supabase yerine bellek içi küçük bir sahte: yalnız route'ların kullandığı zincirler
 * (`select/eq/maybeSingle/single`, `update/eq/select`).
 */
type Row = Record<string, any>;
const db: { profiles: Row[]; print_jobs: Row[]; orders: Row[] } = { profiles: [], print_jobs: [], orders: [] };
let currentUser: { id: string } | null = null;
/** update çalışmadan hemen önce çağrılır: eşzamanlı başka bir isteği taklit etmek için */
let beforeUpdate: (() => void) | null = null;

function query(table: keyof typeof db) {
  const filters: [string, unknown][] = [];
  let patch: Row | null = null;
  const match = () => db[table].filter((r) => filters.every(([k, v]) => r[k] === v));
  const project = (r: Row) =>
    table === "print_jobs" ? { ...r, order: db.orders.find((o) => o.id === r.order_id) ?? null } : { ...r };
  const builder: any = {
    select: () => {
      if (patch) {
        beforeUpdate?.();
        const rows = match();
        rows.forEach((r) => Object.assign(r, patch));
        return Promise.resolve({ data: rows.map(project), error: null });
      }
      return builder;
    },
    update: (p: Row) => { patch = p; return builder; },
    eq: (k: string, v: unknown) => { filters.push([k, v]); return builder; },
    maybeSingle: () => Promise.resolve({ data: match()[0] ? project(match()[0]) : null, error: null }),
    single: () => Promise.resolve(match()[0] ? { data: project(match()[0]), error: null } : { data: null, error: { message: "no rows" } }),
  };
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: keyof typeof db) => query(t) }) }));
vi.mock("@/lib/supabase/requestClient", () => ({
  createRequestClient: async () => ({ supabase: {}, user: currentUser }),
}));

const { POST: claim } = await import("./claim/route");
const { POST: startPrinting } = await import("./start-printing/route");

const JOB = "11111111-1111-4111-8111-111111111111";
const PRINTER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const ORDER = "44444444-4444-4444-8444-444444444444";
const H = 3600_000;

function req(path: string, body: unknown) {
  return new NextRequest(`http://localhost/api/partner/jobs/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}
const job = () => db.print_jobs.find((j) => j.id === JOB)!;

beforeEach(() => {
  currentUser = { id: PRINTER };
  beforeUpdate = null;
  db.profiles = [
    { id: PRINTER, is_partner_approved: true, region: "TR" },
    { id: OTHER, is_partner_approved: true, region: "TR" },
  ];
  db.orders = [{ id: ORDER, status: "paid" }];
  db.print_jobs = [{ id: JOB, order_id: ORDER, status: "available", region: "TR", printer_id: null, claimed_at: null, deadline: null, ship_by: null }];
});

describe("POST /api/partner/jobs/claim", () => {
  it("sunucu süresiyle üstlenir (istemcinin gönderdiği deadline yok sayılır)", async () => {
    const before = Date.now();
    const res = await claim(req("claim", { jobId: JOB, deadline: "2099-01-01T00:00:00Z", printer_id: OTHER }));
    expect(res.status).toBe(200);
    expect(job().status).toBe("claimed");
    expect(job().printer_id).toBe(PRINTER);
    const d = new Date(job().deadline).getTime();
    expect(d).toBeGreaterThanOrEqual(before + 48 * H);
    expect(d).toBeLessThanOrEqual(Date.now() + 48 * H);
  });

  it("oturum yoksa 401, onaysız yazıcıysa 403", async () => {
    currentUser = null;
    expect((await claim(req("claim", { jobId: JOB }))).status).toBe(401);
    currentUser = { id: PRINTER };
    db.profiles[0].is_partner_approved = false;
    expect((await claim(req("claim", { jobId: JOB }))).status).toBe(403);
    expect(job().status).toBe("available");
  });

  it("geçersiz jobId → 400", async () => {
    expect((await claim(req("claim", { jobId: "x" }))).status).toBe(400);
  });

  it("başka bölgenin işi → 403 REGION_MISMATCH", async () => {
    job().region = "DE";
    const res = await claim(req("claim", { jobId: JOB }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("REGION_MISMATCH");
    expect(job().status).toBe("available");
  });

  it("yazıcının bölgesi boşsa TR sayılır (havuz listesiyle aynı)", async () => {
    db.profiles[0].region = null;
    expect((await claim(req("claim", { jobId: JOB }))).status).toBe(200);
  });

  it("havuzda olmayan iş → 409 JOB_TAKEN", async () => {
    job().status = "claimed"; job().printer_id = OTHER;
    const res = await claim(req("claim", { jobId: JOB }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("JOB_TAKEN");
    expect(job().printer_id).toBe(OTHER);
  });

  it("iptal/iade edilmiş siparişin işi → 409 ORDER_CLOSED", async () => {
    db.orders[0].status = "refunded";
    const res = await claim(req("claim", { jobId: JOB }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("ORDER_CLOSED");
  });

  it("yarış: okuma ile yazma arasında başka yazıcı aldıysa 409 ve iş onda kalır", async () => {
    beforeUpdate = () => { job().status = "claimed"; job().printer_id = OTHER; };
    const res = await claim(req("claim", { jobId: JOB }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("JOB_TAKEN");
    expect(job().printer_id).toBe(OTHER);
  });
});

describe("POST /api/partner/jobs/start-printing", () => {
  beforeEach(() => {
    Object.assign(job(), { status: "claimed", printer_id: PRINTER, claimed_at: new Date().toISOString(), deadline: new Date(Date.now() + 10 * H).toISOString() });
  });

  it("claimed → printing, süre şimdi + 48 saat", async () => {
    const before = Date.now();
    const res = await startPrinting(req("start-printing", { jobId: JOB, deadline: "2099-01-01T00:00:00Z" }));
    expect(res.status).toBe(200);
    expect(job().status).toBe("printing");
    const d = new Date(job().deadline).getTime();
    expect(d).toBeGreaterThanOrEqual(before + 48 * H);
    expect(d).toBeLessThanOrEqual(Date.now() + 48 * H);
  });

  it("parti işinde ship_by daha geçse süre ship_by olur", async () => {
    const shipBy = new Date(Date.now() + 5 * 24 * H).toISOString();
    job().ship_by = shipBy;
    expect((await startPrinting(req("start-printing", { jobId: JOB }))).status).toBe(200);
    expect(new Date(job().deadline).toISOString()).toBe(shipBy);
  });

  it("başkasının işi → 403", async () => {
    currentUser = { id: OTHER };
    expect((await startPrinting(req("start-printing", { jobId: JOB }))).status).toBe(403);
    expect(job().status).toBe("claimed");
  });

  it("claimed olmayan iş → 409", async () => {
    job().status = "printing";
    expect((await startPrinting(req("start-printing", { jobId: JOB }))).status).toBe(409);
  });

  it("üstlenme süresi dolmuşsa → 409 CLAIM_EXPIRED, süre uzamaz", async () => {
    const expired = new Date(Date.now() - H).toISOString();
    job().deadline = expired;
    const res = await startPrinting(req("start-printing", { jobId: JOB }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("CLAIM_EXPIRED");
    expect(job().deadline).toBe(expired);
  });
});
