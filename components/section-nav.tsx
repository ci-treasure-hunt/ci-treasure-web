// Jump links in the header card of the practice pages (components/practice-page.tsx, /water-dance).
export function SectionNav({ sections }: { sections: { id: string; label: string; show: boolean }[] }) {
  return (
    <nav aria-label="On this page" className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
      {sections
        .filter((s) => s.show)
        .map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="rounded-full border border-(--color-sand-strong) px-3 py-1.5 text-(--color-pine) hover:bg-(--color-mist)"
          >
            {s.label}
          </a>
        ))}
    </nav>
  );
}
