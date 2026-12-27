const { pool } = require('../config/database');
const RequestError = require('../RequestError');

const Message = {
  async create(roomId, userId, username, content, type = 'text', replyTo = null) {
    const result = await pool.query(
      `INSERT INTO messages (room_id, user_id, username, content, type, reply_to) 
       SELECT $1, $2, $3, $4, $5, $6
       WHERE $6::uuid IS NULL OR EXISTS (SELECT 1 FROM messages WHERE id = $6 AND room_id = $1)
       RETURNING *`,
      [roomId, userId, username, content, type, replyTo]
    );
    if (!result.rows.length) throw new RequestError(400, 'Reply must refer to a message in this room.');
    return result.rows[0];
  },

  async findByRoom(roomId, limit = 50, offset = 0) {
    const result = await pool.query(
      `SELECT m.*, u.avatar_color
       FROM messages m 
       JOIN users u ON m.user_id = u.id
       WHERE m.room_id = $1 
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT $2 OFFSET $3`,
      [roomId, limit, offset]
    );
    return result.rows.reverse();
  },

  async findById(id) {
    const result = await pool.query('SELECT * FROM messages WHERE id = $1', [id]);
    return result.rows[0];
  },

  async delete(id) {
    await pool.query('DELETE FROM messages WHERE id = $1', [id]);
  }
};

module.exports = Message;
