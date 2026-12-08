import { useEffect, useState } from 'react';
import { cities, isCityId, isIslandSize, isThemeMode, islandSizes } from '../shared/appearance';
import type { AppearanceSettings, CityId, IslandSize, Location, ThemeMode } from '../shared/appearance';
import type { Result } from '../shared/ipc-contract';

interface ThemeDraft {
  theme: ThemeMode;
  mode: Location['mode'];
  animations: boolean;
  city: CityId;
  latitude: string;
  longitude: string;
}

function draftFrom(settings: AppearanceSettings): ThemeDraft {
  const { location, theme, animations } = settings;
  return {
    theme, mode: location.mode, animations,
    city: location.mode === 'city' ? location.city : 'beijing',
    latitude: location.mode === 'coordinates' ? String(location.latitude) : '',
    longitude: location.mode === 'coordinates' ? String(location.longitude) : '',
  };
}

export function Settings() {
  const desktop = window.recallGarden;
  const [saved, setSaved] = useState<AppearanceSettings | null>(null);
  const [draft, setDraft] = useState<ThemeDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let initial = true;
    const accept = (settings: AppearanceSettings) => {
      initial = false;
      setSaved(settings);
      setDraft((value) => value ?? draftFrom(settings));
    };
    const unlisten = desktop.onAppearanceChanged(accept);
    void desktop.getAppearance().then((result) => {
      if (!initial) return;
      if (result.ok) accept(result.data);
      else setStatus(result.error.message);
    }).catch(() => { if (initial) setStatus('无法读取外观设置。'); });
    return () => { initial = false; unlisten(); };
  }, [desktop]);

  async function persist(update: () => Promise<Result<AppearanceSettings>>, refreshDraft: boolean) {
    setBusy(true);
    setStatus('');
    try {
      const result = await update();
      if (result.ok) {
        setSaved(result.data);
        if (refreshDraft) setDraft(draftFrom(result.data));
        setStatus('已保存');
      } else {
        setStatus(result.error.message);
      }
    } catch {
      setStatus('无法应用外观设置。');
    } finally {
      setBusy(false);
    }
  }

  if (!saved || !draft) return <p className="settings-help" role="status">{status || '正在读取外观设置'}</p>;
  const changeSize = (size: IslandSize) => void persist(() => desktop.setSize(size), false);

  function applyLocalSettings() {
    if (!saved || !draft) return;
    let location: Location = { mode: 'clock' };
    if (draft.mode === 'city') location = { mode: 'city', city: draft.city };
    if (draft.mode === 'coordinates') {
      if (!draft.latitude.trim() || !draft.longitude.trim()) {
        setStatus('请同时输入纬度和经度。');
        return;
      }
      location = { mode: 'coordinates', latitude: Number(draft.latitude), longitude: Number(draft.longitude) };
    }
    void persist(() => desktop.setThemeSettings({ theme: draft.theme, animations: draft.animations, location }), true);
  }

  return <div className="settings">
    <fieldset className="settings-group" disabled={busy}>
      <legend>小岛尺寸</legend>
      <div className="size-select">
        <select aria-label="小岛尺寸" value={saved.size} onChange={(event) => {
          const size = event.target.value;
          if (isIslandSize(size)) changeSize(size);
        }}>
          {Object.entries(islandSizes).map(([key, size]) => <option key={key} value={key}>{size.label} {size.scale * 100}%</option>)}
        </select>
        <button type="button" disabled={saved.size === 'standard'} onClick={() => changeSize('standard')}>恢复标准</button>
      </div>
      <p className="settings-help">空间不足时按当前屏幕工作区缩小。</p>
    </fieldset>

    <form onSubmit={(event) => { event.preventDefault(); applyLocalSettings(); }}>
      <fieldset className="settings-group" disabled={busy}>
        <legend>昼夜与动效</legend>
        <label htmlFor="theme">昼夜模式</label>
        <select id="theme" value={draft.theme} onChange={(event) => {
          const theme = event.target.value;
          if (isThemeMode(theme)) setDraft({ ...draft, theme });
        }}>
          <option value="auto">自动</option>
          <option value="day">固定白天</option>
          <option value="night">固定夜晚</option>
        </select>
        <label htmlFor="location">自动模式的位置来源</label>
        <select id="location" value={draft.mode} onChange={(event) => {
          const mode = event.target.value;
          if (mode === 'clock' || mode === 'city' || mode === 'coordinates') setDraft({ ...draft, mode });
        }}>
          <option value="clock">本地时钟（06:00–18:00 白天）</option>
          <option value="city">手动选择城市</option>
          <option value="coordinates">手动输入经纬度</option>
        </select>
        {draft.mode === 'city' && <select aria-label="内置城市" value={draft.city} onChange={(event) => {
          const city = event.target.value;
          if (isCityId(city)) setDraft({ ...draft, city });
        }}>
          {Object.entries(cities).map(([id, city]) => <option key={id} value={id}>{city.label}</option>)}
        </select>}
        {draft.mode === 'coordinates' && <div className="coordinates">
          <label>纬度<input required type="number" min="-90" max="90" step="any" value={draft.latitude}
            onChange={(event) => setDraft({ ...draft, latitude: event.target.value })} /></label>
          <label>经度<input required type="number" min="-180" max="180" step="any" value={draft.longitude}
            onChange={(event) => setDraft({ ...draft, longitude: event.target.value })} /></label>
        </div>}
        <p className="settings-help">位置仅保存在本机。切换到本地时钟并应用可清除已保存位置。当前版本使用手动位置。</p>
        <label className="animation-switch"><input type="checkbox" checked={draft.animations}
          onChange={(event) => setDraft({ ...draft, animations: event.target.checked })} />环境动画</label>
        <p className="settings-help">系统减少动效时暂停场景动画。</p>
        <button type="submit" className="settings-save">应用昼夜与动效</button>
      </fieldset>
    </form>
    <p role="status" className="settings-status">{status}</p>
  </div>;
}
