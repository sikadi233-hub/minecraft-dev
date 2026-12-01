# Agent instructions — minecraft-dev

This file is read automatically by DeepSeek Harness (`dsh-agent-instructions` reads
`AGENTS.md` / `CLAUDE.md` from the workspace root). It is binding for any agent that
edits this repository.

## 1. Prior art first (MUST)

Before implementing a new feature, tool, skill or preset row:

1. Search for existing implementations — run

   ```sh
   node scripts/prior-art.mjs "<feature keywords>"
   ```

   or perform the same four searches by hand: GitHub repositories, GitHub code,
   the npm registry, and the awesome-dsh-plugin data set. For Minecraft-specific
   work add the upstream documentation/metadata source (e.g. Fabric meta,
   NeoForged maven metadata, PaperMC repository, wiki).
2. Decide one of: `adopt` (depend on it), `wrap` (call its API/tool), `port`
   (copy code, attribution required) or `reimplement` (record why the prior art
   was rejected).
3. Append a record to `docs/prior-art.md`: date, feature, query strings, hits
   with links and licences, decision, reason. **Copying a prior-art entry is not
   the same as doing the search — the record must reflect a real search, and if
   the search could not run, say so and why.**

Do not start implementing before the record exists.

## 2. Reuse and attribution (MUST)

- Prefer `adopt`/`wrap` over copying. Never copy code to avoid work that an
  existing library already does correctly.
- Copying code requires **all three**:
  1. the licence is on the allowlist below;
  2. an entry in `docs/THIRD-PARTY.md` (component, upstream URL, commit or
     version, SPDX id, files, changes, retrieval date);
  3. the third-party section in `NOTICE` names the component, and each copied
     file carries a two-line header with the source URL and SPDX id.
- Licence allowlist: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC,
  MPL-2.0 (file-level reuse only), CC0/Unlicense.
- Ask the user before LGPL or any licence not listed.
- Forbidden: GPL-2.0/3.0, AGPL-3.0, SSPL, CC-BY-NC\*, unlicensed code, code of
  unknown provenance. Do not launder a forbidden licence by renaming things.
- Generated output of an external generator (Fabric CLI, NeoForge generator,
  an IDE wizard) is recorded in `docs/prior-art.md` under "tools used"; copying
  its **files verbatim** turns it into third-party code and needs the full
  attribution above.

## 3. Verification (MUST)

- `npm test` green before claiming a change works; the suite has no dependencies.
- `npm run check-api-index` when touching the bundled API indexes.
- A claim of "verified" requires evidence in the session (a build log, a real
  request, a test). "It compiles" is not "it is correct", and "it compiles" is
  not "it runs on a real server".
- If a test or build fails, report the failure verbatim before proposing a fix.

## 4. Repository conventions

- No runtime or dev dependencies; `node --test` only.
- Every new module gets a `SPDX-License-Identifier: Apache-2.0` header, a
  `@module` doc comment and a matching `test/*.test.js`.
- User-visible behaviour changes get a README section and a version bump; the
  npm release itself is performed by the maintainer (2FA).
- Network-dependent features must be testable offline: inject
  `fetchImpl`/resolver functions and keep pure parsers separate.
