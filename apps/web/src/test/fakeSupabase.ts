/**
 * Route testleri için küçük, bellek içi Supabase (PostgREST) taklidi.
 * Yalnız route'ların kullandığı zincirleri destekler: select/update/insert/upsert/delete +
 * eq/neq/in/lt/gt/lte/gte/is + order/limit/range + single/maybeSingle. Sütun listesi yok sayılır (tüm satır döner).
 * Her yazma `calls`'a kaydedilir; `failOn` ile belirli tablo/işlemde hata üretilebilir.
 */
type Row = Record<string, unknown>;
type Op = "select" | "update" | "insert" | "upsert" | "delete";
type Filter = (r: Row) => boolean;

export interface FakeCall { table: string; op: Op; values?: unknown; matched: number }
export interface FakeOptions {
  rpc?: Record<string, (args: Record<string, unknown>) => { data?: unknown; error?: { message: string } | null }>;
  /** true → genel hata; nesne → o hata (ör. `{ code: "23505" }` tekil ihlali) */
  failOn?: (table: string, op: Op) => boolean | { message: string; code?: string };
  users?: Record<string, { email: string }>;
  failStorage?: (bucket: string, op: "upload") => boolean;
}

export function createFakeSupabase(tables: Record<string, Row[]>, opts: FakeOptions = {}) {
  const calls: FakeCall[] = [];
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
  const storage: Record<string, Record<string, { data: unknown; contentType?: string }>> = {};

  function from(table: string) {
    tables[table] ??= [];
    let op: Op = "select";
    let values: Row | Row[] | undefined;
    let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } | undefined;
    let returning = false;
    let mode: "many" | "single" | "maybe" = "many";
    let limitN: number | undefined;
    const filters: Filter[] = [];

    const b = {
      select() { if (op !== "select") returning = true; return b; },
      update(v: Row) { op = "update"; values = v; return b; },
      insert(v: Row | Row[]) { op = "insert"; values = v; return b; },
      upsert(v: Row | Row[], o?: { onConflict?: string; ignoreDuplicates?: boolean }) { op = "upsert"; values = v; upsertOpts = o; return b; },
      delete() { op = "delete"; return b; },
      eq(c: string, v: unknown) { filters.push((r) => r[c] === v); return b; },
      neq(c: string, v: unknown) { filters.push((r) => r[c] !== v); return b; },
      in(c: string, v: unknown[]) { filters.push((r) => v.includes(r[c])); return b; },
      is(c: string, v: unknown) { filters.push((r) => (r[c] ?? null) === v); return b; },
      not(c: string, op: string, v: unknown) {
        if (op !== "is") throw new Error(`fake: not(${op}) desteklenmiyor`);
        filters.push((r) => (r[c] ?? null) !== v); return b;
      },
      lt(c: string, v: string | number) { filters.push((r) => r[c] != null && (r[c] as string | number) < v); return b; },
      gt(c: string, v: string | number) { filters.push((r) => r[c] != null && (r[c] as string | number) > v); return b; },
      lte(c: string, v: string | number) { filters.push((r) => r[c] != null && (r[c] as string | number) <= v); return b; },
      gte(c: string, v: string | number) { filters.push((r) => r[c] != null && (r[c] as string | number) >= v); return b; },
      order() { return b; },
      limit(n: number) { limitN = n; return b; },
      range(a: number, z: number) { limitN = z - a + 1; return b; },
      single() { mode = "single"; return b; },
      maybeSingle() { mode = "maybe"; return b; },
      then<T>(resolve: (v: { data: unknown; error: { message: string } | null; count?: number }) => T, reject?: (e: unknown) => T) {
        try { return Promise.resolve(resolve(run())); } catch (e) { return reject ? Promise.resolve(reject(e)) : Promise.reject(e); }
      },
    };

    function run(): { data: unknown; error: { message: string } | null } {
      const fail = opts.failOn?.(table, op);
      if (fail) return { data: null, error: typeof fail === "object" ? fail : { message: `fake ${op} error on ${table}` } };
      const rows = tables[table];
      const match = (r: Row) => filters.every((f) => f(r));
      let result: Row[] = [];

      if (op === "select") {
        result = rows.filter(match);
      } else if (op === "update") {
        result = rows.filter(match);
        for (const r of result) Object.assign(r, values);
        calls.push({ table, op, values, matched: result.length });
      } else if (op === "delete") {
        result = rows.filter(match);
        tables[table] = rows.filter((r) => !match(r));
        calls.push({ table, op, matched: result.length });
      } else {
        const list = (Array.isArray(values) ? values : [values]) as Row[];
        const keys = upsertOpts?.onConflict?.split(",").map((s) => s.trim()) ?? [];
        for (const v of list) {
          const existing = keys.length ? rows.find((r) => keys.every((k) => r[k] === v[k])) : undefined;
          if (existing) {
            if (op === "upsert" && !upsertOpts?.ignoreDuplicates) { Object.assign(existing, v); result.push(existing); }
            continue;
          }
          const row = { ...v };
          rows.push(row);
          result.push(row);
        }
        calls.push({ table, op, values, matched: result.length });
      }

      if (op !== "select" && !returning && mode === "many") return { data: null, error: null };
      if (limitN != null) result = result.slice(0, limitN);
      if (mode === "single") return result.length === 1 ? { data: result[0], error: null } : { data: null, error: { message: "not single" } };
      if (mode === "maybe") return { data: result[0] ?? null, error: null };
      return { data: result, error: null };
    }

    return b;
  }

  const client = {
    from,
    rpc(fn: string, args: Record<string, unknown> = {}) {
      rpcCalls.push({ fn, args });
      const h = opts.rpc?.[fn];
      const r = h ? h(args) : { error: { message: `no fake rpc ${fn}` } };
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
    },
    storage: {
      from(bucket: string) {
        storage[bucket] ??= {};
        const files = storage[bucket];
        return {
          async upload(path: string, data: unknown, o?: { contentType?: string; upsert?: boolean }) {
            if (opts.failStorage?.(bucket, "upload")) return { data: null, error: { message: "fake upload error" } };
            if (files[path] && !o?.upsert) return { data: null, error: { message: "The resource already exists" } };
            files[path] = { data, contentType: o?.contentType };
            return { data: { path }, error: null };
          },
          async remove(paths: string[]) {
            for (const p of paths) delete files[p];
            return { data: paths.map((name) => ({ name })), error: null };
          },
          async createSignedUrls(paths: string[], ttl: number) {
            return { data: paths.map((p) => ({ path: p, signedUrl: `https://fake.storage/${bucket}/${p}?ttl=${ttl}`, error: null })), error: null };
          },
          async createSignedUrl(path: string, ttl: number) {
            return { data: { signedUrl: `https://fake.storage/${bucket}/${path}?ttl=${ttl}` }, error: null };
          },
        };
      },
    },
    auth: {
      admin: {
        getUserById: async (id: string) => ({ data: { user: opts.users?.[id] ? { id, ...opts.users[id] } : null }, error: null }),
      },
    },
  };

  return { client, tables, calls, rpcCalls, storage };
}
