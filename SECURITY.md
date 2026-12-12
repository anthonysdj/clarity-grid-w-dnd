# Security policy

## Reporting a vulnerability

Please don't open a public issue for a security problem. Report it privately through
**[GitHub's private vulnerability reporting](https://github.com/anthonysdj/clarity-grid-w-dnd/security/advisories/new)**
(the repository's **Security** tab → **Report a vulnerability**).

Say what's affected (version, input or API), how to reproduce it, and what an attacker could do with it.
You'll get an answer within a week. Once it's fixed and released, the advisory is published, crediting you
unless you'd rather not.

## Supported versions

Only the latest published version of `@tontonton/clarity-grid-w-dnd` gets security fixes.

## Verifying a release

Every version is published from this repository's `Publish` workflow through npm Trusted Publishing, with a
signed provenance record. To check what you installed:

```sh
npm audit signatures
```

On npmjs.com, a release shows a **Provenance** section naming the commit and workflow run that built it.
