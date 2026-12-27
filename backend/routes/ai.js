const express = require('express');
const { z } = require('zod');
const { verifyToken } = require('../middleware/auth');
const { aiLimiter } = require('../middleware/rateLimiter');
const { route, memberProject, text } = require('../middleware/workspace');
const { askGemini, PROMPTS } = require('../services/gemini');
const { queryWithContext } = require('../services/rag');

const router = express.Router();
router.use(verifyToken, aiLimiter);

async function answerRequest(res, generate) {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return res.status(503).json({ error: 'AI is unavailable. Set GEMINI_API_KEY on the server to enable it.' });
  }
  try {
    res.json({ answer: await generate() });
  } catch {
    // Provider errors can include user source code or other sensitive details.
    res.status(502).json({ error: 'The AI service could not complete this request. Try again later.' });
  }
}

router.post('/ask', route(async (req, res) => {
  const question = text(100000).parse(req.body?.question);
  const projectId = req.body.projectId;
  if (projectId != null) await memberProject(projectId, req.user.id);
  await answerRequest(res, () => projectId ? queryWithContext(question, projectId) : askGemini(question));
}));

const actions = {
  explain: PROMPTS.explain,
  debug: (code, language, error) => PROMPTS.debug(code, error, language),
  'generate-tests': PROMPTS.generateTests,
  optimize: PROMPTS.optimize,
  refactor: PROMPTS.refactor,
  review: PROMPTS.review,
  document: PROMPTS.document,
  flowchart: PROMPTS.flowchart,
};

const codeRequest = z.object({
  code: z.string().max(250000).refine(code => code.trim().length > 0, 'Code is required.'),
  language: z.string().max(50).optional(),
  error: z.string().max(100000).optional(),
});

for (const [action, prompt] of Object.entries(actions)) {
  router.post(`/${action}`, route(async (req, res) => {
    const { code, language, error } = codeRequest.parse(req.body);
    await answerRequest(res, () => askGemini(prompt(code, language, error)));
  }));
}

module.exports = router;
