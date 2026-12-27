const { pool, transaction } = require('../config/database');
const File = require('./File');
const RequestError = require('../RequestError');

const Version = {
  async create(fileId, content, createdBy, label = null, client = pool) {
    const result = await client.query(
      `INSERT INTO versions (file_id, content, created_by, label) 
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [fileId, content, createdBy, label]
    );
    return result.rows[0];
  },

  async findByFile(fileId) {
    const result = await pool.query(
      `SELECT v.*, u.username as creator_name
       FROM versions v 
       JOIN users u ON v.created_by = u.id
       WHERE v.file_id = $1 
       ORDER BY v.created_at DESC`,
      [fileId]
    );
    return result.rows;
  },

  async rollback(fileId, versionId, userId, expected) {
    return transaction(async client => {
      const { rows } = await client.query(
        `SELECT v.content, f.content AS previous FROM files f
         JOIN versions v ON v.file_id = f.id
         WHERE f.id = $1 AND v.id = $2 FOR UPDATE OF f`,
        [fileId, versionId]
      );
      if (!rows.length) throw new RequestError(404, 'Version not found for this file.');
      await Version.create(fileId, rows[0].previous, userId, 'Before rollback', client);
      const file = await File.updateContent(fileId, rows[0].content, expected, client);
      if (!file) throw new RequestError(409, 'This file changed. Compare the latest save before restoring.');
      return file;
    });
  },

  async delete(id) {
    await pool.query('DELETE FROM versions WHERE id = $1', [id]);
  }
};

module.exports = Version;
