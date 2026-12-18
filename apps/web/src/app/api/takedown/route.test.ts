import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "@/test/fakeSupabase";
import { validateTakedown } from "@/lib/takedown";

let fake: ReturnType<typeof createFakeSupabase>;
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake.client }));

const { POST } = await import("./route");

const MODEL = "0f8fad5b-d9cb-469f-a165-70867728950e";
const valid = {
  modelId: MODEL, reporterName: "Hak Sahibi", reporterEmail: "hak@ornek.com", reporterRole: "owner",
  reason: "copyright", originalUrl: "https://ornek.com/eser", description: "Bu model benim eserimin izinsiz kopyası.", sworn: true,
};
let ip = 0;
const call = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/takedown", {
    method: "POST", body: JSON.stringify(body), headers: { "x-forwarded-for": `10.0.0.${++ip}` },
  }));

beforeEach(() => {
  delete process.env.RESEND_API_KEY;
  fake = createFakeSupabase({ models: [{ id: MODEL, title: "Vazo", designer_id: "d1" }], takedown_requests: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("validateTakedown", () => {
  it("geçerli bildirim", () => expect(validateTakedown(valid).ok).toBe(true));
  it.each([
    [{ sworn: false }, "NOT_SWORN"],
    [{ sworn: "true" }, "NOT_SWORN"],
    [{ modelId: "abc" }, "INVALID_MODEL"],
    [{ reporterEmail: "x" }, "INVALID_EMAIL"],
    [{ reporterRole: "admin" }, "INVALID_ROLE"],
    [{ reason: "hate" }, "INVALID_REASON"],
    [{ originalUrl: "javascript:alert(1)" }, "INVALID_URL"],
    [{ description: "kısa" }, "INVALID_DESCRIPTION"],
  ])("%j → %s", (patch, code) => {
    const r = validateTakedown({ ...valid, ...patch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe(code);
  });
  it("özgün eser adresi isteğe bağlı", () => expect(validateTakedown({ ...valid, originalUrl: "" }).ok).toBe(true));
});

describe("POST /api/takedown", () => {
  it("kayıt model başlığı ve tasarımcıyla yazılır", async () => {
    const res = await call(valid);
    expect(res.status).toBe(200);
    expect(fake.tables.takedown_requests[0]).toMatchObject({
      model_id: MODEL, model_title: "Vazo", designer_id: "d1", reporter_role: "owner", reason: "copyright", sworn: true,
    });
  });
  it("olmayan model → 400, kayıt yok", async () => {
    const res = await call({ ...valid, modelId: "11111111-1111-1111-1111-111111111111" });
    expect(res.status).toBe(400);
    expect(fake.tables.takedown_requests).toHaveLength(0);
  });
  it("bal küpü doluysa kayıt yazılmaz ama başarılı görünür", async () => {
    const res = await call({ ...valid, website: "spam" });
    expect(res.status).toBe(200);
    expect(fake.tables.takedown_requests).toHaveLength(0);
  });
  it("aynı IP'den 5'ten fazla bildirim → 429", async () => {
    const req = () => POST(new NextRequest("http://localhost/api/takedown", {
      method: "POST", body: JSON.stringify(valid), headers: { "x-forwarded-for": "10.9.9.9" },
    }));
    for (let i = 0; i < 5; i++) expect((await req()).status).toBe(200);
    expect((await req()).status).toBe(429);
  });
});
