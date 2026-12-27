import { cpSync } from 'node:fs';

// Serve the same pinned editor and workers locally in dev and standalone builds.
cpSync('node_modules/monaco-editor/min/vs', 'public/monaco/vs', { recursive: true });
cpSync('node_modules/monaco-editor/LICENSE', 'public/monaco/LICENSE');
