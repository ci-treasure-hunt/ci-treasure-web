// "@handle" is accepted for Instagram and Telegram in the profile forms and stored as a URL.

export function normalizeInstagram(value: string): string {
  if (!value) return "";
  if (value.startsWith("http")) return value;
  return `https://instagram.com/${value.replace(/^@/, "")}`;
}

export function normalizeTelegram(value: string): string {
  if (!value) return "";
  if (value.startsWith("http")) return value;
  return `https://t.me/${value.replace(/^@/, "")}`;
}
