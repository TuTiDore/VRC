const ornament = /[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}0-9\s'’&.!%_-]/gu;
const specs = /\ba hybrid\b|\b(vrchat|mermaid) avatars?\b|\b(pc|quest|vrcft|ft|sps|gogo|goloco|opti|femboy|unisex|limbscaler|nsfw|only)\b|\bface\s*tracking\b|\bgo\s?go\s?loco\b/gi;
const tidy = (text: string) => text.replace(ornament, " ").replace(/\s+/g, " ").replace(/^[\s\-._&]+|[\s\-._&]+$/g, "");

/** Storefront titles bury the avatar's name in specs and ornament, e.g. "♰Eris♰ FT SPS+GoLoco♰ PC ONLY". */
export function avatarName(title: string): string {
  const plain = title.normalize("NFKC");
  return tidy(plain.replace(/\([^)]*(\)|$)|\[[^\]]*(\]|$)/g, " ").replace(specs, " ")) || tidy(plain) || title;
}
