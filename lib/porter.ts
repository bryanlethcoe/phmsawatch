/**
 * Porter stemmer, used so report search treats "corrode" and "corrosion" as the same term.
 * Algorithm: Porter, 1980.
 */

const VOWEL = /[aeiou]/;

function isConsonant(word: string, index: number): boolean {
  const char = word[index];
  if (!char) return false;
  if (VOWEL.test(char)) return false;
  if (char === "y") return index === 0 ? true : !isConsonant(word, index - 1);
  return true;
}

function measure(word: string): number {
  let count = 0;
  let index = 0;
  while (index < word.length && isConsonant(word, index)) index += 1;
  while (index < word.length) {
    while (index < word.length && !isConsonant(word, index)) index += 1;
    if (index >= word.length) break;
    count += 1;
    while (index < word.length && isConsonant(word, index)) index += 1;
  }
  return count;
}

function hasVowel(word: string): boolean {
  for (let index = 0; index < word.length; index += 1) {
    if (!isConsonant(word, index)) return true;
  }
  return false;
}

function endsWithDoubleConsonant(word: string): boolean {
  if (word.length < 2) return false;
  return word[word.length - 1] === word[word.length - 2] && isConsonant(word, word.length - 1);
}

function cvc(word: string): boolean {
  if (word.length < 3) return false;
  const last = word.length - 1;
  if (!isConsonant(word, last) || isConsonant(word, last - 1) || !isConsonant(word, last - 2)) return false;
  const char = word[last];
  return char !== "w" && char !== "x" && char !== "y";
}

function replaceSuffix(word: string, suffix: string, replacement: string, minMeasure = 0): string | null {
  if (!word.endsWith(suffix)) return null;
  const stem = word.slice(0, word.length - suffix.length);
  if (measure(stem) > minMeasure) return stem + replacement;
  return word;
}

export function porterStem(raw: string): string {
  let word = raw.toLowerCase();
  if (word.length <= 2) return word;

  if (word.endsWith("sses")) word = word.slice(0, -2);
  else if (word.endsWith("ies")) word = word.slice(0, -2);
  else if (word.endsWith("ss")) {
    /* keep */
  } else if (word.endsWith("s")) word = word.slice(0, -1);

  let step2 = false;
  if (word.endsWith("eed")) {
    const stem = word.slice(0, -3);
    if (measure(stem) > 0) word = stem + "ee";
  } else if ((word.endsWith("ed") && hasVowel(word.slice(0, -2))) || (word.endsWith("ing") && hasVowel(word.slice(0, -3)))) {
    word = word.endsWith("ed") ? word.slice(0, -2) : word.slice(0, -3);
    step2 = true;
  }
  if (step2) {
    if (word.endsWith("at") || word.endsWith("bl") || word.endsWith("iz")) word += "e";
    else if (endsWithDoubleConsonant(word) && !/[lsz]$/.test(word)) word = word.slice(0, -1);
    else if (measure(word) === 1 && cvc(word)) word += "e";
  }

  if (word.endsWith("y") && hasVowel(word.slice(0, -1))) word = `${word.slice(0, -1)}i`;

  const step2Map: Array<[string, string]> = [
    ["ational", "ate"],
    ["tional", "tion"],
    ["enci", "ence"],
    ["anci", "ance"],
    ["izer", "ize"],
    ["abli", "able"],
    ["alli", "al"],
    ["entli", "ent"],
    ["eli", "e"],
    ["ousli", "ous"],
    ["ization", "ize"],
    ["ation", "ate"],
    ["ator", "ate"],
    ["alism", "al"],
    ["iveness", "ive"],
    ["fulness", "ful"],
    ["ousness", "ous"],
    ["aliti", "al"],
    ["iviti", "ive"],
    ["biliti", "ble"],
  ];
  for (const [suffix, replacement] of step2Map) {
    const next = replaceSuffix(word, suffix, replacement, 0);
    if (next !== null) {
      word = next;
      break;
    }
  }

  const step3Map: Array<[string, string]> = [
    ["icate", "ic"],
    ["ative", ""],
    ["alize", "al"],
    ["iciti", "ic"],
    ["ical", "ic"],
    ["ful", ""],
    ["ness", ""],
  ];
  for (const [suffix, replacement] of step3Map) {
    const next = replaceSuffix(word, suffix, replacement, 0);
    if (next !== null) {
      word = next;
      break;
    }
  }

  const step4 = [
    "al",
    "ance",
    "ence",
    "er",
    "ic",
    "able",
    "ible",
    "ant",
    "ement",
    "ment",
    "ent",
    "ion",
    "ou",
    "ism",
    "ate",
    "iti",
    "ous",
    "ive",
    "ize",
  ];
  for (const suffix of step4) {
    if (!word.endsWith(suffix)) continue;
    const stem = word.slice(0, word.length - suffix.length);
    if (measure(stem) > 1 && (suffix !== "ion" || /[st]$/.test(stem))) word = stem;
    break;
  }

  if (word.endsWith("e")) {
    const stem = word.slice(0, -1);
    const m = measure(stem);
    if (m > 1 || (m === 1 && !cvc(stem))) word = stem;
  }
  if (measure(word) > 1 && endsWithDoubleConsonant(word) && word.endsWith("l")) word = word.slice(0, -1);
  return word;
}
