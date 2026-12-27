const express = require('express');
const { verifyToken } = require('../middleware/auth');
const { canExecute, DISABLED_MESSAGE, executeCode, executionError } = require('../services/executor');

const router = express.Router();

router.post('/', verifyToken, async (req, res) => {
  if (!canExecute(req)) return res.status(403).json({ error: DISABLED_MESSAGE });
  const input = req.body ?? {};
  const error = executionError(input);
  if (error) return res.status(400).json({ error });

  try {
    const { code, language, stdin } = input;
    const result = await executeCode(language, code, stdin);
    res.json(result);
  } catch (err) {
    console.error('[EXECUTE] Error:', err.message);
    res.status(500).json({ error: 'Code execution failed.' });
  }
});

module.exports = router;
