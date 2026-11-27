import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const { data, error } = await db.from("dot_purchases").select("user_id, ref, created_at").eq("sku", "pixel_use");
if (error) throw error;
const users = new Set(data!.map((r) => r.user_id));
const kinds = new Map<string, number>();
for (const r of data!) { const k = String(r.ref ?? "").split(" ").slice(0, 2).join(" "); kinds.set(k.startsWith("motion") ? k : k.split(" ")[0].replace(/^\d+x\d+$/, "convert"), (kinds.get(k.startsWith("motion") ? k : k.split(" ")[0].replace(/^\d+x\d+$/, "convert")) ?? 0) + 1); }
console.log(`줄 ${data!.length} · 사람 ${users.size}`); console.log([...kinds].map(([k, n]) => `${k} ${n}`).join(" · "));
