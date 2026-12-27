const { pool } = require('../config/database');
const { askGemini, PROMPTS, getAI } = require('./gemini');
const File = require('../models/File');


function chunkText(text, chunkSize = 500, overlap = 50) {
  const chunks = [];
  const lines = text.split('\n');
  let currentChunk = [];
  let currentLength = 0;

  for (const line of lines) {
    currentChunk.push(line);
    currentLength += line.length + 1;

    if (currentLength >= chunkSize) {
      chunks.push(currentChunk.join('\n'));
      
      const overlapLines = Math.max(2, Math.floor(overlap / 20));
      currentChunk = currentChunk.slice(-overlapLines);
      currentLength = currentChunk.join('\n').length;
    }
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk.join('\n'));
  }

  return chunks;
}


async function generateEmbedding(text) {
  try {
    if (!process.env.GEMINI_EMBEDDING_MODEL) return null;
    const client = getAI();
    const response = await client.models.embedContent({
      model: process.env.GEMINI_EMBEDDING_MODEL,
      config: { outputDimensionality: 768 },
      contents: text
    });
    return response.embeddings?.[0]?.values ?? null;
  } catch (err) {
    console.warn('[RAG] Embeddings unavailable, using text search.');
    return null;
  }
}


async function storeEmbedding(fileId, projectId, chunk, embedding) {
  try {
    const vectorStr = `[${embedding.join(',')}]`;
    await pool.query(
      `INSERT INTO embeddings (file_id, project_id, chunk, embedding) 
       VALUES ($1, $2, $3, $4)`,
      [fileId, projectId, chunk, vectorStr]
    );
  } catch (err) {
    console.error('[RAG] Store embedding failed:', err.message);
  }
}


async function indexFile(fileId, projectId, content, fileName) {
  
  await pool.query('DELETE FROM embeddings WHERE file_id = $1', [fileId]);

  if (!content || content.trim().length === 0) return;

  const chunks = chunkText(content);

  for (const chunk of chunks) {
    const labeledChunk = `// File: ${fileName}\n${chunk}`;
    const embedding = await generateEmbedding(labeledChunk);
    if (embedding) {
      await storeEmbedding(fileId, projectId, labeledChunk, embedding);
    }
  }

  console.log(`[RAG] Indexed ${chunks.length} chunks from ${fileName}`);
}


async function indexProject(projectId) {
  const files = await File.findByProject(projectId);
  let totalChunks = 0;

  for (const file of files) {
    if (file.content && file.content.trim().length > 0) {
      const chunks = chunkText(file.content);
      totalChunks += chunks.length;

      
      await pool.query('DELETE FROM embeddings WHERE file_id = $1', [file.id]);

      for (const chunk of chunks) {
        const labeledChunk = `// File: ${file.name}\n${chunk}`;
        const embedding = await generateEmbedding(labeledChunk);
        if (embedding) {
          await storeEmbedding(file.id, projectId, labeledChunk, embedding);
        }
      }
    }
  }

  console.log(`[RAG] Indexed project: ${files.length} files, ${totalChunks} chunks`);
  return { files: files.length, chunks: totalChunks };
}


async function searchSimilar(embedding, projectId, topK = 5) {
  try {
    const vectorStr = `[${embedding.join(',')}]`;
    const result = await pool.query(
      `SELECT chunk, file_id, 1 - (embedding <=> $1) as similarity
       FROM embeddings 
       WHERE project_id = $2
       ORDER BY embedding <=> $1 
       LIMIT $3`,
      [vectorStr, projectId, topK]
    );
    return result.rows;
  } catch (err) {
    console.error('[RAG] Similarity search failed:', err.message);
    return [];
  }
}


// Rank saved files locally when there is no vector index. Limit the excerpts
// sent to the provider and show paths so similarly named files stay distinct.
function relevantExcerpts(files, question) {
  const terms = [...new Set(question.toLowerCase().match(/[a-z0-9_]{3,}/g))].slice(0, 16);
  return files.filter(file => file.content?.trim()).map(file => {
    const path = file.path || file.name;
    const source = file.content.toLowerCase();
    let score = 0;
    let start = source.length;
    for (const term of terms) {
      if (path.toLowerCase().includes(term)) score += 3;
      const index = source.indexOf(term);
      if (index >= 0) {
        score++;
        start = Math.min(start, index);
      }
    }
    const from = start === source.length ? 0 : Math.max(0, start - 300);
    return { path, score, excerpt: file.content.slice(from, from + 1600) };
  }).sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .slice(0, 5).map(hit => '// File: ' + hit.path + '\n' + hit.excerpt).join('\n\n---\n\n');
}

async function queryWithContext(question, projectId) {
  
  const questionEmbedding = await generateEmbedding(question);

  let context = '';

  if (questionEmbedding) {
    
    const results = await searchSimilar(questionEmbedding, projectId);

    if (results.length > 0) {
      context = results.map(r => r.chunk).join('\n\n---\n\n');
    }
  }

  
  if (!context) {
    const files = await File.findByProject(projectId);
    context = relevantExcerpts(files, question);
  }

  
  const prompt = PROMPTS.ragQuery(question, context);
  const answer = await askGemini(prompt);
  return answer;
}

module.exports = { relevantExcerpts, chunkText, generateEmbedding, storeEmbedding, indexFile, indexProject, searchSimilar, queryWithContext };
