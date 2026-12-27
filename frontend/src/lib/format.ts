// Numbers, temperatures, volumes and times as the card shows them: in Home Assistant's unit system and with the
// user's number and time format. Energy is in kWh in every unit system.
import { NBSP, UNITS } from '../strings';
import type { HassLike } from '../types';

const LITRES_PER_US_GALLON = 3.785411784;

// The same mapping as Home Assistant's frontend: each setting picks a locale whose separators it describes.
function localesFor(hass: HassLike | undefined): string[] | undefined {
  switch (hass?.locale?.number_format) {
    case 'comma_decimal':
    case 'none':
      return ['en-US'];
    case 'decimal_comma':
      return ['de'];
    case 'quote_decimal':
      return ['de-CH'];
    case 'space_comma':
      return ['fr'];
    case 'system':
      return undefined;
    default:
      return hass?.locale?.language === undefined ? ['en'] : [hass.locale.language];
  }
}

function formatNumber(hass: HassLike | undefined, value: number, min: number, max: number): string {
  return new Intl.NumberFormat(localesFor(hass), {
    minimumFractionDigits: min,
    maximumFractionDigits: max,
    useGrouping: hass?.locale?.number_format !== 'none',
  }).format(value);
}

const isFahrenheit = (hass: HassLike | undefined): boolean =>
  hass?.config?.unit_system?.temperature === UNITS.fahrenheit;

const convertTemperature = (hass: HassLike | undefined, celsius: number): number =>
  isFahrenheit(hass) ? (celsius * 9) / 5 + 32 : celsius;

/**
 * A temperature with its unit. Without `fixed` it has a decimal only when it needs one (57 °C, 25.1 °C, 134.6 °F);
 * with `fixed` it always has one, as a sensor reading does.
 */
export function temperature(hass: HassLike | undefined, celsius: number, fixed = false): string {
  const value = formatNumber(hass, convertTemperature(hass, celsius), fixed ? 1 : 0, 1);
  return `${value}${NBSP}${isFahrenheit(hass) ? UNITS.fahrenheit : UNITS.celsius}`;
}

/** A temperature as a whole number of degrees without the unit's letter, for the two ends of the coil. */
export function degrees(hass: HassLike | undefined, celsius: number): string {
  return `${formatNumber(hass, convertTemperature(hass, celsius), 0, 0)}${UNITS.degree}`;
}

/** A volume of water in whole litres or US gallons. */
export function volume(hass: HassLike | undefined, litres: number): string {
  const gallons = hass?.config?.unit_system?.volume === 'gal';
  const value = formatNumber(hass, gallons ? litres / LITRES_PER_US_GALLON : litres, 0, 0);
  return `${value}${NBSP}${gallons ? UNITS.gallons : UNITS.litres}`;
}

/** Heat in kWh with one decimal. */
export function energy(hass: HassLike | undefined, kwh: number): string {
  return `${formatNumber(hass, kwh, 1, 1)}${NBSP}${UNITS.energy}`;
}

/**
 * Whether times have AM and PM, as Home Assistant's frontend decides it (use_am_pm.ts): the setting says so, or it
 * leaves it to the language or to the browser.
 */
function useAmPm(locale: HassLike['locale']): boolean {
  const format = locale?.time_format;
  if (format === '12' || format === '24') return format === '12';
  const language = format === 'system' ? undefined : locale?.language;
  return new Intl.DateTimeFormat(language, { hour: 'numeric' }).resolvedOptions().hour12 === true;
}

/** The time zone that Home Assistant's settings select; undefined is the browser's own. */
const timeZoneOf = (hass: HassLike | undefined): string | undefined =>
  hass?.locale?.time_zone === 'server' ? hass.config?.time_zone : undefined;

/** The number of the calendar day of a time in that zone, so that two numbers differ by the calendar days between. */
export function calendarDay(hass: HassLike | undefined, time: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: timeZoneOf(hass),
  }).formatToParts(time);
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((found) => found.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / 86_400_000;
}

/**
 * The time of an ISO timestamp, as the bar's start time: alone on the same calendar day, with the weekday on an earlier
 * one, and with the date from 7 calendar days on, when the weekday would be ambiguous.
 */
export function clockTime(hass: HassLike | undefined, iso: string, now: number): string {
  const locale = hass?.locale;
  const language = locale?.language ?? 'en-GB';
  const timeZone = timeZoneOf(hass);
  const at = Date.parse(iso);
  const join = (text: string): string => text.replace(/\s/g, NBSP);
  const time = join(
    new Intl.DateTimeFormat(language, {
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
      hourCycle: useAmPm(locale) ? 'h12' : 'h23',
    }).format(at),
  );
  const days = calendarDay(hass, now) - calendarDay(hass, at);
  if (days <= 0) return time;
  const date: Intl.DateTimeFormatOptions = days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' };
  return `${join(new Intl.DateTimeFormat(language, { ...date, timeZone }).format(at))}${NBSP}${time}`;
}
