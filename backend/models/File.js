const { pool, transaction } = require('../config/database');
const RequestError = require('../RequestError');

// All tree writes take the project row lock first. This serializes concurrent
// duplicate-name checks and protects folder paths while descendants are renamed.
async function nodePath(client, projectId, parentId, name, id = null) {
  await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
  let prefix = '';
  if (parentId) {
    const { rows } = await client.query(
      "SELECT path FROM files WHERE id = $1 AND project_id = $2 AND type = 'folder'",
      [parentId, projectId]
    );
    if (!rows.length) throw new RequestError(400, 'Choose a folder from this project.');
    prefix = rows[0].path;
  }
  const conflict = await client.query(
    `SELECT 1 FROM files WHERE project_id = $1 AND parent_id IS NOT DISTINCT FROM $2
       AND lower(name) = lower($3) AND id IS DISTINCT FROM $4 LIMIT 1`,
    [projectId, parentId, name, id]
  );
  if (conflict.rowCount) throw new RequestError(409, 'A file or folder with that name already exists.');
  return `${prefix}/${name}`;
}

const File = {
  async create({ name, projectId, type, parentId, content }) {
    return transaction(async client => {
      const path = await nodePath(client, projectId, parentId, name);
      const language = type === 'file' ? File.detectLanguage(name) : 'plaintext';
      const { rows } = await client.query(
        `INSERT INTO files (name, path, content, type, parent_id, project_id, language)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [name, path, content, type, parentId, projectId, language]
      );
      return rows[0];
    });
  },

  async findById(id) {
    const result = await pool.query('SELECT * FROM files WHERE id = $1', [id]);
    return result.rows[0];
  },

  async getTree(projectId) {
    const result = await pool.query(
      `SELECT id, name, path, type, parent_id, language, updated_at
       FROM files WHERE project_id = $1
       ORDER BY type DESC, name ASC`,
      [projectId]
    );
    return result.rows;
  },

  // pg exposes timestamps as JavaScript Dates. Compare at that precision and
  // advance by at least 1 ms, even when two writes land in the same millisecond.
  async updateContent(id, content, expectedUpdatedAt = null, client = pool) {
    const result = await client.query(
      `UPDATE files SET content = $1,
         updated_at = GREATEST(date_trunc('milliseconds', clock_timestamp()::timestamp),
                              date_trunc('milliseconds', updated_at) + interval '1 millisecond')
       WHERE id = $2 AND type = 'file'
         AND ($3::timestamp IS NULL OR date_trunc('milliseconds', updated_at) = $3::timestamp)
       RETURNING *`,
      [content, id, expectedUpdatedAt]
    );
    return result.rows[0];
  },

  async rename(file, name) {
    return transaction(async client => {
      const path = await nodePath(client, file.project_id, file.parent_id, name, file.id);
      const language = file.type === 'file' ? File.detectLanguage(name) : 'plaintext';
      const { rows } = await client.query(
        'UPDATE files SET name = $1, path = $2, language = $3 WHERE id = $4 RETURNING *',
        [name, path, language, file.id]
      );
      if (!rows.length) throw new RequestError(404, 'File not found.');
      if (file.type === 'folder') {
        await client.query(
          `WITH RECURSIVE tree(id, path) AS (
             SELECT id, path FROM files WHERE id = $1
             UNION ALL
             SELECT f.id, t.path || '/' || f.name FROM tree t JOIN files f ON f.parent_id = t.id
             WHERE f.project_id = $2
           )
           UPDATE files f SET path = tree.path FROM tree WHERE f.id = tree.id`,
          [file.id, file.project_id]
        );
      }
      return rows[0];
    });
  },

  async delete(file) {
    await transaction(async client => {
      await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [file.project_id]);
      await client.query('DELETE FROM files WHERE id = $1', [file.id]);
    });
  },

  async search(projectId, query) {
    // Literal matches only. Keep response size bounded even for long generated lines.
    const { rows } = await pool.query(
      `SELECT f.id, f.path, l.number::int AS line,
              substr(l.text, greatest(1, strpos(lower(l.text), lower($2)) - 40), 180) AS excerpt
       FROM files f CROSS JOIN LATERAL
         string_to_table(f.content, chr(10)) WITH ORDINALITY AS l(text, number)
       WHERE f.project_id = $1 AND f.type = 'file'
         AND strpos(lower(f.content), lower($2)) > 0 AND strpos(lower(l.text), lower($2)) > 0
       ORDER BY f.path, l.number LIMIT 100`,
      [projectId, query]
    );
    return rows;
  },

  async findByProject(projectId) {
    const result = await pool.query(
      'SELECT id, name, path, content, language FROM files WHERE project_id = $1 AND type = $2',
      [projectId, 'file']
    );
    return result.rows;
  },

  detectLanguage(filename) {
    const ext = filename.split('.').pop().toLowerCase();
    const langMap = {
      js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
      py: 'python', java: 'java', cpp: 'cpp', c: 'c', cs: 'csharp',
      go: 'go', rs: 'rust', rb: 'ruby', php: 'php', swift: 'swift',
      kt: 'kotlin', html: 'html', css: 'css', scss: 'scss',
      json: 'json', md: 'markdown', yml: 'yaml', yaml: 'yaml',
      sql: 'sql', sh: 'shell', bash: 'shell', xml: 'xml',
      txt: 'plaintext', mjs: 'javascript', cjs: 'javascript',
      h: 'c', hpp: 'cpp', cc: 'cpp', lua: 'lua', r: 'r',
      dart: 'dart', vue: 'html', toml: 'ini', ini: 'ini',
    };
    return Object.hasOwn(langMap, ext) ? langMap[ext] : 'plaintext';
  }
};

module.exports = File;
