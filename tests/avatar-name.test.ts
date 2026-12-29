import assert from "node:assert/strict";
import { test } from "node:test";
import { avatarName } from "../src/lib/avatar-name.js";

test("avatar names drop specs and ornament but never end up empty", () => {
  for (const [title, name] of [
    ["♰Eris♰ FT SPS+GoLoco♰ PC ONLY", "Eris"],
    ["Wolfram - VRChat Avatar (PC ONLY)", "Wolfram"],
    ["Raven | Unisex | FT | SPS | NSFW", "Raven"],
    ["𝙼𝚎𝚝𝚎𝚘𝚛", "Meteor"],
    ["⌜tisha & sacha⌟ ♡ pc/quest/opti", "tisha & sacha"],
    ["Cipher.09", "Cipher.09"],
    ["[Quest]", "Quest"],
    ["♡", "♡"],
  ]) assert.equal(avatarName(title), name);
});
