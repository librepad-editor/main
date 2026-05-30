// Optional global config for hosts that prefer a config script instead of passing all options to `new LibrePad(...)`.
// Load it BEFORE librepad.js:
// <script src="/librepad/config.global.js"></script>
// <script src="/librepad/librepad.js"></script>
window.LIBREPAD_CONFIG = {
  theme: '2049',
  themeMode: 'light',
  language: 'ru',

  // These paths are intentionally relative to the embedding page domain.
  // Do not hardcode localhost / 127.0.0.1 here.
  commentsApiPath: '/api.php',
  imageUploadPath: '/upload-image.php',

  commentsDisplayMode: 'sidebar',
  commentsDisplayDirection: 'right',
  commentsShowResolved: true,
  commentsShowDeleted: false,
  commentsPermissions: {
    canCreate: true,
    canReply: true,
    canEditOwn: true,
    canEditAll: false,
    canDeleteOwn: true,
    canDeleteAll: false,
    canResolve: true
  }
};
