// Inline SVG figures for articles (2026-11-24, Ryan's feedback on /certified-mail-labels: "include a photo of what
// the label is… what all the different sections are… label them"). These are OUR simplified drawings, not USPS's
// images: no rights question, labels stay crisp at any width, and the numbered callouts match the list under them.
// The barcodes are deliberately meaningless bar patterns (not an encoding) and every number is zeros, so a drawing
// can never be printed and used as a real label. Colours are fixed (it's a picture of paper), so it reads the same in
// dark mode. Text inside the SVG is decorative at phone widths; the meaning lives in the alt text, the caption and
// the numbered list in the article.

const G = "#0b8a4f"; // form green
const INK = "#1d2a22";
const MUTED = "#6b7a71";
const FONT = `font-family="Inter, 'Helvetica Neue', Arial, sans-serif"`;

// A fixed, meaningless bar pattern.
const PATTERN = [2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 1, 3, 2, 2, 1, 4, 1, 1, 2, 3, 1, 2, 1, 1, 3, 1, 2, 4, 1, 1];
function bars(from: number, to: number, draw: (at: number, size: number) => string) {
  let out = "", at = from, i = 0;
  while (at < to) {
    const bar = PATTERN[i % PATTERN.length]! * 1.3, gap = PATTERN[(i + 7) % PATTERN.length]! * 1.1;
    if (at + bar > to) break;
    out += draw(at, bar);
    at += bar + gap;
    i++;
  }
  return out;
}

const callout = (n: number, x: number, y: number) =>
  `<g><circle cx="${x}" cy="${y}" r="14" fill="#111" stroke="#fff" stroke-width="2.5"/><text x="${x}" y="${y + 5.5}" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">${n}</text></g>`;

const feeRow = (y: number, label: string, opts: { box?: boolean; bold?: boolean } = {}) =>
  `${opts.box ? `<rect x="196" y="${y - 8}" width="8" height="8" fill="#fff" stroke="${INK}" stroke-width="0.8"/>` : ""}
   <text x="${opts.box ? 210 : 196}" y="${y}" font-size="${opts.box ? 9.5 : 10.5}" ${opts.bold ? 'font-weight="700"' : ""} fill="${INK}">${label}</text>
   <text x="410" y="${y}" font-size="10.5" fill="${INK}">$</text><line x1="420" y1="${y + 1}" x2="468" y2="${y + 1}" stroke="${MUTED}" stroke-width="0.7"/>`;

const ZEROS = "0000 0000 0000 0000 0000 00";

export const PS3800_SVG = `<svg viewBox="0 0 680 340" xmlns="http://www.w3.org/2000/svg" ${FONT} role="img" aria-labelledby="ps3800-t">
<title id="ps3800-t">Labeled drawing of PS Form 3800, the Certified Mail receipt</title>
<rect x="1" y="1" width="678" height="338" rx="6" fill="#fff" stroke="#c9d3cd"/>
<text transform="translate(20 170) rotate(-90)" text-anchor="middle" font-size="10.5" letter-spacing="1.5" fill="${MUTED}">${ZEROS}</text>
<rect x="32" y="16" width="64" height="308" fill="${G}"/>
<text transform="translate(40.5 170) rotate(-90)" text-anchor="middle" font-size="6" font-weight="700" fill="#fff">PLACE STICKER AT TOP OF ENVELOPE TO THE RIGHT</text>
<text transform="translate(48.5 170) rotate(-90)" text-anchor="middle" font-size="6" font-weight="700" fill="#fff">OF THE RETURN ADDRESS, FOLD AT DOTTED LINE</text>
<line x1="54" y1="19" x2="54" y2="321" stroke="#fff" stroke-width="1.1" stroke-dasharray="4 3"/>
<text transform="translate(84 178) rotate(-90)" text-anchor="middle" font-size="22" font-weight="800" letter-spacing="1" fill="#fff">CERTIFIED MAIL</text>
${bars(58, 316, (y, h) => `<rect x="104" y="${y.toFixed(1)}" width="42" height="${h.toFixed(1)}" fill="#111"/>`)}
<line x1="156" y1="10" x2="156" y2="330" stroke="#9aa5a0" stroke-width="1.2" stroke-dasharray="6 4"/>
<text transform="translate(172 170) rotate(-90)" text-anchor="middle" font-size="10.5" letter-spacing="1.5" fill="${MUTED}">${ZEROS}</text>
<rect x="186" y="16" width="480" height="58" fill="${G}"/>
<text x="198" y="34" font-size="11.5" fill="#fff">U.S. Postal Service™</text>
<text x="198" y="56" font-size="20" font-weight="800" fill="#fff">CERTIFIED MAIL® RECEIPT</text>
<text x="198" y="69" font-size="10" font-style="italic" font-weight="600" fill="#fff">Domestic Mail Only</text>
<rect x="186" y="78" width="480" height="16" fill="${G}"/>
<text x="198" y="90" font-size="9.5" font-weight="700" fill="#fff">For delivery information, visit our website at www.usps.com®.</text>
<rect x="186" y="98" width="320" height="150" fill="none" stroke="${G}"/>
${feeRow(114, "Certified Mail Fee")}
<text x="196" y="131" font-size="9.5" font-weight="700" fill="${INK}">Extra Services &amp; Fees <tspan font-weight="400">(check box, add fee as appropriate)</tspan></text>
${feeRow(146, "Return Receipt (hardcopy)", { box: true })}
${feeRow(159, "Return Receipt (electronic)", { box: true })}
${feeRow(172, "Certified Mail Restricted Delivery", { box: true })}
${feeRow(185, "Adult Signature Required", { box: true })}
${feeRow(198, "Adult Signature Restricted Delivery", { box: true })}
${feeRow(220, "Postage")}
${feeRow(240, "Total Postage and Fees", { bold: true })}
<rect x="516" y="98" width="150" height="150" fill="none" stroke="${G}"/>
<circle cx="591" cy="176" r="46" fill="none" stroke="#a9bfb2" stroke-width="1.2" stroke-dasharray="5 4"/>
<text x="591" y="173" text-anchor="middle" font-size="11" fill="${MUTED}">Postmark</text>
<text x="591" y="187" text-anchor="middle" font-size="11" fill="${MUTED}">Here</text>
<rect x="186" y="252" width="480" height="62" fill="none" stroke="${G}"/>
<text x="196" y="266" font-size="9.5" fill="${INK}">Sent To</text><line x1="240" y1="268" x2="600" y2="268" stroke="${MUTED}" stroke-width="0.7"/>
<text x="196" y="285" font-size="9.5" fill="${INK}">Street and Apt. No., or PO Box No.</text><line x1="368" y1="287" x2="600" y2="287" stroke="${MUTED}" stroke-width="0.7"/>
<text x="196" y="304" font-size="9.5" fill="${INK}">City, State, ZIP+4®</text><line x1="296" y1="306" x2="600" y2="306" stroke="${MUTED}" stroke-width="0.7"/>
<rect x="186" y="318" width="480" height="14" fill="${G}"/>
<text x="194" y="328.5" font-size="8.5" font-weight="700" fill="#fff">PS Form 3800, January 2023</text>
<text x="658" y="328.5" text-anchor="end" font-size="8.5" font-weight="700" fill="#fff">See Reverse for Instructions</text>
${callout(1, 76, 36)}${callout(2, 125, 36)}${callout(3, 644, 45)}${callout(4, 489, 114)}${callout(5, 648, 114)}${callout(6, 636, 285)}
</svg>`;

export const ENVELOPE_SVG = `<svg viewBox="0 0 680 300" xmlns="http://www.w3.org/2000/svg" ${FONT} role="img" aria-labelledby="env-t">
<title id="env-t">Drawing of a letter envelope showing where the Certified Mail sticker goes</title>
<rect x="20" y="20" width="640" height="260" rx="4" fill="#fbfaf6" stroke="#c9d3cd" stroke-width="1.5"/>
<text x="44" y="52" font-size="13" fill="${INK}">YOUR NAME</text>
<text x="44" y="70" font-size="13" fill="${INK}">YOUR STREET ADDRESS</text>
<text x="44" y="88" font-size="13" fill="${INK}">CITY ST ZIP</text>
<rect x="268" y="34" width="232" height="72" fill="#fff" stroke="#c9d3cd"/>
<rect x="268" y="34" width="232" height="22" fill="${G}"/>
<text x="384" y="50" text-anchor="middle" font-size="14" font-weight="800" letter-spacing="1" fill="#fff">CERTIFIED MAIL</text>
${bars(278, 490, (x, w) => `<rect x="${x.toFixed(1)}" y="60" width="${w.toFixed(1)}" height="28" fill="#111"/>`)}
<text x="384" y="101" text-anchor="middle" font-size="9.5" letter-spacing="1.5" fill="${MUTED}">${ZEROS}</text>
<rect x="584" y="34" width="56" height="64" fill="#f1efe8" stroke="#b9b4a5" stroke-dasharray="3 3"/>
<text x="612" y="70" text-anchor="middle" font-size="9.5" fill="${MUTED}">POSTAGE</text>
<text x="268" y="176" font-size="15" fill="${INK}">RECIPIENT NAME</text>
<text x="268" y="198" font-size="15" fill="${INK}">STREET ADDRESS</text>
<text x="268" y="220" font-size="15" fill="${INK}">CITY ST ZIP+4</text>
${callout(1, 268, 34)}
<path d="M384 116 L384 150" stroke="${INK}" stroke-width="1.4" stroke-dasharray="3 3"/>
<path d="M378 144 L384 154 L390 144" fill="none" stroke="${INK}" stroke-width="1.4"/>
</svg>`;

// A certified letter with a return receipt, front and back (2026-11-28, /how-to-send-certified-mail). Callout numbers
// match that article's numbered steps: 1 addresses, 3 return receipt (endorsement on the front, green card on the
// back), 4 the Certified Mail sticker, 5 postage. Placement per DMM 503 3.2.1: sticker above the delivery address and
// right of the return address; "Return Receipt Requested" near it on the address side; the green card on the back of
// a small envelope. The green card is a labeled block, not a drawing of PS Form 3811's fields (no reference on file).
export const CERTIFIED_LETTER_SVG = `<svg viewBox="0 0 680 446" xmlns="http://www.w3.org/2000/svg" ${FONT} role="img" aria-labelledby="crl-t">
<title id="crl-t">Drawing of the front and back of a certified letter with a return receipt</title>
<text x="20" y="13" font-size="11" font-weight="700" letter-spacing="1.5" fill="${MUTED}">FRONT</text>
<g transform="translate(0 6)">
<rect x="20" y="14" width="640" height="250" rx="4" fill="#fbfaf6" stroke="#c9d3cd" stroke-width="1.5"/>
<text x="44" y="46" font-size="13" fill="${INK}">YOUR NAME</text>
<text x="44" y="64" font-size="13" fill="${INK}">YOUR STREET ADDRESS</text>
<text x="44" y="82" font-size="13" fill="${INK}">CITY ST ZIP</text>
<rect x="268" y="28" width="232" height="72" fill="#fff" stroke="#c9d3cd"/>
<rect x="268" y="28" width="232" height="22" fill="${G}"/>
<text x="384" y="44" text-anchor="middle" font-size="14" font-weight="800" letter-spacing="1" fill="#fff">CERTIFIED MAIL</text>
${bars(278, 490, (x, w) => `<rect x="${x.toFixed(1)}" y="54" width="${w.toFixed(1)}" height="28" fill="#111"/>`)}
<text x="384" y="95" text-anchor="middle" font-size="9.5" letter-spacing="1.5" fill="${MUTED}">${ZEROS}</text>
<text x="384" y="124" text-anchor="middle" font-size="12.5" font-weight="700" letter-spacing="0.5" fill="${INK}">RETURN RECEIPT REQUESTED</text>
<rect x="584" y="28" width="56" height="64" fill="#f1efe8" stroke="#b9b4a5" stroke-dasharray="3 3"/>
<text x="612" y="64" text-anchor="middle" font-size="9.5" fill="${MUTED}">POSTAGE</text>
<text x="268" y="184" font-size="15" fill="${INK}">RECIPIENT NAME</text>
<text x="268" y="206" font-size="15" fill="${INK}">STREET ADDRESS</text>
<text x="268" y="228" font-size="15" fill="${INK}">CITY ST ZIP+4</text>
${callout(1, 246, 178)}${callout(3, 266, 120)}${callout(4, 268, 28)}${callout(5, 640, 28)}
</g>
<text x="20" y="303" font-size="11" font-weight="700" letter-spacing="1.5" fill="${MUTED}">BACK</text>
<g transform="translate(0 312)">
<rect x="20" y="0" width="640" height="126" rx="4" fill="#fbfaf6" stroke="#c9d3cd" stroke-width="1.5"/>
<path d="M20 0 L340 74 L660 0" fill="none" stroke="#d9d5c8" stroke-width="1.5"/>
<rect x="246" y="30" width="188" height="78" rx="3" fill="#cfe8d6" stroke="${G}" stroke-width="1.2"/>
<text x="340" y="64" text-anchor="middle" font-size="13" font-weight="800" letter-spacing="0.5" fill="${G}">GREEN CARD</text>
<text x="340" y="84" text-anchor="middle" font-size="11" fill="${INK}">PS Form 3811</text>
${callout(3, 246, 30)}
</g>
</svg>`;

// PS Form 3817, Certificate of Mailing (April 2007 layout, checked against about.usps.com/forms/ps3817.pdf on
// 2026-12-25): From and To lines on the left; on the right, a box for the fee stamps and the Postmark Here box.
// The form has no barcode or number; the address lines are grey placeholder bars, so nothing here is fillable.
const addrLines = (y: number) =>
  [0, 1, 2, 3].map((i) => `<line x1="70" y1="${y + i * 26}" x2="470" y2="${y + i * 26}" stroke="${INK}" stroke-width="1"/>`).join("");
const placeholder = (y: number, widths: number[]) =>
  widths.map((w, i) => `<rect x="78" y="${y + i * 26 - 11}" width="${w}" height="7" rx="3.5" fill="#d5ddd8"/>`).join("");

export const PS3817_SVG = `<svg viewBox="0 0 680 360" xmlns="http://www.w3.org/2000/svg" ${FONT} role="img" aria-labelledby="ps3817-t">
<title id="ps3817-t">Labeled drawing of PS Form 3817, the USPS Certificate of Mailing</title>
<rect x="1" y="1" width="678" height="358" rx="6" fill="#fff" stroke="#c9d3cd"/>
<text x="24" y="38" font-size="12" font-weight="700" letter-spacing="0.5" fill="${INK}">U.S. POSTAL SERVICE</text>
<text x="490" y="34" text-anchor="end" font-size="21" font-weight="800" fill="${INK}">Certificate Of</text>
<text x="490" y="57" text-anchor="end" font-size="21" font-weight="800" fill="${INK}">Mailing</text>
<line x1="24" y1="64" x2="490" y2="64" stroke="${INK}" stroke-width="1.6"/>
<text x="24" y="80" font-size="9.5" fill="${INK}">This Certificate of Mailing provides evidence that mail has been presented to USPS for mailing.</text>
<text x="24" y="93" font-size="9.5" fill="${INK}">This form may be used for domestic and international mail.</text>
<text x="24" y="112" font-size="10" font-weight="700" fill="${INK}">From:</text>
${addrLines(130)}${placeholder(130, [150, 190, 130, 110])}
<rect x="110" y="196" width="310" height="20" rx="3" fill="#b3261e"/><text x="265" y="210" text-anchor="middle" font-size="10" font-weight="800" letter-spacing="0.6" fill="#fff">ILLUSTRATION · NOT A USPS FORM</text>
<line x1="24" y1="222" x2="500" y2="222" stroke="${INK}" stroke-width="2"/>
<text x="24" y="240" font-size="10" font-weight="700" fill="${INK}">To:</text>
${addrLines(256)}${placeholder(256, [140, 200, 150, 120])}
<line x1="24" y1="336" x2="500" y2="336" stroke="${INK}" stroke-width="2"/>
<text x="24" y="351" font-size="9" fill="${MUTED}">PS Form 3817, April 2007 (illustration)</text>
<rect x="516" y="18" width="146" height="190" fill="none" stroke="#a9bfb2" stroke-width="1.2" stroke-dasharray="5 4"/>
<text x="589" y="40" text-anchor="middle" font-size="9.5" fill="${MUTED}">To pay fee, affix stamps</text>
<text x="589" y="53" text-anchor="middle" font-size="9.5" fill="${MUTED}">or meter postage here.</text>
<rect x="548" y="74" width="40" height="48" fill="#e8efe9" stroke="${MUTED}" stroke-width="0.8" stroke-dasharray="2 2"/>
<rect x="594" y="74" width="40" height="48" fill="#e8efe9" stroke="${MUTED}" stroke-width="0.8" stroke-dasharray="2 2"/>
<text x="589" y="238" text-anchor="middle" font-size="11" fill="${MUTED}">Postmark Here</text>
<circle cx="589" cy="292" r="44" fill="none" stroke="#a9bfb2" stroke-width="1.2" stroke-dasharray="5 4"/>
${callout(1, 46, 150)}${callout(2, 46, 276)}${callout(3, 648, 100)}${callout(4, 648, 292)}
</svg>`;

// The Sunday rule, drawn from USPS's own example (2026-12-27, /how-long-does-first-class-mail-take): a letter with a
// 3-day service standard mailed on Friday is expected Monday; mailed on Saturday, the Sunday isn't counted and it is
// expected Wednesday (usps.com/service-standards). Six day columns, two rows.
const DAYS = ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed"];
type DayCell = "mailed" | "skip" | "due" | number | null;
const dayCell = (col: number, y: number, c: DayCell) => {
  const x = 184 + col * 80, mid = x + 36;
  if (c === null) return `<rect x="${x}" y="${y}" width="72" height="60" rx="6" fill="none" stroke="#e3e8e4" stroke-width="1.2"/>`;
  if (c === "mailed") return `<rect x="${x}" y="${y}" width="72" height="60" rx="6" fill="${INK}"/><text x="${mid}" y="${y + 36}" text-anchor="middle" font-size="14" font-weight="600" fill="#fff">Mailed</text>`;
  if (c === "skip") return `<rect x="${x}" y="${y}" width="72" height="60" rx="6" fill="#f1efe8" stroke="#b9b4a5" stroke-width="1.2" stroke-dasharray="4 3"/><text x="${mid}" y="${y + 29}" text-anchor="middle" font-size="12" fill="${MUTED}">Not</text><text x="${mid}" y="${y + 45}" text-anchor="middle" font-size="12" fill="${MUTED}">counted</text>`;
  if (c === "due") return `<rect x="${x}" y="${y}" width="72" height="60" rx="6" fill="${G}"/><text x="${mid}" y="${y + 28}" text-anchor="middle" font-size="12" fill="#fff">Day 3</text><text x="${mid}" y="${y + 46}" text-anchor="middle" font-size="14" font-weight="600" fill="#fff">Expected</text>`;
  return `<rect x="${x}" y="${y}" width="72" height="60" rx="6" fill="#fff" stroke="#c9d3cd" stroke-width="1.5"/><text x="${mid}" y="${y + 36}" text-anchor="middle" font-size="14" fill="${INK}">Day ${c}</text>`;
};
const dayRow = (y: number, l1: string, l2: string, cells: DayCell[]) =>
  `<text x="24" y="${y + 27}" font-size="15" font-weight="600" fill="${INK}">${l1}</text><text x="24" y="${y + 46}" font-size="12.5" fill="${MUTED}">${l2}</text>${cells.map((c, i) => dayCell(i, y, c)).join("")}`;

export const SUNDAY_RULE_SVG = `<svg viewBox="0 0 680 290" xmlns="http://www.w3.org/2000/svg" ${FONT} role="img" aria-labelledby="sun-t">
<title id="sun-t">Chart of when a letter with a 3-day USPS delivery standard is expected, mailed on Friday and on Saturday</title>
<rect x="1" y="1" width="678" height="288" rx="8" fill="#fbfaf6" stroke="#c9d3cd" stroke-width="1.5"/>
<text x="24" y="36" font-size="15" font-weight="600" fill="${INK}">A letter with a 3-day USPS standard</text>
${DAYS.map((d, i) => `<text x="${220 + i * 80}" y="72" text-anchor="middle" font-size="13" font-weight="600" letter-spacing="1" fill="${d === "Sun" ? "#a2543a" : MUTED}">${d.toUpperCase()}</text>`).join("")}
${dayRow(88, "Mailed Friday", "Sunday counts", ["mailed", 1, 2, "due", null, null])}
${dayRow(168, "Mailed Saturday", "Sunday is skipped", [null, "mailed", "skip", 1, 2, "due"])}
<text x="24" y="264" font-size="12.5" fill="${MUTED}">The same goes for a holiday when you mail the day before it.</text>
</svg>`;

// A letter posted to the USA from another country (/send-a-letter-to-the-us-from-abroad). Callouts match the numbered
// list there. Layout per usps.com/ship/letters.htm and Pub 28 (caps, no commas). The address is made up.
export const US_ADDRESS_SVG = `<svg viewBox="0 0 680 320" xmlns="http://www.w3.org/2000/svg" ${FONT} role="img" aria-labelledby="usa-t">
<title id="usa-t">Drawing of an envelope addressed to the USA, with each address line numbered</title>
<rect x="20" y="20" width="640" height="280" rx="4" fill="#fbfaf6" stroke="#c9d3cd" stroke-width="1.5"/>
<text x="44" y="52" font-size="13" fill="${INK}">YOUR NAME</text>
<text x="44" y="70" font-size="13" fill="${INK}">YOUR ADDRESS</text>
<text x="44" y="88" font-size="13" fill="${INK}">YOUR COUNTRY</text>
<rect x="584" y="34" width="56" height="64" fill="#f1efe8" stroke="#b9b4a5" stroke-dasharray="3 3"/>
<text x="612" y="70" text-anchor="middle" font-size="9.5" fill="${MUTED}">STAMP</text>
${["JANE SAMPLE", "123 MAIN ST APT 4", "ANYTOWN NY 00000", "USA"].map((l, i) => `<text x="270" y="${160 + i * 34}" font-size="18" fill="${INK}">${l}</text>${callout(i + 1, 240, 154 + i * 34)}`).join("\n")}
</svg>`;

// Weight of a letter by number of sheets (2026-12-30, /how-many-pages-can-you-mail-with-one-stamp). OUR calculation,
// not a USPS table: a ream of 500 letter-size sheets of "20 lb" paper weighs 5 pounds, so one sheet is 0.16 oz (24 lb:
// 0.192, 32 lb: 0.256); a #10 envelope is estimated at 0.2 oz from its size and 24 lb paper. The article's table uses
// the same numbers through letterOz(), so the chart and the table can't disagree. Chart colours: dataviz default
// palette slot 1 (blue) for paper, a neutral grey for the envelope; every bar carries its value as text.
export const ENVELOPE_OZ = 0.2;
export const SHEET_OZ: Record<20 | 24 | 32, number> = { 20: 0.16, 24: 0.192, 32: 0.256 };
export const letterOz = (sheets: number, lb: 20 | 24 | 32 = 20) => Math.round((ENVELOPE_OZ + sheets * SHEET_OZ[lb]) * 1000) / 1000;

const WX = 118, WPX = 250; // x of 0 oz, pixels per ounce
const wRow = (n: number, i: number) => {
  const y = 92 + i * 34, env = ENVELOPE_OZ * WPX, paper = n * SHEET_OZ[20] * WPX, oz = letterOz(n);
  return `<text x="${WX - 12}" y="${y + 16}" text-anchor="end" font-size="13" fill="#191919">${n} ${n === 1 ? "sheet" : "sheets"}</text>
<rect x="${WX}" y="${y}" width="${env - 2}" height="22" fill="#b4b4b4"/>
<path d="M${WX + env} ${y} h${paper - 4} a4 4 0 0 1 4 4 v14 a4 4 0 0 1 -4 4 h-${paper - 4} z" fill="#257de0"/>
${n === 1
    ? `<text x="${WX + env + paper + 8}" y="${y + 16}" font-size="13" font-weight="600" fill="#191919">${oz.toFixed(2)} oz</text>`
    : `<text x="${WX + env + paper - 8}" y="${y + 16}" text-anchor="end" font-size="13" font-weight="600" fill="#ffffff">${oz.toFixed(2)} oz</text>`}`;
};
export const LETTER_WEIGHT_SVG = `<svg viewBox="0 0 680 420" xmlns="http://www.w3.org/2000/svg" ${FONT} role="img" aria-labelledby="lw-t">
<title id="lw-t">Chart: weight of a letter by number of sheets of 20 lb printer paper in a number 10 envelope</title>
<rect width="680" height="420" fill="#ffffff"/>
<text x="24" y="30" font-size="16" font-weight="600" fill="#191919">How much a letter weighs, by number of sheets</text>
<text x="24" y="50" font-size="12.5" fill="#666666">Ordinary 20 lb printer paper in a business (#10) envelope</text>
<rect x="${WX}" y="76" width="${WPX}" height="282" fill="#f3f7fd"/>
<line x1="${WX + WPX}" y1="66" x2="${WX + WPX}" y2="358" stroke="#191919" stroke-width="1.5" stroke-dasharray="5 4"/>
<line x1="${WX + 2 * WPX}" y1="66" x2="${WX + 2 * WPX}" y2="358" stroke="#8a8a8a" stroke-width="1.2" stroke-dasharray="5 4"/>
<text x="${WX + WPX - 8}" y="72" text-anchor="end" font-size="12.5" font-weight="600" fill="#191919">1 oz: one stamp covers up to here</text>
<text x="${WX + 2 * WPX - 8}" y="72" text-anchor="end" font-size="12.5" fill="#666666">2 oz</text>
${[1, 2, 3, 4, 5, 6, 7, 8].map(wRow).join("\n")}
<rect x="${WX}" y="376" width="14" height="14" fill="#b4b4b4"/><text x="${WX + 22}" y="388" font-size="12.5" fill="#191919">Envelope (about 0.2 oz)</text>
<rect x="${WX + 190}" y="376" width="14" height="14" rx="3" fill="#257de0"/><text x="${WX + 212}" y="388" font-size="12.5" fill="#191919">Paper (0.16 oz a sheet)</text>
<text x="24" y="410" font-size="11.5" fill="#666666">Calculated by Sendpaper from standard paper weights. Weigh your own letter when it's close. sendmypaper.com</text>
</svg>`;
