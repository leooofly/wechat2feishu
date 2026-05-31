# Contributing

Thanks for your interest in improving `wechat2feishu`.

## What to contribute

- bug reports for article parsing, Feishu doc creation, and wiki moves
- reproducible cases for WeChat rendering changes
- deployment notes for different Linux environments
- tests for parsing, persistence, and webhook/event handling
- documentation improvements for Feishu app permissions and setup

## Before opening a pull request

1. Open an issue first for non-trivial changes so the scope is clear.
2. Keep changes focused. Avoid mixing refactors with feature work.
3. Do not commit secrets, cookies, local database files, or private article data.

## Local workflow

Install dependencies:

```bash
npm install
```

Run checks:

```bash
npm run build
npm run lint:types
npm test
```

Start the dev server:

```bash
npm run dev
```

## Pull request guidelines

- explain the user-visible problem being solved
- include reproduction steps when fixing a bug
- update `README.md` when setup, permissions, or runtime behavior changes
- add or update tests when behavior changes are covered by automated checks

## Security

If you find a security issue, please do not open a public issue with secrets or exploit details.
Open a minimal issue requesting a private contact path, or contact the maintainer directly through GitHub first.
