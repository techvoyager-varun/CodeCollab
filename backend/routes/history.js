const express = require('express');
const { z } = require('zod');
const Version = require('../models/Version');
const { verifyToken } = require('../middleware/auth');
const { route, memberFile, uuid, text, emitSaved } = require('../middleware/workspace');

const router = express.Router();
const revision = z.iso.datetime({ offset: true }).transform(value => new Date(value)).optional();
router.use(verifyToken);

router.get('/:fileId', route(async (req, res) => {
  const file = await memberFile(req.params.fileId, req.user.id);
  res.json({ versions: await Version.findByFile(file.id) });
}));

router.post('/:fileId/snapshot', route(async (req, res) => {
  const file = await memberFile(req.params.fileId, req.user.id);
  const label = text(100).nullish().parse(req.body?.label);
  const expected = revision.parse(req.body?.expectedUpdatedAt);
  if (expected && expected.getTime() !== file.updated_at.getTime()) {
    return res.status(409).json({ error: 'This file changed. Check the latest save before creating a snapshot.' });
  }
  const version = await Version.create(file.id, file.content, req.user.id, label);
  res.status(201).json({ version });
}));

router.post('/:fileId/rollback/:versionId', route(async (req, res) => {
  const { id } = await memberFile(req.params.fileId, req.user.id);
  const expected = revision.parse(req.body?.expectedUpdatedAt);
  const file = await Version.rollback(id, uuid.parse(req.params.versionId), req.user.id, expected);
  emitSaved(req, file);
  res.json({ file, message: 'Rolled back successfully.' });
}));

module.exports = router;
