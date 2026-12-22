/* 日期写成 YYYY-MM-DD，空字符串表示不限时间。结束当天整天可用。 */

export function isoOf(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`;
}

export function dateOf(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/* 今天算第一天：7 天就是今天和后面 6 天。 */
export function isoAfter(days) {
  const today = new Date();
  return isoOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days - 1));
}

export function unixOf(iso) {
  if (!iso) return null;
  const date = dateOf(iso);
  return Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() / 1000);
}

export function sayUntil(iso) {
  if (!iso) return '可以一直使用，直到你收回。';
  const date = dateOf(iso);
  return `可以用到 ${date.getMonth() + 1} 月 ${date.getDate()} 日，当天也能用。`;
}
