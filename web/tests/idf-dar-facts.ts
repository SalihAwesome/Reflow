// Compares shared/clinical/idf-dar.json with the text copy of the IDF-DAR 2026
// tables in docs/verified-facts.md. verified-facts.md wins on any difference.

type FactsRow = { element: string; answer: string; points: number };

type JsonAnswer = { id: string; text: string; points: number; status?: string };
type JsonElement = { id: string; number: string; select: string; answers: JsonAnswer[] };
type JsonCategory = { id: string; min?: number; max?: number; above?: number };
export type IdfDarJson = {
  elements: readonly JsonElement[];
  categories: readonly JsonCategory[];
};

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf('\n## ' + heading + '\n');
  if (start < 0) throw new Error('verified-facts.md has no section ' + heading);
  const rest = markdown.slice(start + heading.length + 5);
  const end = rest.indexOf('\n## ');
  return end < 0 ? rest : rest.slice(0, end);
}

export function readPointTable(markdown: string): FactsRow[] {
  const rows: FactsRow[] = [];
  for (const line of section(markdown, 'IDF-DAR 2026 point table').split('\n')) {
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== 3 || cells[0] === 'Element' || /^-+$/.test(cells[0])) continue;
    const points = Number(cells[2]);
    if (!Number.isFinite(points)) throw new Error('Bad points in verified-facts.md: ' + line);
    rows.push({ element: cells[0].split(' ')[0].replace(/\.$/, ''), answer: cells[1], points });
  }
  return rows;
}

export function readCategories(markdown: string): JsonCategory[] {
  const row = markdown.split('\n').find((line) => line.startsWith('| IDF-DAR 2026 risk categories |'));
  const match = row?.match(/Low: score (\S+) to (\S+)\. Moderate: score (\S+) to (\S+)\. High: score above (\S+)\./);
  if (!match) throw new Error('verified-facts.md has no IDF-DAR 2026 risk categories row');
  const [low, lowMax, moderate, moderateMax, high] = match.slice(1).map(Number);
  return [
    { id: 'low', min: low, max: lowMax },
    { id: 'moderate', min: moderate, max: moderateMax },
    { id: 'high', above: high },
  ];
}

// Returns every difference. An empty list means the JSON matches the facts.
export function compareWithFacts(json: IdfDarJson, markdown: string): string[] {
  const problems: string[] = [];
  const facts = readPointTable(markdown);
  const key = (element: string, answer: string) => element + ' / ' + answer;
  const fromFacts = new Map(facts.map((row) => [key(row.element, row.answer), row.points]));
  const fromJson = new Map<string, number>();
  for (const element of json.elements) {
    for (const answer of element.answers) {
      if (answer.status === 'default') {
        // The one default the repo owner chose: pregnancy "no" adds 0 points.
        const allowed = element.number === '1' && answer.text === 'No' && answer.points === 0;
        if (!allowed) problems.push('unexpected default answer: ' + key(element.number, answer.text));
        continue;
      }
      fromJson.set(key(element.number, answer.text), answer.points);
    }
  }

  for (const [name, points] of fromFacts) {
    if (!fromJson.has(name)) problems.push('missing from JSON: ' + name);
    else if (fromJson.get(name) !== points) {
      problems.push('points differ for ' + name + ': facts ' + points + ', JSON ' + fromJson.get(name));
    }
  }
  for (const name of fromJson.keys()) {
    if (!fromFacts.has(name)) problems.push('not in verified-facts.md: ' + name);
  }

  // The engine and the questions key answers by element id. Pin each id to its number.
  const ids: Record<string, string> = {
    'pregnancy': '1', 'diabetes-type': '2', 'duration': '3', 'treatment': '4', 'hypoglycemia': '5',
    'a1c': '6', 'glucose-monitoring': '7', 'hyperglycemic-emergencies': '8', 'macrovascular': '9',
    'nephropathy': '10a', 'other-microvascular': '10b', 'cognition-frailty': '11',
    'physical-labor': '12', 'fasting-education': '13', 'fasting-hours': '14',
  };
  for (const element of json.elements) {
    if (ids[element.id] !== element.number) problems.push('element id differs: ' + element.id);
  }
  if (json.elements.length !== Object.keys(ids).length) problems.push('element count differs');

  // verified-facts.md: element 4 takes several answers, every other element one.
  for (const element of json.elements) {
    const expected = element.number === '4' ? 'many' : 'one';
    if (element.select !== expected) problems.push('select differs for element ' + element.number);
  }

  const categories = readCategories(markdown);
  const jsonCategories = json.categories.map(({ id, min, max, above }) => ({ id, min, max, above }));
  for (const expected of categories) {
    const actual = jsonCategories.find((category) => category.id === expected.id);
    const same = actual && (['min', 'max', 'above'] as const)
      .every((field) => expected[field] === actual[field]);
    if (!same) problems.push('category differs: ' + expected.id);
  }
  if (jsonCategories.length !== categories.length) problems.push('category count differs');
  return problems;
}
