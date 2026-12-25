// The sticker characters, drawn as SVG so they stay sharp on a projector.

const INK = '#2b2627';

/** mood: happy | sad | wow | wink */
function face(x, y, scale = 1, mood = 'happy', blush = '#f07f8a') {
  const eye = (cx) => `<circle cx="${cx}" cy="0" r="4.2" fill="${INK}"/><circle cx="${cx + 1.4}" cy="-1.5" r="1.4" fill="#fff"/>`;
  const line = `fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"`;
  const eyes = {
    happy: eye(-14) + eye(14),
    wow: eye(-14) + eye(14),
    wink: `${eye(-14)}<path d="M9 1q5-5 10 0" ${line}/>`,
    sad: `${eye(-14)}${eye(14)}<path d="M-20-8l8-3M20-8l-8-3" ${line}/>`,
  }[mood];
  const mouth = {
    happy: `<path d="M-5 5q5 6 10 0" ${line}/>`,
    wink: `<path d="M-6 5q6 8 12 0" ${line}/>`,
    wow: `<ellipse cx="0" cy="8" rx="3.4" ry="4.2" fill="${INK}"/>`,
    sad: `<path d="M-5 10q5-6 10 0" ${line}/>`,
  }[mood];
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <ellipse cx="-22" cy="8" rx="5.5" ry="4" fill="${blush}" opacity=".75"/><ellipse cx="22" cy="8" rx="5.5" ry="4" fill="${blush}" opacity=".75"/>
    ${eyes}${mouth}</g>`;
}

const outline = `stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"`;
const svg = (body, label) => (
  `<svg class="art" viewBox="0 0 120 120" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${body}</svg>`);

const DRAW = {
  rock: (mood) => `
    <path d="M10 82C8 60 26 27 56 23c30-3 52 26 54 54 1 20-16 25-50 25-32 0-48-4-50-20Z" fill="#b9b0ae" ${outline}/>
    <path d="M30 46q8-12 20-14" fill="none" stroke="#dcd6d4" stroke-width="6" stroke-linecap="round"/>
    <circle cx="92" cy="86" r="3" fill="#988e8c"/><circle cx="82" cy="92" r="2" fill="#988e8c"/>
    ${face(60, 66, 1.1, mood)}`,
  paper: (mood) => `
    <g transform="rotate(7 60 60)">
      <path d="M30 12h46l18 18v72a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6Z" fill="#fff1c7" ${outline}/>
      <path d="M76 12v13a5 5 0 0 0 5 5h13Z" fill="#f6dc95" ${outline}/>
      <path d="M38 88h42M38 97h28" stroke="#ecd9a0" stroke-width="4" stroke-linecap="round"/>
      ${face(59, 58, 1, mood)}
    </g>`,
  // Ink first, then colour, so the handles and body merge into one outline.
  scissors: (mood) => `
    <path d="M50 58 74 111q4 5 8 0 2-3 1-7L72 54Z" fill="#a9dcdb" ${outline}/>
    <path d="M70 58 46 111q-4 5-8 0-2-3-1-7L48 54Z" fill="#c9ebe9" ${outline}/>
    <g fill="none" stroke="${INK}" stroke-width="18"><circle cx="33" cy="25" r="14"/><circle cx="87" cy="25" r="14"/></g>
    <ellipse cx="60" cy="51" rx="27" ry="19" fill="${INK}"/>
    <g fill="none" stroke="#f4929b" stroke-width="9"><circle cx="33" cy="25" r="14"/><circle cx="87" cy="25" r="14"/></g>
    <ellipse cx="60" cy="51" rx="22.5" ry="14.5" fill="#f4929b"/>
    ${face(60, 49, 0.62, mood, '#d9606d')}`,
};

export const character = (action, mood = 'happy', label = '') => svg(DRAW[action](mood), label);

const AVATAR_COLORS = ['#f7a8af', '#a9dcdb', '#fbe3a1', '#cbc4c2', '#8accd0', '#ffcfb8'];
const AVATAR_SHAPES = [
  'M60 14c30 0 46 20 46 46s-18 46-46 46-46-20-46-46 16-46 46-46Z',
  'M34 16h52a18 18 0 0 1 18 18v52a18 18 0 0 1-18 18H34a18 18 0 0 1-18-18V34a18 18 0 0 1 18-18Z',
  'M12 80C10 56 30 20 60 18s50 36 48 62c-1 18-18 24-48 24S13 98 12 80Z',
  'M60 14c12 0 16 10 24 12 9 2 20 2 22 14 2 9-5 14-5 22 0 9 6 16 1 25-6 9-17 5-25 9-7 4-10 11-19 11s-12-8-19-11c-8-4-19 0-25-9-5-9 1-16 1-25 0-8-7-13-5-22 2-12 13-12 22-14 8-2 16-12 28-12Z',
];

export function avatar(n, mood) {
  const color = AVATAR_COLORS[n % AVATAR_COLORS.length];
  const shape = AVATAR_SHAPES[(n + Math.floor(n / 6)) % AVATAR_SHAPES.length];
  return svg(`<path d="${shape}" fill="${color}" ${outline}/>${face(60, 60, 1.15, mood ?? (n % 5 === 3 ? 'wink' : 'happy'))}`);
}

/** Stands in for a pick nobody may see yet. */
export const mystery = () => svg(`
  <path d="M24 18h72a10 10 0 0 1 10 10v64a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10V28a10 10 0 0 1 10-10Z" fill="#a9dcdb" ${outline}/>
  <text x="60" y="80" text-anchor="middle" font-size="62" font-family="Patrick Hand SC" fill="${INK}">?</text>`);

export const asleep = () => svg(`
  <path d="M24 18h72a10 10 0 0 1 10 10v64a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10V28a10 10 0 0 1 10-10Z" fill="#f3f0ef" stroke="#b9b0ae" stroke-width="4.5" stroke-dasharray="9 9"/>
  <text x="60" y="74" text-anchor="middle" font-size="38" font-family="Patrick Hand SC" fill="#857b79">zzz</text>`);

export const crown = () => svg(`
  <path d="M16 92 10 36l28 20L60 20l22 36 28-20-6 56Z" fill="#fbd56b" ${outline}/>
  <circle cx="60" cy="74" r="6" fill="#f4929b"/><circle cx="36" cy="77" r="4.5" fill="#a9dcdb"/><circle cx="84" cy="77" r="4.5" fill="#a9dcdb"/>`);

const mark = (won) => (won
  ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 5 5 9-12"/></svg>'
  : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>');

/** The row of boxes: a check for a win, a cross for a loss, blank if still to play. */
export function boxes(marks, total) {
  const cells = Array.from({ length: total }, (_, i) => {
    if (i >= marks.length) return '<i class="box"></i>';
    return `<i class="box ${marks[i] ? 'won' : 'lost'}">${mark(marks[i])}</i>`;
  });
  const won = marks.filter(Boolean).length;
  return `<span class="boxes" style="--total:${total}" role="img" aria-label="${won} won, ${marks.length - won} lost, best of ${total}">${cells.join('')}</span>`;
}
