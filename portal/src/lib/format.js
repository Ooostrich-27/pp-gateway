export const ACTION_LABELS = {
  login_success: '登录',
  login_failure: '登录失败',
  logout: '登出',
  authz_deny: '拒绝进入',
  authz_allow: '放行',
  route_reload_ok: '路由已同步',
  route_reload_fail: '路由未同步',
  register_failure: '注册失败',
  register_success: '注册',
  create_user: '新建用户',
  update_profile: '更新资料',
  set_status: '更改状态',
  set_role: '更改角色',
  delete_user: '删除用户',
  revoke_sessions: '结束会话',
  replace_grants: '覆盖授权',
  grant: '授予',
  revoke_grant: '收回',
  create_app: '登记原型',
  delete_app: '移除原型',
  prune_events: '清理记录',
};

export const EVENT_ACTIONS = Object.keys(ACTION_LABELS);

export const ACTION_TONES = {
  login_success: 'sage',
  login_failure: 'clay',
  logout: 'muted',
  authz_deny: 'clay',
  authz_allow: 'sage',
  route_reload_ok: 'sage',
  route_reload_fail: 'clay',
  register_failure: 'clay',
  register_success: 'sage',
  create_user: 'sage',
  update_profile: 'muted',
  set_status: 'muted',
  set_role: 'ink',
  delete_user: 'clay',
  revoke_sessions: 'muted',
  replace_grants: 'muted',
  grant: 'sage',
  revoke_grant: 'muted',
  create_app: 'sage',
  delete_app: 'clay',
  prune_events: 'muted',
};

export const NOTE_CATEGORY_LABELS = {
  feedback: '体验反馈',
  bug: '问题缺陷',
  feature: '需求建议',
  intent: '合作意向',
};

export const NOTE_CATEGORY_TONES = {
  feedback: 'muted',
  bug: 'clay',
  feature: 'blue',
  intent: 'sage',
};

export const NOTE_CATEGORIES = Object.keys(NOTE_CATEGORY_LABELS);

export const COMPANY_SIZE_OPTIONS = [
  { value: '', label: '未选择' },
  { value: '1-20人', label: '1-20人' },
  { value: '21-100人', label: '21-100人' },
  { value: '101-500人', label: '101-500人' },
  { value: '500人以上', label: '500人以上' },
];

export const REFERRAL_SOURCE_OPTIONS = [
  { value: '', label: '未选择' },
  { value: '朋友推荐', label: '朋友推荐' },
  { value: '官网搜索', label: '官网 / 搜索' },
  { value: '社区开源', label: '社区 / 开源' },
  { value: '销售对接', label: '销售 / 顾问对接' },
  { value: '展会活动', label: '展会 / 活动' },
];

export const PAGE_LIMIT_OPTIONS = [
  { value: '50', label: '每页 50 条' },
  { value: '100', label: '每页 100 条' },
  { value: '200', label: '每页 200 条' },
  { value: '500', label: '每页 500 条' },
];

export function formatWhen(unix) {
  if (!unix) return '';
  const date = new Date(unix * 1000);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getMonth() + 1}月${date.getDate()}日 ${hours}:${minutes}`;
}

export function eventDetail(detail) {
  if (!detail || detail === 'no_grant' || /^\d+$/.test(detail)) return '';
  return detail;
}

export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 5) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}
