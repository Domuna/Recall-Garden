import { getPosition, getTimes } from 'suncalc';
import { cities } from '../shared/appearance';
import type { AppearanceSettings, DayNight } from '../shared/appearance';

export const DayNightEngine = {
  resolve({ theme, location }: Pick<AppearanceSettings, 'theme' | 'location'>, now: Date): DayNight {
    if (theme !== 'auto') return theme;
    if (location.mode !== 'clock') {
      const { latitude, longitude } = location.mode === 'city' ? cities[location.city] : location;
      const { sunrise, sunset, alwaysUp, alwaysDown } = getTimes(now, latitude, longitude);
      if (alwaysUp) return 'day';
      if (alwaysDown) return 'night';
      if (sunrise && sunset) return now >= sunrise && now < sunset ? 'day' : 'night';
      // At a polar transition there may only be one crossing during the solar day.
      const { altitude } = getPosition(now, latitude, longitude);
      if (Number.isFinite(altitude)) return altitude >= -0.27 ? 'day' : 'night';
    }
    return now.getHours() >= 6 && now.getHours() < 18 ? 'day' : 'night';
  },
};
