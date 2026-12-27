import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

function append(list, review) {
  if (list.some(r => r.id === review.id)) return list;
  return [...list, review].sort((a, b) => a.line_number - b.line_number);
}

export default function useReviews(fileId, socket) {
  const [reviews, setReviews] = useState([]);
  const toast = useToast();
  useEffect(() => {
    if (!fileId) return;
    let active = true;
    let events = [];
    function update(fn) {
      events?.push(fn);
      setReviews(fn);
    }
    const add = review => update(prev => append(prev, review));
    const remove = ({ id }) => update(prev => prev.filter(c => c.id !== id));
    api.get('/api/reviews/' + fileId).then(data => {
      if (active) setReviews(events.reduce((list, fn) => fn(list), data.reviews));
    }).catch(e => { if (active) toast.error(e.message); })
      .finally(() => { events = null; });
    socket?.on('file-comment-add:' + fileId, add);
    socket?.on('file-comment-delete', remove);
    return () => {
      active = false;
      socket?.off('file-comment-add:' + fileId, add);
      socket?.off('file-comment-delete', remove);
    };
  }, [fileId, socket, toast]);
  async function add(lineNumber, comment) {
    try {
      const data = await api.post('/api/reviews', { fileId, lineNumber, comment });
      setReviews(prev => append(prev, data.review));
      return true;
    } catch (e) { toast.error(e.message); return false; }
  }
  async function remove(id) {
    try {
      await api.delete('/api/reviews/' + id);
      setReviews(prev => prev.filter(c => c.id !== id));
    } catch (e) { toast.error(e.message); }
  }
  return { comments: reviews.filter(r => r.file_id === fileId), add, remove };
}
