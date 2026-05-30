# LibrePad

**LibrePad** is an embeddable, lightweight online text editor for any HTML page.

```html
<div id="editor">
  <h1>My document</h1>
  <p>This content is already inside the page and will become editable.</p>
</div>

<script src="/librepad/librepad.js"></script>
<script>
  const editor = new LibrePad({
    areaId: '#editor',
    assetsPath: '/librepad/',
    language: 'en',
    theme: '2049',
    themeMode: 'light'
  });
</script>
```

---

## What LibrePad does

LibrePad provides:

- Rich text editing inside an existing HTML page.
- Shadow DOM isolation for editor UI and styles.
- Floating/sticky toolbar.
- Headings `H1`–`H5`.
- Font family and font size controls.
- Bold, italic, underline, strikethrough.
- Lists, links, images, source mode, clear formatting.
- Word count.
- MS Word paste cleanup.
- Image upload and image editing UI.
- Text comments with replies and resolve/delete actions.
- Optional voice input.
- Multilingual UI.
- Theme support.

LibrePad can be embedded into pages served by PHP, Node, Go, Python, static HTML, CMS systems, admin panels, landing pages, or custom products.

---

## Project structure

Typical production structure:

```text
librepad/
  dist/
    librepad.js
    styles/
      core.css
    themes/
      2049_light/
      2049_dark/
      classic_light/
      classic_dark/
    lang/
      en.js
      ru.js

  server/
    api.php
    upload-image.php
    schema.sqlite.sql
    schema.mysql.sql
    schema.postgres.sql

    node/
    python/
    go/
```

A simple website installation may look like this:

```text
public_html/
  article.html

  librepad/
    librepad.js
    styles/
    themes/
    lang/

    api.php
    upload-image.php
    schema.sqlite.sql
    schema.mysql.sql
    schema.postgres.sql

    uploads/
      images/
```

The `uploads/images` directory is runtime data and must be writable by the backend process. It can be created automatically by the upload endpoint if permissions allow it.

---

## Build

Install dependencies:

```bash
npm install
```

Build the embeddable bundle:

```bash
npm run build
```

The production bundle is generated in:

```text
dist/librepad.js
```

Copy the generated bundle and assets to your website, for example:

```text
/librepad/librepad.js
/librepad/styles/core.css
/librepad/themes/...
/librepad/lang/...
```

---

## Basic embedding

### Option 1: content already exists inside the target element

This is the recommended way for large documents, CMS pages, server-rendered content, or reusable scripts.

```html
<div id="librepad-editor">
  <h1>LibrePad document</h1>
  <p>This content is already in the page.</p>
  <p>LibrePad will read this HTML and turn it into editable content.</p>
</div>

<script src="/librepad/librepad.js"></script>
<script>
  window.addEventListener('DOMContentLoaded', function () {
    window.editor = new LibrePad({
      areaId: '#librepad-editor',
      assetsPath: '/librepad/',
      language: 'en'
    });
  });
</script>
```

If `initialContent` is not passed, LibrePad reads `innerHTML` from `areaId`.

### Option 2: pass content through `initialContent`

```html
<div id="librepad-editor"></div>

<script src="/librepad/librepad.js"></script>
<script>
  const editor = new LibrePad({
    areaId: '#librepad-editor',
    assetsPath: '/librepad/',
    initialContent: '<h1>Hello</h1><p>Initial content.</p>'
  });
</script>
```

This is useful for small content snippets, but for large documents it is usually better to render the content directly inside the target element.

---

## Saving and loading document content

LibrePad edits HTML. To save the document:

```js
const html = editor.getContent();
```

Save this HTML in your own system: database, CMS, file storage, API, etc.

To load it later, either render it inside the target element:

```html
<div id="librepad-editor">
  <!-- saved HTML from your database -->
</div>
```

or pass it as `initialContent`.

### Important for comments

Comments are attached to text fragments through anchor markup inside the editor HTML:

```html
<span class="lp-comment-anchor" data-anchor-uid="...">selected text</span>
```

The comments themselves are saved in the backend database, but the text anchors live in the document HTML.

For reliable comment restoration after page reload, save the full result of:

```js
editor.getContent()
```

and load it back when initializing the editor.

---

## Configuration

Example:

```js
const editor = new LibrePad({
  areaId: '#librepad-editor',
  assetsPath: '/librepad/',

  language: 'en',
  theme: '2049',
  themeMode: 'light',

  documentId: 'article-123',

  userId: 7,
  userFirstName: 'Ivan',
  userLastName: 'Petrov',

  commentsApiPath: '/librepad/api.php',
  imageUploadPath: '/librepad/upload-image.php',

  voiceInput: true,
  voiceLanguage: 'en-US'
});
```

### Main options

| Option | Type | Required | Description |
|---|---:|---:|---|
| `areaId` | `string \| HTMLElement` | Yes | Target element selector or DOM element. |
| `assetsPath` | `string` | Recommended | Base path for styles, themes, languages, and assets. Example: `/librepad/`. |
| `initialContent` | `string` | No | Initial editor HTML. If omitted, LibrePad reads HTML from `areaId`. |
| `language` | `string` | No | UI language. Example: `en`, `ru`. |
| `theme` | `string` | No | Theme name. Example: `2049`, `classic`. Also supports names like `classic_dark`. |
| `themeMode` | `light \| dark` | No | Theme mode. |
| `documentId` | `string \| number` | No | Optional document identifier used by comments API. |
| `userId` | `string \| number` | No | Current user ID. Used for comment ownership. |
| `userName` | `string` | No | Optional display name for comment author. |
| `userFirstName` | `string` | No | Optional first name. |
| `userLastName` | `string` | No | Optional last name. |
| `user` | `object` | No | Alternative user object: `{ id, firstName, lastName, name }`. |
| `commentsApiPath` | `string` | No | Comments backend endpoint. If omitted, comments are disabled. |
| `imageUploadPath` | `string` | No | Image upload endpoint. If omitted, upload is disabled. |
| `voiceInput` | `boolean` | No | Enables voice input plugin. |
| `voiceLanguage` | `string` | No | Speech recognition language. Example: `en-US`, `ru-RU`. |
| `voiceInsertMode` | `cursor \| replace-selection \| append` | No | Where dictated text should be inserted. |
| `commentsPermissions` | `object` | No | Optional comment permissions. |

### User options

You can pass user data in any of these forms:

```js
new LibrePad({
  userId: 7,
  userName: 'Ivan Petrov'
});
```

```js
new LibrePad({
  userId: 7,
  userFirstName: 'Ivan',
  userLastName: 'Petrov'
});
```

```js
new LibrePad({
  user: {
    id: 7,
    firstName: 'Ivan',
    lastName: 'Petrov'
  }
});
```

`userId` is used for ownership checks. The display name is saved as an author snapshot in the comments table.

---

## Mount helpers

You can initialize a single editor:

```js
LibrePad.mount('#librepad-editor', {
  assetsPath: '/librepad/',
  language: 'en'
});
```

Or mount all matching elements:

```html
<div
  data-librepad
  data-librepad-document-id="article-123"
  data-librepad-language="en"
>
  <h1>Document</h1>
  <p>Editable content.</p>
</div>

<script src="/librepad/librepad.js"></script>
<script>
  window.addEventListener('DOMContentLoaded', function () {
    LibrePad.mountAll('[data-librepad]', {
      assetsPath: '/librepad/',
      commentsApiPath: '/librepad/api.php',
      imageUploadPath: '/librepad/upload-image.php',
      userId: 7,
      userName: 'Editor User'
    });
  });
</script>
```

---

## Themes

Built-in themes:

```text
2049 light
2049 dark
classic light
classic dark
```

Initialize with:

```js
new LibrePad({
  theme: 'classic',
  themeMode: 'dark'
});
```

or:

```js
new LibrePad({
  theme: 'classic_dark'
});
```

Change theme at runtime:

```js
editor.setTheme('2049', 'light');
editor.setTheme('classic', 'dark');
```

By default, the configuration passed to `new LibrePad()` has priority over `localStorage`.

If you want to save user theme preference:

```js
new LibrePad({
  useSavedTheme: true,
  saveThemePreference: true
});
```

---

## Comments

Comments are optional. They are enabled when `commentsApiPath` is provided.

```js
new LibrePad({
  areaId: '#editor',
  assetsPath: '/librepad/',
  commentsApiPath: '/librepad/api.php',
  documentId: 'article-123',
  userId: 7,
  userName: 'Ivan Petrov'
});
```

### Comment model

LibrePad uses this model:

```text
selected text fragment = one conversation_id

conversation
  comment with parent_id = null
  comment with parent_id = null
  comment with parent_id = comment_id
```

This means:

- One selected text fragment has one `conversation_id`.
- A conversation may contain many top-level comments.
- A reply is a comment with `parent_id`.
- Replies are displayed with one visual indent level only.
- `documentId` is optional.
- Statuses are integers, not database enums.

Recommended status values:

```text
1 = active
2 = resolved
3 = deleted
```

### Why document HTML must be saved

The backend saves comments, but the document HTML stores the anchor that connects selected text to the conversation.

Save the editor HTML:

```js
const html = editor.getContent();
```

Load it back on the next page view. This keeps comment anchors attached to the correct text.

### API actions

The reference backend supports actions such as:

```text
?action=health
?action=add_comment
?action=lookup_conversation
?action=list_document_conversations
?action=reply
?action=edit_comment
?action=resolve_comment
?action=delete_comment
```

The exact implementation can be replaced by your own backend as long as the JSON contract stays compatible.

---

## Backend options

LibrePad is frontend-first. The editor does not care which backend language you use.

Reference backends are provided for:

```text
PHP
Node.js
Python
Go
```

The simplest setup is to place backend files next to `librepad.js` on the same domain:

```text
public_html/
  librepad/
    librepad.js
    styles/
    themes/
    lang/

    api.php
    upload-image.php

    uploads/
      images/
```

Then configure:

```js
new LibrePad({
  assetsPath: '/librepad/',
  commentsApiPath: '/librepad/api.php',
  imageUploadPath: '/librepad/upload-image.php'
});
```

Same-origin paths are recommended because they avoid CORS issues.

If your API is on another domain, configure full URLs and set up CORS on your backend:

```js
new LibrePad({
  commentsApiPath: 'https://api.example.com/librepad/comments',
  imageUploadPath: 'https://api.example.com/librepad/upload'
});
```

---

## Database configuration

The reference PHP backend supports:

```text
SQLite
MySQL
PostgreSQL
```

The database is selected in `.env` placed next to `api.php`.

Example structure:

```text
public_html/
  librepad/
    api.php
    upload-image.php
    .env
    schema.sqlite.sql
    schema.mysql.sql
    schema.postgres.sql
```

### SQLite

```env
LIBREPAD_DB_DSN=sqlite:librepad.sqlite
LIBREPAD_AUTO_MIGRATE=1
LIBREPAD_UPLOAD_DIR=uploads/images
```

SQLite is the easiest local option. It creates a file next to the backend script, depending on your DSN.

### MySQL

```env
LIBREPAD_DB_DSN=mysql:host=127.0.0.1;port=3306;dbname=librepad;charset=utf8mb4
LIBREPAD_DB_USER=librepad_user
LIBREPAD_DB_PASS=strong_password
LIBREPAD_AUTO_MIGRATE=1
LIBREPAD_UPLOAD_DIR=uploads/images
```

Run `schema.mysql.sql` manually if auto migration is disabled.

### PostgreSQL

```env
LIBREPAD_DB_DSN=pgsql:host=127.0.0.1;port=5432;dbname=librepad
LIBREPAD_DB_USER=librepad_user
LIBREPAD_DB_PASS=strong_password
LIBREPAD_AUTO_MIGRATE=1
LIBREPAD_UPLOAD_DIR=uploads/images
```

Run `schema.postgres.sql` manually if auto migration is disabled.

---

## Image upload

Enable image upload:

```js
new LibrePad({
  imageUploadPath: '/librepad/upload-image.php'
});
```

The image upload UI supports:

- drag and drop;
- file picker;
- preview;
- progress bar;
- width and height;
- keep ratio;
- size presets;
- alt text;
- align left, center, right;
- image editing after insertion.

The upload backend should return JSON with at least:

```json
{
  "success": true,
  "url": "/librepad/uploads/images/image.webp"
}
```

Recommended upload directory:

```text
/librepad/uploads/images/
```

The directory must be writable by the backend process.

Do not store runtime uploads inside a build folder that is deleted or overwritten on every deploy.

---

## MS Word paste cleanup

LibrePad includes a `PasteManager` plugin.

It cleans common MS Word and Office markup:

- `mso-*` styles;
- `Mso...` classes;
- Office XML;
- unnecessary spans;
- unsafe tags;
- noisy inline styles.

It keeps useful structure such as paragraphs, headings, lists, links, tables, bold and italic text.

---

## Voice input

Voice input is optional.

```js
new LibrePad({
  voiceInput: true,
  voiceLanguage: 'en-US',
  voiceInsertMode: 'cursor'
});
```

Options:

```text
voiceLanguage:    en-US, en-GB, ru-RU, ...
voiceInsertMode:  cursor | replace-selection | append
voiceContinuous:  true | false
voiceInterimResults: true | false
```

The first implementation uses the browser Web Speech API. Browser support depends on the user's browser.

If unsupported, the microphone button is disabled and the editor shows a translated message.

---

## Internationalization

LibrePad is multilingual.

All UI strings must be placed in language dictionaries. Do not hardcode UI text inside plugin code.

Typical files:

```text
src/lang/en.ts
src/lang/ru.ts
```

Runtime files are loaded from:

```text
/librepad/lang/en.js
/librepad/lang/ru.js
```

Example:

```js
new LibrePad({
  language: 'en'
});
```

When adding a new feature, add its text keys to all supported language files.

---

## Permissions

Comment permissions can be configured:

```js
new LibrePad({
  commentsPermissions: {
    canCreate: true,
    canReply: true,
    canEditOwn: true,
    canEditAll: false,
    canDeleteOwn: true,
    canDeleteAll: false,
    canResolve: true
  }
});
```

Actual authorization should still be enforced on the backend.

Frontend permissions improve UX, but they are not a security boundary.

---

## Public API

Common methods:

```js
const editor = new LibrePad(options);

editor.getContent();
editor.setContent('<p>New HTML</p>');
editor.setTheme('classic', 'dark');
editor.destroy();
```

Global:

```js
window.LibrePad
```

Mount helpers:

```js
LibrePad.mount('#editor', options);
LibrePad.mountAll('[data-librepad]', options);
```

---

## Production checklist

Before deploying:

1. Run the build:

   ```bash
   npm run build
   ```

2. Copy `dist/librepad.js` and assets to the public site.

3. Set the correct `assetsPath`.

4. Set `commentsApiPath` if comments are needed.

5. Set `imageUploadPath` if image upload is needed.

6. Configure backend `.env`.

7. Create database tables or enable auto migration.

8. Make `uploads/images` writable.

9. Save `editor.getContent()` in your host application.

10. Load saved HTML back into the editor on page open.

11. Pass `userId` and optional user name if comments are enabled.

12. Avoid hardcoded `localhost` or `127.0.0.1` in public configuration.

---

## Troubleshooting

### API returns 404

The configured endpoint does not exist.

Check:

```js
commentsApiPath
imageUploadPath
```

If the page is served from:

```text
https://example.com/article.html
```

and your config uses:

```js
commentsApiPath: '/librepad/api.php'
```

then this file must exist:

```text
https://example.com/librepad/api.php
```

### API returns HTML instead of JSON

Usually this means:

- PHP/backend is not running;
- endpoint path is wrong;
- backend returned an HTML error page;
- server error reporting printed warnings before JSON.

Open the endpoint directly in browser:

```text
/librepad/api.php?action=health
```

It should return JSON.

### CORS error

Use same-origin endpoint paths whenever possible:

```js
commentsApiPath: '/librepad/api.php'
```

If using another domain, configure CORS on the backend.

### Comments disappear after reload

Comments are in the database, but the selected text anchors are in document HTML.

Save and reload:

```js
editor.getContent()
```

Do not load plain text if you want comments to stay attached.

### Image upload returns 404

Check that `upload-image.php` or the equivalent endpoint exists at `imageUploadPath`.

Check that the upload directory is writable.

### MySQL datetime error

Use backend versions that store SQL datetime as:

```text
YYYY-MM-DD HH:MM:SS
```

and return ISO UTC to the frontend:

```text
YYYY-MM-DDTHH:MM:SSZ
```

### Theme does not change

Check:

```js
theme
themeMode
assetsPath
```

Do a hard refresh after replacing CSS or JS files.

---

## Security notes

LibrePad is an editor widget. Security-sensitive checks must be handled by the host system/backend.

Recommended backend checks:

- validate `userId`;
- validate permissions for edit/delete/resolve;
- sanitize uploaded file names;
- validate MIME type and image dimensions;
- limit upload size;
- store uploads outside executable PHP paths if possible;
- return JSON only;
- do not expose debug errors in production.

---

## License

LibrePad source code is licensed under the Apache License 2.0.

The LibrePad name, logo, mascot, domain names, and visual identity are not licensed under Apache 2.0. See `TRADEMARKS.md`.

By contributing to LibrePad, you agree that your contribution is licensed under Apache 2.0. See `CONTRIBUTING.md`.