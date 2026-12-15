import { gameHour } from '../world/sky.js';

export function skyConditions(world, night, underground, now = Date.now()) {
  const hour = gameHour(world.skyClock, now);
  const sunset = hour == null ? 0 : Math.max(0, 1 - Math.min(Math.abs(6 - hour), Math.abs(19 - hour)) * 0.66);
  const kind = world.localWeather?.kind;
  const power = Math.min(1, Math.max(0, (world.localWeather?.particles ?? 0) / 55));
  const rain = kind === 0 || kind === 1 ? power : 0;
  const snow = kind === 2 ? power : 0;
  const storm = kind === 1 ? power : kind === 3 || kind === 4 ? 0.42 : 0;
  if (underground) return { rain: 0, snow: 0, storm: 0, haze: 0.2, sunset: 0 };
  return {
    rain,
    snow,
    storm,
    haze: Math.max(storm * 0.73, rain * 0.48, snow * 0.62),
    sunset: Math.round(sunset * 32) / 32 * (1 - night),
  };
}
