# Agent notes

- To make a product video from product material, follow `.agents/skills/product-video/SKILL.md`
  (the same file as `.claude/skills/product-video/SKILL.md`; same steps for any agent) and the rules
  in `docs/agents.md`. When you change one copy of the skill, copy it to the other.
- Steps that call a language model (`opm translate`, the review in `opm footage`) take
  `--engine anthropic|openai|doubao|grok|gemini|qwen`; the key comes from the environment only
  (see "Model providers" in the README). Never ask the user to paste a key into the chat.
- Build: `npm install`. Unit tests: `npm test`. End-to-end render tests: `npm run test:render`
  (needs FFmpeg and Chrome, takes minutes).
- Source is in `src/` (TypeScript, Node 22.19+). Layouts and animation live in `src/template.ts`;
  validation in `src/schema.ts`.
- Do not add facts to example or user data that the material does not contain.
