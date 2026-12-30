"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

import { ChipGroup, Field, FormSection, adminInputClassName as inputClassName } from "@/components/admin/form-parts";
import { LinkPicker } from "@/components/admin/link-picker";
import { PhotoUpload } from "@/components/admin/photo-upload";
import { SaveBar } from "@/components/admin/save-bar";
import { CountryPicker } from "@/components/shared/country-picker";
import { CurrencyPicker } from "@/components/shared/currency-picker";
import { PriceDateFields } from "@/components/price-date-fields";
import { VenuePicker } from "@/components/shared/venue-picker";
import { PhoneContactsEditor } from "@/components/shared/phone-contacts-editor";
import { AVAILABILITY_OPTIONS } from "@/lib/event-availability";
import type { LinkedEntity } from "@/lib/admin-links";
import { ADMIN_PRACTICES } from "@/lib/admin-profiles";
import { ONLINE_FREE_UNTIL, disciplineLabel } from "@/lib/event-display";
import { ACCOMMODATION_TYPES, EVENT_FEATURES, FEATURE_GROUPS } from "@/lib/event-features";
import { EVENT_LEVELS } from "@/lib/event-level";
import { LANGUAGE_OPTIONS } from "@/lib/organizer-events";
import {
  EVENT_STATUS_OPTIONS,
  EVENT_TYPE_OPTIONS,
  LINK_TYPE_OPTIONS,
  ORGANIZER_ROLE_OPTIONS,
  TEACHER_ROLE_OPTIONS,
  createEmptyEventFormData,
  type AdminEventFormData,
  type AdminLinkItem,
  type AdminPersonItem,
  type AdminPriceItem,
} from "@/lib/admin-events";

async function createProfile(name: string, kind: "teacher" | "organizer") {
  const response = await fetch("/api/admin/profiles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, kind }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? "Could not create profile.");
  return { id: payload.profile.id as string, name, role: "" };
}

const toPerson = ({ id, ...rest }: LinkedEntity): AdminPersonItem => ({ profileId: id, ...rest });
const fromPerson = ({ profileId, ...rest }: AdminPersonItem): LinkedEntity => ({ id: profileId, ...rest });

function emptyPriceItem(): AdminPriceItem {
  return { amount: "", currency: "EUR", description: "", validFrom: "", validThrough: "" };
}

function emptyLinkItem(): AdminLinkItem {
  return { type: "registration", url: "" };
}

export function EventForm({
  initialEvent,
  mode,
}: {
  initialEvent?: AdminEventFormData;
  mode: "create" | "edit";
}) {
  const router = useRouter();
  const [form, setForm] = useState<AdminEventFormData>(initialEvent ?? createEmptyEventFormData());
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [isSaving, startSaveTransition] = useTransition();

  // A pending event is approved in the review queue, which also emails whoever sent it in, so
  // "published" is not offered here for it. Archived and rejected show as what they are.
  const storedStatus = initialEvent?.status ?? "draft";
  const statusOptions =
    storedStatus === "pending" ? ["pending", "draft"] : [...new Set<string>([storedStatus, ...EVENT_STATUS_OPTIONS])];

  const endpoint = mode === "create" ? "/api/admin/events" : `/api/admin/events/${form.id}`;

  async function saveEvent() {
    setSaveError(null);
    setSaveSuccess(null);

    const response = await fetch(endpoint, {
      method: mode === "create" ? "POST" : "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(form),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setSaveError(payload.error ?? "Could not save event.");
      return;
    }

    if (mode === "create" && payload.id) {
      router.push(`/admin/events/${payload.id}/edit?saved=1`);
      router.refresh();
      return;
    }

    const cardMade = !form.imageUrl && payload.imageUrl;
    if (payload.imageUrl) setForm((prev) => ({ ...prev, imageUrl: payload.imageUrl }));
    setSaveSuccess(cardMade ? "Saved. The event had no picture, so we made a title card (see Image above)." : "Saved.");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">
            {mode === "create" ? "New event" : "Edit event"}
          </p>
          <h2 className="font-serif text-3xl text-slate-950">
            {mode === "create" ? "Create event draft" : form.title || "Edit event"}
          </h2>
          {storedStatus === "pending" ? (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Not published yet. Save your changes here, then approve it in{" "}
              <Link href="/admin/events/pending" className="font-semibold underline">
                New events
              </Link>
              , or leave it if it is in the{" "}
              <Link href="/admin/events/queue" className="font-semibold underline">
                publish queue
              </Link>
              .
            </p>
          ) : null}
        </div>

        <div className="mt-10 space-y-12">
          {/* General Section */}
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">General</h3>
              <div className="h-px flex-1 bg-slate-100" />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Title">
                <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className={inputClassName} />
              </Field>
              <Field label="Type">
                <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} className={inputClassName}>
                  {EVENT_TYPE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Status">
                <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} className={inputClassName}>
                  {statusOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Timezone">
                <input value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} className={inputClassName} />
              </Field>
              <Field label="Start date">
                <input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} className={inputClassName} />
              </Field>
              <Field label="End date">
                <input type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} className={inputClassName} />
              </Field>
              {/* Always shown here, unlike the organizer form's ≤4-day gate: an admin fixing a
                  festival's arrival/departure times is a real case, and this form is used by
                  people who know what the two fields mean. */}
              <Field label="Start time">
                <input type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} className={inputClassName} />
              </Field>
              <Field label="End time">
                <input type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} className={inputClassName} />
              </Field>
              <div className="md:col-span-2">
                <Field label="Description">
                  <textarea
                    value={form.description}
                    onChange={(event) => setForm({ ...form, description: event.target.value })}
                    className={`${inputClassName} min-h-40`}
                  />
                </Field>
              </div>
            </div>
          </div>

          {/* Location Section */}
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">Location</h3>
              <div className="h-px flex-1 bg-slate-100" />
            </div>
            {/* I-191: online events store no place; city, country and venue are ignored for them. */}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Format">
                <select
                  value={form.format}
                  onChange={(event) => {
                    const format = event.target.value;
                    // I-191: a new online listing gets the free-launch cutoff unless one is set.
                    setForm({
                      ...form,
                      format,
                      selfPaced: format === "online" ? form.selfPaced : false,
                      listedUntil: format === "online" && !form.listedUntil ? ONLINE_FREE_UNTIL : form.listedUntil,
                    });
                  }}
                  className={inputClassName}
                >
                  <option value="in_person">In person</option>
                  <option value="online">Online</option>
                  <option value="hybrid">In person and online</option>
                </select>
              </Field>
              <Field label="Listed until (online only, empty = no limit)">
                <input
                  type="date"
                  value={form.listedUntil}
                  onChange={(event) => setForm({ ...form, listedUntil: event.target.value })}
                  className={inputClassName}
                />
              </Field>
              {form.format === "online" ? (
                <label className="flex items-center gap-2 text-sm text-slate-700 md:col-span-2">
                  <input
                    type="checkbox"
                    checked={form.selfPaced}
                    onChange={(event) => setForm({ ...form, selfPaced: event.target.checked })}
                  />
                  Self-paced, start anytime (shown instead of the dates; the end date follows Listed until)
                </label>
              ) : null}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="City">
                <input
                  value={form.city}
                  onChange={(event) => setForm({ ...form, city: event.target.value })}
                  className={inputClassName}
                  autoComplete="off"
                  name="ci-th-city"
                />
              </Field>
              <Field label="Country">
                <CountryPicker
                  value={form.country}
                  onChange={(code) => setForm({ ...form, country: code })}
                  inputClassName={inputClassName}
                />
              </Field>
              <div className="md:col-span-2">
                <Field label="Venue">
                  <VenuePicker
                    venueId={form.venueId}
                    venueLabel={form.venueLabel}
                    freeText={form.venueName}
                    addressText={form.venueAddress}
                    onAddressChange={(value) => setForm({ ...form, venueAddress: value })}
                    onSelect={(venue) =>
                      setForm({
                        ...form,
                        venueId: venue?.id ?? null,
                        venueLabel: venue ? `${venue.name} — ${venue.city}, ${venue.country}` : "",
                      })
                    }
                    onFreeTextChange={(value) => setForm({ ...form, venueName: value })}
                    city={form.city}
                    country={form.country}
                    allowCreate
                    inputClassName={inputClassName}
                  />
                </Field>
                <p className="mt-1 text-xs text-slate-500">
                  Pick an existing venue, create a new one inline (the street address box goes
                  with it), or type a name and street address without a venue record.
                </p>
              </div>
              <Field label="Contact email (shown on the event page after a bot check)">
                <input
                  type="email"
                  value={form.contactEmail}
                  onChange={(event) => setForm({ ...form, contactEmail: event.target.value })}
                  className={inputClassName}
                  placeholder="hello@event.com"
                />
              </Field>
            </div>
          </div>

          {/* Media Section */}
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">Media</h3>
              <div className="h-px flex-1 bg-slate-100" />
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-4">
                <PhotoUpload
                  endpoint="/api/admin/event-image"
                  onUploaded={(imageUrl) => setForm((prev) => ({ ...prev, imageUrl }))}
                />
                <Field label="Or an image address">
                  <input
                    value={form.imageUrl}
                    placeholder="https://..."
                    onChange={(event) => setForm({ ...form, imageUrl: event.target.value })}
                    className={inputClassName}
                  />
                </Field>
                <Field label="Image credit">
                  <input
                    value={form.imageCredit}
                    placeholder="Photo by ..."
                    onChange={(event) => setForm({ ...form, imageCredit: event.target.value })}
                    className={inputClassName}
                  />
                </Field>
              </div>

              {form.imageUrl ? (
                <div className="space-y-2">
                  <span className="text-sm font-medium text-slate-700">Preview</span>
                  <div className="relative aspect-video rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden group">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={form.imageUrl}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, imageUrl: "" })}
                      className="absolute top-2 right-2 size-8 flex items-center justify-center rounded-full bg-slate-900/50 text-white backdrop-blur-sm"
                      aria-label="Remove the image"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center aspect-video rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-slate-400 text-sm">
                  No image selected. Saving makes a title card.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-6">
          <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={form.hide} onChange={(event) => setForm({ ...form, hide: event.target.checked })} />
            Hide event
          </label>
          <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={form.cancelled} onChange={(event) => setForm({ ...form, cancelled: event.target.checked })} />
            Cancelled
          </label>
          <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
            Places
            <select
              value={form.availability}
              onChange={(event) => setForm({ ...form, availability: event.target.value as AdminEventFormData["availability"] })}
              className="rounded-xl border border-(--color-sand-strong) bg-card px-3 py-1.5 text-sm text-slate-900"
            >
              {AVAILABILITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {form.cancelled ? (
          <div className="mt-4">
            <Field label="Cancelled text">
              <textarea
                value={form.cancelledText}
                onChange={(event) => setForm({ ...form, cancelledText: event.target.value })}
                className={`${inputClassName} min-h-28`}
              />
            </Field>
          </div>
        ) : null}
      </section>

      <FormSection title="Practice and program">
        <ChipGroup
          label="Practices (none picked saves as Contact Improvisation)"
          options={[...new Set([...ADMIN_PRACTICES, ...form.discipline])].map((p) => ({ value: p, label: disciplineLabel(p) }))}
          value={form.discipline}
          onChange={(discipline) => setForm({ ...form, discipline })}
        />
        <Field label="Level">
          <select value={form.level} onChange={(event) => setForm({ ...form, level: event.target.value })} className={inputClassName}>
            <option value="">Not stated</option>
            {EVENT_LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </Field>
        <ChipGroup
          label="Languages"
          options={LANGUAGE_OPTIONS.map((l) => ({ value: l.code, label: l.label }))}
          value={form.languages}
          onChange={(languages) => setForm({ ...form, languages })}
        />
        <Field label="Other languages (two-letter codes, comma-separated)">
          <input
            value={form.languagesOther}
            onChange={(event) => setForm({ ...form, languagesOther: event.target.value })}
            className={inputClassName}
            autoCapitalize="none"
            placeholder="fi, el"
          />
        </Field>
        {FEATURE_GROUPS.map((group) => (
          <ChipGroup
            key={group.id}
            label={group.label}
            options={EVENT_FEATURES.filter((f) => f.group === group.id).map((f) => ({ value: f.slug, label: f.label, hint: f.hint }))}
            value={form.features}
            onChange={(features) => setForm({ ...form, features })}
          />
        ))}
        {form.features.includes("residential") ? (
          <ChipGroup
            label="Where people sleep"
            options={ACCOMMODATION_TYPES.map((a) => ({ value: a.slug, label: a.label }))}
            value={form.accommodationType}
            onChange={(accommodationType) => setForm({ ...form, accommodationType })}
          />
        ) : null}
      </FormSection>

      <JsonListSection
        title="Pricing"
        description="Amounts are entered in major units and converted to minor units on save."
        items={form.priceItems}
        onAdd={() => setForm({ ...form, priceItems: [...form.priceItems, emptyPriceItem()] })}
        onRemove={(index) => setForm({ ...form, priceItems: form.priceItems.filter((_, itemIndex) => itemIndex !== index) })}
        renderItem={(item, index) => (
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_2fr_auto]">
            <input
              value={item.amount}
              onChange={(event) => updateArrayItem(form.priceItems, index, { amount: event.target.value }, (priceItems) => setForm({ ...form, priceItems }))}
              className={inputClassName}
              placeholder="320"
            />
            <CurrencyPicker
              value={item.currency}
              onChange={(code) => updateArrayItem(form.priceItems, index, { currency: code }, (priceItems) => setForm({ ...form, priceItems }))}
              inputClassName={inputClassName}
            />
            <input
              value={item.description}
              onChange={(event) => updateArrayItem(form.priceItems, index, { description: event.target.value }, (priceItems) => setForm({ ...form, priceItems }))}
              className={inputClassName}
              placeholder="Standard"
            />
            <PriceDateFields
              item={item}
              inputClassName={inputClassName}
              onChange={(dates) => updateArrayItem(form.priceItems, index, dates, (priceItems) => setForm({ ...form, priceItems }))}
            />
          </div>
        )}
        footer={
          <label className="space-y-2">
            <span className="text-sm font-medium text-slate-700">Price notes</span>
            <textarea
              value={form.priceNotes}
              onChange={(event) => setForm({ ...form, priceNotes: event.target.value })}
              className={`${inputClassName} min-h-20`}
              placeholder="What's included, sleeping/meal costs, discounts"
            />
          </label>
        }
      />

      <JsonListSection
        title="Links"
        description="Add registration, website, and social links shown on the event page."
        items={form.linkItems}
        onAdd={() => setForm({ ...form, linkItems: [...form.linkItems, emptyLinkItem()] })}
        onRemove={(index) => setForm({ ...form, linkItems: form.linkItems.filter((_, itemIndex) => itemIndex !== index) })}
        renderItem={(item, index) => (
          <div className="grid gap-3 md:grid-cols-[1fr_3fr_auto]">
            <select
              value={item.type}
              onChange={(event) => updateArrayItem(form.linkItems, index, { type: event.target.value }, (linkItems) => setForm({ ...form, linkItems }))}
              className={inputClassName}
            >
              {/* Keep an existing-but-uncommon type (e.g. facebook_page) selectable rather
                  than silently reassigning it to the first option on save. */}
              {(LINK_TYPE_OPTIONS as readonly string[]).includes(item.type) ? null : <option value={item.type}>{item.type}</option>}
              {LINK_TYPE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <input
              value={item.url}
              onChange={(event) => updateArrayItem(form.linkItems, index, { url: event.target.value }, (linkItems) => setForm({ ...form, linkItems }))}
              className={inputClassName}
              placeholder="https://..."
            />
          </div>
        )}
      />

      <section className="rounded-[1.75rem] border border-card-edge bg-card/90 p-5 shadow-[0_18px_55px_rgba(106,75,25,0.08)]">
        <h3 className="font-serif text-2xl text-slate-950">Phone & WhatsApp contact</h3>
        <p className="mt-1 text-sm text-slate-600">
          Gated behind Turnstile on the event page (entity_phone_contacts). Only numbers the organizer
          published for registration or contact. A phone link under Links is moved here on save.
        </p>
        <div className="mt-4">
          <PhoneContactsEditor
            value={form.phoneContacts}
            onChange={(phoneContacts) => setForm({ ...form, phoneContacts })}
            inputClassName={inputClassName}
          />
        </div>
      </section>

      <LinkPicker
        title="Teachers"
        description="Search first, the person is often already listed."
        kind="people"
        items={form.teachers.map(fromPerson)}
        onChange={(items) => setForm((prev) => ({ ...prev, teachers: items.map(toPerson) }))}
        role={{ type: "select", options: TEACHER_ROLE_OPTIONS }}
        onCreate={(name) => createProfile(name, "teacher")}
      />
      <LinkPicker
        title="Organizers"
        description="Only people the event names in public."
        kind="people"
        items={form.organizers.map(fromPerson)}
        onChange={(items) => setForm((prev) => ({ ...prev, organizers: items.map(toPerson) }))}
        role={{ type: "select", options: ORGANIZER_ROLE_OPTIONS }}
        onCreate={(name) => createProfile(name, "organizer")}
      />
      {/* No "Create" here: publishing a community posts it to Telegram, so that stays in
          /admin/communities. The event page shows a credited community whatever its status, so only
          published ones are offered. */}
      <LinkPicker
        title="Organizing communities"
        description="Shown as organizer on the event page. Only published communities can be added."
        kind="communities"
        allowHidden={false}
        items={form.communities.map(({ communityId, ...rest }) => ({ id: communityId, ...rest }))}
        onChange={(items) =>
          setForm((prev) => ({ ...prev, communities: items.map(({ id, ...rest }) => ({ communityId: id, ...rest })) }))
        }
        role={{ type: "select", options: ORGANIZER_ROLE_OPTIONS }}
      />

      <FormSection title="Admin notes">
        <Field label="Internal only, never shown publicly">
          <textarea
            value={form.adminNotes}
            onChange={(event) => setForm({ ...form, adminNotes: event.target.value })}
            className={`${inputClassName} min-h-24`}
          />
        </Field>
      </FormSection>

      <SaveBar
        isSaving={isSaving}
        onSave={() => startSaveTransition(saveEvent)}
        error={saveError}
        success={saveSuccess}
        back={{ href: "/admin/events", label: "Back to events" }}
      />
    </div>
  );
}

function JsonListSection<T>({
  title,
  description,
  items,
  onAdd,
  onRemove,
  renderItem,
  footer,
}: {
  title: string;
  description: string;
  items: T[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  renderItem: (item: T, index: number) => React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <section className="rounded-[1.75rem] border border-card-edge bg-card/90 p-5 shadow-[0_18px_55px_rgba(106,75,25,0.08)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-serif text-2xl text-slate-950">{title}</h3>
          <p className="mt-1 text-sm text-slate-600">{description}</p>
        </div>
        <button type="button" onClick={onAdd} className="rounded-full border border-(--color-sand-strong) px-4 py-2 text-sm font-semibold">
          Add row
        </button>
      </div>
      <div className="mt-4 space-y-3">
        {items.length ? (
          items.map((item, index) => (
            <div key={index} className="rounded-2xl border border-(--color-sand-strong) bg-(--color-mist) p-4">
              <div className="grid gap-3">
                {renderItem(item, index)}
                <div>
                  <button type="button" onClick={() => onRemove(index)} className="text-sm font-semibold text-slate-600 hover:text-rose-700">
                    Delete row
                  </button>
                </div>
              </div>
            </div>
          ))
        ) : (
          <p className="text-sm text-slate-500">No rows yet.</p>
        )}
      </div>
      {footer ? <div className="mt-4 flex flex-col">{footer}</div> : null}
    </section>
  );
}

function updateArrayItem<T extends object>(
  items: T[],
  index: number,
  patch: Partial<T>,
  onChange: (items: T[]) => void,
) {
  onChange(items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
}

