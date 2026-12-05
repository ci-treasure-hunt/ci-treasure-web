export function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    // The line above leaves no run of "-" longer than one, so trimming one dash per end is the
    // same result in linear time (CodeQL js/polynomial-redos on /^-+|-+$/).
    .replace(/^-|-$/g, "");
}
