/** Links for contacting a service. The app only opens the phone or WhatsApp; it sends nothing. */

const digits = (value: string) => value.replace(/\D/g, "");

export const telLink = (phone: string) => `tel:${digits(phone)}`;

/** WhatsApp needs the international form: a Pakistani 03xx number becomes 923xx. */
export function whatsappLink(number: string): string {
  const d = digits(number);
  return `https://wa.me/${d.startsWith("0") ? `92${d.slice(1)}` : d}`;
}

/** What a person may choose to copy and share with a counsellor: dates and their own scores only. */
export function shareSummary(checkins: { entry_date: string; overall_score: number }[]): string {
  const lines = [...checkins]
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date))
    .map((c) => `${c.entry_date}: ${c.overall_score}/10`);
  return ["My daily check-in scores (my own rating, 1-10):", ...lines].join("\n");
}
