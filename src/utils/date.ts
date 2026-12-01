/**
 * Funções utilitárias de manipulação e formatação de datas no fuso horário do estúdio (America/Sao_Paulo).
 */

export const STUDIO_TIME_ZONE = 'America/Sao_Paulo';

export interface StudioDateParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
}

export const getStudioDateParts = (date: Date = new Date()): StudioDateParts => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: STUDIO_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes, fallback: string) =>
    parts.find((p) => p.type === type)?.value || fallback;

  const rawHour = get('hour', '00');
  const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0');

  return {
    year: get('year', '2026'),
    month: get('month', '01').padStart(2, '0'),
    day: get('day', '01').padStart(2, '0'),
    hour,
    minute: get('minute', '00').padStart(2, '0'),
    second: get('second', '00').padStart(2, '0'),
  };
};

export const getTodayDateString = (): string => {
  const p = getStudioDateParts(new Date());
  return `${p.year}-${p.month}-${p.day}`;
};

export const getStudioDateTimeString = (date: Date = new Date()): string => {
  const p = getStudioDateParts(date);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};

export const getCurrentMonthPrefix = (): string => {
  const p = getStudioDateParts(new Date());
  return `${p.year}-${p.month}`;
};

export const getStudioMonthParts = (
  date: Date = new Date()
): { year: number; month: number; monthIndex: number; prefix: string } => {
  const p = getStudioDateParts(date);
  const year = Number(p.year);
  const month = Number(p.month);
  return {
    year,
    month,
    monthIndex: month - 1,
    prefix: `${p.year}-${p.month}`,
  };
};

/**
 * Converte qualquer timestamp ISO ou string YYYY-MM-DD[ HH:mm] para YYYY-MM-DD no fuso America/Sao_Paulo.
 * Evita deslocamento de dia causado por UTC após 21:00 BRT.
 */
export const toStudioDateString = (input: string | Date | undefined | null): string => {
  if (!input) return '';

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return '';
    const p = getStudioDateParts(input);
    return `${p.year}-${p.month}-${p.day}`;
  }

  const trimmed = String(input).trim();
  if (!trimmed) return '';

  // Já está em YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  // Já está no formato local do estúdio "YYYY-MM-DD HH:mm[:ss]" sem indicador de UTC/offset
  if (/^\d{4}-\d{2}-\d{2}[ ]\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }

  // ISO completo com Z, T ou offset -> converte explicitamente para America/Sao_Paulo
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const p = getStudioDateParts(parsed);
    return `${p.year}-${p.month}-${p.day}`;
  }

  const fallbackMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return fallbackMatch ? fallbackMatch[1] : '';
};

export const addDaysToDate = (dateStr: string, days: number): string => {
  const clean = toStudioDateString(dateStr) || getTodayDateString();
  const [y, m, d] = clean.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  const yyyy = utcDate.getUTCFullYear();
  const mm = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const enumerateDateRange = (startDate: string, endDate: string, maxDays: number = 400): string[] => {
  const start = toStudioDateString(startDate);
  const end = toStudioDateString(endDate);
  if (!start || !end || start > end) return [];

  const dates: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < maxDays) {
    dates.push(cursor);
    cursor = addDaysToDate(cursor, 1);
    guard += 1;
  }
  return dates;
};

export const getDaysInMonth = (year: number, monthOneBased: number): number => {
  return new Date(Date.UTC(year, monthOneBased, 0)).getUTCDate();
};

export const getWeekdayFromDateString = (dateStr: string): number => {
  const clean = toStudioDateString(dateStr);
  if (!clean) return 0;
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
};

export const formatDateHeader = (dateStr: string): string => {
  const clean = toStudioDateString(dateStr) || getTodayDateString();
  const [y, m, d] = clean.split('-').map(Number);
  const safeDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekday = safeDate.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: STUDIO_TIME_ZONE });
  const dayAndMonth = safeDate.toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: STUDIO_TIME_ZONE,
  });
  return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)}, ${dayAndMonth}`;
};

export const formatDateBR = (dateStr: string | undefined | null): string => {
  if (!dateStr) return '';
  const clean = toStudioDateString(dateStr) || String(dateStr);
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return String(dateStr);
};
