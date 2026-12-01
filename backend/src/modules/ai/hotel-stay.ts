type Stay = { checkIn: string; checkOut: string };
const day = 86400000;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const add = (value: string, days: number) => iso(new Date(Date.parse(value + 'T00:00:00Z') + days * day));
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const numberWords: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

function datesIn(text: string, today: string) {
  const found: string[] = [];
  text = text.replace(/\b(jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/gi, word => months.find(month => month.startsWith(word.toLowerCase().slice(0, 3))) || word);
  text = text.replace(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:to|through|-)\s+(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/gi, (_, from, to, month) => `${month} ${from} to ${month} ${to}`);
  text = text.replace(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/gi, (_, date, month) => `${month} ${date}`);
  text = text.replace(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|through|-)\s*(\d{1,2})(?:st|nd|rd|th)?\b/gi, (_, month, from, to) => `${month} ${from} to ${month} ${to}`);
  const pattern = /\b\d{4}-\d{2}-\d{2}\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b|\b(?:today|tomorrow|day after tomorrow|next\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|this\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi;
  for (const match of text.matchAll(pattern)) {
    const raw = match[0].toLowerCase();
    let value: string | undefined;
    if (/^\d{4}-/.test(raw)) value = raw;
    else if (raw === 'today') value = today;
    else if (raw === 'tomorrow') value = add(today, 1);
    else if (raw === 'day after tomorrow') value = add(today, 2);
    else if (/^(this|next) /.test(raw)) {
      const target = weekdays.indexOf(raw.split(' ')[1]);
      const current = new Date(today + 'T00:00:00Z').getUTCDay();
      const offset = (target - current + 7) % 7 || 7;
      value = add(today, offset);
    } else if (weekdays.includes(raw)) {
      // A bare weekday ("Friday and check out Sunday") is the next such day after the previous date in the message.
      const anchor = found[found.length - 1] || today;
      const current = new Date(anchor + 'T00:00:00Z').getUTCDay();
      value = add(anchor, (weekdays.indexOf(raw) - current + 7) % 7 || 7);
    } else {
      const parts = /^(\w+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/.exec(raw);
      if (parts) {
        let year = Number(parts[3] || today.slice(0, 4));
        const month = months.indexOf(parts[1]);
        const date = new Date(Date.UTC(year, month, Number(parts[2])));
        if (!parts[3] && iso(date) < today) { year++; date.setUTCFullYear(year); }
        if (date.getUTCMonth() === month && date.getUTCDate() === Number(parts[2])) value = iso(date);
      }
    }
    if (value && !Number.isNaN(Date.parse(value + 'T00:00:00Z'))) found.push(value);
  }
  return found;
}

export function resolveStay(message: string, previous: Partial<Stay>, now = new Date()): Partial<Stay> {
  const today = now.toISOString().slice(0, 10); // Ghana hotel websites use UTC calendar dates.
  if (/\b(?:this|next) weekend\b/i.test(message)) {
    const saturday = (6 - now.getUTCDay() + 7) % 7 || 7;
    const checkIn = add(today, saturday + (/\bnext weekend\b/i.test(message) ? 7 : 0));
    return { checkIn, checkOut: add(checkIn, 2) };
  }
  const dates = datesIn(message, today);
  const duration = /\b(?:for|stay(?:ing)?|spend)\s+(\d{1,2}|one|two|three|four|five|six|seven)\s+nights?\b/i.exec(message);
  const nights = duration ? Number(numberWords[duration[1].toLowerCase()] || duration[1]) : null;
  const next = { checkIn: previous.checkIn || '', checkOut: previous.checkOut || '' };
  if (dates[0]) { next.checkIn = dates[0]; next.checkOut = dates[1] || ''; }
  if (nights && nights <= 90 && next.checkIn) next.checkOut = add(next.checkIn, nights);
  if (dates[1]) next.checkOut = dates[1];
  if (dates.length === 1 && previous.checkIn && !duration && (/\b(?:check\s*out|leav(?:e|ing)|depart(?:ure|ing)?|until)\b/i.test(message)
    || (!previous.checkOut && !/\b(?:arriv\w*|check\s*in|from|start\w*|instead)\b/i.test(message)))) {
    next.checkIn = previous.checkIn; next.checkOut = dates[0];
  }
  // "Check out Sunday" after an arrival further ahead means the Sunday after that arrival.
  if (next.checkIn && next.checkOut && next.checkOut <= next.checkIn && /\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.test(message)
    && !/\d{4}-\d\d-\d\d|\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b/i.test(message)) {
    while (next.checkOut <= next.checkIn) next.checkOut = add(next.checkOut, 7);
  }
  return next;
}
