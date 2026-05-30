# Contributing to LibrePad

Thank you for your interest in contributing to LibrePad.

LibrePad is an embeddable open-source text editor licensed under the Apache License 2.0.

By contributing to LibrePad, you agree to the terms below.

## Ways to contribute

You can contribute by:

- reporting bugs;
- suggesting features;
- improving documentation;
- submitting pull requests;
- improving tests;
- improving translations;
- improving examples and integrations.

## Before submitting a pull request

Before opening a pull request, please make sure that:

- the change is related to LibrePad;
- the code is readable and maintainable;
- the project builds successfully;
- the change does not introduce hardcoded UI text;
- all user-facing text is added to the language files;
- the editor remains embeddable and does not become a standalone-only application;
- Shadow DOM isolation is preserved where applicable;
- existing features such as comments, image upload, themes, paste cleanup, and word count are not removed accidentally.

## Development principles

LibrePad should remain:

- embeddable into any HTML page;
- lightweight;
- framework-independent at runtime;
- multilingual;
- themeable;
- compatible with different backend stacks;
- easy to integrate into existing websites and CMS systems.

LibrePad is not intended to be tied to a single application, domain, backend, database, or deployment model.

## Code style

Please follow the existing project style.

General rules:

- use TypeScript for editor code;
- keep modules small and focused;
- avoid deprecated browser APIs where possible;
- do not use `document.execCommand`;
- do not hardcode UI strings in plugins or components;
- use language dictionaries for all user-facing text;
- keep comments and image upload backend-independent;
- do not add unnecessary runtime dependencies;
- preserve accessibility where possible.

## Translations

All user-facing text must be placed in language dictionaries.

For example:

```text
src/lang/en.ts
src/lang/ru.ts

When adding a new UI feature, add translations for all currently supported languages.

## Comments model

LibrePad uses this comments model:

selected text fragment = one conversation_id

conversation
  top-level comment
  top-level comment
  reply to comment

A selected text fragment has one conversation_id.

A conversation can contain many top-level comments. Replies use parent_id.

Please do not change this model without prior discussion.

## Backend examples

LibrePad may include backend examples in PHP, Node.js, Python, Go, or other languages.

These examples are reference implementations only. The editor must remain backend-agnostic.

Backend examples should:

- return JSON only;
- avoid framework lock-in where possible;
- support SQLite where practical;
- document MySQL and PostgreSQL configuration;
- use integer status values instead of database enums;
- validate input;
- avoid leaking debug HTML into API responses.
- Pull request review

All pull requests are reviewed by the LibrePad maintainers.

The maintainers may request changes, reject a pull request, or merge it at their discretion.

A pull request is not accepted until it is merged into the official LibrePad repository.

## License of contributions

By submitting a contribution to LibrePad, you agree that your contribution is licensed under the Apache License 2.0.

You confirm that:

you have the right to submit the contribution;
the contribution is your own work, or you have permission to submit it;
the contribution does not knowingly violate third-party rights;
the contribution may be used, modified, distributed, and relicensed as part of LibrePad under the project license.

Unless a separate written agreement says otherwise, you retain copyright to your contribution, but you grant the LibrePad project the right to use it under the Apache License 2.0.

## Trademark and branding

Contributing code does not grant permission to use the LibrePad name, logo, mascot, domain names, or visual identity.

Use of LibrePad branding is governed by TRADEMARKS.md.

Forks and modified versions must use a clearly different name and branding unless written permission is granted.

## Security issues

Please do not open public issues for security vulnerabilities.

Report security issues privately to the LibrePad maintainers.

Include:

affected version;
reproduction steps;
impact;
suggested fix, if available.
Code of conduct

Be respectful and constructive.

Disagreements are fine. Personal attacks, harassment, spam, or abusive behavior are not acceptable.
