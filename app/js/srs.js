// Spaced repetition (SM-2 family). Grades: 0 again, 1 hard, 2 good, 3 easy.
import { getState, update, today, recordSkill } from './store.js';

const DAY = 86400000;
export const KNOWN_DAYS = 21;   // interval at which a word counts as known
export const MATURE_DAYS = 7;

export function newCard() { return { reps: 0, interval: 0, ease: 2.5, due: Date.now(), lapses: 0, last: 0, added: Date.now() }; }

export function schedule(card, grade, now = Date.now()) {
  const c = { ...card };
  if (grade === 0) {
    if (c.reps > 0) c.lapses++;
    c.reps = 0; c.interval = 0; c.ease = Math.max(1.3, c.ease - 0.2); c.due = now + 60 * 1000;
  } else {
    if (c.reps === 0) c.interval = grade === 3 ? 4 : 1;
    else if (c.reps === 1 && grade !== 1) c.interval = grade === 3 ? 6 : 3;
    else if (grade === 1) c.interval = Math.max(1, c.interval * 1.2);
    else c.interval = Math.max(c.interval + 1, c.interval * c.ease * (grade === 3 ? 1.3 : 1));
    if (grade === 1) c.ease = Math.max(1.3, c.ease - 0.15);
    if (grade === 3) c.ease = Math.min(3.0, c.ease + 0.15);
    c.interval = Math.round(c.interval * 10) / 10;
    c.reps++;
    // due at 4am local on the target day so "due today" is stable through the day
    const d = new Date(now + c.interval * DAY); d.setHours(4, 0, 0, 0);
    c.due = d.getTime();
  }
  c.last = now;
  return c;
}

export function addWords(ids) {
  update(s => { for (const id of ids) if (!s.cards[id]) s.cards[id] = newCard(); });
}

export function grade(wordId, g, skill = 'reading') {
  update(s => {
    const c = s.cards[wordId] || newCard();
    s.cards[wordId] = schedule(c, g);
    const t = today(); t.reviews++; if (g >= 2) t.right++;
  });
  recordSkill(skill, g >= 2);
}

export function dueCards(now = Date.now()) {
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  const cards = getState().cards;
  return Object.keys(cards).filter(id => cards[id].reps > 0 && cards[id].due <= end.getTime()).sort((a, b) => cards[a].due - cards[b].due);
}
export function freshCards() {
  const cards = getState().cards;
  return Object.keys(cards).filter(id => cards[id].reps === 0 && !cards[id].last).sort((a, b) => cards[a].added - cards[b].added);
}
export function relearning(now = Date.now()) {
  const cards = getState().cards;
  return Object.keys(cards).filter(id => cards[id].reps === 0 && cards[id].last && cards[id].due <= now + 10 * 60 * 1000);
}
export function cardStatus(id) {
  const c = getState().cards[id];
  if (!c) return 'unseen';
  if (c.interval >= KNOWN_DAYS) return 'known';
  if (c.interval >= MATURE_DAYS) return 'strong';
  if (c.last) return 'learning';
  return 'new';
}
export function counts() {
  const out = { known: 0, strong: 0, learning: 0, new: 0 };
  for (const id of Object.keys(getState().cards)) out[cardStatus(id)]++;
  return out;
}
