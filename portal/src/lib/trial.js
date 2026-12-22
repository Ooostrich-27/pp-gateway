const DAY = 86400;

function nowSeconds() {
  return Date.now() / 1000;
}

/* open 能进；pending 申请已提交；ended 到期了；closed 还没申请。 */
export function trialState(app, isAdmin = false) {
  const due = app.expires_at != null && app.expires_at <= nowSeconds();
  if (isAdmin || (app.granted && !due)) return 'open';
  if (app.requested_at) return 'pending';
  return due ? 'ended' : 'closed';
}

/* 接口没给到期时间就不说，不能猜成长期有效。 */
export function remaining(app) {
  if (app.expires_at === undefined) return '';
  if (app.expires_at === null) return '不限时间';
  const left = app.expires_at - nowSeconds();
  if (left <= 0) return '试用已经结束';
  if (left < DAY) return '今天到期';
  return `还剩 ${Math.ceil(left / DAY)} 天`;
}

export function endingSoon(app) {
  if (app.expires_at == null) return false;
  const left = app.expires_at - nowSeconds();
  return left > 0 && left <= 3 * DAY;
}

export function detailPath(app) {
  return `/workspace/app/${app.id}`;
}
