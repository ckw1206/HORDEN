/**
 * `ui/root/kit/icons/skill-icon-files` — the design system's v2 skill icons: full-colour SVG
 * cards (cream square, ink border) in `public/assets/ui/skills/`, shown inside a navy slot well.
 * Mage, Warrior and Archer are listed; an `iconId` with no file keeps
 * its game-icon (ink fill on its element tile). Disabled and cooldown are slot states, so an
 * icon is never recoloured.
 */

/** `AbilityDef.iconId` → the file's base name. */
const SKILL_ICON_FILES: Readonly<Record<string, string>> = {
  ico_ember_mote: "mage-ember-mote",
  ico_cinder_bolt: "mage-cinder-bolt",
  ico_frost_shard: "mage-frost-shard",
  ico_glacial_bloom: "mage-glacial-bloom",
  ico_voltaic_arc: "mage-voltaic-arc",
  ico_flame_nova: "mage-flame-nova",
  ico_creeping_blight: "mage-creeping-blight",
  ico_inferno_maelstrom: "mage-inferno-maelstrom",
  ico_cleave: "warrior-cleave",
  ico_stone_eruption: "warrior-stone-eruption",
  ico_bramble_sweep: "warrior-bramble-sweep",
  ico_thornstorm_flurry: "warrior-thornstorm-flurry",
  ico_cleaving_wave: "warrior-cleaving-wave",
  ico_wheeling_blade: "warrior-wheeling-blade",
  ico_thornline_eruption: "warrior-thornline-eruption",
  ico_root_network: "warrior-root-network",
  ico_swiftshot: "archer-swiftshot",
  ico_umbral_darts: "archer-umbral-darts",
  ico_tide_lance: "archer-tide-lance",
  ico_skyfall_volley: "archer-skyfall-volley",
  ico_umbral_tempest: "archer-umbral-tempest",
  ico_deep_current: "archer-deep-current",
};

/** The Flash slot's icon per dash style (`R-21.2`): the Mage's blink. */
const DASH_ICON_FILES: Readonly<Record<string, string>> = {
  blink: "mage-blink",
  leap: "warrior-leap",
  dash: "archer-dash",
};

function skillIconUrl(file: string): string {
  return `${import.meta.env.BASE_URL}assets/ui/skills/${file}.svg`;
}

/** The v2 icon file of an ability's `iconId`, or `null` when it has none yet. */
export function skillIconSrc(iconId: string | null | undefined): string | null {
  const file = iconId === null || iconId === undefined ? undefined : SKILL_ICON_FILES[iconId];
  return file === undefined ? null : skillIconUrl(file);
}

/** The v2 icon file of a dash style, or `null` when it has none yet. */
export function dashIconSrc(dashStyle: string | null | undefined): string | null {
  const file =
    dashStyle === null || dashStyle === undefined ? undefined : DASH_ICON_FILES[dashStyle];
  return file === undefined ? null : skillIconUrl(file);
}

/** A v2 skill icon card, filling its slot well. Decorative: the slot carries the name. */
export function SkillIconImg({
  src,
  testId,
  dashStyle,
}: {
  readonly src: string;
  readonly testId?: string;
  readonly dashStyle?: string;
}) {
  return (
    <img
      className="hz-slot-icon"
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-testid={testId}
      data-dash-style={dashStyle}
    />
  );
}
