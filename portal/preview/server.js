const now = () => Math.floor(Date.now() / 1000);

function hours(n) {
  return now() - Math.round(n * 3600);
}

function seed() {
  const users = [
    {
      id: 1,
      username: 'ada',
      company: '北窗',
      title: '设计',
      department: '产品',
      industry: '互联网',
      bio: '',
      email: 'ada@example.com',
      phone: '13800000001',
      role: 'admin',
      active: true,
      created_at: hours(24 * 20),
    },
    {
      id: 2,
      username: 'guest',
      company: '来访',
      title: '访客',
      department: '',
      industry: '',
      bio: '',
      email: 'guest@example.com',
      phone: '13800000002',
      role: 'user',
      active: true,
      created_at: hours(30),
    },
    {
      id: 3,
      username: 'mei',
      company: '青田',
      title: '产品',
      department: '临床',
      industry: '医疗',
      bio: '',
      email: 'mei@example.com',
      phone: '13800000003',
      role: 'user',
      active: true,
      created_at: hours(24 * 12),
    },
    {
      id: 4,
      username: 'jun',
      company: '河岸',
      title: '研发',
      department: '工艺',
      industry: '制造',
      bio: '',
      email: 'jun@example.com',
      phone: '13800000004',
      role: 'user',
      active: true,
      created_at: hours(24 * 8),
    },
    {
      id: 5,
      username: 'lin',
      company: '书院',
      title: '教研',
      department: '',
      industry: '教育',
      bio: '',
      email: 'lin@example.com',
      phone: '13800000005',
      role: 'user',
      active: true,
      created_at: hours(24 * 4),
    },
  ];
  const firms = [
    ['北窗', '互联网', '设计'],
    ['青田', '医疗', '产品'],
    ['河岸', '制造', '研发'],
    ['书院', '教育', '教研'],
    ['来访', '', '访客'],
  ];
  for (let i = 6; i <= 58; i += 1) {
    const firm = firms[(i - 6) % firms.length];
    users.push({
      id: i,
      username: `u${String(i).padStart(2, '0')}`,
      company: firm[0],
      title: firm[2],
      department: '',
      industry: firm[1],
      bio: '',
      email: `u${i}@example.com`,
      phone: `138${String(10000000 + i).slice(-8)}`,
      role: 'user',
      active: true,
      created_at: hours(24 * ((i % 18) + 2)),
    });
  }
  const apps = [
    { id: 1, slug: 'notes', name: '纪要', path_prefix: '/notes/' },
    { id: 2, slug: 'board', name: '看板', path_prefix: '/board/' },
    { id: 3, slug: 'archive', name: '档案', path_prefix: '/archive/' },
  ];
  const grants = new Set(['1:1', '1:2', '3:1', '4:2', '4:3', '5:1']);
  const notes = [
    { id: 1, user_id: 3, app_id: 1, content: '档案那条还没开给我。先把纪要用起来。', created_at: hours(6) },
    { id: 2, user_id: 4, content: '看板可以进。工艺那页如果要给来访看，记得单独授权。', created_at: hours(3) },
    { id: 3, user_id: 5, content: '书院这边周五会来一趟。', created_at: hours(1.5) },
    { id: 4, user_id: 1, content: '预览用的一条留言。', created_at: hours(0.4) },
  ];
  const extraActions = ['logout', 'login_failure', 'update_profile', 'set_status'];
  const extras = [];
  for (let i = 0; i < 60; i += 1) {
    extras.push({
      actor_id: 1 + (i % 5),
      action: extraActions[i % extraActions.length],
      created_at: hours(24 * 10 + i * 3),
    });
  }
  const raw = [
    ...extras,
    { actor_id: 1, target_user_id: null, app_id: 3, action: 'create_app', detail: 'archive', created_at: hours(24 * 6) },
    { actor_id: 1, target_user_id: 3, app_id: 1, action: 'grant', created_at: hours(24 * 5.5) },
    { actor_id: 1, target_user_id: 4, app_id: 2, action: 'grant', created_at: hours(24 * 5) },
    { actor_id: 1, target_user_id: 4, app_id: 3, action: 'grant', created_at: hours(24 * 5) },
    { actor_id: 1, target_user_id: 5, app_id: 1, action: 'grant', created_at: hours(24 * 4) },
    { actor_id: 1, action: 'login_success', created_at: hours(24 * 4.2) },
    { actor_id: 3, action: 'login_success', created_at: hours(24 * 3.8) },
    { actor_id: 4, action: 'login_success', created_at: hours(24 * 3.1) },
    { actor_id: 5, action: 'login_success', created_at: hours(24 * 2.9) },
    { actor_id: 2, action: 'login_success', created_at: hours(28) },
    { actor_id: 2, app_id: 1, action: 'authz_deny', detail: 'no_grant', created_at: hours(27.5) },
    { actor_id: 2, app_id: 1, action: 'authz_deny', detail: 'no_grant', created_at: hours(26) },
    { actor_id: 2, app_id: 3, action: 'authz_deny', detail: 'no_grant', created_at: hours(25) },
    { actor_id: 3, app_id: 3, action: 'authz_deny', detail: 'no_grant', created_at: hours(24 * 2.4) },
    { actor_id: 3, app_id: 3, action: 'authz_deny', detail: 'no_grant', created_at: hours(24 * 2.2) },
    { actor_id: 3, app_id: 2, action: 'authz_deny', detail: 'no_grant', created_at: hours(24 * 1.8) },
    { actor_id: 5, app_id: 2, action: 'authz_deny', detail: 'no_grant', created_at: hours(22) },
    { actor_id: 5, app_id: 2, action: 'authz_deny', detail: 'no_grant', created_at: hours(18) },
    { actor_id: 4, app_id: 1, action: 'authz_deny', detail: 'no_grant', created_at: hours(16) },
    { actor_id: 1, action: 'login_success', created_at: hours(12) },
    { actor_id: 3, action: 'login_success', created_at: hours(9) },
    { actor_id: 1, target_user_id: 1, app_id: 1, action: 'grant', created_at: hours(8) },
    { actor_id: 1, target_user_id: 2, app_id: 3, action: 'revoke_grant', created_at: hours(6) },
    { actor_id: 2, app_id: 3, action: 'authz_deny', detail: 'no_grant', created_at: hours(5) },
    { actor_id: 4, action: 'login_success', created_at: hours(3) },
  ];
  const events = raw.map((event, index) => ({
    id: index + 1,
    actor_id: event.actor_id ?? null,
    target_user_id: event.target_user_id ?? null,
    app_id: event.app_id ?? null,
    action: event.action,
    detail: event.detail ?? null,
    ip: null,
    created_at: event.created_at,
  }));
  events.sort((a, b) => b.id - a.id);
  return {
    users,
    apps,
    grants,
    notes,
    events,
    nextUser: 59,
    nextApp: 4,
    nextNote: 5,
    nextEvent: events.length + 1,
  };
}

const state = seed();

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    ...headers,
  });
  res.end(body == null ? undefined : JSON.stringify(body));
}

function empty(res, status = 204) {
  res.writeHead(status);
  res.end();
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function queryOf(req) {
  try {
    return new URL(req.url || '/', 'http://preview.local').searchParams;
  } catch {
    return new URLSearchParams();
  }
}

function pageOf(params, fallbackLimit) {
  const page = Math.max(1, Number(params.get('page') || 1) || 1);
  const limit = Math.min(500, Math.max(1, Number(params.get('limit') || fallbackLimit) || fallbackLimit));
  return { page, limit };
}

function currentUser(req) {
  const header = req.headers.cookie || '';
  const match = header.match(/(?:^|;\s*)pp_session=([^;]+)/);
  if (!match) return null;
  const username = decodeURIComponent(match[1]);
  return state.users.find((user) => user.username === username && user.active) ?? null;
}

function requireUser(req, res) {
  const user = currentUser(req);
  if (!user) {
    send(res, 401, { error: '请先登录' });
    return null;
  }
  return user;
}

function requireAdmin(req, res) {
  const user = requireUser(req, res);
  if (!user) return null;
  if (user.role !== 'admin') {
    send(res, 403, { error: '需要管理员权限' });
    return null;
  }
  return user;
}

function visibleApps(user) {
  return state.apps
    .filter((app) => user.role === 'admin' || state.grants.has(`${user.id}:${app.id}`))
    .map((app) => ({
      ...app,
      granted: state.grants.has(`${user.id}:${app.id}`),
    }));
}

function log(actorId, action, extra = {}) {
  state.events.unshift({
    id: state.nextEvent,
    actor_id: actorId,
    target_user_id: extra.target ?? null,
    app_id: extra.app ?? null,
    action,
    detail: extra.detail ?? null,
    ip: null,
    created_at: now(),
  });
  state.nextEvent += 1;
}

const RESERVED_PREFIX = new Set([
  'api',
  'admin',
  'login',
  'logout',
  'register',
  'internal',
  '_pp',
  'workspace',
  'health',
  'ready',
  'gateway',
]);

function normalizePrefix(raw) {
  const value = String(raw ?? '').trim();
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value === '/' ||
    value.includes('..') ||
    value.includes('\\') ||
    value.includes('?') ||
    value.includes('#')
  ) {
    return { error: 'path_prefix 必须是以 / 开头的路径，例如 /notes/' };
  }
  const prefix = value.endsWith('/') ? value : `${value}/`;
  const segment = prefix.slice(1, -1);
  if (!segment || segment.includes('/')) {
    return { error: 'path_prefix 只能是一层路径，例如 /notes/' };
  }
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    return { error: 'path_prefix 只能包含字母、数字、下划线和连字符' };
  }
  if (RESERVED_PREFIX.has(segment)) {
    return { error: `/${segment}/ 是网关自己的路径，不能登记成原型` };
  }
  return { prefix };
}

function prefixesConflict(left, right) {
  const a = String(left).replace(/\/$/, '');
  const b = String(right).replace(/\/$/, '');
  if (!a || !b || a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  return longer.startsWith(shorter) && longer.slice(shorter.length).startsWith('/');
}

export function previewApi() {
  return {
    name: 'pp-gateway-preview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url || '').split('?')[0];
        if (!path.startsWith('/api') && path !== '/logout') return next();
        handle(req, res, path).catch(() => {
          if (!res.headersSent) send(res, 400, { error: '请求无法读取' });
        });
      });
    },
  };
}

async function handle(req, res, path) {
  if (req.method === 'POST' && path === '/api/login') {
    const body = await readJson(req);
    const username = String(body.username ?? '').trim();
    const password = String(body.password ?? '');
    const user = state.users.find((item) => item.username === username && item.active);
    if (!username || !password) return send(res, 400, { error: '请填写用户名和密码' });
    if (!user) {
      log(null, 'login_failure');
      return send(res, 401, { error: '用户名或密码不正确' });
    }
    log(user.id, 'login_success');
    return send(res, 200, { user }, {
      'set-cookie': `pp_session=${encodeURIComponent(user.username)}; Path=/; HttpOnly; SameSite=Lax`,
    });
  }

  if (req.method === 'POST' && path === '/api/auth/register') {
    const body = await readJson(req);
    const username = String(body.username ?? '').trim();
    const password = String(body.password ?? '');
    const company = String(body.company ?? '').trim();
    const title = String(body.title ?? '').trim();
    const email = String(body.email ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    if (username.length < 2) return send(res, 400, { error: '用户名需要 2–40 个字符' });
    if (password.length < 8) return send(res, 400, { error: '密码至少要 8 位' });
    if (!company) return send(res, 400, { error: '请填写您就职的公司' });
    if (!title) return send(res, 400, { error: '请选择或填写您的职位' });
    if (!email.includes('@')) return send(res, 400, { error: '邮箱格式不正确' });
    if (!/^1\d{10}$/.test(phone)) return send(res, 400, { error: '手机号需要是 11 位、以 1 开头的数字' });
    if (state.users.some((item) => item.username.toLowerCase() === username.toLowerCase())) {
      return send(res, 400, { error: '注册没有成功' });
    }
    const user = {
      id: state.nextUser,
      username,
      company,
      title,
      department: String(body.department ?? '').trim(),
      industry: String(body.industry ?? '').trim(),
      company_size: String(body.company_size ?? '').trim(),
      use_case: String(body.use_case ?? '').trim(),
      referral_source: String(body.referral_source ?? '').trim(),
      bio: String(body.bio ?? '').trim(),
      email,
      phone,
      role: 'user',
      active: true,
      created_at: now(),
    };
    state.nextUser += 1;
    state.users.push(user);
    log(user.id, 'register_success', { target: user.id, detail: username });
    return send(res, 201, { user }, {
      'set-cookie': `pp_session=${encodeURIComponent(user.username)}; Path=/; HttpOnly; SameSite=Lax`,
    });
  }

  if (req.method === 'POST' && path === '/logout') {
    res.writeHead(302, {
      location: '/login',
      'set-cookie': 'pp_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
    });
    res.end();
    return;
  }

  if (req.method === 'PATCH' && path === '/api/auth/profile') {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readJson(req);
    const company = String(body.company ?? user.company ?? '').trim();
    const title = String(body.title ?? user.title ?? '').trim();
    const email = String(body.email ?? user.email ?? '').trim();
    const phone = String(body.phone ?? user.phone ?? '').trim();
    if (!company) return send(res, 400, { error: '请填写您就职的公司' });
    if (!title) return send(res, 400, { error: '请选择或填写您的职位' });
    if (!email.includes('@')) return send(res, 400, { error: '邮箱格式不正确' });
    if (!/^1\d{10}$/.test(phone)) return send(res, 400, { error: '手机号需要是 11 位、以 1 开头的数字' });
    Object.assign(user, {
      company,
      title,
      department: String(body.department ?? user.department ?? '').trim(),
      industry: String(body.industry ?? user.industry ?? '').trim(),
      company_size: String(body.company_size ?? user.company_size ?? '').trim(),
      use_case: String(body.use_case ?? user.use_case ?? '').trim(),
      referral_source: String(body.referral_source ?? user.referral_source ?? '').trim(),
      bio: String(body.bio ?? user.bio ?? '').trim(),
      email,
      phone,
    });
    log(user.id, 'update_profile', { target: user.id });
    return send(res, 200, { user });
  }

  if (req.method === 'GET' && path === '/api/me') {
    const user = requireUser(req, res);
    if (!user) return;
    const appIds = state.apps.filter((app) => state.grants.has(`${user.id}:${app.id}`)).map((app) => app.id);
    return send(res, 200, { user, app_ids: appIds });
  }

  if (req.method === 'GET' && path === '/api/apps') {
    const user = requireUser(req, res);
    if (!user) return;
    return send(res, 200, { apps: visibleApps(user) });
  }

  if (req.method === 'GET' && path === '/api/notes') {
    const user = requireUser(req, res);
    if (!user) return;
    const notes = [...state.notes]
      .sort((a, b) => b.id - a.id)
      .slice(0, 100)
      .map((note) => {
        const author = state.users.find((item) => item.id === note.user_id);
        return {
          id: note.id,
          content: note.content,
          created_at: note.created_at,
          user_id: note.user_id,
          username: author?.username || '已离开',
          app_id: note.app_id ?? null,
          category: note.category || 'feedback',
        };
      });
    return send(res, 200, { notes });
  }

  if (req.method === 'POST' && path === '/api/notes') {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readJson(req);
    const content = String(body.content ?? '').trim();
    if (!content) return send(res, 400, { error: '请填写内容' });
    if (content.length > 2000) return send(res, 400, { error: '留言最多 2000 个字符' });
    if (state.notes.length >= 100) return send(res, 400, { error: '留言已满' });
    let appId = null;
    if (body.app_id != null && body.app_id !== '') {
      appId = Number(body.app_id);
      if (!state.apps.some((app) => app.id === appId)) return send(res, 404, { error: '试用应用不存在' });
    }
    const categoryInput = String(body.category ?? '').trim();
    const category = categoryInput || 'feedback';
    if (!['feedback', 'bug', 'feature', 'intent'].includes(category)) {
      return send(res, 400, { error: '留言分类只能是 feedback、bug、feature 或 intent' });
    }
    const note = { id: state.nextNote, user_id: user.id, content, app_id: appId, category, created_at: now() };
    state.nextNote += 1;
    state.notes.unshift(note);
    return send(res, 201, {
      note: {
        id: note.id,
        content: note.content,
        created_at: note.created_at,
        user_id: user.id,
        username: user.username,
        app_id: appId,
        category,
      },
    });
  }

  const dropNote = path.match(/^\/api\/notes\/(\d+)$/);
  if (req.method === 'DELETE' && dropNote) {
    const user = requireUser(req, res);
    if (!user) return;
    const id = Number(dropNote[1]);
    const index = state.notes.findIndex((note) => note.id === id && note.user_id === user.id);
    if (index < 0) return send(res, 404, { error: '留言不存在' });
    state.notes.splice(index, 1);
    return empty(res);
  }

  if (!path.startsWith('/api/admin/')) return send(res, 404, { error: '门禁还没有这个接口' });
  const actor = requireAdmin(req, res);
  if (!actor) return;
  const params = queryOf(req);

  if (req.method === 'GET' && path === '/api/admin/users') {
    const { page, limit } = pageOf(params, 500);
    const q = String(params.get('q') || '').trim().toLowerCase();
    const list = q
      ? state.users.filter((u) =>
          [u.username, u.company, u.industry, u.title].some((f) => String(f || '').toLowerCase().includes(q)),
        )
      : state.users;
    const start = (page - 1) * limit;
    return send(res, 200, {
      users: list.slice(start, start + limit),
      total: list.length,
      page,
      limit,
    });
  }

  if (req.method === 'POST' && path === '/api/admin/users') {
    const body = await readJson(req);
    const username = String(body.username ?? '').trim();
    const password = String(body.password ?? '');
    const company = String(body.company ?? '').trim();
    const title = String(body.title ?? '').trim();
    const email = String(body.email ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    if (username.length < 2 || password.length < 8) {
      return send(res, 400, { error: '用户名需要 2–40 个字符，密码至少 8 位' });
    }
    if (!company || !title) return send(res, 400, { error: '请填写公司和职位' });
    if (!email.includes('@')) return send(res, 400, { error: '邮箱格式不正确' });
    if (!/^1\d{10}$/.test(phone)) return send(res, 400, { error: '手机号需要是 11 位、以 1 开头的数字' });
    if (state.users.some((user) => user.username.toLowerCase() === username.toLowerCase())) {
      return send(res, 400, { error: '用户名已被占用' });
    }
    const user = {
      id: state.nextUser,
      username,
      company,
      title,
      department: String(body.department ?? '').trim(),
      industry: String(body.industry ?? '').trim(),
      company_size: String(body.company_size ?? '').trim(),
      use_case: String(body.use_case ?? '').trim(),
      referral_source: String(body.referral_source ?? '').trim(),
      bio: String(body.bio ?? '').trim(),
      email,
      phone,
      role: body.role === 'admin' ? 'admin' : 'user',
      active: true,
      created_at: now(),
    };
    state.nextUser += 1;
    state.users.push(user);
    log(actor.id, 'create_user', { target: user.id, detail: username });
    return send(res, 200, { user });
  }

  const status = path.match(/^\/api\/admin\/users\/(\d+)\/status$/);
  if (req.method === 'PATCH' && status) {
    const id = Number(status[1]);
    const body = await readJson(req);
    const user = state.users.find((item) => item.id === id);
    if (!user) return send(res, 404, { error: '用户不存在' });
    if (user.id === actor.id) return send(res, 400, { error: '不能修改自己的状态' });
    user.active = Boolean(body.active);
    log(actor.id, 'set_status', { target: id, detail: String(id) });
    return empty(res);
  }

  const rolePath = path.match(/^\/api\/admin\/users\/(\d+)\/role$/);
  if (req.method === 'PATCH' && rolePath) {
    const id = Number(rolePath[1]);
    const body = await readJson(req);
    const user = state.users.find((item) => item.id === id);
    if (!user) return send(res, 404, { error: '用户不存在' });
    if (user.id === actor.id) return send(res, 400, { error: '不能修改自己的角色' });
    if (body.role !== 'user' && body.role !== 'admin') return send(res, 400, { error: '角色不合法' });
    user.role = body.role;
    log(actor.id, 'set_role', { target: id, detail: body.role });
    return empty(res);
  }

  const grantsPath = path.match(/^\/api\/admin\/users\/(\d+)\/grants$/);
  if (req.method === 'PATCH' && grantsPath) {
    const id = Number(grantsPath[1]);
    if (!state.users.some((user) => user.id === id)) return send(res, 404, { error: '用户不存在' });
    const body = await readJson(req);
    if (!Array.isArray(body.app_ids)) return send(res, 400, { error: '请提供 app_ids' });
    for (const key of [...state.grants]) {
      if (key.startsWith(`${id}:`)) state.grants.delete(key);
    }
    for (const appId of [...new Set(body.app_ids.map(Number))]) {
      if (!state.apps.some((app) => app.id === appId)) return send(res, 400, { error: '试用应用不存在' });
      state.grants.add(`${id}:${appId}`);
    }
    log(actor.id, 'replace_grants', { target: id });
    return empty(res);
  }

  const dropUser = path.match(/^\/api\/admin\/users\/(\d+)$/);
  if (req.method === 'DELETE' && dropUser) {
    const id = Number(dropUser[1]);
    const user = state.users.find((item) => item.id === id);
    if (!user) return send(res, 404, { error: '用户不存在' });
    if (user.id === actor.id) return send(res, 400, { error: '不能删除自己' });
    user.active = false;
    log(actor.id, 'delete_user', { target: id, detail: user.username });
    return empty(res);
  }

  const revoke = path.match(/^\/api\/admin\/users\/(\d+)\/revoke-sessions$/);
  if (req.method === 'POST' && revoke) {
    const id = Number(revoke[1]);
    if (id === actor.id) return send(res, 400, { error: '不能吊销自己的会话' });
    if (!state.users.some((user) => user.id === id)) return send(res, 404, { error: '用户不存在' });
    log(actor.id, 'revoke_sessions', { target: id });
    return empty(res);
  }

  if (req.method === 'GET' && path === '/api/admin/apps') {
    return send(res, 200, { apps: state.apps });
  }

  if (req.method === 'POST' && path === '/api/admin/apps') {
    const body = await readJson(req);
    const slug = String(body.slug ?? '').trim();
    const name = String(body.name ?? '').trim();
    const normalized = normalizePrefix(body.path_prefix);
    if (!slug || !name) return send(res, 400, { error: 'slug 和名称不能为空' });
    if (normalized.error) return send(res, 400, { error: normalized.error });
    if (state.apps.some((app) => app.slug === slug)) {
      return send(res, 400, { error: 'slug 或路径前缀已存在' });
    }
    if (state.apps.some((app) => prefixesConflict(app.path_prefix, normalized.prefix))) {
      return send(res, 400, { error: '试用路径不能包含另一条已登记的路径' });
    }
    const app = { id: state.nextApp, slug, name, path_prefix: normalized.prefix };
    state.nextApp += 1;
    state.apps.push(app);
    log(actor.id, 'create_app', { app: app.id, detail: slug });
    return send(res, 200, { app });
  }

  const removeApp = path.match(/^\/api\/admin\/apps\/(\d+)$/);
  if (req.method === 'DELETE' && removeApp) {
    const id = Number(removeApp[1]);
    const index = state.apps.findIndex((app) => app.id === id);
    if (index < 0) return send(res, 404, { error: '试用应用不存在' });
    const [app] = state.apps.splice(index, 1);
    for (const key of [...state.grants]) {
      if (key.endsWith(`:${id}`)) state.grants.delete(key);
    }
    log(actor.id, 'delete_app', { detail: app.slug });
    return empty(res);
  }

  if (req.method === 'GET' && path === '/api/admin/grants') {
    const grants = [...state.grants].map((key) => {
      const [userId, appId] = key.split(':');
      return { user_id: Number(userId), app_id: Number(appId) };
    });
    return send(res, 200, { grants, preview: true });
  }

  if ((req.method === 'POST' || req.method === 'DELETE') && path === '/api/admin/grants') {
    const body = await readJson(req);
    const userId = Number(body.user_id);
    const appId = Number(body.app_id);
    if (!state.users.some((user) => user.id === userId)) return send(res, 404, { error: '用户不存在' });
    if (!state.apps.some((app) => app.id === appId)) return send(res, 404, { error: '试用应用不存在' });
    const key = `${userId}:${appId}`;
    if (req.method === 'POST') state.grants.add(key);
    else state.grants.delete(key);
    log(actor.id, req.method === 'POST' ? 'grant' : 'revoke_grant', { target: userId, app: appId });
    return empty(res);
  }

  if (req.method === 'GET' && path === '/api/admin/insights') {
    const apps = state.apps.map((app, index) => ({
      id: app.id,
      name: app.name,
      path_prefix: app.path_prefix,
      granted_users: [5, 3, 2][index] ?? 0,
      testers: [3, 2, 1][index] ?? 0,
      repeat_testers: [2, 1, 0][index] ?? 0,
      allow_hits: [8, 4, 1][index] ?? 0,
      last_seen: now() - 3600 * (index + 1),
      denies: [0, 4, 2][index] ?? 0,
      notes: [2, 1, 0][index] ?? 0,
      bugs: [1, 0, 0][index] ?? 0,
      features: [0, 1, 0][index] ?? 0,
      intents: [1, 0, 0][index] ?? 0,
    }));
    return send(res, 200, {
      roster: state.users.length,
      app_count: apps.length,
      portal_people: 5,
      deny_count: apps.reduce((sum, app) => sum + app.denies, 0),
      apps,
      funnel: {
        registered_users: state.users.length,
        granted_users: 10,
        logged_in_users: 5,
        active_trial_users: 4,
        repeat_trial_users: 3,
        feedback_users: 4,
      },
      companies: [
        { label: '北窗', people: 12, active_testers: 3 },
        { label: '青田', people: 9, active_testers: 2 },
        { label: '河岸', people: 7, active_testers: 2 },
        { label: '未填公司', people: 4, active_testers: 0 },
      ],
      industries: [
        { label: '互联网', people: 10, active_testers: 3 },
        { label: '医疗', people: 6, active_testers: 2 },
      ],
      company_sizes: [
        { label: '21-100人', people: 18, active_testers: 4 },
        { label: '101-500人', people: 14, active_testers: 3 },
        { label: '1-20人', people: 12, active_testers: 1 },
      ],
      referral_sources: [
        { label: '朋友推荐', people: 16, active_testers: 4 },
        { label: '社区开源', people: 14, active_testers: 3 },
        { label: '官网搜索', people: 10, active_testers: 1 },
      ],
      use_cases: [
        { label: '内部提效', people: 20, active_testers: 4 },
        { label: '技术选型', people: 14, active_testers: 3 },
      ],
      high_intent_leads: [
        {
          user_id: 3,
          username: 'mei',
          company: '青田',
          company_size: '101-500人',
          industry: '医疗',
          title: '产品',
          use_case: '临床流程验证',
          referral_source: '朋友推荐',
          apps_used: 2,
          total_hits: 8,
          notes_count: 1,
          last_seen: now() - 7200,
        },
      ],
      feedback_attribution: state.notes.map((n) => {
        const u = state.users.find((x) => x.id === n.user_id);
        const a = state.apps.find((x) => x.id === n.app_id);
        return {
          id: n.id,
          category: n.category || 'feedback',
          content: n.content,
          created_at: n.created_at,
          user_id: n.user_id,
          username: u?.username || '—',
          company: u?.company || '',
          company_size: u?.company_size || '',
          industry: u?.industry || '',
          title: u?.title || '',
          app_id: n.app_id ?? null,
          app_name: a?.name || null,
          allow_hits: n.app_id ? 4 : 0,
        };
      }),
      cross: [
        {
          user_id: 3,
          username: 'mei',
          company: '青田',
          industry: '医疗',
          title: '产品',
          app_id: 1,
          app_name: '纪要',
          allow_hits: 4,
          last_seen: now() - 7200,
        },
        {
          user_id: 1,
          username: 'ada',
          company: '北窗',
          industry: '互联网',
          title: '设计',
          app_id: 2,
          app_name: '看板',
          allow_hits: 2,
          last_seen: now() - 3600,
        },
      ],
      logins_by_day: [
        { day: '2026-12-11', logins: 3 },
        { day: '2026-12-12', logins: 6 },
        { day: '2026-12-13', logins: 2 },
        { day: '2026-12-14', logins: 4 },
      ],
    });
  }

  if (req.method === 'GET' && path === '/api/admin/events') {
    const { page, limit } = pageOf(params, 50);
    const action = params.get('action') || '';
    const actorId = Number(params.get('actor_id') || 0);
    const target = Number(params.get('target_user_id') || 0);
    const filtered = state.events.filter((event) => {
      if (action && event.action !== action) return false;
      if (actorId && event.actor_id !== actorId) return false;
      if (target && event.target_user_id !== target) return false;
      return true;
    });
    const start = (page - 1) * limit;
    return send(res, 200, {
      events: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    });
  }

  if (req.method === 'DELETE' && path === '/api/admin/events') {
    const cutoff = now() - 7 * 24 * 3600;
    const before = state.events.length;
    state.events = state.events.filter((event) => event.created_at >= cutoff);
    const deleted = before - state.events.length;
    log(actor.id, 'prune_events', { detail: String(deleted) });
    return send(res, 200, { deleted });
  }

  send(res, 404, { error: '门禁还没有这个接口' });
}
