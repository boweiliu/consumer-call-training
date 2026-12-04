const BANK_PHRASES = {
  menu: [["credit card", "dispute", "billing", "charged twice", "duplicate"], ["account", "general"]],
  clarify: [["transaction", "billing", "charged twice", "duplicate", "recent purchase"]],
  verify: [["4242", "42 42", "four two four two", "forty two forty two"], ["moment", "find my card", "look for", "second", "wait"]],
  details: [["harbor books", "november 16", "november sixteenth", "38 40", "38 dollars", "both posted", "talked to the merchant", "called the shop", "called the merchant"], ["refund", "charged twice", "double charged", "duplicated"]],
  transfer: [["call drops", "disconnect", "way back", "reach them", "call back", "callback", "direct number", "phone number"], ["transfer", "connect", "put me through"]],
  dropped: [["disputes", "duplicate charge", "billing dispute", "transfer", "connect"]],
  followup: [["receipt", "case number", "reference number", "check back", "follow up", "hear back", "send", "when should"], ["thank", "thanks", "everything", "goodbye", "bye", "all"]],
};

const STOP = new Set("i me my we you your they them the a an to of in is was were it that this and of on for with be how what when who could can please would should so say tell thank have has had get got am are do did does there will about then if or".split(" "));
const normalize = (value) => value.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g," ").trim();
const tokens = (value) => new Set(normalize(value).split(" ").filter((word) => word && !STOP.has(word)));

export function chooseSpokenReply(scene, text, bankStage) {
  const plain = normalize(text);
  const spoken = tokens(text);
  if (!plain) return null;
  const words = " " + plain + " ";
  const ranked = scene.choices.map(([label, , , aliases], index) => {
    if (normalize(label) === plain) return {index, score:1000};
    const hints = aliases || BANK_PHRASES[bankStage]?.[index] || [];
    const useful = tokens(label);
    const overlap = [...useful].filter((word) => spoken.has(word)).length;
    const hits = hints.filter((hint) => words.includes(" " + normalize(hint) + " "));
    const score = hits.length
      ? (index === 0 && bankStage === "transfer" ? 9 : 5) + Math.min(hits.length, 3) + overlap / 10
      : overlap >= Math.min(2, useful.size) && overlap > 0 ? 2 * overlap / Math.max(useful.size, 1) : 0;
    return {index, score};
  }).sort((a,b) => b.score - a.score);
  const top = ranked[0];
  if (!top?.score || (ranked[1] && top.score - ranked[1].score < 0.18)) return null;
  return scene.choices[top.index];
}
