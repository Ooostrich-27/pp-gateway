/* 预览用的看板数据。试用记录是按编号编出来的，其余从预览里的用户、留言和授权现算，数字前后对得上。 */
const HOUR = 3600;
const DAY = 24 * HOUR;

const SEGMENTS = {
  industry: '未填行业',
  company_size: '未填规模',
  department: '未填部门',
  title: '未填职位',
  use_case: '未填场景',
  referral_source: '未填渠道',
  company: '未填公司',
};

function usageOf(user, apps, now) {
  const roll = (user.id * 37) % 11;
  const count = user.username === 'guest' || roll < 4 ? 0 : roll < 8 ? 1 : roll < 10 ? 2 : 3;
  const start = Math.min(now - HOUR, user.created_at + ((user.id * 29) % 220) * HOUR);
  return Array.from({ length: Math.min(count, apps.length) }, (_, step) => {
    const app = apps[(user.id * 3 + step * 2) % apps.length];
    const visits = 1 + ((user.id * 13 + app.id * 7) % 6);
    return {
      user,
      app,
      visits,
      active_days: Math.max(1, Math.ceil(visits / 2)),
      allow_hits: visits * 14,
      first_seen: start,
      last_seen: Math.max(start, now - ((user.id * 7 + app.id) % 90) * HOUR),
    };
  });
}

function dayOf(unix) {
  return new Date((unix + 8 * HOUR) * 1000).toISOString().slice(0, 10);
}

export function insightsOf(state, now) {
  const people = state.users.filter((user) => user.role === 'user');
  const usage = people.flatMap((user) => usageOf(user, state.apps, now));
  const facts = people.map((user) => {
    const used = usage.filter((row) => row.user === user);
    const notes = state.notes.filter((note) => note.user_id === user.id);
    return {
      user,
      used,
      notes,
      granted: used.length > 0 || [...state.grants].some((key) => key.startsWith(`${user.id}:`)),
      logged: used.length > 0 || state.events.some((event) => event.actor_id === user.id && event.action === 'login_success'),
      repeat: used.some((row) => row.visits >= 2),
      intents: notes.filter((note) => note.category === 'intent').length,
    };
  });
  const count = (test) => facts.filter(test).length;

  const segments = {};
  for (const [key, blank] of Object.entries(SEGMENTS)) {
    const labelOf = (user) => user[key]?.trim() || blank;
    const rows = [...new Set(people.map(labelOf))]
      .map((label) => {
        const group = facts.filter((fact) => labelOf(fact.user) === label);
        return {
          label,
          people: group.length,
          granted: group.filter((fact) => fact.granted).length,
          testers: group.filter((fact) => fact.used.length > 0).length,
          repeat_testers: group.filter((fact) => fact.repeat).length,
          feedback: group.filter((fact) => fact.notes.length > 0).length,
          intents: group.filter((fact) => fact.intents > 0).length,
        };
      })
      .sort((a, b) => b.people - a.people)
      .slice(0, 12);
    const apps = rows.flatMap(({ label }) =>
      state.apps
        .map((app) => ({
          label,
          app_id: app.id,
          testers: usage.filter((row) => row.app === app && labelOf(row.user) === label).length,
        }))
        .filter((cell) => cell.testers > 0),
    );
    segments[key] = { rows, apps };
  }

  const wait = (fact) => (fact.used.length ? (fact.used[0].first_seen - fact.user.created_at) / DAY : Infinity);
  const denies = state.events.filter((event) => event.action === 'authz_deny' && event.created_at >= now - 7 * DAY);

  return {
    roster: people.length,
    app_count: state.apps.length,
    deny_count: denies.length,
    funnel: {
      granted_users: count((fact) => fact.granted),
      logged_in_users: count((fact) => fact.logged),
      active_trial_users: count((fact) => fact.used.length > 0),
      repeat_trial_users: count((fact) => fact.repeat),
      feedback_users: count((fact) => fact.notes.length > 0),
    },
    activation: {
      day: count((fact) => wait(fact) < 1),
      three_days: count((fact) => wait(fact) >= 1 && wait(fact) < 3),
      week: count((fact) => wait(fact) >= 3 && wait(fact) < 7),
      later: count((fact) => wait(fact) >= 7 && wait(fact) < Infinity),
      never: count((fact) => fact.used.length === 0),
    },
    profile_fill: Object.fromEntries(
      ['industry', 'department', 'company_size', 'use_case', 'referral_source', 'bio'].map((key) => [
        key,
        people.filter((user) => user[key]?.trim()).length,
      ]),
    ),
    segments,
    days: Array.from({ length: 14 }, (_, index) => {
      const day = dayOf(now - (13 - index) * DAY);
      const signups = people.filter((user) => dayOf(user.created_at) === day).length;
      return {
        day,
        logins: signups + 3 + ((index * 5) % 7),
        signups,
        first_trials: facts.filter((fact) => fact.used.length && dayOf(fact.used[0].first_seen) === day).length,
      };
    }),
    apps: state.apps.map((app) => {
      const rows = usage.filter((row) => row.app === app);
      const notes = state.notes.filter((note) => note.app_id === app.id && people.some((user) => user.id === note.user_id));
      return {
        id: app.id,
        name: app.name,
        path_prefix: app.path_prefix,
        granted_users: Math.max(rows.length, [...state.grants].filter((key) => key.endsWith(`:${app.id}`)).length),
        testers: rows.length,
        repeat_testers: rows.filter((row) => row.visits >= 2).length,
        visits: rows.reduce((sum, row) => sum + row.visits, 0),
        allow_hits: rows.reduce((sum, row) => sum + row.allow_hits, 0),
        last_seen: rows.length ? Math.max(...rows.map((row) => row.last_seen)) : null,
        denies: denies.filter((event) => event.app_id === app.id).length,
        notes: notes.length,
        bugs: notes.filter((note) => note.category === 'bug').length,
        features: notes.filter((note) => note.category === 'feature').length,
        intents: notes.filter((note) => note.category === 'intent').length,
      };
    }),
    cross: usage
      .map((row) => ({
        user_id: row.user.id,
        username: row.user.username,
        company: row.user.company,
        industry: row.user.industry,
        title: row.user.title,
        app_id: row.app.id,
        app_name: row.app.name,
        visits: row.visits,
        active_days: row.active_days,
        allow_hits: row.allow_hits,
        last_seen: row.last_seen,
      }))
      .sort((a, b) => b.last_seen - a.last_seen),
    high_intent_leads: facts
      .filter((fact) => fact.used.length > 0)
      .map((fact) => ({
        user_id: fact.user.id,
        username: fact.user.username,
        company: fact.user.company,
        company_size: fact.user.company_size || '',
        industry: fact.user.industry,
        title: fact.user.title,
        use_case: fact.user.use_case || '',
        referral_source: fact.user.referral_source || '',
        apps_used: fact.used.length,
        total_visits: fact.used.reduce((sum, row) => sum + row.visits, 0),
        active_days: Math.max(...fact.used.map((row) => row.active_days)),
        total_hits: fact.used.reduce((sum, row) => sum + row.allow_hits, 0),
        notes_count: fact.notes.length,
        intent_notes: fact.intents,
        last_seen: Math.max(...fact.used.map((row) => row.last_seen)),
      }))
      .sort((a, b) => b.intent_notes - a.intent_notes || b.total_visits - a.total_visits)
      .slice(0, 15),
    feedback_attribution: state.notes
      .filter((note) => people.some((user) => user.id === note.user_id))
      .sort((a, b) => b.id - a.id)
      .slice(0, 30)
      .map((note) => {
        const user = people.find((item) => item.id === note.user_id);
        const app = state.apps.find((item) => item.id === note.app_id);
        return {
          id: note.id,
          category: note.category || 'feedback',
          content: note.content,
          created_at: note.created_at,
          user_id: user.id,
          username: user.username,
          company: user.company,
          company_size: user.company_size || '',
          industry: user.industry,
          title: user.title,
          app_id: app?.id ?? null,
          app_name: app?.name ?? null,
          visits: usage.find((row) => row.user === user && row.app === app)?.visits ?? 0,
          allow_hits: 0,
        };
      }),
  };
}
