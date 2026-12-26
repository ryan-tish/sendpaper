// Ready-made postcard fronts (Ryan, 2026-12-26: "pick a template… similar to a card at a store"). Each is one
// picture in assets/templates: <id>.jpg (2400×1600, what prints) and <id>-s.jpg (720×480, the picker and the form's
// preview). An order uses one as a normal photo front: content.front_image_url = "/templates/<id>.jpg", layout photo,
// so the print, the order page and the admin need nothing new. The art is our own, drawn as SVG and rendered to JPG
// (sources: scratch scripts, not in the repo); 3:2, so they're offered at 4×6 and 6×9, not 6×11.
export type CardTemplate = { id: string; name: string; group: string; message: string };
export const TEMPLATES: CardTemplate[] = [
  { id: "thanks-eucalyptus", name: "Thank you, eucalyptus", group: "Thank you", message: "Thank you so much. It meant more than you know." },
  { id: "thanks-wildflowers", name: "Thanks a bunch", group: "Thank you", message: "You're the best. Thanks a bunch for everything." },
  { id: "thanks-leaves", name: "Thank you, simple", group: "Thank you", message: "Thank you so much. It meant more than you know." },
  { id: "birthday-balloons", name: "Happy Birthday, balloons", group: "Birthday", message: "Happy birthday! Hope your year is full of good things." },
  { id: "birthday-wish", name: "Make a wish", group: "Birthday", message: "Another trip around the sun. Make it a great one!" },
  { id: "birthday-confetti", name: "Happy Birthday, confetti", group: "Birthday", message: "Happy birthday! Hope your year is full of good things." },
  { id: "anniversary-peonies", name: "Happy Anniversary", group: "Love and anniversary", message: "Happy anniversary! Here's to many more years together." },
  { id: "love-you", name: "Love you", group: "Love and anniversary", message: "Just because. Love you more every day." },
  { id: "be-mine", name: "Be mine", group: "Love and anniversary", message: "Happy Valentine's Day to my favorite person." },
  { id: "christmas-cabin", name: "Merry Christmas", group: "Holidays", message: "Merry Christmas! Wishing you a cozy, happy holiday." },
  { id: "holidays-holly", name: "Happy Holidays", group: "Holidays", message: "Warm wishes for a wonderful holiday season." },
  { id: "new-year", name: "Happy New Year", group: "Holidays", message: "Happy New Year! Here's to a great year ahead." },
  { id: "congratulations", name: "Congratulations", group: "Congrats, baby and wedding", message: "Congratulations! You worked hard for this." },
  { id: "welcome-baby", name: "Welcome, little one", group: "Congrats, baby and wedding", message: "Congratulations on your new arrival! Sending so much love." },
  { id: "wedding-arch", name: "Happily ever after", group: "Congrats, baby and wedding", message: "Congratulations on your wedding! Wishing you a lifetime of happiness." },
  { id: "mothers-day", name: "Happy Mother's Day", group: "Mother's Day and Father's Day", message: "Happy Mother's Day! Thank you for everything you do." },
  { id: "fathers-day", name: "Happy Father's Day", group: "Mother's Day and Father's Day", message: "Happy Father's Day! Thank you for everything you do." },
  { id: "thinking-of-you", name: "Thinking of you", group: "Thinking of you", message: "Thinking of you and sending a big hug." },
  { id: "get-well", name: "Get well soon", group: "Thinking of you", message: "Get well soon! Rest up, we're thinking of you." },
  { id: "sympathy", name: "With deepest sympathy", group: "Thinking of you", message: "I'm so sorry for your loss. Thinking of you." },
];
export const TEMPLATE_IDS = new Set(TEMPLATES.map((t) => t.id));
export const templatePath = (id: string) => `/templates/${id}.jpg`;
// The template id behind a front image path, or null for an uploaded photo or an outside URL.
export const templateOf = (url: unknown) => {
  const m = typeof url === "string" ? /^\/templates\/([a-z0-9-]+)\.jpg$/.exec(url) : null;
  return m && TEMPLATE_IDS.has(m[1]) ? m[1] : null;
};
