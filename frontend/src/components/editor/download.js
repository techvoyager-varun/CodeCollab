import { api } from '@/lib/api';
import { archivePath } from '@/lib/workspace';

export function download(name, data, type = 'text/plain;charset=utf-8') {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export async function exportProject(name, files, tabs) {
  const { zip, strToU8 } = await import('fflate');
  const archive = Object.create(null);
  const open = new Map(tabs.map(doc => [doc.id, doc.content]));
  for (const file of files) {
    const path = archivePath(file);
    if (Object.hasOwn(archive, path)) throw new Error('Duplicate project path: ' + path);
    const text = file.type === 'folder' ? '' : open.get(file.id) ??
      (await api.get('/api/files/' + file.id + '/content')).file.content;
    archive[path] = strToU8(text);
  }
  const compressed = await new Promise((resolve, reject) =>
    zip(archive, (error, bytes) => error ? reject(error) : resolve(bytes)));
  download(name + '.zip', compressed, 'application/zip');
}
