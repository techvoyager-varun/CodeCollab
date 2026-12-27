const { z } = require('zod');
const Project = require('../models/Project');
const File = require('../models/File');
const Room = require('../models/Room');
const RequestError = require('../RequestError');

const uuid = z.uuid('Invalid ID.').toLowerCase();
const text = (max) => z.string().trim().min(1).max(max).refine(s => !s.includes('\0'), 'Invalid text.');

// Express 4 does not propagate rejected async handlers to error middleware.
function route(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: err.issues[0].message });
      }
      if (err instanceof RequestError) return res.status(err.status).json({ error: err.message });
      if (err.code === '23503') return res.status(409).json({ error: 'Referenced item no longer exists.' });
      console.error('[API]', req.method, req.route?.path, err.message);
      res.status(500).json({ error: 'Could not complete request.' });
    }
  };
}

async function memberProject(projectId, userId) {
  const id = uuid.parse(projectId);
  if (!await Project.isMember(id, userId)) throw new RequestError(403, 'Access denied.');
  return id;
}

async function ownedProject(projectId, userId) {
  const project = await Project.findById(uuid.parse(projectId));
  if (!project) throw new RequestError(404, 'Project not found.');
  if (project.owner_id !== userId) throw new RequestError(403, 'Only the project owner can do this.');
  return project;
}

async function memberRoom(roomId, userId) {
  const room = await Room.findById(uuid.parse(roomId));
  if (!room) throw new RequestError(404, 'Room not found.');
  await memberProject(room.project_id, userId);
  return room;
}

async function memberFile(fileId, userId, allowFolder = false) {
  const file = await File.findById(uuid.parse(fileId));
  if (!file) throw new RequestError(404, 'File not found.');
  await memberProject(file.project_id, userId);
  if (!allowFolder && file.type !== 'file') throw new RequestError(400, 'Select a file.');
  return file;
}

function emitSaved(req, file) {
  req.app.get('io')?.to(`project:${file.project_id}`).emit('file-saved', {
    fileId: file.id, savedBy: req.user.username, userId: req.user.id,
    content: file.content, updated_at: file.updated_at,
  });
}

module.exports = {
  route, RequestError, memberProject, ownedProject, memberRoom, memberFile, emitSaved, uuid, text,
};
