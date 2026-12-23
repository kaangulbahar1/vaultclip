// Everything about the site that changes from release to release or needs its owner.
export const config = {
  version: '2.0.0',
  windows: 'https://github.com/kaangulbahar1/vaultclip/releases/latest',
  /** Set to the signed .dmg once it exists; until then the page says the Mac version is on its way. */
  mac: null,
  releases: 'https://github.com/kaangulbahar1/vaultclip/releases',
  issues: 'https://github.com/kaangulbahar1/vaultclip/issues',
  /** Shows the note about the Windows warning while the installer is not signed. */
  windowsSigned: false,
  /** Needed before the site goes online: https://…, the name and the address in the legal pages. */
  origin: null,
  owner: null,
  email: null
};
