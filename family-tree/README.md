# Eri-Fam Family Tree — Phase 1 (MVP)

Sign up, add relatives, see the tree, and invite family by link. Zero dependencies (Node 18+).

```bash
cd family-tree
node server.js          # http://localhost:3000
node test.js            # API smoke tests
```

## What's in Phase 1
- Email + password accounts (scrypt-hashed, HttpOnly session cookie)
- Add / edit / delete people; add a parent, spouse, child or sibling from any person
- Zoomable, draggable SVG tree (generations, couples, children)
- Invite link per person (`/join/<token>`): the relative signs up, joins your tree and claims their node

## Notes
- Data lives in `data/db.json` (git-ignored). Swap for Postgres/Supabase in a later phase.
- Siblings need a shared parent first (add a parent, then siblings).
- Not yet built (later phases): duplicate detection & tree merging, discovery of friends/neighbors, chat, photos.
