export type Person = { id: bigint; name: string };

export function cleanMentions(people: Person[], ids: string[]): bigint[] {
  const wanted = new Set(ids);
  const seen = new Set<string>();
  const out: bigint[] = [];

  for (const person of people) {
    const id = person.id.toString();
    if (!wanted.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(person.id);
  }
  return out;
}

export function snippet(body: string, max = 80): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function splitMentions(body: string, names: string[]): { text: string; mention: boolean }[] {
  if (names.length === 0) return [{ text: body, mention: false }];
  const pattern = new RegExp(`(@(?:${names.map(escape).join('|')}))`, 'g');
  return body
    .split(pattern)
    .filter((part) => part !== '')
    .map((part) => ({
      text: part,
      mention: part.startsWith('@') && names.includes(part.slice(1)),
    }));
}

export function findMentions<T extends { id: bigint; name: string }>(body: string, members: T[]): T[] {
  let rest = body;
  const found: T[] = [];

  for (const member of [...members].sort((a, b) => b.name.length - a.name.length)) {
    const name = member.name.trim();
    if (!name) continue;

    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])@${escape(name)}(?![\\p{L}\\p{N}])`, 'iu');
    const match = pattern.exec(rest);
    if (!match) continue;

    found.push(member);
    const start = match.index + match[1].length;
    rest = `${rest.slice(0, start)}${' '.repeat(name.length + 1)}${rest.slice(start + name.length + 1)}`;
  }
  return found;
}
