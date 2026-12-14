# Project rules

These rules apply to every task in this repository.

## Vietnamese throughout the interface

- Write all user-facing content in natural Vietnamese with diacritics. This includes button labels, alerts, validation messages, game logs, accessibility labels, and tutorials.
- Use standard Vietnamese card terms that fit the game, such as Bích, Chuồn (or Tép), Rô, Cơ, Sảnh, Đôi, Sám cô, Tứ quý, Chặt, Úp bỏ, and Tố. Use the same terminology within each game’s interface, rules, and tutorial.

## Game modules

- Put each game in `games/<game-id>/`. Each game directory must contain `RULES.md` (rules in Vietnamese), `engine.js` (state and rules), `bot.js` (bot decisions and hints), `tutorial.json` (tutorial content in Vietnamese), and `test.js` (tests runnable with Node’s built-in test runner).
- Keep `engine.js` and `bot.js` pure JavaScript with zero DOM or `window` references, including in their dependencies. They must import and run directly in Node.js so `test.js` can simulate complete bot-vs-bot matches headlessly. Keep rendering, event handling, and other browser concerns in UI modules.
- Every game must expose the same interface as named exports from its module entry point. The entry point may re-export the underlying functions from `engine.js` and `bot.js`.

| Export | Purpose |
| --- | --- |
| `id` | Stable identifier matching `<game-id>`. |
| `name` | Vietnamese display name. |
| `category` | Vietnamese category label. |
| `playerCount` | Number of players or supported player counts. |
| `createInitialState` | Create the starting state for a match. |
| `getValidMoves` | List the legal moves for the current state and player. |
| `applyMove` | Apply a move according to the rules and return the resulting state. |
| `getBotMove` | Choose a legal move for a bot. |
| `getHint` | Suggest a legal move to the player. |

## Platform

- Use HTML5, Tailwind CSS via CDN, and vanilla JavaScript ES modules. Use relative URLs for local assets and modules so the site works under a GitHub Pages repository subpath.
- Keep the project deployable as static files without a bundler or build step. Run tests with `npm test`.
