// Runtime settings. Empty in the repository and in a plain build. The preview image overwrites this
// file when the container starts (`scripts/write-runtime-config.mjs`), so the released image can
// take the public cloud-save keys from the container's environment instead of from build args.
window.__HORDEN_ENV__ = window.__HORDEN_ENV__ || {};
