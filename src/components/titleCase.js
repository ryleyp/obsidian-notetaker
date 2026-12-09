// Display-only Title Case for labels that come from shared data, such as
// "Highest quality" or "Second opinion". Minor words stay lowercase unless
// they start the label.
const MINOR = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);

export function titleCase(text) {
  return String(text || "")
    .split(" ")
    .map((word, index) => {
      if (!word) return word;
      if (index > 0 && MINOR.has(word.toLowerCase())) return word.toLowerCase();
      return word[0].toUpperCase() + word.slice(1);
    })
    .join(" ");
}
