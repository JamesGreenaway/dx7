# Upstream source and licences

- The adapter is AGPL-3.0-or-later. Its build uses the Texed TypeScript DSP and DX7 format packages under GPLv3. The unmodified [Texed corresponding source at 21a92be](https://github.com/WouterVanNifterick/texed/tree/21a92be6b5531e8fce18ba93e0bd84057b87552b/texed-ts/packages) and its [licence](https://github.com/WouterVanNifterick/texed/blob/21a92be6b5531e8fce18ba93e0bd84057b87552b/LICENSE) are build inputs. Preserve upstream notices when redistributing.
- The browser harness uses [@strudel/web 1.4.0](https://www.npmjs.com/package/@strudel/web/v/1.4.0) under AGPL-3.0-or-later. See the [Strudel repository](https://codeberg.org/uzu/strudel) and its [licence](https://codeberg.org/uzu/strudel/src/branch/main/LICENSE).
- Full GPL and AGPL licence texts are in `LICENSES/`. `package-lock.json` pins the npm build and test tools.
- Soft Keys, Glass Bell and Press Keys are deliberately simple demo patches authored for this project and may be freely reused. They are standard Yamaha VCED files.
