## What and why

<!-- What does this change, and what problem does it solve? -->

## Checklist

- [ ] `npm run lint` and `npm test` pass
- [ ] New or changed rules and patterns have tests for both "fires" and "does not fire"
- [ ] `node scripts/build-examples.js` re-run if numbers or output changed (commit the diff)
- [ ] Engine changes stay browser-safe (no `node:` imports in `src/` outside `src/node/`)
- [ ] Example data is invented (`.example` domains, no real names, numbers or links)
- [ ] README tables / CHANGELOG updated if behaviour changed
