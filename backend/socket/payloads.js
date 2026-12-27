const { z } = require('zod');
const { uuid, text } = require('../middleware/workspace');

const base = { fileId: uuid, baseUpdatedAt: z.iso.datetime() };
const draft = z.object(base);
const edit = z.object({
  ...base,
  content: z.string().refine(s => !s.includes('\0') && Buffer.byteLength(s) <= 1024 * 1024),
  version: z.int().nonnegative().optional(),
});

const index = z.int().positive();
const cursor = z.object({
  fileId: uuid,
  position: z.object({ lineNumber: index, column: index }),
  selection: z.object({
    startLineNumber: index, startColumn: index, endLineNumber: index, endColumn: index,
  }).nullish(),
});

const chat = z.object({
  roomId: uuid,
  content: text(4000),
  type: z.enum(['text', 'code']).default('text'),
  replyTo: uuid.nullish(),
});

const point = z.object({ x: z.number(), y: z.number() });
const style = {
  id: z.string().min(1).max(100),
  strokeWidth: z.number().positive().max(100),
  color: z.string().regex(/^(#[\da-f]{6}|var\(--[\w-]+\))$/i),
};
const shape = z.discriminatedUnion('type', [
  z.object({ ...style, type: z.enum(['pencil', 'eraser']), points: z.array(point).min(1).max(8192) }),
  z.object({ ...style, type: z.literal('line'), x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() }),
  z.object({ ...style, type: z.literal('rect'), ...point.shape, width: z.number().nonnegative(), height: z.number().nonnegative() }),
  z.object({ ...style, type: z.literal('circle'), cx: z.number(), cy: z.number(), r: z.number().nonnegative() }),
]);

const signal = z.object({
  targetSocketId: z.string().min(1).max(128),
  signal: z.union([
    z.object({ type: z.enum(['screen-share-start', 'screen-share-stop']) }),
    z.object({ sdp: z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().max(65536) }) }),
    z.object({ candidate: z.object({
      candidate: z.string().max(4096), sdpMid: z.string().nullish(),
      sdpMLineIndex: z.int().nullish(), usernameFragment: z.string().nullish(),
    }) }),
  ]),
});

module.exports = { draft, edit, cursor, chat, point, shape, signal };
