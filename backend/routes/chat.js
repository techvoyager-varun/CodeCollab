const express = require('express');
const { z } = require('zod');
const Message = require('../models/Message');
const { verifyToken } = require('../middleware/auth');
const { route, memberRoom, text, uuid } = require('../middleware/workspace');

const router = express.Router();
router.use(verifyToken);

const page = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(2147483647).default(0),
});
const messageBody = z.object({
  content: text(4000),
  type: z.enum(['text', 'code']).default('text'),
  replyTo: uuid.nullish(),
});

router.get('/:roomId', route(async (req, res) => {
  const { id } = await memberRoom(req.params.roomId, req.user.id);
  const { limit, offset } = page.parse(req.query);
  res.json({ messages: await Message.findByRoom(id, limit, offset) });
}));

router.post('/:roomId', route(async (req, res) => {
  const { id } = await memberRoom(req.params.roomId, req.user.id);
  const { content, type, replyTo } = messageBody.parse(req.body);
  const message = await Message.create(id, req.user.id, req.user.username, content, type, replyTo);
  req.app.get('io')?.to(id).emit('chat-message', message);
  res.status(201).json({ message });
}));

module.exports = router;
