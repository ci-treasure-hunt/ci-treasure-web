"use client";

import { Bell, BellRing, Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { followKey, setFollowing, setSaved, useMyEvents, type FollowTarget } from "@/lib/my-events-store";

// I-195: signed out, the button leads through sign-in and back to `path` with ?save=1 or ?follow=1,
// and the page then finishes what was started. The mark is in the address because the emailed
// sign-in link often opens in a new tab.
function signInHref(path: string, mark: "save" | "follow") {
  return `/auth?next=${encodeURIComponent(`${path}?${mark}=1`)}`;
}

/** Runs `finish` once if the address carries the mark and the person is signed in. */
function useFinishAfterSignIn(mark: "save" | "follow", ready: boolean, finish: () => void) {
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get(mark) !== "1") return;
    done.current = true;
    url.searchParams.delete(mark);
    window.history.replaceState(window.history.state, "", url);
    finish();
  });
}

/** The heart on an event card. Sits next to the card's link, not inside it. */
export function SaveHeart({ eventId, eventPath, title, className = "" }: { eventId: string; eventPath: string; title: string; className?: string }) {
  const { status, saved } = useMyEvents();
  const router = useRouter();
  if (status === "off") return null;
  const on = saved.has(eventId);

  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${title} from your saved events` : `Save ${title}`}
      title={on ? "Saved" : "Save"}
      disabled={status === "loading"}
      onClick={() => {
        if (status === "signedOut") router.push(signInHref(eventPath, "save"));
        else void setSaved(eventId, !on);
      }}
      className={`flex size-9 items-center justify-center rounded-full border border-card-edge bg-card/90 text-slate-500 shadow-sm transition hover:text-(--color-pine) ${className}`}
    >
      <Heart className={`size-4 ${on ? "fill-current text-(--color-pine)" : ""}`} />
    </button>
  );
}

/** The button on the event page. */
export function SaveEventButton({ eventId, eventPath }: { eventId: string; eventPath: string }) {
  const { status, saved } = useMyEvents();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const on = saved.has(eventId);
  const change = async (next: boolean) => setFailed(!(await setSaved(eventId, next)));
  useFinishAfterSignIn("save", status === "ready", () => {
    if (!on) void change(true);
  });
  if (status === "off") return null;

  return (
    <Button
      type="button"
      variant="outline"
      className="border-(--color-sand-strong) bg-card/80"
      aria-pressed={on}
      disabled={status === "loading"}
      onClick={() => (status === "signedOut" ? router.push(signInHref(eventPath, "save")) : void change(!on))}
    >
      <Heart className={on ? "fill-current text-(--color-pine)" : ""} />
      {failed ? "Could not save, try again" : on ? "Saved" : "Save"}
    </Button>
  );
}

/** Follow a teacher, organizer or community: their events join "My events". Nobody sees who follows. */
export function FollowButton({ target, path }: { target: FollowTarget; path: string }) {
  const { status, follows } = useMyEvents();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const on = follows.has(followKey(target));
  const change = async (next: boolean) => setFailed(!(await setFollowing(target, next)));
  useFinishAfterSignIn("follow", status === "ready", () => {
    if (!on) void change(true);
  });
  if (status === "off") return null;

  return (
    <Button
      type="button"
      variant="outline"
      className="border-(--color-sand-strong) bg-card/80"
      aria-pressed={on}
      disabled={status === "loading"}
      title="Their events appear under My events. Only you see whom you follow."
      onClick={() => (status === "signedOut" ? router.push(signInHref(path, "follow")) : void change(!on))}
    >
      {on ? <BellRing className="text-(--color-pine)" /> : <Bell />}
      {failed ? "Could not save, try again" : on ? "Following" : "Follow"}
    </Button>
  );
}
