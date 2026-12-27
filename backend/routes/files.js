const express = require('express');
const { z } = require('zod');
const File = require('../models/File');
const { verifyToken } = require('../middleware/auth');
const { route, memberFile, memberProject, emitSaved, uuid, text } = require('../middleware/workspace');

const router = express.Router();
router.use(verifyToken);

const filename = text(255)
  .refine(name => !/[<>:"/\\|?*\x00-\x1f]|\.$/.test(name), 'Use a single valid file or folder name.')
  .refine(name => !/^(con|nul|prn|aux|com[1-9]|lpt[1-9])(\.|$)/i.test(name), 'Reserved filename.');
const content = z.string().refine(s => !s.includes('\0'), 'Binary files are not supported.')
  .refine(s => Buffer.byteLength(s) <= 1024 * 1024, 'File size cannot exceed 1 MiB.');
const createSchema = z.object({
  projectId: uuid, parentId: uuid.nullish(), name: filename,
  type: z.enum(['file', 'folder']).default('file'), content: content.default(''),
});
const saveSchema = z.object({
  content, expectedUpdatedAt: z.iso.datetime({ offset: true }).transform(value => new Date(value)).optional(),
});

function treeChange(req, action, file) {
  const { content, ...metadata } = file;
  req.app.get('io')?.to(`project:${file.project_id}`).emit('file-tree-change', { action, file: metadata });
}

router.post('/', route(async (req, res) => {
  const fields = createSchema.parse(req.body);
  await memberProject(fields.projectId, req.user.id);
  if (fields.type === 'folder' && fields.content) return res.status(400).json({ error: 'Folders cannot contain text.' });
  const file = await File.create(fields);
  treeChange(req, 'create', file);
  res.status(201).json({ file });
}));

router.get('/tree/:projectId', route(async (req, res) => {
  const projectId = await memberProject(req.params.projectId, req.user.id);
  res.json({ files: await File.getTree(projectId) });
}));

router.get('/search/:projectId', route(async (req, res) => {
  const projectId = await memberProject(req.params.projectId, req.user.id);
  const query = text(120).parse(req.query.q);
  res.json({ results: await File.search(projectId, query) });
}));

router.get('/:id/content', route(async (req, res) => {
  res.json({ file: await memberFile(req.params.id, req.user.id) });
}));

router.put('/:id', route(async (req, res) => {
  const { content, expectedUpdatedAt } = saveSchema.parse(req.body);
  const { id } = await memberFile(req.params.id, req.user.id);
  const file = await File.updateContent(id, content, expectedUpdatedAt);
  if (!file) {
    const latest = await memberFile(id, req.user.id);
    return res.status(409).json({ error: 'This file has changed. Review the latest version before saving.', file: latest });
  }
  emitSaved(req, file);
  res.json({ file });
}));

router.put('/:id/rename', route(async (req, res) => {
  const current = await memberFile(req.params.id, req.user.id, true);
  const file = await File.rename(current, filename.parse(req.body?.name));
  treeChange(req, 'rename', file);
  res.json({ file });
}));

router.delete('/:id', route(async (req, res) => {
  const file = await memberFile(req.params.id, req.user.id, true);
  await File.delete(file);
  treeChange(req, 'delete', file);
  res.json({ message: 'File deleted.' });
}));

module.exports = router;
