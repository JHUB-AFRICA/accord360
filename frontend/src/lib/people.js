// Loose on purpose: a mistyped address still belongs in the email box, where
// it is flagged when the list is saved.
const EMAIL = /[^\s<>,;:"()]+@[^\s<>,;:"()]+/g;

export const isEmail = (value) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(String(value || "").trim());

const cleanName = (text) => text.replace(/^[\s\d.)\-•*]+(?=\p{L})/u, "").replace(/[<>"()\t,;:]+/g, " ").replace(/\s+/g, " ").replace(/[\s\-–]+$/, "").trim();

// The heading row of a copied table is not a person.
const isHeading = (name) => /^(full )?names?( (and )?e-?mails?( address(es)?)?)?$/i.test(name);

// Reads names and emails out of text pasted from an email, Word or Excel, in
// any of the usual shapes: "Jane, jane@x.org", "Jane <jane@x.org>; …", or two
// spreadsheet columns.
export function parsePeople(text) {
  const people = [];
  for (const line of String(text || "").split(/[\r\n;]+/)) {
    const emails = [...line.matchAll(EMAIL)];
    if (!emails.length) {
      const name = cleanName(line);
      if (name && !isHeading(name)) people.push({ name, email: "" });
      continue;
    }
    // "jane@x.org Jane": the name follows the address instead.
    const nameAfter = !cleanName(line.slice(0, emails[0].index));
    emails.forEach((match, index) => {
      const end = match.index + match[0].length;
      const previousEnd = index ? emails[index - 1].index + emails[index - 1][0].length : 0;
      const nextStart = emails[index + 1]?.index ?? line.length;
      people.push({ name: cleanName(nameAfter ? line.slice(end, nextStart) : line.slice(previousEnd, match.index)), email: match[0].replace(/\.+$/, "") });
    });
  }
  return people;
}
