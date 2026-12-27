'use client';
const key = 'codecollab-editor';
const defaults = { fontSize: 14, tabSize: 2, wrap: true, minimap: false };

export function initialSettings() {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(key)) }; }
  catch { return defaults; }
}

export default function SettingsPanel({ settings, setSettings, autoSave, toggleAutoSave, executionEnabled }) {
  function change(next) {
    localStorage.setItem(key, JSON.stringify(next));
    setSettings(next);
  }
  return <section className="p-4 space-y-5 text-sm">
    <h2 className="font-semibold text-lg">Editor settings</h2>
    <label className="block">Font size · {settings.fontSize}px
      <input className="w-full block mt-3" type="range" min="11" max="24" value={settings.fontSize}
        onChange={e => change({ ...settings, fontSize: Number(e.target.value) })} />
    </label>
    <label className="flex justify-between items-center">Indentation
      <select className="bg-brand-surface2 p-2" value={settings.tabSize}
        onChange={e => change({ ...settings, tabSize: Number(e.target.value) })}>
        {[2, 4, 8].map(n => <option key={n} value={n}>{n} spaces</option>)}
      </select>
    </label>
    {[['wrap', 'Wrap long lines'], ['minimap', 'Show minimap']].map(([id, label]) =>
      <label key={id} className="flex gap-2">
        <input type="checkbox" checked={settings[id]} onChange={() => change({ ...settings, [id]: !settings[id] })} />{label}
      </label>)}
    <label className="flex gap-2"><input type="checkbox" checked={autoSave} onChange={toggleAutoSave} />Auto save</label>
    <p className="text-xs text-brand-text2 leading-relaxed">Auto save writes your edits after a short pause while connected. Unsaved drafts stay in this browser tab during reloads.</p>
    <button className="text-brand-accent" onClick={() => { change(defaults); if (autoSave) toggleAutoSave(); }}>Reset preferences</button>
    <p className="text-xs text-brand-text3 border-t border-brand-border pt-4">{executionEnabled ?
      'Local execution is enabled. Only run code you trust.' :
      'The runner and shell are disabled. They require a trusted local server with host execution enabled.'}</p>
  </section>;
}
