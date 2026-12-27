'use client';
import { useEffect, useRef, useState } from 'react';
import { download } from './download';

const tools = ['pencil', 'line', 'rect', 'circle', 'eraser'];
const colors = ['accent', 'text-1', 'success', 'error', 'cyan', 'warning'];

function Shape({ shape }) {
  const stroke = { fill: 'none', stroke: shape.color, strokeWidth: shape.strokeWidth };
  switch (shape.type) {
    case 'pencil':
    case 'eraser':
      return <polyline {...stroke} points={shape.points.map(p => p.x + ',' + p.y).join(' ')}
        strokeLinecap="round" strokeLinejoin="round" />;
    case 'line':
      return <line {...stroke} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} />;
    case 'rect':
      return <rect {...stroke} x={shape.x} y={shape.y} width={shape.width} height={shape.height} />;
    case 'circle':
      return <circle {...stroke} cx={shape.cx} cy={shape.cy} r={shape.r} />;
    default:
      return null;
  }
}

function makeShape({ id, type, strokeWidth, color, start, points }, end) {
  const style = { id, type, strokeWidth, color };
  if (type === 'line') return { ...style, x1: start.x, y1: start.y, x2: end.x, y2: end.y };
  if (type === 'rect') {
    return {
      ...style, x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
      width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y),
    };
  }
  if (type === 'circle') {
    return { ...style, cx: start.x, cy: start.y, r: Math.hypot(end.x - start.x, end.y - start.y) };
  }
  return { ...style, points: [...points, end] };
}

function coordinates(event) {
  const point = new DOMPoint(event.clientX, event.clientY);
  const local = point.matrixTransform(event.currentTarget.getScreenCTM().inverse());
  return {
    x: Math.round(Math.min(1200, Math.max(0, local.x))),
    y: Math.round(Math.min(800, Math.max(0, local.y))),
  };
}

export default function Whiteboard({ socket }) {
  const [shapes, setShapes] = useState([]);
  const [tool, setTool] = useState('pencil');
  const [color, setColor] = useState('accent');
  const [width, setWidth] = useState(4);
  const [preview, setPreview] = useState(null);
  const [peers, setPeers] = useState({});
  const svg = useRef(null);
  const drawing = useRef(null);
  const lastPreview = useRef(0);

  useEffect(() => {
    if (!socket) return;
    const update = (id, fields) => setPeers(prev => ({ ...prev, [id]: { ...prev[id], ...fields } }));
    const events = {
      'whiteboard-init': initial => {
        setShapes(initial);
        setPeers({});
      },
      'whiteboard-draw-add': shape => setShapes(prev => [...prev, shape]),
      'whiteboard-clear': () => { setShapes([]); setPeers({}); },
      'whiteboard-draw-raw': ({ userId, tempShape }) => update(userId, { tempShape }),
      'whiteboard-draw-raw-end': ({ userId }) => update(userId, { tempShape: null }),
      'whiteboard-cursor': peer => update(peer.userId, peer),
      'user-left': ({ username }) => setPeers(prev =>
        Object.fromEntries(Object.entries(prev).filter(([, peer]) => peer.username !== username))),
    };
    for (const [name, handler] of Object.entries(events)) socket.on(name, handler);
    socket.emit('whiteboard-load');
    return () => {
      for (const [name, handler] of Object.entries(events)) socket.off(name, handler);
      if (socket.connected) socket.emit('whiteboard-draw-raw-end');
    };
  }, [socket]);

  function begin(event) {
    if (!socket?.connected || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = coordinates(event);
    drawing.current = {
      id: Math.random().toString(36).slice(2), type: tool,
      color: 'var(--' + (tool === 'eraser' ? 'base' : color) + ')',
      strokeWidth: tool === 'eraser' ? width * 3 : width, start, points: [start],
    };
    setPreview(makeShape(drawing.current, start));
  }

  function move(event) {
    if (!event.isPrimary) return;
    const position = coordinates(event);
    const broadcast = socket?.connected && event.timeStamp - lastPreview.current >= 40;
    if (broadcast) {
      socket.volatile.emit('whiteboard-cursor', position);
      lastPreview.current = event.timeStamp;
    }
    const active = drawing.current;
    if (!active) return;
    const shape = makeShape(active, position);
    if (shape.points && shape.points.length < 8192) active.points = shape.points;
    setPreview(shape);
    if (broadcast) socket.volatile.emit('whiteboard-draw-raw', shape);
  }

  function finish(event) {
    if (!event.isPrimary || !drawing.current) return;
    if (socket?.connected && event.type === 'pointerup') {
      const shape = makeShape(drawing.current, coordinates(event));
      setShapes(prev => [...prev, shape]);
      socket?.emit('whiteboard-draw-add', shape);
    }
    socket?.emit('whiteboard-draw-raw-end');
    drawing.current = null;
    setPreview(null);
  }

  function exportDrawing() {
    const copy = svg.current.cloneNode(true);
    copy.querySelector('[data-previews]').remove();
    copy.setAttribute('width', '1200');
    copy.setAttribute('height', '800');
    copy.removeAttribute('style');
    copy.removeAttribute('class');
    const theme = getComputedStyle(svg.current);
    for (const name of ['base', 'border', ...colors]) {
      copy.style.setProperty('--' + name, theme.getPropertyValue('--' + name));
    }
    download('whiteboard.svg', new XMLSerializer().serializeToString(copy), 'image/svg+xml');
  }

  function clear() {
    if (!window.confirm('Clear the whiteboard for everyone in this room?')) return;
    setShapes([]);
    socket?.emit('whiteboard-clear');
  }

  const button = 'px-2 py-1 rounded-sm hover:bg-brand-surface2 aria-pressed:bg-brand-accentMuted aria-pressed:text-brand-accent';
  return (
    <section className="w-full h-full flex flex-col min-h-0 select-none bg-brand-surface1">
      <div className="flex flex-wrap gap-2 items-center px-2 py-1 border-b border-brand-border bg-brand-base text-xs">
        <div className="flex flex-wrap">
          {tools.map(name => (
            <button key={name} aria-pressed={tool === name} className={button + ' capitalize'}
              onClick={() => setTool(name)}>{name === 'rect' ? 'Rectangle' : name}</button>
          ))}
        </div>
        <div className="flex gap-1 items-center">
          {colors.map(name => (
            <button key={name} aria-label={'Draw with ' + name} aria-pressed={color === name}
              onClick={() => setColor(name)} disabled={tool === 'eraser'}
              className="rounded-full size-5 border-2 border-brand-base aria-pressed:ring-1 disabled:opacity-40"
              style={{ backgroundColor: 'var(--' + name + ')' }} />
          ))}
          <select aria-label="Stroke width" value={width} onChange={e => setWidth(Number(e.target.value))}
            className="bg-brand-surface1 px-1 py-1 rounded-sm">
            {[2, 4, 8].map(size => <option key={size} value={size}>{size}px</option>)}
          </select>
        </div>
        <div className="flex flex-wrap">
          <button className={button} title="Undo your last stroke" disabled={!shapes.length || !socket?.connected}
            onClick={() => socket.emit('whiteboard-undo')}>Undo</button>
          <button className={button} onClick={exportDrawing}>Save SVG</button>
          <button className={button + ' text-brand-error'} disabled={!shapes.length || !socket?.connected} onClick={clear}>Clear</button>
        </div>
        {!socket?.connected && <span role="status">Drawing paused while offline</span>}
      </div>
      <div className="flex-1 min-h-0 grid place-items-center" style={{ containerType: 'size' }}>
        <svg ref={svg} viewBox="0 0 1200 800" aria-label="Shared whiteboard"
          className="cursor-crosshair touch-none" style={{ width: 'min(100%, 150cqh)' }}
          onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
          <defs>
            <pattern id="board-grid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path d="M 30 0 L 0 0 0 30" fill="none" stroke="var(--border)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="var(--base)" />
          <rect width="100%" height="100%" fill="url(#board-grid)" />
          {shapes.map(shape => <Shape key={shape.id} shape={shape} />)}
          <g data-previews="">
            {preview && <Shape shape={preview} />}
            {Object.entries(peers).map(([id, peer]) => (
              <g key={id}>
                {peer.tempShape && <Shape shape={peer.tempShape} />}
                {peer.pos && (
                  <g transform={'translate(' + peer.pos.x + ' ' + peer.pos.y + ')'}>
                    <circle r={5} fill={peer.avatarColor} />
                    <text x={10} y={5} fill="var(--text-1)" fontSize={16}>{peer.username}</text>
                  </g>
                )}
              </g>
            ))}
          </g>
        </svg>
      </div>
    </section>
  );
}
