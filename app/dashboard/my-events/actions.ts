"use server";

import { revalidatePath } from "next/cache";

import { cleanPreferences } from "@/lib/my-events";
import { createClient } from "@/lib/supabase/server";

export async function savePreferences(raw: { countries: string[]; cities: string[]; startWithMine: boolean }): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !Array.isArray(raw?.countries) || !Array.isArray(raw?.cities)) return { ok: false };
  const prefs = cleanPreferences({
    countries: raw.countries.map(String),
    cities: raw.cities.map(String),
    startWithMine: raw.startWithMine === true,
  });
  const { error } = await supabase.from("dancer_preferences").upsert({
    user_id: user.id,
    countries: prefs.countries,
    cities: prefs.cities,
    start_with_mine: prefs.startWithMine,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error("saving dancer preferences failed:", error.message);
    return { ok: false };
  }
  revalidatePath("/dashboard/my-events");
  return { ok: true };
}

export async function unfollow(id: number): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase.from("follows").delete().eq("id", id).eq("user_id", user.id);
  if (error) console.error("unfollow failed:", error.message);
  revalidatePath("/dashboard/my-events");
}
