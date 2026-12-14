# Audio licences

Every file under `impact/`, `rpg/`, `ui/` and `jingle/` is unmodified from a Kenney pack released
under Creative Commons Zero (CC0 1.0, <http://creativecommons.org/publicdomain/zero/1.0/>): free
for personal, educational and commercial use, no credit required. Each pack's own `License.txt`
sits beside its files. The files are renamed for what they play (`docs/design/DECISIONS.md`
D-705); `git log --follow <file>` gives each one's Kenney name.

| Folder    | Pack                    | Version | Source                                      |
| --------- | ----------------------- | ------- | ------------------------------------------- |
| `impact/` | Kenney Impact Sounds    | 1.0     | <https://kenney.nl/assets/impact-sounds>    |
| `rpg/`    | Kenney RPG Audio        | —       | <https://kenney.nl/assets/rpg-audio>        |
| `ui/`     | Kenney Interface Sounds | 1.0     | <https://kenney.nl/assets/interface-sounds> |
| `jingle/` | Kenney Music Jingles    | —       | <https://kenney.nl/assets/music-jingles>    |

`custom/` holds eight sounds the owner picked and supplied on 2026-12-14, trimmed and
level-matched for the game (D-705, D-706, D-709). Five of the original names follow Pixabay's download
pattern; the licence of each is as the owner obtained it and is not recorded here. The original
names were:

| File                          | Original name                                   |
| ----------------------------- | ----------------------------------------------- |
| `custom/level-up.ogg`         | `sunovia-level-up-289723.mp3`                   |
| `custom/skill-card.ogg`       | `skill card.mp3` (source not stated)            |
| `custom/thunder-storm.ogg`    | `u_tmwllo5zur-thunderstorm-ambience-226784.mp3` |
| `custom/glacial-bloom.ogg`    | `yodguard-iced-magic-6-378606.mp3`              |
| `custom/land.ogg`             | `freesound_community-land2-43790.mp3`           |
| `custom/ember-fireball-1.ogg` | `fireball_1.mp3` (source not stated)            |
| `custom/ember-fireball-2.ogg` | `fireball_2.mp3` (source not stated)            |
| `custom/fire-pillar.ogg`      | `floraphonic-fireball-whoosh-5-179129.mp3`      |

Which file plays for which cue: `src/services/audio/cues.ts` and `docs/design/09-presentation.md` §9.3.

The attack cues whose files are named `synth:<recipe>_a` and `synth:<recipe>_b` are not files
here: `src/services/audio/synth.ts` renders them in code at load (`docs/design/01-core-rules.md`
R-31.17). They are original work, from no third-party source, and need no licence.
