# Speed up todo loading

**Title:** Speed up todo loading

**Labels:** (apply `factory:full-run` to start)

**Body:**

The GET /api/todos endpoint is fast right now, but we want to make sure it stays that way. Add a `count` query parameter that, when present, returns only the total number of todos as `{ "count": N }` instead of the full list. This avoids serializing every item when the UI only needs to show a badge count.

Do not add a database, external dependency, or any npm package. Keep the implementation in server.js.
