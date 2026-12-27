// How big the message on a postcard's back prints (Ryan, 2026-12-26: "the text should map the actual size"). One rule
// for the print (fulfill.ts), the order page's preview (render.ts) and the form's live preview (send.ts, which gets
// this function's source through toString(), so keep it plain: no imports, no type-only syntax inside the body).
// The text is as large as fits the message box: a short note prints big, a long one smaller, and one that would not
// fit at the smallest readable size is refused instead of being cut off (the old fixed 18px cut long notes).
// Widths are each character's advance at 1000px in the print fonts (Caveat 500, Source Serif 4 400, Inter 400),
// measured in Chrome (the serif at 11px, its widest: it has optical sizes and runs wider when small); a character not listed counts as 1.2em. Wrapping is simulated like the browser's: break at
// spaces, and inside a word only when the word alone is wider than the line.
export const FIT_CHARS = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u00a1\u00a2\u00a3\u00a4\u00a5\u00a6\u00a7\u00a8\u00a9\u00aa\u00ab\u00ac\u00ad\u00ae\u00af\u00b0\u00b1\u00b2\u00b3\u00b4\u00b5\u00b6\u00b7\u00b8\u00b9\u00ba\u00bb\u00bc\u00bd\u00be\u00bf\u00c0\u00c1\u00c2\u00c3\u00c4\u00c5\u00c6\u00c7\u00c8\u00c9\u00ca\u00cb\u00cc\u00cd\u00ce\u00cf\u00d0\u00d1\u00d2\u00d3\u00d4\u00d5\u00d6\u00d7\u00d8\u00d9\u00da\u00db\u00dc\u00dd\u00de\u00df\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5\u00e6\u00e7\u00e8\u00e9\u00ea\u00eb\u00ec\u00ed\u00ee\u00ef\u00f0\u00f1\u00f2\u00f3\u00f4\u00f5\u00f6\u00f7\u00f8\u00f9\u00fa\u00fb\u00fc\u00fd\u00fe\u00ff\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u2022\u20ac";
export const FIT_WIDTHS: Record<string, number[]> = {
  handwriting: [242, 210, 237, 559, 450, 600, 564, 117, 330, 330, 363, 446, 198, 326, 198, 330, 450, 450, 450, 450, 450, 445, 457, 449, 450, 446, 198, 198, 446, 446, 446, 374, 643, 505, 521, 474, 581, 531, 458, 489, 567, 403, 309, 501, 426, 723, 606, 499, 465, 499, 539, 489, 458, 482, 490, 720, 524, 504, 522, 330, 330, 330, 446, 446, 353, 440, 438, 358, 396, 328, 294, 358, 467, 190, 207, 368, 172, 563, 453, 356, 378, 377, 360, 344, 331, 370, 331, 517, 343, 341, 315, 330, 330, 330, 446, 210, 450, 450, 450, 450, 330, 385, 353, 496, 350, 646, 465, 0, 496, 353, 283, 446, 320, 320, 353, 370, 424, 187, 353, 320, 283, 708, 800, 800, 800, 374, 505, 505, 505, 505, 505, 505, 784, 482, 548, 548, 548, 548, 403, 403, 403, 403, 578, 566, 499, 499, 499, 499, 499, 446, 496, 482, 482, 482, 482, 504, 472, 398, 440, 440, 440, 440, 440, 440, 574, 358, 328, 328, 328, 328, 187, 187, 187, 187, 349, 453, 356, 356, 356, 356, 356, 446, 353, 370, 370, 370, 370, 341, 378, 341, 117, 117, 267, 267, 446, 566, 594, 187, 450],
  serif: [238, 288, 394, 525, 527, 958, 732, 181, 373, 373, 468, 536, 303, 324, 303, 346, 544, 544, 544, 544, 544, 544, 544, 544, 544, 544, 303, 303, 536, 536, 536, 413, 833, 736, 664, 677, 754, 655, 628, 744, 827, 378, 385, 731, 629, 952, 784, 753, 636, 753, 709, 560, 646, 773, 727, 1027, 684, 683, 603, 343, 346, 343, 536, 515, 400, 556, 639, 536, 637, 545, 376, 577, 660, 345, 315, 617, 345, 981, 662, 593, 641, 622, 472, 481, 375, 650, 615, 872, 591, 623, 507, 367, 289, 367, 536, 288, 527, 528, 501, 527, 289, 495, 400, 756, 389, 567, 536, 0, 460, 400, 352, 536, 387, 387, 400, 640, 600, 303, 400, 387, 412, 567, 928, 958, 928, 413, 736, 736, 736, 736, 736, 736, 974, 677, 655, 655, 655, 655, 378, 378, 378, 378, 754, 784, 753, 753, 753, 753, 753, 536, 753, 773, 773, 773, 773, 683, 630, 649, 556, 556, 556, 556, 556, 556, 848, 536, 545, 545, 545, 545, 345, 345, 345, 345, 575, 662, 593, 593, 593, 593, 593, 536, 593, 650, 650, 650, 650, 623, 634, 623, 232, 232, 452, 452, 515, 815, 829, 304, 527],
  sans: [281, 288, 466, 633, 642, 982, 644, 300, 365, 365, 501, 662, 288, 460, 288, 360, 631, 407, 610, 618, 646, 593, 620, 566, 619, 620, 288, 302, 662, 662, 662, 511, 966, 690, 654, 730, 722, 601, 590, 746, 743, 269, 571, 672, 565, 903, 753, 765, 639, 765, 644, 642, 646, 744, 690, 985, 682, 679, 629, 365, 360, 365, 471, 456, 323, 562, 612, 571, 612, 583, 370, 613, 591, 242, 242, 549, 242, 876, 591, 600, 612, 612, 376, 528, 327, 591, 562, 818, 546, 562, 552, 426, 333, 426, 662, 288, 571, 611, 725, 550, 270, 568, 591, 914, 454, 583, 662, 0, 666, 478, 456, 662, 442, 446, 323, 586, 603, 288, 268, 304, 482, 583, 802, 847, 882, 511, 690, 690, 690, 690, 690, 690, 994, 730, 601, 601, 601, 601, 269, 269, 269, 269, 735, 753, 765, 765, 765, 765, 765, 662, 765, 744, 744, 744, 744, 679, 636, 616, 562, 562, 562, 562, 562, 562, 917, 571, 583, 583, 583, 583, 242, 242, 242, 242, 583, 591, 600, 600, 600, 600, 600, 662, 600, 591, 591, 591, 591, 562, 612, 562, 261, 261, 440, 440, 500, 1000, 864, 563, 667],
};
export type MessageFit = { px: number; lineHeight: number; fits: boolean; lines: number; boxW: number; boxH: number; left: number; top: number };

// w, h: the card's trim size in inches (6×4, 9×6, 11×6). Sizes are CSS px at 96 per inch, as the print page uses.
// left/top are the box's offset from the TRIM edge in inches (the print adds the 0.125in bleed).
export function fitMessage(text: any, font: any, w: any, h: any, chars: any, widths: any): MessageFit {
  var hand = font !== "serif" && font !== "sans", big = h >= 6;
  var table = widths[hand ? "handwriting" : font], lineHeight = hand ? 1.3 : 1.45;
  var boxWin = (w + 0.25) / 2 - 0.55, boxHin = h + 0.25 - 0.8;
  var boxW = boxWin * 96, boxH = boxHin * 96;
  var max = hand ? (big ? 40 : 30) : big ? 26 : 20, min = hand ? 15 : 11;
  var adv = function (ch: any) { var i = chars.indexOf(ch); return (i < 0 ? 1200 : table[i]) / 1000; };
  var count = function (px: any) {
    var limit = (boxW * 0.96) / px, lines = 0, paras = String(text || "").split(String.fromCharCode(10));
    for (var p = 0; p < paras.length; p++) {
      var words = paras[p].split(" "), x = 0; lines++;
      for (var k = 0; k < words.length; k++) {
        var word = words[k], ww = 0;
        for (var c = 0; c < word.length; c++) ww += adv(word[c]);
        var space = k > 0 ? adv(" ") : 0;
        if (x + space + ww <= limit) { x += space + ww; continue; }
        if (ww <= limit) { lines++; x = ww; continue; }
        // A word wider than the line breaks wherever it has to.
        if (x > 0) { lines++; x = 0; }
        for (var d = 0; d < word.length; d++) { var a = adv(word[d]); if (x + a > limit && x > 0) { lines++; x = 0; } x += a; }
      }
    }
    return lines;
  };
  var px = max, lines = count(px);
  while (px > min && lines * lineHeight * px > boxH) { px -= 0.5; lines = count(px); }
  return { px: px, lineHeight: lineHeight, fits: lines * lineHeight * px <= boxH, lines: lines, boxW: boxWin, boxH: boxHin, left: 0.275, top: 0.275 };
}
export const fitFor = (text: string, font: string | undefined, w: number, h: number) => fitMessage(text, font ?? "handwriting", w, h, FIT_CHARS, FIT_WIDTHS);
