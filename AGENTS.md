# Agent notes

- To make a product video from product material, follow `.claude/skills/product-video/SKILL.md`
  (same steps for any agent) and the rules in `docs/agents.md`.
- Build: `npm install`. Unit tests: `npm test`. End-to-end render tests: `npm run test:render`
  (needs FFmpeg and Chrome, takes minutes).
- Source is in `src/` (TypeScript, Node 22.19+). Layouts and animation live in `src/template.ts`;
  validation in `src/schema.ts`.
- Do not add facts to example or user data that the material does not contain.
