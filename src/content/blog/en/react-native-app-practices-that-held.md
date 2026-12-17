---
title: "What Holds a React Native App Together: Cents, Versions, Real Tests"
description: "Six practices that kept TicketSplit's numbers right on every phone at the table, each with the bug it prevents: integer cents, one versioned truth, real databases in tests and written decisions."
pubDate: 2026-12-15
hero: "~/assets/heros/react_native_practices_en.png"
heroAlt: "TicketSplit's table on Android, the guest page on the web and the table on iOS, next to the post's practices: integer cents, versioned state, validated edges, Testcontainers and ADRs"
tags: ["React Native", "Architecture", "Testing", "TypeScript", "Best practices"]
language: "en"
project: "ticketsplit"
---

# What Holds a React Native App Together: Cents, Versions, Real Tests

At a table using [TicketSplit](https://github.com/germanbustamante/ticketsplit), the host's phone
says Ana owes 20,75 €. Ana's phone says the same, on a web page she opened from a QR, and Luis's
says 10,65 €, exactly what the host sees next to Luis's name. If any of them said a cent less, nobody
would trust the app again. That number has to be right
on every screen, at every moment, while three people tap at once on a restaurant's Wi-Fi.

"Best practices" lists rarely say which bug each practice prevents, so this post does. These are
the six that did the most work in TicketSplit, a React Native and Expo app with a NestJS backend,
each one tied to something that would otherwise have gone wrong. Verified with Expo SDK 58 and
React Native 0.88, in December 2026.

## 1. Money is integer cents, and the cents always add up

Split 10,00 € three ways in floating point and you get 3.3333…, which rounds to 3,33 € each:
9,99 €, a cent short. Round up instead and the table pays 10,02 €. Both are bugs that a user will
find in the first week.

Every amount in TicketSplit is an integer number of cents, from the moment the receipt is parsed.
Splitting uses the largest-remainder method: everyone gets the floor of their exact part, and the
cents left over go one by one to the largest fractions. Ten euros among three people is 3,34 €,
3,33 € and 3,33 €, always adding up to 1000 cents:

```ts
export function allocate(total: Cents, weights: readonly number[]): Cents[] {
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total * w) / weightSum);
  const parts = exact.map(Math.floor);
  let remainder = total - parts.reduce((a, b) => a + b, 0);
  // The leftover cents go to the largest fractions; ties to the earliest person.
  // …
}
```

(Simplified: the real one also handles negative totals and validates its input.)

The same function splits a line among the people who shared it, by their shares, and splits the
tip in proportion to each person's subtotal. It lives in `split-core`, a small package the app and
the server both install, with 28 tests of its own. There is exactly one implementation of "who owes
what", so the phone and the server can't disagree about a cent.

## 2. One truth for a shared table, with a version

When several phones change the same table at once, the obvious design is for each phone to apply
the change locally and send a diff. That's also how you end up with two phones showing different
totals after a reconnect.

TicketSplit does the opposite ([ADR 0007](https://github.com/germanbustamante/ticketsplit-server/blob/main/docs/adr/0007-live-claims-over-socket-io.md)):

- A claim is a request to the server, and the server applies it in a transaction that locks the
  table's row.
- After every change, the server broadcasts the **whole table**, split included and computed with
  `split-core`. A table is at most 200 lines and 30 people, a few kilobytes, so sending it whole is
  cheap. A phone that reconnects receives the current table on connect, and there is no diff to
  apply wrongly.
- Every broadcast carries a **version** that grows by one under that lock. Two broadcasts can
  arrive out of order, and the client keeps the newer one:

```ts
case 'updated':
  if (state.view && event.view.version <= state.view.version) return state;
  return { ...state, view: event.view };
```

That one line is the difference between a table that is eventually right and one that sometimes
goes back in time. It's a pure reducer, so its tests don't need a socket.

## 3. Validate at every edge

The app, the server and the guest page agree on a contract: zod schemas for every request,
response and real-time event, published as a package with semantic versions. They validate at
runtime on both sides, because a phone may run an old build for months, and their TypeScript types
fail the build of whichever side falls behind.

The edges facing the outside world are just as explicit:

- A table's code is 128 random bits in base64url, 22 characters: it fits a QR and can't be guessed.
- Each person's token is 256 random bits, and the server stores only its SHA-256, so a database
  leak doesn't let anyone act as a guest.
- Real-time events are rate-limited per connection, not per IP, because a whole table shares the
  restaurant's IP.

None of this is specific to React Native. What React Native adds is that the same schemas run in
the app, in the browser and on the server, with no code generation in between.

## 4. Test against the real thing

Mocks for persistence are where bugs hide: the mock accepts a query the database would reject, or
returns rows in an order SQLite wouldn't. So TicketSplit doesn't mock its databases:

- **The app's repository** runs in Jest on [sql.js](https://sql.js.org), SQLite compiled to
  WebAssembly, with the app's real Drizzle migrations applied to a fresh database for each test.
  The SQL under test is the SQL the phone runs.
- **The server's e2e tests** run against a real PostgreSQL in Testcontainers, on every pull request.
  They connect real Socket.IO clients and check the claims, the broadcasts and the rate limits.
- **The screens** are tested with React Native Testing Library, and the receipt review screen
  saves its bill through the real repository on that same SQLite.
- **Four Maestro flows** drive the real app. Two run in CI on an Android emulator against a release
  build.

All of that is about 400 tests across the two repositories, and the app's 236 Jest tests run in
about 5 seconds. Fast tests that use the real database are the ones you keep running.

## 5. Make a fix fail loudly when its assumption breaks

Some fixes depend on something you don't control. Those are the ones that break silently a year
later.

The guest page used to download all 64 of zod's locales, a third of the code it shared with the
app, and the app used none of them. The fix is a Metro resolver rule that swaps zod's locale index
for a file that exports English only, which took the page from 514 KB to 474 KB gzipped. It relies
on zod importing its locales from one exact path. So a test reads zod's files and fails if that
import ever changes. An upgrade can't quietly undo the fix: the test tells whoever upgrades what to
look at.

The same idea applies to the end-to-end flows:

- **A slow start that looked like flakiness.** A development build takes about 20 seconds to show
  its first screen on an emulator, and the flows failed intermittently. Every flow now opens the
  app through one shared step that waits up to 60 seconds for the home screen, with a comment
  saying why.
- **A flow left out on purpose.** The receipt-scanning flow passes on both platforms locally but is
  left out of CI, because the photo picker of a freshly booted CI emulator doesn't list the photo
  in time. The workflow and the roadmap both say so, so nobody mistakes the gap for coverage.

## 6. Write the decision down

TicketSplit has 8 ADRs across its two repositories. They cover:

- a backend only for the shared table
- one ticket, branch and pull request per change
- the shared code as packages, and then two repositories
- how the server is built
- table sessions and the API contract
- live claims over Socket.IO
- the one that changed the project's direction: builds for testers, not a store release

A second look at the market found the main feature already shipped by others, so the app is getting builds
for testers instead, and the roadmap names the numbers that would reopen the decision.

Each change is a ticket with a branch, and each commit body says *why*, not what. The repository's
rules require the app's lint, types and tests to pass before anything reaches `main`. None of this
is bureaucracy for a solo project. It's how I can come back after two months, or hand the code to
someone in an interview, and every "why is it like this?" has an answer next to the code.

## What I'd keep for the next app

- **Pick the representation that makes the bug impossible.** Integer cents and a split that always
  adds up beat any amount of careful rounding.
- **Let one side own the truth, and version it.** A full state and a version number are simpler
  and safer than diffs, as long as the state stays small.
- **Validate where data enters, with the same schema everywhere.** The contract is the cheapest
  integration test you'll ever write.
- **Test against real databases.** SQLite in WebAssembly and Postgres in a container both run in
  seconds.
- **Guard every workaround with a test that knows its assumption.** Then an upgrade can't undo
  your fix without someone being told.
- **Write down decisions, including the ones that say no.** They save the most time later.
