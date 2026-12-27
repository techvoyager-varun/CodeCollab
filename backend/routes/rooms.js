const express = require('express');
const jwt = require('jsonwebtoken');
const Room = require('../models/Room');
const Project = require('../models/Project');
const { verifyToken } = require('../middleware/auth');
const { memberProject, memberRoom, ownedProject, route, text, uuid } = require('../middleware/workspace');

const router = express.Router();
router.use(verifyToken);

const inviteAudience = 'codecollab-room-invite';
const expiresIn = 24 * 60 * 60;

router.post('/', route(async (req, res) => {
  const projectId = await memberProject(req.body?.projectId, req.user.id);
  const name = text(100).parse(req.body?.name);
  const room = await Room.create(projectId, name, req.user.id);
  res.status(201).json({ room });
}));

router.get('/:id', route(async (req, res) => {
  res.json({ room: await memberRoom(req.params.id, req.user.id) });
}));

router.get('/project/:projectId', route(async (req, res) => {
  const projectId = await memberProject(req.params.projectId, req.user.id);
  res.json({ rooms: await Room.findByProject(projectId) });
}));

router.post('/:id/invite', route(async (req, res) => {
  const room = await memberRoom(req.params.id, req.user.id);
  const project = await ownedProject(room.project_id, req.user.id);
  const token = jwt.sign(
    { roomId: room.id, version: project.invite_version },
    process.env.JWT_SECRET,
    { audience: inviteAudience, expiresIn }
  );
  res.set('Cache-Control', 'no-store').json({ token, expiresIn });
}));

router.post('/:id/join', route(async (req, res) => {
  const roomId = uuid.parse(req.params.id);
  const token = text(2048).parse(req.body?.token);
  let invitation;
  try {
    invitation = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'], audience: inviteAudience,
    });
  } catch {
    return res.status(403).json({ error: 'Invalid or expired invitation.' });
  }
  if (invitation.roomId !== roomId || !await Project.redeemInvite(roomId, req.user.id, invitation.version)) {
    return res.status(403).json({ error: 'Invalid or revoked invitation.' });
  }
  res.json({ room: await memberRoom(roomId, req.user.id) });
}));

router.delete('/:id', route(async (req, res) => {
  const room = await memberRoom(req.params.id, req.user.id);
  if (room.created_by !== req.user.id && room.owner_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the room creator or project owner can delete this room.' });
  }
  await Room.delete(room.id);
  req.app.get('io')?.in(room.id).disconnectSockets(true);
  res.json({ message: 'Room deleted.' });
}));

module.exports = router;
