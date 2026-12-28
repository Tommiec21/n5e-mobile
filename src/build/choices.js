/** What a player has chosen while making a character. Plain data, saved with the draft as `choices`. */
export const freshChoices = () => ({
  scores: { method: "pointBuy", pointBuy: [8, 8, 8, 8, 8, 8], standard: [15, 14, 13, 12, 11, 10], manual: [10, 10, 10, 10, 10, 10] },
  class: "", classPicks: {},
  clan: "", clanMode: "choose", clanPlus: ["", ""], clanPicks: {},
  background: "", bgSkills: [], bgTool: "", bgPack: "", bgPackTools: [], bgFeat: "",
  jutsu: {}, ryo: 500, gear: {},
  // Set on the finished sheet: { [item uuid]: equipped }, and the active stance's uuid.
  worn: {}, stance: ""
});
/** A new class, clan or background clears the picks that belonged to the old one. */
export const chooseClass = (c, uuid) => (c.class === uuid ? c : { ...c, class: uuid, classPicks: {}, jutsu: {} });
export const chooseClan = (c, uuid) => (c.clan === uuid ? c : { ...c, clan: uuid, clanMode: "choose", clanPlus: ["", ""], clanPicks: {}, jutsu: {} });
export const chooseBackground = (c, uuid) => (c.background === uuid ? c : { ...c, background: uuid, bgSkills: [], bgTool: "", bgPack: "", bgPackTools: [], bgFeat: "" });

/** Tap a choice: on or off; one-of choices switch; a full set takes no more. */
export function toggle(list = [], value, count) {
  if ( list.includes(value) ) return list.filter(v => v !== value);
  if ( count === 1 ) return [value];
  return list.length < count ? [...list, value] : list;
}
