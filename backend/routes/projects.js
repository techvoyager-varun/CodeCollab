const express = require('express');
const { z } = require('zod');
const Project = require('../models/Project');
const User = require('../models/User');
const { verifyToken } = require('../middleware/auth');
const { memberProject, ownedProject, route, text, uuid } = require('../middleware/workspace');

const router = express.Router();
router.use(verifyToken);

const projectSchema = z.strictObject({
  name: text(100),
  description: z.string().max(2000).refine(s => !s.includes('\0')).optional(),
  language: text(30).optional(),
});

router.post('/', route(async (req, res) => {
  const { name, description, language } = projectSchema.parse(req.body);
  const project = await Project.create(name, description, req.user.id, language);
  res.status(201).json({ project });
}));

router.get('/', route(async (req, res) => {
  res.json({ projects: await Project.findByUser(req.user.id) });
}));

router.get('/:id', route(async (req, res) => {
  const id = await memberProject(req.params.id, req.user.id);
  const project = await Project.findById(id);
  res.json({ project, members: await Project.getMembers(id) });
}));

router.put('/:id', route(async (req, res) => {
  const { id } = await ownedProject(req.params.id, req.user.id);
  const fields = projectSchema.partial().parse(req.body);
  if (!Object.keys(fields).length) return res.status(400).json({ error: 'No project changes supplied.' });
  res.json({ project: await Project.update(id, fields) });
}));

router.delete('/:id', route(async (req, res) => {
  const { id } = await ownedProject(req.params.id, req.user.id);
  await Project.delete(id);
  req.app.get('io')?.in(`project:${id}`).disconnectSockets(true);
  res.json({ message: 'Project deleted.' });
}));

router.post('/:id/members', route(async (req, res) => {
  const { id } = await ownedProject(req.params.id, req.user.id);
  const { userId } = z.strictObject({ userId: uuid, role: z.literal('editor').optional() }).parse(req.body);
  if (!await User.findById(userId)) return res.status(404).json({ error: 'User not found.' });
  await Project.addMember(id, userId);
  res.json({ members: await Project.getMembers(id) });
}));

router.delete('/:id/members/:userId', route(async (req, res) => {
  const { id } = await ownedProject(req.params.id, req.user.id);
  const userId = uuid.parse(req.params.userId);
  if (req.user.id === userId) return res.status(400).json({ error: 'Cannot remove the project owner.' });
  if (!await Project.removeMember(id, userId)) return res.status(404).json({ error: 'Member not found.' });
  req.app.get('io')?.in(`project:${id}:user:${userId}`).disconnectSockets(true);
  res.json({ members: await Project.getMembers(id) });
}));

router.get('/:id/members', route(async (req, res) => {
  const id = await memberProject(req.params.id, req.user.id);
  res.json({ members: await Project.getMembers(id) });
}));

module.exports = router;
