/* =====================================================================
 * EnglishVerse · 场景注册表
 * 每个生成器：build(ctx) → { group, spawn, npc, cam, env, interact, props }
 * ===================================================================== */

import * as interiors from "./interiors.js";
import * as exteriors from "./exteriors.js";
import * as venue from "./venue.js";

export const BUILDERS = {
  cafe: interiors.cafe,
  restaurant: interiors.restaurant,
  shop: interiors.shop,
  pub: interiors.pub,
  party: interiors.party,
  room: interiors.room,
  clinic: interiors.clinic,
  hotel: interiors.hotel,
  office: interiors.office,
  street: exteriors.street,
  beach: exteriors.beach,
  airport: exteriors.airport,
  stage: venue.stage
};

export const THEMES = Object.keys(BUILDERS);

export function builderFor(theme) {
  return BUILDERS[theme] || interiors.room;
}
