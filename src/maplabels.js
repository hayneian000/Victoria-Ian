// Pure nation-label zoom-tier logic (round 5). Kept DOM-free so the tier
// contract is unit-testable: which nations read at which zoom, and how
// labels fade smoothly between tiers instead of popping.
//
// Tiers by territory area (map units^2, MAPGEO.PROVINCE_AREA sums at the
// 1836 start; recalibrated to the real sums, which run far above the first
// draft's guesses: RUS 115k, FRA 9.3k, GBR 4.4k, AUS 2.8k, WAL 321,
// SRB 143, MOL 131):
//   empire  > 9000  world view: Russia, Qing, USA, Ottomans, France...
//   medium  > 900   continental view joins (GBR, AUS, SPA, PRU, JPN...)
//   small   > 140   regional view (Wallachia, Serbia, Greece, Belgium...)
//   tiny    <= 140  regional close view (Moldavia, Tuscany, Montenegro)
// Fade windows are in zoom k (1 = whole world, ~6 = Europe framing,
// ~31 = Romania framing, 36 = MAX_ZOOM single province). Small/tiny and
// the regional repeats of empires stay readable through the Romania
// framing and only fade at province-close zoom.
export function nationLabelTier(area) {
  if (area > 9000) return 'empire';
  if (area > 900) return 'medium';
  if (area > 140) return 'small';
  return 'tiny';
}
export const NATION_LABEL_FADES = {
  // [fadeInStart, fadeInEnd, fadeOutStart, fadeOutEnd] in k.
  empire: [0, 0, 9, 13],
  medium: [1.15, 1.9, 16, 24],
  small: [2.4, 3.6, 30.8, 36],
  tiny: [3.6, 5.2, 30.8, 36],
  // Regional repeats of empires (AUSTRIA/RUSSIA/OTTOMANS at Romania zoom):
  // in only once the main label has faded (else Europe reads AUSTRIA and
  // AUSTRIAN EMPIRE at once), out at province-close like the rest.
  regional: [13, 17, 30.8, 36],
};
const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
export function labelOpacityAtK(fade, k) {
  const [in0, in1, out0, out1] = fade;
  const fadeIn = in1 <= in0 ? 1 : smooth((k - in0) / (in1 - in0));
  const fadeOut = out1 <= out0 ? 1 : 1 - smooth((k - out0) / (out1 - out0));
  return Math.min(fadeIn, fadeOut);
}
export function nationLabelOpacity(area, k, regional = false) {
  const fade = regional ? NATION_LABEL_FADES.regional
    : NATION_LABEL_FADES[nationLabelTier(area)];
  return labelOpacityAtK(fade, k);
}
