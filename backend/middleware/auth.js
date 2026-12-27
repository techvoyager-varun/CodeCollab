const jwt = require('jsonwebtoken');
const { z } = require('zod');

const accessClaims = z.object({
  id: z.uuid(),
  username: z.string().min(1),
  role: z.string(),
  exp: z.number(),
  // Invitations use the same signing key but must never authenticate a session.
  aud: z.undefined().optional(),
});

function verifyAccessToken(token) {
  const claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  return accessClaims.parse(claims);
}

function verifyToken(req, res, next) {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: 'Access denied. No token provided.' });
  try {
    req.user = verifyAccessToken(token);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
  next();
}

module.exports = { verifyToken, verifyAccessToken };
