const express = require('express');
const { z } = require('zod');
const ReviewComment = require('../models/ReviewComment');
const { verifyToken } = require('../middleware/auth');
const { route, memberFile, ownedProject, text, uuid } = require('../middleware/workspace');

const router = express.Router();
router.use(verifyToken);

router.post('/', route(async (req, res) => {
  const file = await memberFile(req.body?.fileId, req.user.id);
  const lineNumber = z.int32().positive().parse(req.body.lineNumber);
  const comment = text(4000).parse(req.body.comment);
  const review = await ReviewComment.create(file.id, lineNumber, comment, req.user.id, req.user.username);
  req.app.get('io')?.to(`project:${file.project_id}`).emit(`file-comment-add:${file.id}`, review);
  res.status(201).json({ review });
}));

router.get('/:fileId', route(async (req, res) => {
  const file = await memberFile(req.params.fileId, req.user.id);
  res.json({ reviews: await ReviewComment.findByFile(file.id) });
}));

router.delete('/:id', route(async (req, res) => {
  const review = await ReviewComment.findById(uuid.parse(req.params.id));
  if (!review) return res.status(404).json({ error: 'Review comment not found.' });
  const file = await memberFile(review.file_id, req.user.id);
  if (req.user.id !== review.user_id) await ownedProject(file.project_id, req.user.id);
  await ReviewComment.delete(review.id);
  req.app.get('io')?.to(`project:${file.project_id}`).emit('file-comment-delete', { id: review.id });
  res.json({ success: true });
}));

module.exports = router;
