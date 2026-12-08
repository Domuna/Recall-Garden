export const islandSizes = {
  small: { label: '小', scale: 0.75 },
  standard: { label: '标准', scale: 1 },
  large: { label: '大', scale: 1.25 },
  extraLarge: { label: '特大', scale: 1.5 },
} as const;

export type IslandSize = keyof typeof islandSizes;
export type DayNight = 'day' | 'night';
export type ThemeMode = 'auto' | DayNight;
export interface Coordinates { latitude: number; longitude: number }

export const cities = {
  beijing: { label: '北京', latitude: 39.90, longitude: 116.41 },
  shanghai: { label: '上海', latitude: 31.23, longitude: 121.47 },
  guangzhou: { label: '广州', latitude: 23.13, longitude: 113.27 },
  chengdu: { label: '成都', latitude: 30.57, longitude: 104.07 },
  harbin: { label: '哈尔滨', latitude: 45.80, longitude: 126.53 },
  urumqi: { label: '乌鲁木齐', latitude: 43.83, longitude: 87.62 },
  hongkong: { label: '香港', latitude: 22.32, longitude: 114.17 },
  taipei: { label: '台北', latitude: 25.03, longitude: 121.56 },
  tokyo: { label: '东京', latitude: 35.68, longitude: 139.69 },
  london: { label: '伦敦', latitude: 51.51, longitude: -0.13 },
  newyork: { label: '纽约', latitude: 40.71, longitude: -74.01 },
} as const;

export type CityId = keyof typeof cities;
export type Location = { mode: 'clock' } | { mode: 'city'; city: CityId } | ({ mode: 'coordinates' } & Coordinates);

export interface AppearanceSettings {
  size: IslandSize;
  theme: ThemeMode;
  location: Location;
  animations: boolean;
}
export type ThemeSettings = Omit<AppearanceSettings, 'size'>;

export interface WidgetAppearance {
  theme: DayNight;
  animations: boolean;
  visible: boolean;
}

export const defaultAppearance: AppearanceSettings = {
  size: 'standard', theme: 'auto', location: { mode: 'clock' }, animations: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isIslandSize(value: unknown): value is IslandSize {
  return typeof value === 'string' && Object.hasOwn(islandSizes, value);
}

export function isCityId(value: unknown): value is CityId {
  return typeof value === 'string' && Object.hasOwn(cities, value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'auto' || value === 'day' || value === 'night';
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

function parseLocation(value: unknown): Location | undefined {
  if (!isRecord(value)) return;
  if (value.mode === 'clock') return { mode: 'clock' };
  if (value.mode === 'city' && isCityId(value.city)) return { mode: 'city', city: value.city };
  if (value.mode === 'coordinates' && isCoordinate(value.latitude, 90) && isCoordinate(value.longitude, 180)) {
    return { mode: 'coordinates', latitude: value.latitude, longitude: value.longitude };
  }
}

export function parseAppearance(value: unknown): AppearanceSettings | undefined {
  if (!isRecord(value) || !isIslandSize(value.size)) return;
  const theme = parseThemeSettings(value);
  if (theme) return { ...theme, size: value.size };
}

export function parseThemeSettings(value: unknown): ThemeSettings | undefined {
  if (!isRecord(value) || !isThemeMode(value.theme) || typeof value.animations !== 'boolean') return;
  const location = parseLocation(value.location);
  if (location) return { theme: value.theme, location, animations: value.animations };
}
