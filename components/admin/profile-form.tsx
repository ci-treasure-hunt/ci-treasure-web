"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { ChipGroup, Field, FormSection, adminInputClassName } from "@/components/admin/form-parts";
import { LinkPicker } from "@/components/admin/link-picker";
import { SaveBar } from "@/components/admin/save-bar";
import { CountryPicker } from "@/components/shared/country-picker";
import { GroupInvitesEditor } from "@/components/shared/group-invites-editor";
import { PhoneContactsEditor } from "@/components/shared/phone-contacts-editor";
import { ProfileLinksEditor } from "@/components/shared/profile-links-editor";
import {
  ADMIN_PRACTICES,
  PROFILE_VISIBILITY_OPTIONS,
  createEmptyProfileFormData,
  type AdminProfileFormData,
} from "@/lib/admin-profiles";
import { disciplineLabel } from "@/lib/event-display";

const SOCIALS = [
  { key: "website", label: "Website", placeholder: "https://..." },
  { key: "newsletter", label: "Newsletter", placeholder: "https://..." },
  { key: "instagram", label: "Instagram", placeholder: "@handle or link" },
  { key: "facebook", label: "Facebook", placeholder: "https://facebook.com/..." },
  { key: "youtube", label: "YouTube", placeholder: "https://youtube.com/..." },
  { key: "telegram", label: "Telegram", placeholder: "@handle or link" },
] as const;

const PHOTO_STATUS: Record<string, string> = {
  approved: "Shown on the profile.",
  pending: "Waiting for review, not shown yet.",
  rejected: "Rejected, not shown.",
};

export function ProfileForm({
  mode,
  initialProfile,
  lockedRoles = { organizer: false, teacher: false, musician: false },
  isClaimed = false,
  awaitingReview = false,
  photo = null,
  justSaved = false,
}: {
  mode: "create" | "edit";
  initialProfile?: AdminProfileFormData;
  lockedRoles?: { organizer: boolean; teacher: boolean; musician: boolean };
  isClaimed?: boolean;
  awaitingReview?: boolean;
  photo?: { url: string; status: string } | null;
  justSaved?: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<AdminProfileFormData>(initialProfile ?? createEmptyProfileFormData());
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(justSaved ? "Saved." : null);
  const [isSaving, startSaving] = useTransition();

  function set<K extends keyof AdminProfileFormData>(key: K, value: AdminProfileFormData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSuccess(null);
  }

  async function save() {
    setError(null);
    setSuccess(null);
    const response = await fetch(mode === "create" ? "/api/admin/profiles" : `/api/admin/profiles/${form.id}`, {
      method: mode === "create" ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(payload.error ?? "Could not save the profile.");
      return;
    }
    router.replace(`/admin/profiles/${payload.profile.id}/edit?saved=${Date.now()}`, { scroll: false });
  }

  const roles = [
    { key: "isTeacher", label: "Teacher", locked: lockedRoles.teacher },
    { key: "isOrganizer", label: "Organizer", locked: lockedRoles.organizer },
    { key: "isMusician", label: "Musician", locked: lockedRoles.musician },
  ] as const;
  const practices = [...new Set([...ADMIN_PRACTICES, ...form.discipline])];
  const visibilityKnown = PROFILE_VISIBILITY_OPTIONS.some((o) => o.value === form.visibility);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">
          {mode === "create" ? "New profile" : "Edit profile"}
        </p>
        <h2 className="mt-2 font-serif text-3xl text-slate-950">{form.name || "New profile"}</h2>
        {mode === "edit" ? (
          <p className="mt-1 text-sm break-words text-slate-500">
            {initialProfile?.visibility === "public" ? (
              <Link href={`/teachers/${form.slug}`} target="_blank" className="underline">
                /teachers/{form.slug}
              </Link>
            ) : (
              `/teachers/${form.slug}`
            )}
          </p>
        ) : (
          <p className="mt-1 text-sm text-slate-500">
            For one person, never a group or a studio. Search the list first, the person may already be there.
          </p>
        )}
        {isClaimed ? (
          <p className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            This person manages the profile themselves. Their bio cannot be changed here. Change other things only if
            they asked for it or something is wrong.
          </p>
        ) : null}
        {awaitingReview ? (
          <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            This profile is waiting for review. Save your changes here, then approve it in{" "}
            <Link href="/admin/profiles/pending" className="font-semibold underline">
              New profiles
            </Link>
            , so the person gets their email.
          </p>
        ) : null}
      </section>

      <FormSection title="Basics">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Name" hint="Standard capitalization, for example Jane Doe.">
            <input value={form.name} onChange={(e) => set("name", e.target.value)} className={adminInputClassName} />
          </Field>
          <Field label="Visibility">
            <select value={form.visibility} onChange={(e) => set("visibility", e.target.value)} className={adminInputClassName}>
              {visibilityKnown ? null : <option value={form.visibility}>{form.visibility}</option>}
              {PROFILE_VISIBILITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Bio" hint={isClaimed ? "Written by the owner, locked." : "In English. Leave empty if there is none."}>
          <textarea
            value={form.bio}
            disabled={isClaimed}
            onChange={(e) => set("bio", e.target.value)}
            className={`${adminInputClassName} min-h-48`}
          />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="City (where the person lives)">
            <input
              value={form.city}
              disabled={form.isNomadic}
              onChange={(e) => set("city", e.target.value)}
              className={adminInputClassName}
              autoComplete="off"
              name="ci-th-city"
            />
          </Field>
          {form.isNomadic ? null : (
            <Field label="Country">
              <CountryPicker value={form.country} onChange={(c) => set("country", c)} inputClassName={adminInputClassName} />
            </Field>
          )}
        </div>
        <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={form.isNomadic}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                isNomadic: e.target.checked,
                city: e.target.checked ? "" : prev.city,
                country: e.target.checked ? "" : prev.country,
              }))
            }
          />
          Nomadic, no home base
        </label>
      </FormSection>

      <FormSection title="Roles and practices">
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {roles.map((r) => (
            <label key={r.key} className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form[r.key]}
                disabled={r.locked}
                onChange={(e) => set(r.key, e.target.checked)}
              />
              {r.label}
              {r.locked ? <span className="text-xs font-normal text-slate-500">(from events)</span> : null}
            </label>
          ))}
        </div>
        <ChipGroup
          label="Practices"
          options={practices.map((p) => ({ value: p, label: disciplineLabel(p) }))}
          value={form.discipline}
          onChange={(discipline) => set("discipline", discipline)}
        />
        <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={form.isTrusted} onChange={(e) => set("isTrusted", e.target.checked)} />
          Trusted: events this person submits go live without review
        </label>
      </FormSection>

      <FormSection title="Links and contact">
        <div className="grid gap-4 md:grid-cols-2">
          {SOCIALS.map(({ key, label, placeholder }) => (
            <Field key={key} label={label}>
              <input
                value={form[key]}
                onChange={(e) => set(key, e.target.value)}
                className={adminInputClassName}
                placeholder={placeholder}
                autoCapitalize="none"
              />
            </Field>
          ))}
          <Field label="Email (shown after a bot check)">
            <input
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              className={adminInputClassName}
            />
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-700">More links</p>
          <ProfileLinksEditor value={form.links} onChange={(links) => set("links", links)} inputClassName={adminInputClassName} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-700">Phone and WhatsApp (shown after a bot check)</p>
          <p className="text-xs text-slate-500">Only numbers the person publishes for contact.</p>
          <PhoneContactsEditor
            value={form.phoneContacts}
            onChange={(phoneContacts) => set("phoneContacts", phoneContacts)}
            inputClassName={adminInputClassName}
            labelPlaceholder="Label (optional)"
          />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-700">Their own group chats (shown after a bot check)</p>
          <p className="text-xs text-slate-500">
            Only if the person agreed, the link is already public, or the group itself is public.
          </p>
          <GroupInvitesEditor value={form.invites} onChange={(invites) => set("invites", invites)} inputClassName={adminInputClassName} />
        </div>
      </FormSection>

      <LinkPicker
        title="Communities"
        description="Shown on this profile and on the community's page."
        kind="communities"
        items={form.communities}
        onChange={(communities) => set("communities", communities)}
        role={{ type: "text", suggestions: ["organizer", "founder", "contact", "teacher", "director", "board"] }}
      />
      <LinkPicker
        title="Venues"
        description="Places this person runs, owns or regularly teaches at."
        kind="venues"
        items={form.venues}
        onChange={(venues) => set("venues", venues)}
        role={{ type: "text", suggestions: ["owner", "founder", "director", "manager", "organizer", "teacher", "resident teacher"] }}
      />

      {photo ? (
        <FormSection title="Photo">
          <div className="flex items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="" className="size-24 shrink-0 rounded-2xl border border-slate-200 object-cover" />
            <p className="text-sm text-slate-600">
              {PHOTO_STATUS[photo.status] ?? photo.status}{" "}
              {photo.status === "pending" ? (
                <Link href="/admin/profile-photos" className="font-semibold text-(--color-pine) underline">
                  Review photos
                </Link>
              ) : null}
            </p>
          </div>
          <Field label="Photo credit">
            <input
              value={form.imageCredit}
              onChange={(e) => set("imageCredit", e.target.value)}
              className={adminInputClassName}
              placeholder="Photo by ..."
            />
          </Field>
        </FormSection>
      ) : null}

      <SaveBar
        isSaving={isSaving}
        onSave={() => startSaving(save)}
        error={error}
        success={success}
        back={{ href: "/admin/profiles", label: "Back to profiles" }}
      />
    </div>
  );
}
