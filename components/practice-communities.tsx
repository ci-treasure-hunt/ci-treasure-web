import Link from "next/link";

import { CompactCommunityRingRow } from "@/components/compact-entity-row";
import { ExpandableList } from "@/components/expandable-list";
import { getPracticeCommunities } from "@/lib/communities";

// I-197: the groups of a practice, on /axis-syllabus and /water-dance.
export async function PracticeCommunities({ practices, className }: { practices: readonly string[]; className: string }) {
  const communities = await getPracticeCommunities(practices);
  if (communities.length === 0) return null;

  return (
    <section className={className}>
      <h2 className="mb-2 font-serif text-2xl text-slate-950">Communities</h2>
      <p className="mb-4 text-sm text-slate-600">
        Local groups, networks and schools.{" "}
        <Link
          href={`/communities?discipline=${practices.join(",")}`}
          className="font-medium text-(--color-pine) hover:underline"
        >
          See them on the map →
        </Link>
      </p>
      <div className="divide-y divide-(--color-sand-strong) overflow-hidden rounded-xl border border-(--color-sand-strong) bg-white">
        <ExpandableList
          itemLabel="communities"
          initialCount={12}
          items={communities.map((c) => (
            <CompactCommunityRingRow key={c.slug} community={c} />
          ))}
        />
      </div>
    </section>
  );
}
