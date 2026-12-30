"use client";

// I-195: the signed-in person's saved events, follows and places, loaded once per page load and
// shared by every heart and follow button on it. Reads and writes go straight to Supabase as that
// person; row level security limits them to their own rows.
import { useEffect, useSyncExternalStore } from "react";

import { NO_PREFERENCES, type DancerPreferences } from "@/lib/my-events";
import { createClient } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

export type FollowTarget = { kind: "profile" | "community"; id: string };

export type MyEventsState = {
  // "off": loading failed. Buttons hide instead of pretending nothing is saved.
  status: "loading" | "signedOut" | "ready" | "off";
  saved: ReadonlySet<string>;
  follows: ReadonlySet<string>;
  followedEventIds: ReadonlySet<string>;
  preferences: DancerPreferences;
};

const EMPTY: ReadonlySet<string> = new Set();
const initial = (status: MyEventsState["status"]): MyEventsState => ({
  status,
  saved: EMPTY,
  follows: EMPTY,
  followedEventIds: EMPTY,
  preferences: NO_PREFERENCES,
});

const LOADING = initial("loading");
let state = LOADING;
let started = false;
const listeners = new Set<() => void>();

function set(next: MyEventsState) {
  state = next;
  listeners.forEach((l) => l());
}

export const followKey = (t: FollowTarget) => `${t.kind}:${t.id}`;

type FollowRow = { id: number; profile_id: string | null; community_id: string | null };

/** Events of everyone in `follows`. In slices, so a long list does not outgrow the request address. */
async function loadFollowedEventIds(follows: readonly FollowRow[]): Promise<Set<string>> {
  const supabase = createClient();
  const ids = new Set<string>();
  const profiles = follows.flatMap((f) => (f.profile_id ? [f.profile_id] : []));
  const communities = follows.flatMap((f) => (f.community_id ? [f.community_id] : []));
  const read = async (table: "event_teachers" | "event_organizers", column: string, values: string[]) => {
    for (let i = 0; i < values.length; i += 50) {
      const { data } = await fetchAllRows<{ event_id: string }>((from, to) =>
        supabase.from(table).select("event_id").in(column, values.slice(i, i + 50)).order("id").range(from, to),
      );
      data.forEach((r) => ids.add(r.event_id));
    }
  };
  await Promise.all([
    read("event_teachers", "teacher_id", profiles),
    read("event_organizers", "organizer_id", profiles),
    read("event_organizers", "community_id", communities),
  ]);
  return ids;
}

async function load() {
  const supabase = createClient();
  try {
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) return set(initial("signedOut"));
    const [saved, follows, prefs] = await Promise.all([
      fetchAllRows<{ event_id: string }>((from, to) => supabase.from("saved_events").select("event_id").order("event_id").range(from, to)),
      fetchAllRows<FollowRow>((from, to) => supabase.from("follows").select("id, profile_id, community_id").order("id").range(from, to)),
      supabase.from("dancer_preferences").select("countries, cities, start_with_mine").maybeSingle(),
    ]);
    if (saved.error || follows.error || prefs.error) return set(initial("off"));
    const followedEventIds = await loadFollowedEventIds(follows.data);
    set({
      status: "ready",
      saved: new Set(saved.data.map((r) => r.event_id)),
      follows: new Set(
        follows.data.map((f) => (f.profile_id ? `profile:${f.profile_id}` : `community:${f.community_id}`)),
      ),
      followedEventIds,
      preferences: prefs.data
        ? { countries: prefs.data.countries ?? [], cities: prefs.data.cities ?? [], startWithMine: prefs.data.start_with_mine }
        : NO_PREFERENCES,
    });
  } catch {
    set(initial("off"));
  }
}

function start() {
  if (started) return;
  started = true;
  void load();
  createClient().auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") set(initial("signedOut"));
    // Outside the callback: Supabase holds its session lock while it runs.
    else if (event === "SIGNED_IN" && state.status === "signedOut") setTimeout(() => void load(), 0);
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useMyEvents(): MyEventsState {
  useEffect(start, []);
  return useSyncExternalStore(subscribe, () => state, () => LOADING);
}

const toggled = (from: ReadonlySet<string>, key: string, on: boolean) => {
  const next = new Set(from);
  if (on) next.add(key);
  else next.delete(key);
  return next;
};

// 23505: already there, for example saved in another tab. That is what was asked for.
const failed = (error: { code?: string } | null) => Boolean(error) && error!.code !== "23505";

/** Shows the change at once and takes it back if saving fails. Returns whether it worked. */
export async function setSaved(eventId: string, on: boolean): Promise<boolean> {
  set({ ...state, saved: toggled(state.saved, eventId, on) });
  const table = createClient().from("saved_events");
  const { error } = on ? await table.insert({ event_id: eventId }) : await table.delete().eq("event_id", eventId);
  if (!failed(error)) return true;
  set({ ...state, saved: toggled(state.saved, eventId, !on) });
  return false;
}

export async function setFollowing(target: FollowTarget, on: boolean): Promise<boolean> {
  const key = followKey(target);
  const column = target.kind === "profile" ? "profile_id" : "community_id";
  set({ ...state, follows: toggled(state.follows, key, on) });
  const table = createClient().from("follows");
  const { error } = on ? await table.insert(target.kind === "profile" ? { profile_id: target.id } : { community_id: target.id }) : await table.delete().eq(column, target.id);
  if (failed(error)) {
    set({ ...state, follows: toggled(state.follows, key, !on) });
    return false;
  }
  // The list on the homepage depends on whose events these are.
  void load();
  return true;
}
