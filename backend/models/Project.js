const { pool, transaction } = require('../config/database');

const Project = {
  async create(name, description, ownerId, language) {
    return transaction(async client => {
      const result = await client.query(
        `INSERT INTO projects (name, description, owner_id, language) 
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [name, description || '', ownerId, language || 'javascript']
      );

      const project = result.rows[0];

      
      await client.query(
        `INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [project.id, ownerId]
      );

      await client.query(
        "INSERT INTO rooms (project_id, name, created_by) VALUES ($1, 'Main', $2)",
        [project.id, ownerId]
      );
      return project;
    });
  },

  async findByUser(userId) {
    const result = await pool.query(
      `SELECT p.*, u.username as owner_name,
        (SELECT COUNT(*) FROM project_members WHERE project_id = p.id) as member_count,
        (SELECT COUNT(*) FROM files WHERE project_id = p.id AND type = 'file') as file_count
       FROM projects p
       JOIN project_members pm ON p.id = pm.project_id
       JOIN users u ON p.owner_id = u.id
       WHERE pm.user_id = $1
       ORDER BY p.created_at DESC`,
      [userId]
    );
    return result.rows;
  },

  async findById(id) {
    const result = await pool.query(
      `SELECT p.*, u.username as owner_name
       FROM projects p 
       JOIN users u ON p.owner_id = u.id 
       WHERE p.id = $1`,
      [id]
    );
    return result.rows[0];
  },

  async update(id, fields) {
    const result = await pool.query(
      `UPDATE projects SET name = COALESCE($2, name), description = COALESCE($3, description),
         language = COALESCE($4, language) WHERE id = $1 RETURNING *`,
      [id, fields.name, fields.description, fields.language]
    );
    return result.rows[0];
  },

  async delete(id) {
    await pool.query('DELETE FROM projects WHERE id = $1', [id]);
  },

  async addMember(projectId, userId, client = pool) {
    await client.query(
      `INSERT INTO project_members (project_id, user_id, role) 
       VALUES ($1, $2, 'editor') ON CONFLICT DO NOTHING`,
      [projectId, userId]
    );
  },

  // Serialize link redemption and revocation on the same project row.
  async redeemInvite(roomId, userId, version) {
    return transaction(async client => {
      const { rows } = await client.query(
        `SELECT p.id FROM projects p JOIN rooms r ON r.project_id = p.id
         WHERE r.id = $1 AND p.invite_version = $2 FOR UPDATE OF p`,
        [roomId, version]
      );
      if (!rows.length) return false;
      await Project.addMember(rows[0].id, userId, client);
      return true;
    });
  },

  async removeMember(projectId, userId) {
    return transaction(async client => {
      await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
      const result = await client.query(
        "DELETE FROM project_members WHERE project_id = $1 AND user_id = $2 AND role <> 'owner'",
        [projectId, userId]
      );
      if (result.rowCount) {
        await client.query('UPDATE projects SET invite_version = invite_version + 1 WHERE id = $1', [projectId]);
      }
      return result.rowCount > 0;
    });
  },

  async getMembers(projectId) {
    const result = await pool.query(
      `SELECT u.id, u.username, u.avatar_color, pm.role, pm.joined_at
       FROM project_members pm
       JOIN users u ON pm.user_id = u.id
       WHERE pm.project_id = $1
       ORDER BY pm.joined_at`,
      [projectId]
    );
    return result.rows;
  },

  async isMember(projectId, userId) {
    const result = await pool.query(
      'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2',
      [projectId, userId]
    );
    return result.rows.length > 0;
  }
};

module.exports = Project;
