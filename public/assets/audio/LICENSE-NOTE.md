# Audio licences

Every file under this folder is unmodified from a Kenney pack released under Creative Commons
Zero (CC0 1.0, <http://creativecommons.org/publicdomain/zero/1.0/>): free for personal,
educational and commercial use, no credit required. Each pack's own `License.txt` sits beside
its files.

| Folder    | Pack                    | Version | Source                                      |
| --------- | ----------------------- | ------- | ------------------------------------------- |
| `impact/` | Kenney Impact Sounds    | 1.0     | <https://kenney.nl/assets/impact-sounds>    |
| `rpg/`    | Kenney RPG Audio        | —       | <https://kenney.nl/assets/rpg-audio>        |
| `ui/`     | Kenney Interface Sounds | 1.0     | <https://kenney.nl/assets/interface-sounds> |
| `jingle/` | Kenney Music Jingles    | —       | <https://kenney.nl/assets/music-jingles>    |

Which file plays for which cue: `src/services/audio/cues.ts` and `docs/design/09-presentation.md` §9.3.

The attack cues whose files are named `synth:<recipe>_a` and `synth:<recipe>_b` are not files
here: `src/services/audio/synth.ts` renders them in code at load (`docs/design/01-core-rules.md`
R-31.17). They are original work, from no third-party source, and need no licence.
