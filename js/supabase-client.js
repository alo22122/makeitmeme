import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cfg = window.MEMEKLASSE_CONFIG || {};
const SUPABASE_URL = (cfg.SUPABASE_URL || "").trim();
const SUPABASE_ANON_KEY = (cfg.SUPABASE_ANON_KEY || "").trim();

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

export async function testSupabaseConnection() {
  if (!supabase) {
    return { ok: false, message: "Keine Supabase-Keys in config.js gefunden." };
  }
  try {
    const { error } = await supabase.from("rooms").select("id").limit(1);
    if (error) {
      if (error.message?.includes("does not exist") || error.code === "42P01") {
        return {
          ok: false,
          message: "Verbunden, aber Tabellen fehlen! Bitte supabase/schema.sql im Supabase SQL Editor ausführen.",
        };
      }
      return { ok: false, message: `Supabase-Fehler: ${error.message}` };
    }
    return { ok: true, message: "Supabase verbunden & bereit!" };
  } catch (err) {
    return { ok: false, message: `Netzwerkfehler: ${err.message}` };
  }
}
