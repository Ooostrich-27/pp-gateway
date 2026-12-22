export const ACTION_LABELS = {
  login_success: '登录',
  login_failure: '登录失败',
  logout: '退出登录',
  authz_deny: '没有权限',
  authz_allow: '打开原型',
  route_reload_ok: '地址更新成功',
  route_reload_fail: '地址更新失败',
  register_failure: '注册失败',
  register_success: '注册',
  create_user: '新建用户',
  update_profile: '更新资料',
  set_status: '启用或停用',
  set_role: '更改角色',
  delete_user: '删除用户',
  revoke_sessions: '强制下线',
  change_password: '修改密码',
  reset_password: '重置密码',
  replace_grants: '重设试用权限',
  grant: '开通试用',
  revoke_grant: '收回试用',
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
  change_password: 'muted',
  reset_password: 'ink',
  replace_grants: 'muted',
  grant: 'sage',
  revoke_grant: 'muted',
  create_app: 'sage',
  delete_app: 'clay',
  prune_events: 'muted',
};

export const NOTE_CATEGORY_LABELS = {
  feedback: '使用感受',
  bug: '遇到问题',
  feature: '功能建议',
  intent: '想进一步聊聊',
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
  { value: '官网搜索', label: '官网或搜索' },
  { value: '社区开源', label: '社区或开源项目' },
  { value: '销售对接', label: '销售或顾问介绍' },
  { value: '展会活动', label: '展会或活动' },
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
  if (detail === 'expired') return '试用已经到期';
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
